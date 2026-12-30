'use strict';
/* Time Trails: turns a video into a prepared clip, all of it in this browser (nothing is sent anywhere).
   Each frame gets: its picture (a JPEG), how near everything is (Depth Anything V2 small, Apache 2.0), who is a person (MediaPipe's selfie model), and where
   the camera was (track.js). The two models are fetched the first time and kept by the browser.
   A clip: { name, w, h, gw, gh, n, fps, f (lens, in picture heights... of the geometry picture's pixels), frames: [{ jpg, geo: Uint16Array (half floats: near person, near background, person?), R, T, scale, c: [x, y] }], half: [w, h] }.
   "geo" holds the person's nearness carried on a little past their edge and the background's carried on behind them, so neither is torn where they meet. */
(() => {
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/', DEPTH = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/';
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0', PEOPLE = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

async function fetched(url, say) {        // a big file, kept for the next time
  let box = null; try { box = await caches.open('time-trails'); const hit = await box.match(url); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch (e) {}
  const r = await fetch(url); if (!r.ok) throw new Error('Could not fetch the depth model (' + r.status + ')'); const all = +r.headers.get('content-length') || 0, bits = []; let n = 0;
  for (const s = r.body.getReader(); ;) { const { done, value } = await s.read(); if (done) break; bits.push(value); n += value.length; say(all ? n / all : 0, Math.round(n / 1e6) + ' MB'); }
  const o = new Uint8Array(n); n = 0; for (const b of bits) { o.set(b, n); n += b.length; } if (box) box.put(url, new Response(o)).catch(() => {}); return o;
}
let depthModel = null, people = null;
async function getDepth(say) {
  if (depthModel) return depthModel; let gpu = false, f16 = false; try { const a = navigator.gpu && await navigator.gpu.requestAdapter(); gpu = !!a; f16 = gpu && a.features.has('shader-f16'); } catch (e) {}
  const load = async g => {
    const ort = await import(ORT + (g ? 'ort.webgpu.bundle.min.mjs' : 'ort.wasm.bundle.min.mjs')); ort.env.wasm.wasmPaths = ORT; if (!self.crossOriginIsolated) ort.env.wasm.numThreads = 1;
    const bytes = await fetched(DEPTH + (g ? (f16 ? 'model_fp16.onnx' : 'model.onnx') : 'model_quantized.onnx'), (k, t) => say('Fetching the depth model, once: ' + t, k)); say('Starting the depth model', 1); await breathe();
    const s = await ort.InferenceSession.create(bytes, { executionProviders: g ? ['webgpu'] : ['wasm'] }), run = async x => { const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 518, 518]) }), t = o[s.outputNames[0]]; const d = Float32Array.from(await t.getData()); if (t.dispose) t.dispose(); return d; };
    const test = await run(new Float32Array(3 * 518 * 518)); if (!test.every(Number.isFinite)) throw new Error('no numbers'); run.how = g ? 'graphics card' : 'processor'; return run;
  };
  try { if (!gpu) throw 0; depthModel = await load(true); } catch (e) { if (e) console.warn('depth on the graphics card failed', e); depthModel = await load(false); }
  return depthModel;
}
async function getPeople(say) {
  if (people) return people; say('Fetching the people finder, once', 0); const m = await import(MP + '/vision_bundle.mjs'), set = await m.FilesetResolver.forVisionTasks(MP + '/wasm');
  const make = d => m.ImageSegmenter.createFromOptions(set, { baseOptions: { modelAssetPath: PEOPLE, delegate: d }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false });
  try { people = await make('GPU'); } catch (e) { people = await make('CPU'); } return people;
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; return [c, x]; };
const pick = (a, w, h, x, y) => { x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y)); const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i; return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v; };

