/* Tiles: the picture cut into a grid of tiles that borrow each other's content, change places bit by bit, and travel in columns or rows
   like a conveyor. From the gallery's Eternal Recurrence. What every tile shows is worked out from the clock and hashes: at each
   reshuffle a share of the tiles picks a new source, and slides or fades over to it. */
import { program, draw } from '../core/gl.js';
import { HEAD, pct, sl, ch, seg, sub, px, secs } from './common.js';
import { hash } from './when.js';
import { phase } from '../layers/util.js';

const MAX = 64;
const FS = HEAD + `uniform sampler2D uMapA, uMapB; uniform vec4 uK, uL; uniform float uOff[64];   // uK: columns, rows, gap px, corner px; uL: transition, scroll, spare, spare
vec4 at(vec2 s){ return texture(uTex, vec2(s.x, 1. - s.y)); }
vec4 tile(vec2 src, vec2 l, float f){ if(mod(f, 2.) > .5) l.x = 1. - l.x; if(f > 1.5) l.y = 1. - l.y; return at((src + l) / uK.xy); }
float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, g = vec2(uv.x, 1. - uv.y) * uK.xy, sc = min(floor(g), uK.xy - 1.);
  if(uL.y > .5 && uL.y < 1.5) g.y += uOff[int(sc.x)]; else if(uL.y > 1.5) g.x += uOff[int(sc.y)];
  vec2 cell = floor(g), l = g - cell; ivec2 c = ivec2(mod(cell, uK.xy));
  vec4 A = texelFetch(uMapA, c, 0), B = texelFetch(uMapB, c, 0), col;       // A: source, the one before; B: how far over, from which side, mirrored, the one before mirrored
  float e = B.x * B.x * (3. - 2. * B.x);
  if(e >= .999 || uL.x < .5) col = tile(A.xy, l, B.z);
  else if(uL.x < 1.5){
    vec2 dir = B.y < .5 ? vec2(1., 0.) : B.y < 1.5 ? vec2(-1., 0.) : B.y < 2.5 ? vec2(0., 1.) : vec2(0., -1.), nl = l + dir * (1. - e);
    col = nl.x >= 0. && nl.x <= 1. && nl.y >= 0. && nl.y <= 1. ? tile(A.xy, nl, B.z) : tile(A.zw, nl - dir, B.w);
  } else col = mix(tile(A.zw, l, B.w), tile(A.xy, l, B.z), e);
  vec2 size = uRes / uK.xy, hb = max(size * .5 - uK.z * .5, vec2(.5));
  o = col * clamp(.5 - sdRound((l - .5) * size, hb, min(uK.w, min(hb.x, hb.y))), 0., 1.);
}`;
const whole = (v) => String(Math.round(v));

