/* Listening, in plain numbers: the sound is split into three bands with simple filters (bass under ~120 Hz, the middle
   round ~1 kHz where a snare's body sits, the highs over ~7 kHz where hi-hats are) plus the whole, and measured in 10 ms
   slices. The same code hears a sound file all at once (core/sound.js, so a render gets exactly the same hits) and live
   input slice by slice (core/sound-worklet.js).

   Each slice gives, per band: level 0..1 (the top 30 dB under the band's loudest lately) and rise (dB over its own recent
   average: how sudden it is). Hits are found from those later (core/sound.js hitsIn), so sensitivity can change any time. */

export const BANDS = ['bass', 'mid', 'high', 'all'];
export const SLICE = 0.01;            // seconds a slice

function biquad(type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  else { b0 = a; b1 = 0; b2 = -a; }                    // band pass, 0 dB at the middle
  const a0 = 1 + a;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: -2 * c / a0, a2: (1 - a) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
function run(f, x) {
  const y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
  f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
  return y;
}

/* a listener for one stream of mono samples at sample rate sr; push(samples) calls out(levels[4], rises[4]) per slice */
export function makeListener(sr, out) {
  const F = [
    [biquad('lp', 120, 0.707, sr), biquad('lp', 120, 0.707, sr)],     // two in a row: a steeper slope
    [biquad('bp', 1000, 0.6, sr)],
    [biquad('hp', 7000, 0.707, sr), biquad('hp', 7000, 0.707, sr)],
    [],
  ];
  const n = Math.max(1, Math.round(sr * SLICE));
  const acc = new Float64Array(4), peak = new Float64Array(4).fill(-60), avg = new Float64Array(4).fill(-90), lvl = new Float32Array(4), rise = new Float32Array(4);
  let k = 0;
  const peakFall = 4 * SLICE, avgK = 1 - Math.exp(-SLICE / 0.25);   // the loudest lately falls 4 dB a second; the average looks back ~¼ s
  return {
    push(buf) {
      for (let i = 0; i < buf.length; i++) {
        const x = buf[i];
        for (let b = 0; b < 4; b++) { let y = x; const f = F[b]; for (let j = 0; j < f.length; j++) y = run(f[j], y); acc[b] += y * y; }
        if (++k >= n) {
          for (let b = 0; b < 4; b++) {
            const db = 10 * Math.log10(acc[b] / n + 1e-12);
            peak[b] = Math.max(db, peak[b] - peakFall, -60);
            lvl[b] = Math.min(1, Math.max(0, (db - (peak[b] - 30)) / 30));
            rise[b] = db - avg[b];
            avg[b] += (db - avg[b]) * avgK;
            acc[b] = 0;
          }
          k = 0;
          out(lvl, rise);
        }
      }
    },
  };
}

/* a whole file at once → { n, level: Float32Array(n × 4), rise: Float32Array(n × 4) }, in steps so the page stays alive */
export async function listenAll(audioBuffer, onProgress) {
  const sr = audioBuffer.sampleRate, len = audioBuffer.length, ch = audioBuffer.numberOfChannels;
  const n = Math.ceil(len / Math.round(sr * SLICE));
  const level = new Float32Array(n * 4), rise = new Float32Array(n * 4);
  let i = 0;
  const L = makeListener(sr, (l, r) => { if (i < n) { level.set(l, i * 4); rise.set(r, i * 4); i++; } });
  const data = []; for (let c = 0; c < ch; c++) data.push(audioBuffer.getChannelData(c));
  const step = sr * 5, mono = new Float32Array(step);
  for (let s = 0; s < len; s += step) {
    const m = Math.min(step, len - s), part = m === step ? mono : mono.subarray(0, m);
    for (let j = 0; j < m; j++) { let v = 0; for (let c = 0; c < ch; c++) v += data[c][s + j]; part[j] = v / ch; }
    L.push(part);
    if (onProgress) onProgress(s / len);
    await new Promise((r) => setTimeout(r, 0));
  }
  return { n: i, level, rise };
}