// values where weight is, carried on smoothly to where there is none (averages of ever larger patches)
function spread(d, k, w, h) {
  const L = [{ d: Float32Array.from(d, (v, i) => v * k[i]), k: Float32Array.from(k), w, h }];
  while (L[L.length - 1].w > 2 && L[L.length - 1].h > 2) { const p = L[L.length - 1], W = (p.w + 1) >> 1, H = (p.h + 1) >> 1, D = new Float32Array(W * H), K = new Float32Array(W * H); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = (y >> 1) * W + (x >> 1), j = y * p.w + x; D[i] += p.d[j]; K[i] += p.k[j]; } L.push({ d: D, k: K, w: W, h: H }); }
  let up = null; for (let l = L.length - 1; l >= 0; l--) { const p = L[l], o = new Float32Array(p.w * p.h); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x, u = up ? pick(up.o, up.w, up.h, x / 2 - .25, y / 2 - .25) : 0, a = Math.min(1, p.k[i]); o[i] = p.k[i] > 0 ? p.d[i] / p.k[i] * a + u * (1 - a) : u; } up = { o, w: p.w, h: p.h }; }
  return up.o;
}
// the person's own nearness, carried on past their edge. Right at the outline the depth model mixes them with what is behind, so only spots well inside count, and none that lie far behind the rest of them
function solid(inv, m, w, h) {
  const near = Float32Array.from(m, v => (v > .8 ? 1 : 0)), R = Math.max(2, Math.round(h / 160)); let a = near, b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let k = -R; k <= R && v; k++) v = a[y * w + Math.max(0, Math.min(w - 1, x + k))]; b[y * w + x] = v; } a = b; b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let k = -R; k <= R && v; k++) v = a[Math.max(0, Math.min(h - 1, y + k)) * w + x]; b[y * w + x] = v; }
  const l = []; for (let i = 0; i < b.length; i += 7) if (b[i]) l.push(inv[i]); if (l.length < 6) return spread(inv, near, w, h); const mid = Trails.m3.median(l); let k = Float32Array.from(b, (v, i) => (v && inv[i] > mid * .8 && inv[i] < mid * 1.4 ? 1 : 0));
  // thin parts (an arm, a leg) have no inside: they count a little, where they fit
  k = k.map((v, i) => v || (near[i] && inv[i] > mid * .86 && inv[i] < mid * 1.4 ? .02 : 0)); return spread(inv, k, w, h).map(v => Math.max(mid * .72, Math.min(mid * 1.5, v)));
}
Trails.solid = solid; Trails.toHalf = v => toHalf(v);
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const toHalf = v => { f32[0] = v; const x = u32[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((x >> 13) & 1023); };

async function person(seg, src, w, h, gw, gh, box) {        // how surely each spot is a person: looked at whole, then once more close up round what was found
  const look = async (x, y, ww, hh) => { const [c, g] = canvas(512, 512); g.drawImage(src, x * w, y * h, ww * w, hh * h, 0, 0, 512, 512); const r = seg.segment(c), m = r.confidenceMasks[0], a = Float32Array.from(m.getAsFloat32Array(), v => Math.max(0, Math.min(1, (.85 - v) / .8))), o = { a, w: m.width, h: m.height }; r.close(); return o; };
  const bounds = (m, gx = 0, gy = 0, gW = 1, gH = 1) => { let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] > .5) { x0 = Math.min(x0, x / m.w); x1 = Math.max(x1, x / m.w); y0 = Math.min(y0, y / m.h); y1 = Math.max(y1, y / m.h); } return x1 > x0 ? [gx + x0 * gW, gy + y0 * gH, gx + x1 * gW, gy + y1 * gH] : null; };
  const all = await look(0, 0, 1, 1); box = bounds(all) || box; const o = new Float32Array(gw * gh); let near = null, B = null;
  if (box) { const s = Math.max((box[2] - box[0]) * w, (box[3] - box[1]) * h) * .62, cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2; B = [cx - s / w, cy - s / h, 2 * s / w, 2 * s / h]; near = await look(...B); }
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const u = (x + .5) / gw, v = (y + .5) / gh; let a = pick(all.a, all.w, all.h, u * all.w - .5, v * all.h - .5); if (near) { const p = (u - B[0]) / B[2], q = (v - B[1]) / B[3]; if (p > 0 && p < 1 && q > 0 && q < 1) { const e = Math.min(1, Math.min(p, 1 - p, q, 1 - q) * 12), b = pick(near.a, near.w, near.h, p * near.w - .5, q * near.h - .5); a = a * (1 - e) + Math.max(b, a * .35) * e; } } o[y * gw + x] = a; }
  return { m: o, box };
}
// no person in it: whatever stands clearly nearer than the rest (the split that divides the distances best)
function nearest(inv) { const H = new Float64Array(64); let top = 1e-6; for (const v of inv) if (v > top) top = v; for (const v of inv) H[Math.min(63, v / top * 64 | 0)]++; let N = 0, S = 0; H.forEach((v, i) => { N += v; S += v * i; }); let n = 0, s = 0, best = 0, cut = 40; for (let i = 0; i < 63; i++) { n += H[i]; s += H[i] * i; if (!n || n === N) continue; const d = s / n - (S - s) / (N - n), g = n * (N - n) * d * d; if (g > best) { best = g; cut = i; } } const c = (cut + 1) / 64 * top; return inv.map(v => Math.max(0, Math.min(1, (v - c) / (top * .06) + .5))); }