export default {
  kind: 'tiles', name: 'Tiles', group: 'Distort',
  rows: [
    sl('cols', 'Columns', 1, MAX, 1, 4, whole),
    ch('square', 'Rows', 'square', [['square', 'Square tiles'], ['own', 'Own number']], 'Square tiles: as many rows as fit the shape of the picture.'),
    sl('rows', 'Number of rows', 1, MAX, 1, 7, whole, '', (v) => v.square === 'own'),
    sub('Scroll'),
    seg('scroll', 'Scroll', 'cols', [['off', 'Off'], ['cols', 'Columns'], ['rows', 'Rows']], 'Columns travel up and down, or rows travel sideways.'),
    ch('pattern', 'Pattern', 'alternate', [['together', 'Together'], ['alternate', 'Alternate'], ['own', 'Each its own']], 'Together: like one conveyor. Alternate: neighbours go opposite ways. Each its own: every column or row at its own speed.', (v) => v.scroll !== 'off'),
    sl('speed', 'Scroll speed', -3, 3, 0.01, 0.25, (v) => (Math.abs(v) < 0.005 ? 'still' : v.toFixed(2) + ' /s'), 'Tiles a second.', (v) => v.scroll !== 'off'),
    sl('spread', 'Speed spread', 0, 1, 0.01, 0.7, pct, '', (v) => v.scroll !== 'off' && v.pattern === 'own'),
    sub('Shuffle'),
    sl('shuffle', 'Shuffled', 0, 1, 0.01, 0.75, pct, 'The share of tiles that show another place. At 0 every tile shows its own.'),
    sl('scatter', 'Scatter', 0, 1, 0.01, 0.5, pct, 'How far a tile’s content comes from: low borrows from its neighbours, high from anywhere.'),
    ch('sync', 'Changes', 'free', [['free', 'Every few seconds'], ['beat', 'On the beat']]),
    sl('every', 'Every', 0.2, 20, 0.1, 2.5, secs, '', (v) => v.sync !== 'beat'),
    ch('beats', 'Every', '4', [['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']], '', (v) => v.sync === 'beat'),
    sl('change', 'Tiles each time', 0.02, 1, 0.01, 0.35, pct, 'The share of tiles that change. Low: a slow, piecemeal drift.'),
    seg('trans', 'Change by', 'slide', [['slide', 'Slide'], ['fade', 'Fade'], ['cut', 'Cut']]),
    sl('time', 'Change takes', 0, 3, 0.02, 0.6, secs, '', (v) => v.trans !== 'cut'),
    sl('stagger', 'Stagger', 0, 1, 0.01, 0.5, pct, 'Spreads the changes out in time, so tiles don’t all move at once.'),
    sl('flip', 'Mirrored', 0, 1, 0.01, 0, pct, 'The share of tiles shown mirrored.'),
    sub('Look'),
    sl('gap', 'Gap', 0, 24, 0.5, 2, px),
    sl('round', 'Corners', 0, 40, 0.5, 0, px),
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'tiles'), run = phase(), A = new Float32Array(MAX * MAX * 4), B = new Float32Array(MAX * MAX * 4), off = new Float32Array(MAX);
    const tex = [gl.createTexture(), gl.createTexture()], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    tex.forEach((t) => {
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, MAX, MAX);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    });
    return {
      render(src, dst, f, v) {
        const C = clamp(Math.round(v.cols), 1, MAX), R = v.square === 'own' ? clamp(Math.round(v.rows), 1, MAX) : clamp(Math.round(C * src.h / src.w), 1, MAX);
        // reshuffles are numbered from the clock; a tile's last change is looked for backwards (every tile changes at each 32nd)
        const beat = v.sync === 'beat', span = beat ? +v.beats * 60 / (f.tempo || 120) : Math.max(v.every, 0.2), pos = beat ? f.beats / +v.beats : f.t / span, n = Math.floor(pos + 1e-4), take = v.trans === 'cut' ? 0 : v.time;
        for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
          const i = y * MAX + x, h = (k, s) => hash(i + 1, k, s), new_ = (k) => ((k % 32) + 32) % 32 === 0 || h(k, 1) < v.change, back = (k) => { while (!new_(k)) k--; return k; };
          const wait = (k) => h(k, 2) * v.stagger * 0.8, from = (k) => {
            if (h(k, 3) >= v.shuffle) return [x, y];
            if (h(k, 4) < v.scatter) return [Math.floor(h(k, 5) * C), Math.floor(h(k, 6) * R)];
            const r = 1 + Math.floor(h(k, 7) * 2); return [clamp(x + Math.round((h(k, 5) * 2 - 1) * r), 0, C - 1), clamp(y + Math.round((h(k, 6) * 2 - 1) * r), 0, R - 1)];
          }, flip = (k) => (h(k, 8) < v.flip ? 1 + Math.floor(h(k, 9) * 3) : 0);
          let k = back(n); if (pos + 1e-4 < k + wait(k)) k = back(k - 1);                      // still waiting for its turn
          const q = back(k - 1), age = (pos + 1e-4 - k - wait(k)) * span, s = from(k), p = from(q), same = s[0] === p[0] && s[1] === p[1] && flip(k) === flip(q);
          A.set([s[0], s[1], p[0], p[1]], i * 4); B.set([same || !(take > 0) ? 1 : clamp(age / take, 0, 1), Math.floor(h(k, 10) * 4), flip(k), flip(q)], i * 4);
        }
        const d = run.step(f, v.speed), axis = v.scroll === 'cols' ? 1 : v.scroll === 'rows' ? 2 : 0, N = axis === 1 ? R : C;
        for (let k = 0; k < MAX; k++) { const o = d * (v.pattern === 'alternate' ? (k % 2 ? -1 : 1) : v.pattern === 'own' ? 1 + v.spread * (2 * hash(k + 1, 61, 7) - 1) * 0.9 : 1); off[k] = o - N * Math.floor(o / N); }
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0);
        [A, B].forEach((a, i) => { gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX, R, gl.RGBA, gl.FLOAT, a, 0); });
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uMapA: { tex: tex[0] }, uMapB: { tex: tex[1] }, uRes: [src.w, src.h], uK: [C, R, v.gap * f.unit, v.round * f.unit], uL: [v.trans === 'slide' ? 1 : v.trans === 'fade' ? 2 : 0, axis, 0, 0], uOff: { f1: off } });
      },
      dispose() { tex.forEach((t) => gl.deleteTexture(t)); },
    };
  },
};
