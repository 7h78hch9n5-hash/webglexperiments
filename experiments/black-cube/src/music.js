'use strict';
/* A copy of neon-field/src/music.js: change both. */
const NF = { rnd: function(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; } };
/* The music: how loud every slice of the sound is at any moment of the file, so that each tube can play its own and tubes further off can
 * play what was heard a moment ago. Worked out from the file itself (not from what the loudspeaker plays), so a moment always looks the same, also in a
 * video. Without a file a made-up tune on the tempo plays, silently. */
const NM = (() => {
  const BANDS = 32, LO = 45, HI = 12000, N = 4096, RATE = 50, SHIFT = 12;            // slices of the sound; the window of one look; looks a second
  const cos = new Float32Array(N / 2), sin = new Float32Array(N / 2), win = new Float32Array(N), rev = new Uint16Array(N), re = new Float32Array(N), im = new Float32Array(N);
  for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = -Math.sin(2 * Math.PI * i / N); }
  for (let i = 0; i < N; i++) { win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); let r = 0; for (let b = 0; b < SHIFT; b++) r |= (i >> b & 1) << (SHIFT - 1 - b); rev[i] = r; }
  function fft() {
    for (let s = 2; s <= N; s <<= 1) { const h = s >> 1, st = N / s; for (let i = 0; i < N; i += s) for (let k = 0; k < h; k++) {
      const a = i + k, b = a + h, c = cos[k * st], d = sin[k * st], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  }
  let song = null;                                                     // { ch, sr, dur, cols, got, lo, hi, edge }
  /** The loudness (dB) of every slice, t seconds into the file. */
  function hear(s, t, out, at) {
    const o = Math.round(t * s.sr) - N / 2;
    for (let i = 0; i < N; i++) { const q = o + i; let v = 0; if (q >= 0 && q < s.len) for (const c of s.ch) v += c[q]; const r = rev[i]; re[r] = v / s.ch.length * win[i]; im[r] = 0; }
    fft();
    for (let b = 0; b < BANDS; b++) {
      const f0 = s.edge[b], f1 = s.edge[b + 1]; let e = 0;
      if (f1 - f0 < 1.5) { const f = (f0 + f1) / 2, i = Math.floor(f), g = f - i; e = (re[i] * re[i] + im[i] * im[i]) * (1 - g) + (re[i + 1] * re[i + 1] + im[i + 1] * im[i + 1]) * g; }
      else for (let i = Math.round(f0); i < Math.max(Math.round(f1), Math.round(f0) + 1); i++) e += re[i] * re[i] + im[i] * im[i];
      out[at + b] = 10 * Math.log10(e / (N * N) + 1e-11);
    }
  }
  function open(buf) {
    const sr = buf.sampleRate, ch = []; for (let i = 0; i < Math.min(2, buf.numberOfChannels); i++) ch.push(buf.getChannelData(i));
    const s = { ch, sr, len: buf.length, dur: buf.duration, edge: Array.from({ length: BANDS + 1 }, (_, i) => LO * Math.pow(HI / LO, i / BANDS) * N / sr), lo: [], hi: [] };
    s.n = Math.ceil(s.dur * RATE) + 2; s.cols = new Float32Array(s.n * BANDS); s.got = new Uint8Array(s.n);
    // what is loud and what is usual for each slice, from looks all through the file: a tube is dark about half the time, whatever it plays
    const K = 320, all = new Float32Array(K * BANDS); for (let i = 0; i < K; i++) hear(s, (i + .5) / K * s.dur, all, i * BANDS);
    let top = -200; const q = [];
    for (let b = 0; b < BANDS; b++) { const l = Array.from({ length: K }, (_, i) => all[i * BANDS + b]).sort((x, y) => x - y); q.push([l[K >> 1], l[Math.floor(K * .97)]]); top = Math.max(top, q[b][1]); }
    for (const [mid, hi] of q) { const h = Math.max(hi, top - 45); s.hi.push(h); s.lo.push(Math.max(h - 30, Math.min(mid, h - 9))); }
    return s;
  }
  function col(s, i) { if (!s.got[i]) { hear(s, i / RATE, s.cols, i * BANDS); for (let b = 0; b < BANDS; b++) { const q = i * BANDS + b; s.cols[q] = Math.min(1.2, Math.max(0, (s.cols[q] - s.lo[b]) / (s.hi[b] - s.lo[b]))); } s.got[i] = 1; } return i * BANDS; }
  /** How loud slice x (0 lowest .. 1 highest) is, t seconds into the file; fall: how long a sound takes to die away. */
  function file(x, t, fall) {
    const s = song; if (t < 0 || t > s.dur) return 0;
    const p = Math.min(BANDS - 1, Math.max(0, x * (BANDS - 1))), b = Math.floor(p), g = p - b, b1 = Math.min(b + 1, BANDS - 1), c = t * RATE, i = Math.floor(c), f = c - i;
    const at = (k) => { if (k < 0 || k >= s.n) return 0; const q = col(s, k); return s.cols[q + b] * (1 - g) + s.cols[q + b1] * g; };
    let v = at(i) * (1 - f) + at(i + 1) * f; const d = Math.exp(-1 / RATE / Math.max(fall, .01)); let w = Math.pow(d, f);
    for (let k = 0; w > .04 && k < 60; k++, w *= d) v = Math.max(v, at(i - k) * w);
    return v;
  }
  /** The made-up tune: b in beats. */
  function tune(x, b, fall) {
    const hit = (q, every, off, long) => { const f = q / every - off; return Math.exp(-(f - Math.floor(f)) * every * long / (.4 + fall * 2.4)); }, near = (c, w) => Math.exp(-(((x - c) / w) ** 2));
    let v = near(.05, .13) * hit(b, 1, 0, 3.2) + near(.42, .1) * hit(b, 2, .5, 3) + near(.93, .13) * hit(b, .5, .5, 4) * .8;
    for (let i = 0; i < 4; i++) { const s = Math.floor(b * 2) - i, age = b * 2 - s; if (NF.rnd(s, 3, 9) > .35) v += near(.2 + .6 * NF.rnd(((s % 32) + 32) % 32, 5, 9), .06) * Math.exp(-age * .9 / (.4 + fall * 2.4)); }
    return Math.min(1.1, v);
  }
  let name = null, asked = null, tries = 0, ready = Promise.resolve();
  return {
    /** Looks whether another file is in the Sound tab, and opens it. */
    look(sound) { const n = sound && sound.buffer ? sound.name || '' : ''; if (n === name) return ready; if (n !== asked) { asked = n; tries = 0; } name = n; song = null; if (n || sound && sound.buffer) ready = Promise.resolve(sound.buffer()).then((b) => { if (n !== name) return; if (b) song = open(b); else if (n && tries++ < 8) setTimeout(() => { if (n === name) name = null; }, 400); }).catch((e) => console.error("The music could not be read:", e)); return ready; },
    get song() { return song; }, file, tune,
  };
})();