/* read(file, { from, secs, most, side }, say, stopped) */
Trails.read = async (file, o, say, stopped) => {
  const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = URL.createObjectURL(file);
  try {
    say('Opening the video', 0); await new Promise((ok, no) => { el.onloadeddata = ok; el.onerror = () => no(new Error('This browser can\'t play that video. An .mp4 or .mov from a phone works.')); });
    // how many pictures a second it has
    let rate = 30; if (el.requestVideoFrameCallback) { const at = []; await new Promise(r => { const t = setTimeout(r, 1500), f = (n, m) => { at.push(m.mediaTime); if (at.length < 14) el.requestVideoFrameCallback(f); else { clearTimeout(t); r(); } }; el.requestVideoFrameCallback(f); el.play().catch(r); }); el.pause(); const g = at.slice(1).map((v, i) => v - at[i]).filter(v => v > .005); if (g.length > 3) rate = Math.max(10, Math.min(120, 1 / Trails.m3.median(g))); }
    rate = [24, 25, 30, 48, 50, 60, 120].reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a), 15); const every = Math.max(1, Math.round(rate / 30)); let fps = rate / every;
    const from = Math.min(o.from || 0, Math.max(0, el.duration - .5)), secs = Math.min(o.secs || 99, el.duration - from); let n = Math.floor(secs * fps); if (n > o.most) { fps = Math.max(12, o.most / secs); n = Math.min(o.most, Math.floor(secs * fps)); } if (n < 4) throw new Error('That clip is too short.');
    const vw = el.videoWidth, vh = el.videoHeight, s = Math.min(1, o.side / Math.max(vw, vh)), w = Math.round(vw * s / 4) * 4, h = Math.round(vh * s / 4) * 4, gw = w >> 1, gh = h >> 1, f = Math.max(gw, gh) / 2 / Math.tan(33 * Math.PI / 180);
    const depth = await getDepth(say), seg = await getPeople(say); if (stopped()) return null;
    const [pic, px] = canvas(w, h), [sq, sx] = canvas(518, 518), [lo, lx] = canvas(gw, gh), track = Trails.createTracker(gw, gh, f), raw = []; let box = null, found = 0, unit = 0; const began = performance.now();
    for (let i = 0; i < n; i++) {
      const t = from + (i + .5) / fps; await new Promise((r, no) => { const T = setTimeout(() => no(new Error('The video stopped answering.')), 8000); el.onseeked = () => { clearTimeout(T); r(); }; el.currentTime = t; });
      px.drawImage(el, 0, 0, w, h); sx.drawImage(pic, 0, 0, 518, 518); lx.drawImage(pic, 0, 0, gw, gh);
      const d = sx.getImageData(0, 0, 518, 518).data, x = new Float32Array(3 * 518 * 518), N = 518 * 518; for (let k = 0; k < N; k++) { x[k] = (d[k * 4] / 255 - .485) / .229; x[N + k] = (d[k * 4 + 1] / 255 - .456) / .224; x[2 * N + k] = (d[k * 4 + 2] / 255 - .406) / .225; }
      const D = await depth(x), inv = new Float32Array(gw * gh), grey = new Float32Array(gw * gh), g = lx.getImageData(0, 0, gw, gh).data;
      for (let y = 0; y < gh; y++) for (let q = 0; q < gw; q++) { const k = y * gw + q; inv[k] = Math.max(0, pick(D, 518, 518, (q + .5) / gw * 518 - .5, (y + .5) / gh * 518 - .5)); grey[k] = (g[k * 4] * .3 + g[k * 4 + 1] * .59 + g[k * 4 + 2] * .11) / 255; }
      const p = await person(seg, pic, w, h, gw, gh, box); box = p.box; let sum = 0; for (const v of p.m) sum += v; if (sum > gw * gh * .004) found++;
      raw.push({ jpg: await new Promise(r => pic.toBlob(r, 'image/jpeg', .93)), inv, grey, mask: p.m });
      const left = (performance.now() - began) / (i + 1) * (n - i - 1) / 1000; say(`Reading frame ${i + 1} of ${n}` + (i > 3 ? `, ${left > 90 ? Math.round(left / 60) + ' min' : Math.max(1, Math.round(left)) + ' s'} left` : ''), (i + 1) / n, pic); if (stopped()) return null; await breathe();
    }
    const byDepth = found < n * .3; const frames = [];
    for (let i = 0; i < n; i++) {
      const r = raw[i]; if (byDepth) r.mask = nearest(r.inv); if (!unit) { let a = 0, b = 0; r.inv.forEach((v, k) => { a += v * r.mask[k]; b += r.mask[k]; }); unit = b > 20 ? a / b : 1; }
      for (let k = 0; k < r.inv.length; k++) r.inv[k] /= unit * 3;          // the first frame's person is 3 away: the measure for everything
      const P = track(r), one = solid(r.inv, r.mask, gw, gh), two = spread(r.inv, r.mask.map(v => (v < .06 ? 1 : 0)), gw, gh);
      const geo = new Uint16Array(gw * gh * 4); let a = 0, cx = 0, cy = 0, z = 0; for (let k = 0; k < gw * gh; k++) { const m = r.mask[k]; geo[k * 4] = toHalf(one[k]); geo[k * 4 + 1] = toHalf(two[k]); geo[k * 4 + 2] = toHalf(m); if (m > .5) { a++; cx += k % gw; cy += k / gw | 0; z += one[k]; } }
      frames.push({ jpg: r.jpg, geo, ...P, c: a > 30 ? [cx / a + .5, cy / a + .5, a / z] : null, mask: r.mask }); if (i % 4 === 0) { say(`Following the camera, frame ${i + 1} of ${n}`, i / n); await breathe(); if (stopped()) return null; }
    }
    // how far the person reaches from their middle, over the whole clip
    let hx = 8, hy = 8; const last = { c: null }; for (const F of frames) { if (!F.c) F.c = last.c; last.c = F.c; } for (const F of [...frames].reverse()) { if (!F.c) F.c = last.c || [gw / 2, gh / 2, 3]; last.c = F.c; }
    for (const F of frames) { for (let k = 0; k < gw * gh; k++) if (F.mask[k] > .4) { hx = Math.max(hx, Math.abs(k % gw + .5 - F.c[0])); hy = Math.max(hy, Math.abs((k / gw | 0) + .5 - F.c[1])); } delete F.mask; }
    return { name: file.name, w, h, gw, gh, n, fps, f, half: [(hx + 3) / gw, (hy + 3) / gh], frames, how: depth.how, byDepth };
  } finally { URL.revokeObjectURL(el.src); el.removeAttribute('src'); el.load(); }
};

// ---------------------------------------------------------------- kept in this browser
const db = () => new Promise((ok, no) => { const r = indexedDB.open('time-trails', 1); r.onupgradeneeded = () => r.result.createObjectStore('clip'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const ask = async (mode, fn) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('clip', mode), r = fn(t.objectStore('clip')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
Trails.keep = async c => ask('readwrite', s => s.put({ ...c, frames: await0(c) }, 'now'));
const await0 = c => c.frames.map(F => ({ ...F, jpg: F.bytes || F.jpg }));
Trails.kept = async () => { const c = await ask('readonly', s => s.get('now')); if (c) for (const F of c.frames) if (!(F.jpg instanceof Blob)) { F.bytes = F.jpg; F.jpg = new Blob([F.bytes], { type: 'image/jpeg' }); } return c; };
Trails.forget = () => ask('readwrite', s => s.delete('now'));
Trails.breathe = breathe;
})();
