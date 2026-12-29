/* The studio's sound for small instruments (Captions): levels, hits, the wave and the tones at the moment of the frame.
   From the loaded file everything is worked out from its place in the file, so a scrub or a render shows the same. Live input is heard as it
   comes. With neither, a made-up beat on the tempo plays, so that there is something to look at. */
const N = 2048, cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), win = new Float32Array(N), rev = new Uint16Array(N), re = new Float32Array(N), im = new Float32Array(N);
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }
for (let i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); let r = 0; for (let b = 0; b < 11; b++) if (i & (1 << b)) r |= 1 << (10 - b); rev[i] = r; }
function fft() {
  for (let s = 2; s <= N; s *= 2) { const h = s / 2, q = N / s; for (let i = 0; i < N; i += s) for (let j = 0; j < h; j++) { const a = i + j, b = a + h, c = cosT[j * q], d = sinT[j * q], x = re[b] * c + im[b] * d, y = im[b] * c - re[b] * d; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}
const BAND = ['bass', 'mid', 'high', 'level'], HIT = ['kick', 'snare', 'hat', 'loud'], LO = 40, HI = 14000;
const cl = (x) => Math.max(0, Math.min(1, x)), fr = (x) => x - Math.floor(x);

export function createEars() {
  const count = {}, lit = {}; let bytes = null, wave = null;
  return (f) => {
    const C = window.Confluence && window.Confluence.sound, buf = C && C.buffer && C.buffer(), live = !buf && C && C.ears ? C.ears() : null, b = f.beats, t = f.t;
    const made = (k) => { const e = [Math.exp(-5 * fr(b)), 0.8 * Math.exp(-4 * fr(b / 2 + 0.5)) + 0.12, 0.6 * Math.exp(-7 * fr(b * 2))]; return k > 2 ? cl(0.25 + 0.6 * e[0] + 0.3 * e[1]) : cl(e[k]); };
    const level = (k) => (buf || live ? cl(C.at(BAND[k], t)) : made(k));
    /* how freshly a hit band fired: 1 = now */
    const flash = (k) => {
      const n = HIT[k];
      if (buf) { const a = C.all(n) || []; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] <= t + 1e-4) lo = m + 1; else hi = m; } return lo ? Math.exp(-(t - a[lo - 1][0]) / 0.14) : 0; }
      if (live) { const h = C.hits()[n]; if (count[n] !== undefined && h !== count[n]) lit[n] = t; count[n] = h; return lit[n] != null && t >= lit[n] ? Math.exp(-(t - lit[n]) / 0.14) : 0; }
      return Math.exp(-5 * [fr(b), fr(b / 2 + 0.5), fr(b * 2), fr(b / 4)][k] * [1, 2, 0.5, 4][k]);
    };
    const mono = (i) => { const c = buf.numberOfChannels > 1; const l = mono.l || (mono.l = buf.getChannelData(0)), r = c ? mono.r || (mono.r = buf.getChannelData(1)) : l; return i < 0 || i >= l.length ? 0 : (l[i] + r[i]) / 2; };
    /* n columns [lowest, highest] over `secs` seconds round now (live: the last moment) */
    const shape = (n, secs) => {
      const o = [];
      if (live) { if (!wave) wave = new Float32Array(live.fftSize); live.getFloatTimeDomainData(wave); const q = wave.length / n; for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let j = Math.floor(i * q); j < (i + 1) * q; j += 2) { a = Math.min(a, wave[j]); c = Math.max(c, wave[j]); } o.push([a, c]); } return o; }
      // columns lie at fixed places in the file, so the wave runs past instead of shimmering
      const step = secs / n, first = Math.floor(t / step) - (n >> 1);
      for (let i = 0; i < n; i++) {
        const at = (first + i) * step; let a = 0, c = 0;
        if (buf) { const s0 = Math.floor(at * buf.sampleRate), len = Math.floor(step * buf.sampleRate), d = Math.max(1, len >> 7); for (let j = 0; j < len; j += d) { const x = mono(s0 + j); if (x < a) a = x; if (x > c) c = x; } }
        else { const p = at * (f.tempo || 120) / 60, e = p < 0 ? 0 : 0.75 * Math.exp(-4 * fr(p)) + 0.35 * Math.exp(-9 * fr(p * 2)) + 0.05, z = 0.6 + 0.4 * Math.abs(Math.sin((first + i) * 12.9898)); a = -e * z; c = e * (1.5 - z); }
        o.push([a, c]);
      }
      return o;
    };
    /* n bars from low to high tones, 0..1 */
    const tones = (n) => {
      const o = new Float32Array(n), sr = buf ? buf.sampleRate : live ? live.context.sampleRate : 44100, hz = (i) => LO * Math.pow(HI / LO, i / n);
      const bins = (get, size, k) => { for (let i = 0; i < n; i++) { const a = Math.floor(hz(i) * size / sr), c = Math.max(a + 1, Math.ceil(hz(i + 1) * size / sr)); let m = 0; for (let j = a; j < c; j++) m = Math.max(m, get(j)); o[i] = Math.max(o[i], m * k); } };
      if (buf) for (let p = 0; p < 4; p++) {                       // the bars fall slowly: a little of what was heard just before
        const s0 = Math.floor((t - p * 0.045) * sr) - N; for (let i = 0; i < N; i++) { re[rev[i]] = mono(s0 + i) * win[i]; im[rev[i]] = 0; } fft();
        bins((j) => (j < N / 2 ? cl((20 * Math.log10(Math.hypot(re[j], im[j]) * 4 / N + 1e-9) + 74 + 4 * Math.log2(Math.max(1, j * sr / N / 200))) / 66) : 0), N, 1 - p * 0.2);
      } else if (live) { if (!bytes) bytes = new Uint8Array(live.frequencyBinCount); live.getByteFrequencyData(bytes); bins((j) => (bytes[j] || 0) / 255, live.fftSize, 1); }
      else for (let i = 0; i < n; i++) { const q = i / n, w = Math.floor(b * 4); o[i] = cl((q < 0.25 ? made(0) : q < 0.65 ? made(1) : made(2)) * (0.45 + 0.55 * fr(Math.sin(i * 78.23 + w * 3.7) * 43758.5)) + 0.04); }
      return o;
    };
    return { level, flash, shape, tones, real: !!(buf || live) };
  };
}
