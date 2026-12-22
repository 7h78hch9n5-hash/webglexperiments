/* Sound: a file that plays with the clock, or live input (a microphone, or Ableton through a loopback device such as
   BlackHole). Either way it is heard by core/dsp.js in 10 ms slices and gives
     levels  { bass, mid, high, all } 0..1, for modulation
     hits    events { type: 'hit', band: 'kick' | 'snare' | 'hat' | 'loud', strength } as the clock passes them.
   A file is heard all at once when it loads, so its hits fall on exactly the same frames every time (a render gets them too).
   The file itself is kept in this browser (IndexedDB), under the composition's id. */
import { listenAll, SLICE } from './dsp.js';

const HIT = ['kick', 'snare', 'hat', 'loud'];
const GAP = [0.11, 0.09, 0.06, 0.25];          // the shortest time between two hits of a band, seconds

/* ---------------------------------------------------------------- keeping files in this browser -- */
const DB = 'studio-media';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function keep(key, blob) {
  const db = await idb();
  await new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(blob, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
export async function fetchKept(key) {
  const db = await idb();
  return new Promise((res, rej) => { const t = db.transaction('files').objectStore('files').get(key); t.onsuccess = () => res(t.result || null); t.onerror = () => rej(t.error); });
}
export async function drop(key) {
  const db = await idb();
  await new Promise((res) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').delete(key); t.oncomplete = res; t.onerror = res; });
}

/* ---------------------------------------------------------------- the sound -- */
export function createSound() {
  let ctx = null, gain = null;
  const S = {
    mode: 'off',              // 'off' | 'file' | 'input'
    name: '', duration: 0, status: '', busy: false,
    buffer: null, heard: null,
    levels: { bass: 0, mid: 0, high: 0, all: 0 },
    flash: [0, 0, 0, 0],      // how recently each hit band fired (1 = now), for the meter
    sens: { kick: 0.5, snare: 0.5, hat: 0.5, loud: 0.5 },
    vol: 1, mute: false,
    devices: [], deviceId: '',
    onchange: null,
  };
  const say = (s) => { S.status = s; if (S.onchange) S.onchange(); };

  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      gain = ctx.createGain(); gain.connect(ctx.destination);
      // a browser may hold sound back until the next click or key
      const wake = () => { if (ctx.state === 'suspended') ctx.resume(); };
      addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  /* ---- a file */
  let src = null, srcAt = 0, srcOff = 0;      // what is playing: started at ctx time srcAt from srcOff seconds into the file
  function stopSrc() { if (src) { try { src.stop(); } catch (e) {} src.disconnect(); src = null; } }
  function startSrc(t) {
    stopSrc();
    if (!S.buffer || t >= S.buffer.duration) return;
    const c = audio();
    src = c.createBufferSource(); src.buffer = S.buffer; src.connect(gain);
    srcAt = c.currentTime + 0.02; srcOff = Math.max(0, t); src.start(srcAt, srcOff);
  }
  S.position = () => (src && ctx && ctx.state === 'running' ? srcOff + Math.max(0, ctx.currentTime - srcAt) : null);

  async function useBuffer(buf, name) {
    S.buffer = buf; S.name = name; S.duration = buf.duration; S.heard = null;
    say('Listening to the file…'); S.busy = true;
    try { S.heard = await listenAll(buf, (p) => say('Listening to the file… ' + Math.round(p * 100) + '%')); }
    finally { S.busy = false; }
    say('');
  }
  S.loadFile = async (file, key) => {
    stopInput(); stopSrc();
    S.mode = 'file'; say('Opening ' + file.name + '…');
    try {
      const buf = await audio().decodeAudioData(await file.arrayBuffer());
      if (key) keep(key, file).catch(() => {});
      await useBuffer(buf, file.name);
    } catch (e) { S.mode = 'off'; S.buffer = null; say('That file could not be opened as sound.'); throw e; }
  };
  S.restore = async (key, name) => {
    const blob = await fetchKept(key).catch(() => null);
    if (!blob) { say(name ? 'The file “' + name + '” is not kept in this browser. Load it again.' : ''); return false; }
    stopInput(); stopSrc(); S.mode = 'file';
    try { await useBuffer(await audio().decodeAudioData(await blob.arrayBuffer()), blob.name || name || 'Sound'); return true; }
    catch (e) { S.mode = 'off'; say('The kept file could not be opened.'); return false; }
  };
  S.removeFile = (key) => { stopSrc(); S.buffer = null; S.heard = null; S.name = ''; S.duration = 0; if (S.mode === 'file') S.mode = 'off'; if (key) drop(key); say(''); };

  /* ---- live input */
  let stream = null, node = null, inQ = [];
  S.listDevices = async () => {
    try { S.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput').map((d, i) => ({ id: d.deviceId, name: d.label || 'Input ' + (i + 1) })); }
    catch (e) { S.devices = []; }
    return S.devices;
  };
  S.startInput = async (deviceId) => {
    stopSrc(); stopInput();
    S.mode = 'input'; say('Asking to listen…');
    try {
      const c = audio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!S._worklet) { await c.audioWorklet.addModule(new URL('./sound-worklet.js', import.meta.url)); S._worklet = true; }
      const s = c.createMediaStreamSource(stream);
      node = new AudioWorkletNode(c, 'studio-listen', { numberOfOutputs: 0 });
      node.port.onmessage = (e) => inQ.push(e.data);
      s.connect(node);
      S.ears = c.createAnalyser(); S.ears.fftSize = 4096; S.ears.smoothingTimeConstant = 0; S.ears.minDecibels = -88; S.ears.maxDecibels = -14;
      S.ears.bytes = new Uint8Array(S.ears.frequencyBinCount); s.connect(S.ears);
      S.deviceId = deviceId || '';
      const tr = stream.getAudioTracks()[0];
      await S.listDevices();
      say('Listening to ' + (tr && tr.label ? tr.label : 'the input'));
    } catch (e) { stopInput(); S.mode = 'off'; say('Listening was not allowed or no input was found.'); }
  };
  function stopInput() {
    if (node) { node.port.onmessage = null; node.disconnect(); node = null; }
    S.ears = null;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    inQ = [];
  }
  S.stopInput = () => { stopInput(); if (S.mode === 'input') S.mode = 'off'; say(''); };

  /* ---- each frame: play along with the clock, measure, and send the hits that were passed */
  const last = [-1, -1, -1, -1], hold = new Float32Array(4);
  let lastSlice = -1;
  const thr = (b) => 3 + (1 - (S.sens[HIT[b]] ?? 0.5)) * 9;      // dB of sudden rise a hit needs: 3 (keen) … 12 (only the clearest)
  function slice(l, r, rp, tt, emit) {
    for (let b = 0; b < 4; b++) {
      hold[b] = Math.max(hold[b], l[b]);
      if (r[b] > thr(b) && rp[b] <= thr(b) && l[b] > 0.2 && tt - last[b] > GAP[b]) {
        last[b] = tt; S.flash[b] = 1;
        emit({ type: 'hit', band: HIT[b], strength: Math.min(1, l[b] * 1.15) });
      }
    }
  }
  /* every hit of a band in the whole file, [seconds, strength], by the same rule as above: for a layer that has to know what came
     before a moment it is dropped into (Spectrogram's kicks) */
  const lists = {};
  S.allHits = (band) => {
    const b = HIT.indexOf(band), H = S.mode === 'file' ? S.heard : null; if (!H || b < 0) return null;
    const need = thr(b); if (lists[band] && lists[band].H === H && lists[band].need === need) return lists[band];
    const out = []; let was = -1;
    for (let i = 0; i < H.n; i++) {
      const l = H.level[i * 4 + b], r = H.rise[i * 4 + b], rp = i ? H.rise[i * 4 - 4 + b] : 0, tt = i * SLICE;
      if (r > need && rp <= need && l > 0.2 && tt - was > GAP[b]) { was = tt; out.push([tt, Math.min(1, l * 1.15)]); }
    }
    out.H = H; out.need = need;
    return (lists[band] = out);
  };
  /* how loud a band is at a moment of the file, falling as the live level does (null without a file) */
  S.levelAt = (b, t) => {
    const H = S.mode === 'file' ? S.heard : null; if (!H) return null;
    const i = Math.min(H.n - 1, Math.floor(t / SLICE)); let v = 0;
    for (let k = 0; k < 60 && i - k >= 0; k++) v = Math.max(v, H.level[(i - k) * 4 + b] * Math.exp(-k * SLICE / 0.16));
    return v;
  };
  const prevR = new Float32Array(4);
  S.update = (clock, emit) => {
    if (gain) gain.gain.value = S.mute ? 0 : S.vol;
    const dt = Math.max(clock.dt, 1 / 120);
    for (let b = 0; b < 4; b++) S.flash[b] = Math.max(0, S.flash[b] - dt * 3);
    hold.fill(0);
    let fresh = false;
    if (S.mode === 'file' && S.buffer) {
      if (clock.rendering) stopSrc();
      else if (!clock.playing) stopSrc();
      else if (!src || clock.jumped) { if (clock.t < S.duration) startSrc(clock.t); }
      const H = S.heard;
      if (H) {
        const i1 = Math.min(H.n - 1, Math.floor(clock.t / SLICE));
        if (clock.jumped || i1 < lastSlice) { lastSlice = Math.floor((clock.t - clock.dt) / SLICE) - 1; last.fill(-1); }
        const i0 = Math.max(lastSlice + 1, i1 - 50);
        for (let i = Math.max(0, i0); i <= i1; i++) {
          const l = H.level.subarray(i * 4, i * 4 + 4), r = H.rise.subarray(i * 4, i * 4 + 4), rp = i > 0 ? H.rise.subarray(i * 4 - 4, i * 4) : prevR;
          if (clock.playing) slice(l, r, rp, i * SLICE, emit); else for (let b = 0; b < 4; b++) hold[b] = Math.max(hold[b], l[b]);
          fresh = true;
        }
        lastSlice = Math.max(lastSlice, i1);
      }
    } else if (S.mode === 'input') {
      const now = performance.now() / 1000;
      for (const m of inQ) { slice(m.l, m.r, prevR, now, emit); for (let b = 0; b < 4; b++) prevR[b] = m.r[b]; fresh = true; }
      inQ = [];
    }
    // levels: up at once, down over about a sixth of a second
    const keys = ['bass', 'mid', 'high', 'all'], fall = Math.exp(-dt / 0.16);
    for (let b = 0; b < 4; b++) { const k = keys[b]; S.levels[k] = fresh ? Math.max(hold[b], S.levels[k] * fall) : S.levels[k] * fall; }
  };
  S.stopAll = () => { stopSrc(); stopInput(); };
  return S;
}
