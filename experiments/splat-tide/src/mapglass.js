/* Splat Tide: three more ways to see the modern map, drawn by mapview.js. Each is a switch and works with any look of the city:
     the mirror     the ground is polished: everything that stands on it is drawn once more hanging down from its own foot (so it also fits on a slope), small, and laid into the ground out of focus
     the schematic  very faint lines that go on past the edges of the towers, frames and marks hanging in the air, as on an architect's drawing. Each draws itself, stays a while and goes
     the spectrum   the same towers in glass of many colours, lit from inside: the colours drift over the city, light rises from the roofs, and the height of each tower can follow the music (drawn in mapview.js and mappoints.js)
   Nothing here is built by the map's worker: it is made from the finished map when it is first needed, so switching it on never changes the city. */
'use strict';
(() => {
  const hash = (n, k) => { const v = Math.sin(n * 12.9898 + k * 78.233 + 0.137) * 43758.5453; return v - Math.floor(v); }, mix = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // what every shader of the map gets: the colours that drift over the city
  const HEAD = `
uniform vec4 uMcA; uniform vec3 uMcC[4];      // 2 pi / the size of the map, how far the colours have drifted, how much neighbours differ, whether they are on
float hueAt(vec3 p, float no, float v){ vec2 q = p.xz * uMcA.x; float t = 0.5 + 0.36 * sin(2.0 * q.x + 3.0 * q.y + 1.7 * sin(q.x * 3.0 - q.y * 2.0) + uMcA.y) + 0.24 * sin(5.0 * q.y - 4.0 * q.x - 0.7 * uMcA.y + 2.0 * sin(q.y * 3.0)); return clamp(t + (mh(no * 31.7 + 2.3) - 0.5) * uMcA.z + 0.22 * (v - 0.4), 0.0, 1.0); }
vec3 hueOf(float t){ t *= 3.0; vec3 a = mix(uMcC[0], uMcC[1], clamp(t, 0.0, 1.0)); a = mix(a, uMcC[2], clamp(t - 1.0, 0.0, 1.0)); return mix(a, uMcC[3], clamp(t - 2.0, 0.0, 1.0)); }
uniform vec4 uSpec, uMusic;      // the spectrum: light that rises from the roofs, how far, how much the glass hides, -; low, middle, high, how much
// the colour of a tower over its height: y above its foot
float hueUp(float t, float y){ return clamp(t + 0.6 * (y / (y + 22.0) - 0.45), 0.0, 1.0); }
// how high a tower stands with the music: the first colours follow the low sounds, the last ones the high ones
float dance(float no, float t){ if (uMusic.w <= 0.0) return 1.0; float lev = mix(mix(uMusic.x, uMusic.y, clamp(t * 2.0, 0.0, 1.0)), uMusic.z, clamp(t * 2.0 - 1.0, 0.0, 1.0)); return max(0.12, 1.0 + uMusic.w * (lev * (0.5 + 1.3 * mh(no * 3.1)) - 0.45)); }
float sprayOf(float no, float h){ float k = mh(no * 7.7); return uSpec.x > 0.0 ? uSpec.y * (4.0 + 18.0 * k * k) * (0.35 + h / 40.0) : 0.0; }
`;
  // the ground, where it mirrors. p: the spot, n: how the land lies there. Rough in patches, and the nearer the more out of focus, as polished stone is
  const MIRROR = `
uniform sampler2D uMir; uniform vec4 uMirK;      // how much, how rough, patches, ripples
float mNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
vec3 mirrored(vec3 p, vec3 n){
  if (uMirK.x < 0.001) return vec3(0.0); vec2 uv = gl_FragCoord.xy / uViewport; vec3 d = p - uCam; float far = length(d), down = abs(d.y) / far, patch_ = mNoise(p.xz * 0.16) * 0.65 + mNoise(p.xz * 0.9) * 0.35, rough = uMirK.y * mix(1.0, 0.25 + 1.5 * patch_, uMirK.z);
  float tall = rough * (0.012 + 0.07 * exp(-far / 45.0)), lod = clamp(log2(1.0 + rough * (1.0 + 9.0 * exp(-far / 40.0)) * uViewport.y / 1000.0), 0.0, 5.0), turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  uv.x += uMirK.w * (mNoise(vec2(p.x * 1.3, p.z * 1.3 + uTime * 0.25)) - 0.5) * 0.02 * (0.3 + exp(-far / 50.0)) + n.x * 0.05; vec3 c = vec3(0.0); float sum = 0.0;
  for (int i = 0; i < 9; i++) { float k = (float(i) + turn) / 9.0 * 2.0 - 1.0, w = exp(-2.5 * k * k); vec2 at = uv + vec2(0.0, k * tall); if (at.y < 0.002 || at.y > 0.998) continue; c += textureLod(uMir, at, lod).rgb * w; sum += w; }
  float level = smoothstep(0.86, 0.995, n.y); return c / max(sum, 0.5) * uMirK.x * mix(0.35, 1.0, pow(1.0 - down, 2.0)) * mix(0.25, 1.0, level) * (0.75 + 0.5 * patch_ * uMirK.z);
}`;

  // ---------------------------------------------------------------- the schematic: pieces of line as in map.segs (kind 8; s runs 0..1 along each figure, so that it can draw itself), square by square
  function sketchOf(map) {
    const B = map.boxes, cells = map.index.map(() => []), all = []; map.index.forEach((c, k) => { const groups = new Map(); for (let i = c.b; i < c.b + c.boxes; i++) { const b = B.subarray(i * 11, i * 11 + 11), g = groups.get(b[8]), h = b[1] + b[6]; if (!g) groups.set(b[8], {x: b[0], z: b[2], w: b[3], d: b[4], a: b[5], h, h0: h, no: b[8], lift: b[10], k}); else { g.h = Math.max(g.h, h); } } for (const g of groups.values()) if (g.h > 11) all.push(g); });
    const near = v => v - map.size * Math.round(v / map.size); let fig = 0;
    all.forEach((t, no) => {
      const into = cells[t.k], C = Math.cos(t.a), S = Math.sin(t.a), r = k => hash(no * 1.37 + 3, k), P = (u, y, v) => [t.x + C * u - S * v, y, t.z + S * u + C * v], big = clamp(t.h / 40, 0.35, 1.3); let id = 0; const next = () => { id = hash(++fig, 77) * 0.998; };
      const piece = (a, b, s0, s1, light) => { if (light > 0.01) into.push([...a, s0, ...b, s1, 8, light, 1 + id, t.no, t.lift, t.lift]); };
      // a line that gets fainter toward its end
      const ray = (a, b, light, n = 5) => { for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n; piece(a.map((v, j) => mix(v, b[j], p)), a.map((v, j) => mix(v, b[j], q)), p, q, light * (1 - (p + q) / 2) ** 1.3); } }, path = (p, light) => { for (let i = 0; i + 1 < p.length; i++) piece(p[i], p[i + 1], i / (p.length - 1), (i + 1) / (p.length - 1), light); };
      // a small frame with a few marks in it, as the notes on a drawing
      const note = (u, y, v, q, flat, light) => { const at = (i, j) => flat ? P(u + i * q * 1.5, y, v + j * q) : P(u + i * q * 1.5, y + j * q, v); path([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)], light); for (let i = 0; i < 4; i++) { const x = mix(-0.75, 0.3, hash(fig * 9 + i, 5)), z = mix(-0.7, 0.7, hash(fig * 9 + i, 6)); path([at(x, z), at(x + 0.2 + 0.4 * hash(fig * 9 + i, 7), z)], light * 1.3); if (i < 2) path([at(x, z), at(x, z + 0.3)], light); } };
      const W = t.w, D = t.d, H = t.h, corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      // upward from the corners and the middle
      for (let i = 0; i < 5; i++) { if (r(20 + i) > 0.62) continue; next(); const [u, v] = i < 4 ? [corner[i][0] * W, corner[i][1] * D] : [0, 0]; ray(P(u, i < 4 ? t.h0 : H, v), P(u, H + (14 + 50 * r(30 + i)) * big, v), i === 4 ? 1 : 0.55, 6); }
      // along the sides at some floors, out into the air both ways
      const levels = 2 + Math.floor(4 * r(1) * big); for (let i = 0; i < levels; i++) { next(); const y = i ? H * (0.15 + 0.85 * r(40 + i)) : t.h0, alongU = r(50 + i) < 0.5, e = r(60 + i) < 0.5 ? -1 : 1, L = (10 + 44 * r(70 + i) ** 2) * big; for (const s of [-1, 1]) { const far = L * (s > 0 ? 1 : 0.4); ray(alongU ? P(s * W, y, e * D) : P(e * W, y, s * D), alongU ? P(s * (W + far), y, e * D) : P(e * W, y, s * (D + far)), 0.6); }
        if (r(80 + i) < 0.7) { next(); const d = L * (0.35 + 0.5 * r(90 + i)); if (alongU) note(W + d, y, e * D, 0.35 + 0.8 * r(95 + i), r(97 + i) < 0.5, 0.7); else note(e * W, y, D + d, 0.35 + 0.8 * r(95 + i), r(97 + i) < 0.5, 0.7); } }
      // cages a little larger than the tower, and measures beside it
      for (let i = 0; i < 2; i++) { if (r(100 + i) > 0.6) continue; next(); const k = 1.15 + 0.35 * r(110 + i), y0 = H * r(120 + i) * 0.7, y1 = y0 + H * (0.15 + 0.3 * r(130 + i)), a = W * k, b = D * k; for (const y of [y0, y1]) path([...corner, corner[0]].map(([u, v]) => P(u * a, y, v * b)), 0.5); for (const [u, v] of corner) piece(P(u * a, y0, v * b), P(u * a, y1, v * b), 0, 1, 0.5); }
      if (r(140) < 0.5) { next(); const u = W + 1.2 + 2 * r(141); piece(P(u, 0, D), P(u, H, D), 0, 1, 0.45); for (let y = 0; y <= H; y += 2.5) piece(P(u - 0.3, y, D), P(u + (Math.round(y / 2.5) % 4 ? 0.3 : 0.9), y, D), y / H * 0.95, y / H * 0.95 + 0.05, 0.5); }
      // from roof to roof, and aslant to the ground
      const others = all.filter(o => o !== t && Math.hypot(near(o.x - t.x), near(o.z - t.z)) < 60); if (others.length && r(150) < 0.45) { next(); const o = others[Math.floor(r(151) * others.length)], a = P(W, H, D), b = [t.x + near(o.x - t.x), o.h, t.z + near(o.z - t.z)], far = a.map((v, j) => v + (b[j] - v) * 1.5); path([0, 1, 2, 3, 4, 5].map(i => a.map((v, j) => mix(v, far[j], i / 5))), 0.3); }
      if (r(160) < 0.3) { next(); const q = r(161) * 6.283, l = H * (0.7 + 0.8 * r(162)); path([P(0, H, 0), P(Math.cos(q) * l, 0, Math.sin(q) * l)], 0.3); }
      // specks in the air round it, each there on its own
      for (let i = 0; i < 9; i++) { next(); const q = hash(fig, 81) * 6.283, l = 4 + 26 * hash(fig, 82), y = H * 1.7 * hash(fig, 83), a = P(Math.cos(q) * l, y, Math.sin(q) * l); piece(a, [a[0] + 0.05, a[1], a[2]], 0, 1, 0.5 + 0.9 * hash(fig, 84)); }
      // long ones high over the roofs, square to each other, with a frame where they cross
      if (H > 20 && r(170) < 0.35) { const y = H * (0.8 + 0.9 * r(171)), q = Math.round(r(172) * 3) * 0.26, a = 60 + 70 * r(173), c = Math.cos(q), s = Math.sin(q), u = (r(174) - 0.5) * 30, v = (r(175) - 0.5) * 30; for (const [x, z] of [[c, s], [-s, c]]) { next(); for (const e of [-1, 1]) ray(P(u, y, v), P(u + x * a * e, y, v + z * a * e), 0.42, 7); } next(); note(u + 3, y, v + 2, 1.1 + r(176), true, 0.55); }
    });
    const n = cells.reduce((a, c) => a + c.length, 0), data = new Float32Array(n * 14), index = []; let q = 0; for (const c of cells) { index.push([q, c.length]); for (const e of c) data.set(e, q++ * 14); } return {data, index};
  }

  // how loud the low, middle and high sounds are now, 0..1: the Sound tab's while it plays, else made from the beat
  function musicNow(S) { const C = globalThis.Confluence && Confluence.sound; if (C && C.level && (!C.playing || C.playing())) { const l = ['bass', 'mid', 'high'].map(k => +C.level(k) || 0); if (l.some(v => v > 0.001)) return l; } const b = S.beats || 0, f = (x, k) => Math.exp(-(x - Math.floor(x)) * k); return [f(b, 2.6), 0.25 + 0.55 * f(b * 2 + 0.5, 2.2), 0.2 + 0.5 * f(b * 4, 1.8) * (0.5 + 0.5 * hash(Math.floor(b * 4), 3))]; }
  const NAMES = ['uMcA', 'uMcC', 'uMir', 'uMirK', 'uSpec', 'uMusic', 'uPart', 'uSk'];
  globalThis.SplatTide = Object.assign(globalThis.SplatTide || {}, {MAPGLASS: {HEAD, MIRROR, NAMES, sketchOf, musicNow}});
})();
