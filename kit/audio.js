/* Sound: an audio file the experiment listens to. A layer of the gallery's kit, on every experiment except Spectrogram
   (which has its own Sound tab). Drop a file anywhere on the page, or Load file in the Sound tab; it plays out loud and
   loops, and the page remembers it (IndexedDB) until it is removed.
   What it gives the panel:
     - four moments for Triggers and for an LFO's kick: Bass hit, Snare hit, Hi-hat, Loud moment (events snd-kick,
       snd-snare, snd-hat, snd-loud)
     - window.Confluence.sound.level(band), band 'bass' | 'mid' | 'high' | 'level', each 0..1, which an LFO set to
       Follows: Sound reads (kit/src/bundle.js, LFO_BANDS)
   Keys are prefixed snd_. The tab's id is 'audio', so it sits under the rail's Audio icon.
   Renders: a take records the levels and the hits as they were heard (C.render.note) and a render plays them back;
   the take also notes where in the file it was (render.js, C.render.sound), so the MP4 carries that stretch of the file.
   The tab: the file with a scrub bar (its waveform; click or drag to jump), a frequency view with the three hit bands
   on it (drag a band's edges for its frequencies, its line for its threshold; or the From / To / Threshold knobs), and
   the four levels LFOs follow. A hit: the band's level (its top 24 dB, auto-levelled) rises across its threshold.
   Browsers only start sound after a click or a key (Safari doesn't count a drop): when one is blocked the tab says so and
   the next click or key anywhere starts it. */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__audio) return;
  C.__audio = true;
  if (C.clean) return;
  const W = window, D = document;
  const RENDERING = /[?&]render=/.test(location.search);
  /* [project] the project page (CFX_HOST) holds one song for the whole project: it follows the timeline, and its hits and
     levels reach every scene. An experiment inside a project (?project) has no Sound of its own: it hears the project's. */
  const HOST = !!W.CFX_HOST, INPROJ = !HOST && /[?&]project\b/.test(location.search);
  const hostSound = () => { try { return W.parent !== W && W.parent.Confluence && W.parent.Confluence.sound; } catch (e) { return null; } };

  const pct = (v) => Math.round(v * 100) + '%';
  const times = (v) => v.toFixed(2) + '×';
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra || {});
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });

  const EVENTS = [['snd-kick', 'Bass hit'], ['snd-snare', 'Snare hit'], ['snd-hat', 'Hi-hat'], ['snd-loud', 'Loud moment']];
  const BANDS = {                                       // Hz: what each level listens to
    bass: [25, 250], mid: [250, 2000], high: [2000, 16000], level: [25, 16000],
  };
  /* the hit bands: knobs hold a position 0..1 along a log scale of 20 Hz .. 16 kHz */
  const F0 = 20, FR = 800, hz = (v) => F0 * Math.pow(FR, Math.max(0, Math.min(1, v))), pos = (f) => Math.log(Math.max(F0, f) / F0) / Math.log(FR);
  const fmtHz = (v) => { const f = hz(v); return f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 1) + ' kHz' : Math.round(f) + ' Hz'; };
  const HB = [                                           // id, name, key prefix, default from / to (Hz), threshold
    ['kick', 'Bass hit', 'snd_k', 30, 120, 0.9],
    ['snare', 'Snare hit', 'snd_s', 1500, 4500, 0.85],
    ['hat', 'Hi-hat', 'snd_h', 7000, 15000, 0.9],
  ];
  const band = (h) => { const b = HB.find((x) => x[0] === h); let lo = hz(+P[b[2] + '_lo']), hi = hz(+P[b[2] + '_hi']); if (hi < lo) [lo, hi] = [hi, lo]; return { lo, hi, thr: +P[b[2] + '_thr'] }; };
  const GAP = { kick: 0, snare: 0.14, hat: 0.08, loud: 2.0 };   // seconds a hit waits before it can fire again (Bass hit: none, it only has to fall back under its threshold first)

  /* ------------------------------------------------ the sound */
  const S = {
    name: '', url: '', el: null, ctx: null, src: null, gain: null, an: null, buf: null,
    want: false,                                         // the person pressed Play (pause of the page stops it for a while)
    lv: { bass: 0, mid: 0, high: 0, level: 0 }, hit: { kick: 0, snare: 0, hat: 0, loud: 0 },
    peak: {}, top: {}, pend: {}, prev: {}, arm: {}, hv: { kick: 0, snare: 0, hat: 0 }, str: {}, solo: '', dragSolo: '', slow: 0, last: {}, count: {}, ui: null, replay: false, blocked: false, wave: null,
  };
  const playing = () => !!S.off || !!(S.el && !S.el.paused && !S.el.ended);   // S.off: an offline pass (analyse) is listening
  let panel = null, P = null, isPaused = () => false;
  let VID = false;                                       // a page that passes video: true: the file may be a video, played by a <video> the page draws (C.sound.el())

  function ensureCtx() {
    if (S.ctx) return S.ctx;
    const AC = W.AudioContext || W.webkitAudioContext; if (!AC) return null;
    S.ctx = new AC();
    S.gain = S.ctx.createGain();
    S.an = S.ctx.createAnalyser(); S.an.fftSize = 2048; S.an.smoothingTimeConstant = 0.35;
    S.an.minDecibels = -100; S.an.maxDecibels = -10;
    S.buf = new Float32Array(S.an.frequencyBinCount);
    S.gain.connect(S.ctx.destination);
    /* hits listen to three filtered copies of the sound, read as the audio itself (not a frame's snapshot), in 10 ms
       slices since the last look: so a slow frame rate misses nothing */
    S.hb = {};
    HB.forEach(([h]) => {                                // a band: high-pass at its From, low-pass at its To
      const flt = S.ctx.createBiquadFilter(), lp = S.ctx.createBiquadFilter();
      flt.type = 'highpass'; lp.type = 'lowpass'; flt.Q.value = lp.Q.value = 0.7;
      const an = S.ctx.createAnalyser(); an.fftSize = 8192; flt.connect(lp); lp.connect(an);
      const out = S.ctx.createGain(); out.gain.value = 0; lp.connect(out); out.connect(S.ctx.destination);   // Hear: the band alone, as the hit hears it
      S.hb[h] = { flt, lp, an, out, buf: new Float32Array(an.fftSize), lo: 0, hi: 0 };
    });
    return S.ctx;
  }
  function attach(file) {
    if (!file) return;
    if (S.url) { try { URL.revokeObjectURL(S.url); } catch (e) {} }
    S.name = file.name || 'Audio file';
    S.url = URL.createObjectURL(file);
    if (!S.el) {
      S.el = VID ? Object.assign(D.createElement('video'), { playsInline: true, preload: 'auto' }) : new Audio(); S.el.loop = !HOST; S.el.crossOrigin = 'anonymous';
      S.el.addEventListener('play', ui); S.el.addEventListener('pause', ui); S.el.addEventListener('ended', ui);
      S.el.addEventListener('playing', () => storeOn(true));
    }
    S.el.src = S.url;
    S.wave = null; wave(file);
    ui();
  }
  /* the scrub bar's waveform: the loudest point in each of 400 slices of the file */
  function wave(file) {
    const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!OC || !file.arrayBuffer) return;
    if (VID && file.size > 4e8) return;                  // a long video: no waveform (decoding all its sound at once would take too much memory)
    const name = S.name;
    file.arrayBuffer().then((ab) => new Promise((ok, no) => { const r = new OC(1, 1, 44100).decodeAudioData(ab, ok, no); if (r && r.then) r.then(ok, no); })).then((buf) => {
      if (S.name !== name) return;
      const n = HOST ? 4000 : 400, out = new Float32Array(n), chs = [];
      for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
      const per = Math.max(1, Math.floor(buf.length / n));
      for (let i = 0; i < n; i++) {
        let m = 0; const a = i * per, b = Math.min(buf.length, a + per);
        for (const d of chs) for (let j = a; j < b; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
        out[i] = m;
      }
      let top = 0; out.forEach((v) => { if (v > top) top = v; });
      S.wave = out.map((v) => (top ? Math.sqrt(v / top) : 0)); ui();
    }).catch(() => {});
  }
  /* Hear: the whole sound, or one hit band alone (picked below the frequency view, or while dragging a band) */
  const soloNow = () => S.dragSolo || S.solo || '';
  function hear() {
    if (!S.ctx || !S.gain || S.ctx.state === "closed") return;
    const so = soloNow(), vol = +P.snd_vol, t = S.ctx.currentTime;
    const to = (g, v) => { if (Math.abs(g.value - v) > 1e-4) g.setTargetAtTime(v, t, 0.012); };
    to(S.gain.gain, so || S.muted ? 0 : vol);
    for (const h in S.hb) to(S.hb[h].out.gain, h === so && !S.muted ? vol * 1.6 : 0);   // a band alone is quieter than the whole: a little louder
  }
  function connect() {
    if (!ensureCtx()) return false;
    if (!S.src) { S.src = S.ctx.createMediaElementSource(S.el); S.src.connect(S.an); S.an.connect(S.gain); Object.values(S.hb).forEach((b) => S.src.connect(b.flt)); S.at = -1; }
    return true;
  }
  function play() {
    if (RENDERING) return;
    if (!S.el) { pick(); return; }
    S.want = true;
    if (!connect()) return;
    S.ctx.resume().catch(() => {});
    S.el.play().then(() => { S.blocked = false; ui(); }, (e) => { if (e && e.name === 'AbortError') return; S.blocked = true; ui(); });   // blocked: the next click or key starts it (a pause before it started is not a block)
  }
  /* any click or key on the page counts as permission to play: start a blocked sound then */
  ['pointerdown', 'keydown'].forEach((ev) => W.addEventListener(ev, () => {
    if (S.ctx && S.ctx.state === 'suspended') S.ctx.resume().catch(() => {});
    if (S.blocked && S.want && S.el && !playing() && !isPaused()) play();
  }, true));
  function stop() { if (S.want) storeOn(false); S.want = false; S.blocked = false; if (S.el) S.el.pause(); ui(); }
  function seek(f) {
    if (!(S.el && isFinite(S.el.duration))) return;
    const t = Math.max(0, Math.min(1, f)) * S.el.duration;
    if (HOST && C.sound && typeof C.sound.onseek === 'function') { try { C.sound.onseek(t); } catch (e) {} }   // [project] the song follows the timeline: move that
    S.el.currentTime = t; S.at = -1; ui();
  }
  function toggle() { if (playing()) stop(); else play(); }
  function pick() {
    if (S.pick) S.pick.remove();
    const i = S.pick = D.createElement('input'); i.type = 'file'; i.accept = (VID ? 'video/*,.mp4,.mov,.m4v,.mkv,' : '') + 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.aif,.aiff,.webm';
    i.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0';
    D.body.appendChild(i);                               // kept in the page until a file comes (a lone input can be lost before it reports one)
    let done = false;
    const got = () => { if (done) return; const f = i.files && i.files[0]; if (!f) return; done = true; if (!take(f, true)) S.bad = f.name, ui(); };
    i.addEventListener('change', got); i.addEventListener('input', got);
    i.click();
  }
  function take(f, start) {
    if (!f || !/^audio\//.test(f.type || '') && !/\.(mp3|wav|ogg|m4a|aac|flac|aiff?|webm)$/i.test(f.name || '') && !(VID && (/^video\//.test(f.type || '') || /\.(mp4|mov|m4v|mkv)$/i.test(f.name || '')))) return false;
    S.bad = ''; attach(f); store(f);
    if (start && !HOST) play();                         // [project] the song waits for the project's play
    return true;
  }
  function remove() {
    stop();
    if (S.el) { S.el.removeAttribute('src'); S.el.load(); }
    if (S.url) { try { URL.revokeObjectURL(S.url); } catch (e) {} }
    S.name = ''; S.url = ''; S.el = null; S.src = null;
    if (S.ctx) { try { S.ctx.close(); } catch (e) {} S.ctx = null; }
    Object.keys(S.lv).forEach((b) => { S.lv[b] = 0; });
    unstore(); ui();
  }

  /* the file is kept (one for each page) so it is still there next time */
  const DB = 'cfx-audio', STORE = 'files', KEY = W.CFX_SOUND_KEY || location.pathname.replace(/index\.html$/, '');
  function db() {
    return new Promise((ok, no) => {
      if (!W.indexedDB) return no(new Error('no indexedDB'));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  function store(f, on) { db().then((d) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put({ name: f.name, type: f.type, blob: f, on: !!on }, KEY); }).catch(() => {}); }
  function storeOn(on) { db().then((d) => { const os = d.transaction(STORE, 'readwrite').objectStore(STORE), r = os.get(KEY); r.onsuccess = () => { if (r.result && r.result.on !== on) { r.result.on = on; os.put(r.result, KEY); } }; }).catch(() => {}); }
  function unstore() { db().then((d) => { d.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY); }).catch(() => {}); }
  /* a render: the kept file, decoded, for the video's sound */
  function storedBuffer() {
    return db().then((d) => new Promise((ok) => { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }))
      .then((v) => (v && v.blob ? v.blob.arrayBuffer() : null))
      .then((ab) => { const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!ab || !OC) return null; return new Promise((ok, no) => { const r = new OC(2, 1, 48000).decodeAudioData(ab, ok, no); if (r && r.then) r.then(ok, no); }); })
      .catch(() => null);
  }
  function restore() {
    db().then((d) => {
      const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      r.onsuccess = () => {
        const v = r.result; if (!(v && v.blob && !S.el)) return;
        const f = v.blob; try { Object.defineProperty(f, 'name', { value: v.name }); } catch (e) {}
        attach(f);
        if (v.on) { S.want = true; S.blocked = true; ui(); }   // it was playing: starts on the first click or key
      };
    }).catch(() => {});
  }

  /* ------------------------------------------------ listening */
  function bandDb(lo, hi) {
    const nyq = S.ctx.sampleRate / 2, n = S.buf.length;
    const a = Math.max(1, Math.floor(lo / nyq * n)), b = Math.min(n - 1, Math.ceil(hi / nyq * n));
    let e = 0, c = 0;
    for (let i = a; i <= b; i++) { e += Math.pow(10, S.buf[i] / 10); c++; }
    return c ? 10 * Math.log10(e / c + 1e-12) : -100;
  }
  /* a band's loudness as 0..1. Auto level: against the loudest it has been lately (that ceiling sinks slowly), so quiet
     and loud tracks both use the whole range. Off: a fixed range */
  function norm(id, dbv, dt, range) {
    const auto = P.snd_auto !== 'off';
    let top = -10, floor = -75;
    if (auto) {
      const pk = S.peak[id] == null ? dbv : S.peak[id];
      S.peak[id] = Math.max(dbv, pk - dt * 3);           // sinks 3 dB a second
      top = Math.max(S.peak[id], -70); floor = top - (range || 40);
    }
    S.top[id] = top;
    const x = (dbv - floor) / (top - floor);
    return Math.max(0, Math.min(1, x * +P.snd_gain));
  }
  function listen(dt) {
    if (S.replay) return;                                // a render: the levels come from the take
    if (!playing() || !S.an) { S.pend = {}; decay(dt); Object.keys(S.hv).forEach((h) => { S.hv[h] *= Math.exp(-dt / 0.15); }); return; }
    S.an.getFloatFrequencyData(S.buf);
    ['bass', 'mid', 'high', 'level'].forEach((b) => { S.lv[b] = norm(b, bandDb(BANDS[b][0], BANDS[b][1]), dt); });
    hits();
    const L = S.lv.level;
    S.slow += (L - S.slow) * (1 - Math.exp(-dt / 3));
    if (L > 0.88 && L - S.slow > 0.28 && now() - (S.last.loud || -9) > GAP.loud) fire('loud');
    if (C.render && C.render.recording) C.render.note('snd', [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level].map((x) => Math.round(x * 100) / 100));
  }
  /* hits: in each 10 ms slice since the last look, each band's level (its top 24 dB, against the loudest it has been
     lately). A hit: the level rises across the band's threshold, quickly (not a slow swell); it fires again once the
     level has fallen back under the line */
  function hits() {
    const sr = S.ctx.sampleRate, B = Math.round(sr * 0.01), t = S.ctx.currentTime;
    for (const h in S.hb) {                              // the bands follow their knobs
      const hb = S.hb[h], b = band(h);
      if (Math.abs(hb.lo - b.lo) > 0.5) { hb.lo = b.lo; hb.flt.frequency.value = b.lo <= F0 * 1.05 ? 5 : b.lo; }
      if (Math.abs(hb.hi - b.hi) > 0.5) { hb.hi = b.hi; hb.lp.frequency.value = Math.min(b.hi, sr / 2 - 10); }
    }
    if (S.at < 0 || t - S.at > 0.18 || t < S.at) { S.at = t; return; }   // just started, or came back after a gap
    const nb = Math.floor((t - S.at) * sr / B); if (nb < 1) return;
    S.at += nb * B / sr;
    const hc0 = S.hc || 0; S.hc = hc0 + nb * 0.01;
    for (const h in S.hb) {
      const hb = S.hb[h], thr = band(h).thr; hb.an.getFloatTimeDomainData(hb.buf);
      const N = hb.buf.length, start = N - nb * B;
      let shown = 0;
      for (let k = 0; k < nb; k++) {
        let e = 0; for (let i = start + k * B, end = i + B; i < end; i++) e += hb.buf[i] * hb.buf[i];
        const dbv = 10 * Math.log10(e / B + 1e-12), v = norm('h_' + h, dbv, 0.01, 24);
        const tk = hc0 + (k + 1) * 0.01;
        const pv = S.prev[h] || [v, v, v]; S.prev[h] = [v, pv[0], pv[1]];
        if (v < thr - 0.1) S.arm[h] = true;
        const pd = S.pend[h];
        if (pd) {                                        // a hit found: follow it up to its peak (30 ms at most), then fire, as strong as that peak
          pd.n++;
          if (dbv >= pd.db && pd.n < 3) pd.db = dbv; else { delete S.pend[h]; fire(h, pd.t, strength(h, pd.db)); }
        } else if (S.arm[h] !== false && v >= thr && v - Math.min(pv[0], pv[1], pv[2]) > 0.06 && tk - (S.last[h] || -9) > GAP[h]) { S.arm[h] = false; S.last[h] = tk; S.pend[h] = { t: tk, db: dbv, n: 0 }; }
        if (v > shown) shown = v;
      }
      S.hv[h] = shown;
    }
  }
  /* a hit's strength: how far its peak is under the band's loudest lately. Hit strength 100%: 12 dB under is the weakest
     (10%), 200%: 6 dB; 0: every hit full */
  function strength(h, db) {
    const amt = P.snd_vel == null ? 1 : +P.snd_vel, top = S.top['h_' + h];
    if (!(amt > 0) || top == null) return 1;
    return Math.max(0.1, Math.min(1, 1 - Math.max(0, top - db) * amt / 12));
  }
  function decay(dt) { const k = Math.exp(-dt / 0.15); Object.keys(S.lv).forEach((b) => { S.lv[b] *= k; if (S.lv[b] < 1e-3) S.lv[b] = 0; }); }
  let clock = 0; const now = () => clock;
  function fire(h, t, sg) {
    sg = sg == null ? 1 : Math.round(sg * 100) / 100;
    S.last[h] = t == null ? now() : t; S.hit[h] = Math.max(0.25, sg); S.count[h] = (S.count[h] || 0) + 1; S.str[h] = sg;
    const ev = h === 'kick' ? 'snd-kick' : h === 'snare' ? 'snd-snare' : h === 'hat' ? 'snd-hat' : 'snd-loud';
    if (S.cap) { S.cap.push([ev, sg]); return; }        // analyse(): kept for the render, not fired now
    if (C.render && C.render.recording) C.render.note('snd-hit', sg < 1 ? [ev, sg] : ev);
    try { panel.trigger(ev, sg); } catch (e) {}
  }

  /* [project] 2026-12-09 a render of the project: the song heard offline, frame by frame, by the same listening as live (the same
     filters, levels and hit rules: listen()), so the video's picture reacts as it does while playing. An OfflineAudioContext with a
     copy of the live graph is paused at each frame's time; the listening state is swapped in for that moment and out again.
     Returns [{ lv: [bass, mid, high, level], h: [[event, strength]] }] a frame, or null without a song */
  async function analyse(fps, dur) {
    const buf = await storedBuffer(); if (!buf) return null;
    const OC = W.OfflineAudioContext || W.webkitOfflineAudioContext; if (!OC) return null;
    const sr = buf.sampleRate, n = Math.max(128, Math.min(buf.length, Math.ceil(dur * sr))), oc = new OC(1, n, sr);
    const sink = oc.createGain(); sink.gain.value = 0; sink.connect(oc.destination);
    const an = oc.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.35; an.minDecibels = -100; an.maxDecibels = -10; an.connect(sink);
    const hb = {};
    HB.forEach(([h]) => { const flt = oc.createBiquadFilter(), lp = oc.createBiquadFilter(); flt.type = 'highpass'; lp.type = 'lowpass'; flt.Q.value = lp.Q.value = 0.7;
      const a = oc.createAnalyser(); a.fftSize = 8192; flt.connect(lp); lp.connect(a); a.connect(sink); hb[h] = { flt, lp, an: a, out: sink, buf: new Float32Array(a.fftSize), lo: 0, hi: 0 }; });
    const src = oc.createBufferSource(); src.buffer = buf; src.connect(an); Object.values(hb).forEach((b) => src.connect(b.flt)); src.start(0);
    const KEYS = ['lv', 'peak', 'top', 'pend', 'prev', 'arm', 'last', 'at', 'hc', 'slow', 'hit', 'count', 'str', 'hv', 'ctx', 'an', 'buf', 'hb'];
    const O = { lv: { bass: 0, mid: 0, high: 0, level: 0 }, peak: {}, top: {}, pend: {}, prev: {}, arm: {}, last: {}, at: -1, hc: 0, slow: 0, hit: {}, count: {}, str: {}, hv: { kick: 0, snare: 0, hat: 0 },
      ctx: oc, an, buf: new Float32Array(an.frequencyBinCount), hb };
    let oclock = 0;
    const swap = () => { KEYS.forEach((k) => { const v = S[k]; S[k] = O[k]; O[k] = v; }); const c = clock; clock = oclock; oclock = c; };
    const frames = Math.floor((n / sr) * fps), out = [];
    for (let f = 0; f < frames; f++) {
      const t = (f + 1) / fps;
      if (t * sr >= n - 128) break;
      oc.suspend(t).then(() => {
        const rp = S.replay; swap(); S.off = true; S.replay = false; S.cap = [];
        try { clock += 1 / fps; listen(1 / fps); out[f] = { lv: [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level], h: S.cap }; }
        finally { S.cap = null; S.off = false; S.replay = rp; swap(); }
        oc.resume();
      });
    }
    await oc.startRendering();
    for (let f = 0; f < Math.ceil(dur * fps); f++) if (!out[f]) out[f] = { lv: [0, 0, 0, 0], h: [] };
    return { frames: out, buffer: buf };
  }

  /* ------------------------------------------------ the panel */
  const mmss = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), x = Math.floor(t % 60); return m + ':' + String(x).padStart(2, '0'); };
  const themed = (el) => {
    const cs = getComputedStyle(el), v = (n, d) => (cs.getPropertyValue(n) || '').trim() || d;
    return { tint: v('--qs-tint', v('--th-fill', '#cfd6e0')), track: v('--th-track', '#3a3c40'), ink: v('--th-ink', '#fff'), dim: v('--ctl-dim', '#8a8d93'), font: v('--ctl-font', 'sans-serif') };
  };
  const fit = (cv) => {
    const r = Math.min(W.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!w) return null;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    return { g, w, h };
  };
  function fileRow(d) {
    d.className = 'snd-file';
    // the file's name; once there is one, a bin on hover removes it (Load file and Remove are then gone: drop another file to replace it)
    d.innerHTML = '<div class="ctl-note snd-nrow" style="display:flex;align-items:flex-start;gap:6px"><span class="snd-name" style="flex:1;min-width:0"></span>' +
      '<button type="button" class="snd-x" title="Remove the file" aria-label="Remove the file"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button></div>' +
      '<div class="snd-scrub" style="position:relative;margin:2px 0 4px;touch-action:none;cursor:pointer">' +
      '<canvas style="display:block;width:100%;height:34px"></canvas>' +
      '<div class="snd-time" style="display:flex;justify-content:space-between;font-size:10.5px;opacity:.6;font-variant-numeric:tabular-nums;margin-top:3px"><span></span><span></span></div></div>' +
      '<div class="ctl-btns"><button class="snd-load">Load file</button><button class="snd-play">Play</button><button class="snd-del">Remove</button></div>';
    const name = d.querySelector('.snd-name'), pb = d.querySelector('.snd-play'), del = d.querySelector('.snd-del'), bx = d.querySelector('.snd-x'), lb = d.querySelector('.snd-load'), btns = lb.parentNode;
    bx.addEventListener('click', remove);
    const scrub = d.querySelector('.snd-scrub'), cv = scrub.querySelector('canvas'), tm = scrub.querySelectorAll('.snd-time span');
    d.querySelector('.snd-load').addEventListener('click', pick);
    pb.addEventListener('click', toggle);
    del.addEventListener('click', remove);
    scrub.setAttribute('role', 'slider'); scrub.setAttribute('aria-label', 'Position in the file'); scrub.tabIndex = 0;
    let drag = false;
    const at = (e) => { const r = cv.getBoundingClientRect(); seek((e.clientX - r.left) / Math.max(1, r.width)); };
    scrub.addEventListener('pointerdown', (e) => { if (!S.el) return; drag = true; scrub.setPointerCapture(e.pointerId); at(e); });
    scrub.addEventListener('pointermove', (e) => { if (drag) at(e); });
    scrub.addEventListener('pointerup', () => { drag = false; });
    scrub.addEventListener('keydown', (e) => {
      if (!S.el || !isFinite(S.el.duration)) return;
      const st = e.shiftKey ? 10 : 2;
      if (e.key === 'ArrowRight') { e.preventDefault(); seek((S.el.currentTime + st) / S.el.duration); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); seek((S.el.currentTime - st) / S.el.duration); }
    });
    S.drawScrub = () => {
      scrub.hidden = !S.name || RENDERING;
      if (scrub.hidden || !cv.offsetParent) return;
      const f = fit(cv); if (!f) return;
      const { g, w, h } = f, th = themed(cv), dur = S.el && isFinite(S.el.duration) ? S.el.duration : 0, cur = S.el ? S.el.currentTime : 0;
      const px = dur ? cur / dur * w : 0, n = Math.max(20, Math.floor(w / 3));
      for (let i = 0; i < n; i++) {                       // a column of the waveform every 3 px: lit up to the playhead
        const x = i * 3, a = S.wave ? S.wave[Math.min(S.wave.length - 1, Math.floor(i / n * S.wave.length))] : 0.15;
        const bh = Math.max(2, a * (h - 4));
        g.fillStyle = x < px ? th.tint : th.track; g.fillRect(x, (h - bh) / 2, 2, bh);
      }
      g.fillStyle = th.ink; g.fillRect(Math.min(w - 2, px), 0, 2, h);
      tm[0].textContent = mmss(cur); tm[1].textContent = mmss(dur);
      scrub.setAttribute('aria-valuetext', mmss(cur) + ' of ' + mmss(dur));
    };
    S.ui = () => {
      name.textContent = RENDERING ? 'Rendering: the levels and hits come from the take.'
        : !S.name && S.bad ? S.bad + ' isn\u2019t a sound file this browser can play. Try an mp3, wav or m4a.'
        : !S.name ? (HOST ? 'No song yet. Drop one anywhere on the page, or Load file. It plays with the project, from its start.' : 'No file yet. Drop one anywhere on the page, or Load file. It plays out loud and loops.')
        : S.blocked ? S.name + ': click anywhere or press a key to start it (the browser waits for one before it plays sound).'
        : S.name + (playing() ? ', playing' : HOST ? ', plays with the project' : ', stopped');
      pb.textContent = playing() ? 'Stop' : 'Play'; pb.disabled = !S.name || RENDERING; del.disabled = !S.name;
      const has = !!S.name && !RENDERING; lb.style.display = del.style.display = has ? 'none' : ''; bx.style.display = has ? '' : 'none';
      btns.style.display = has && getComputedStyle(pb).display === 'none' ? 'none' : '';
      S.drawScrub();
    };
    S.ui();
  }
  function ui() { if (S.ui) S.ui(); }

  /* the frequency view: what the sound has in it now (20 Hz at the left, 16 kHz at the right, columns of squares), and
     the three hit bands over it. Drag a band's edge to change its frequencies, its line to change its threshold, its
     middle to move it. The band's own level rises inside it; crossing the line is a hit */
  function specRow(d) {
    d.className = 'snd-spec';
    d.innerHTML = '<canvas style="display:block;width:100%;height:150px;margin:4px 0 2px;touch-action:none"></canvas>' +
      '<div class="snd-read" style="font-size:10.5px;opacity:.7;min-height:14px;font-variant-numeric:tabular-nums"></div>' +
      '<div class="snd-hear" role="radiogroup" aria-label="Hear" style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;margin:8px 0 4px;font-size:13px">' +
      '<span style="opacity:.6">Hear</span>' + [['', 'All']].concat(HB.map((b) => [b[0], b[1]])).map(([h, n]) =>
        '<button type="button" role="radio" data-h="' + h + '" style="all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px">' +
        '<i style="width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.35"></i>' + n + '</button>').join('') + '</div>';
    const cv = d.querySelector('canvas'), read = d.querySelector('.snd-read'), hearEl = d.querySelector('.snd-hear');
    const hearUi = () => hearEl.querySelectorAll('button').forEach((b) => {
      const on = (b.dataset.h || '') === (S.solo || ''), lit = (b.dataset.h || '') === soloNow();
      b.setAttribute('aria-checked', on); b.style.opacity = lit ? 1 : 0.55;
      const dot = b.querySelector('i'); dot.style.opacity = lit ? 1 : 0.35; dot.style.background = lit ? 'var(--qs-tint, var(--th-fill, currentColor))' : 'currentColor';
    });
    hearEl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.solo = b.dataset.h || ''; hearUi(); if (S.ctx && S.gain) hear(); });
    hearEl.title = 'Hear one hit band alone, as its hit hears it, to place it. Dragging a band plays it alone while you drag.';
    hearUi(); S.hearUi = hearUi;
    const TOP = 16, BOT = 14;                            // room for the band names above and the Hz marks below
    const xOf = (f, w) => pos(f) * w, fOf = (x, w) => hz(x / w);
    const yOf = (v, h) => TOP + (1 - v) * (h - TOP - BOT), vOf = (y, h) => 1 - (y - TOP) / (h - TOP - BOT);
    let drag = null, hover = null;
    const say = (b) => { if (!b) { read.textContent = 'Drag a band’s edges for its frequencies, its line for its threshold.'; return; } const x = band(b[0]); read.textContent = b[1] + ': ' + fmtHz(pos(x.lo)) + ' – ' + fmtHz(pos(x.hi)) + ', threshold ' + pct(x.thr); };
    say(null);
    function grab(e) {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, w = r.width, h = r.height;
      let best = null, bd = 1e9;
      HB.forEach((b) => {                                // the nearest edge or line within reach; else the band the pointer is in
        const q = band(b[0]), x0 = xOf(q.lo, w), x1 = xOf(q.hi, w), ty = yOf(q.thr, h);
        const inside = x >= x0 - 2 && x <= x1 + 2;
        [['lo', Math.abs(x - x0)], ['hi', Math.abs(x - x1)]].forEach(([part, dd]) => { if (dd < 7 && dd < bd) { bd = dd; best = { b, part }; } });
        if (inside && Math.abs(y - ty) < 7 && Math.abs(y - ty) < bd) { bd = Math.abs(y - ty); best = { b, part: 'thr' }; }
        if (inside && !best && bd > 50) best = { b, part: 'move', x0: x, lo: pos(q.lo), hi: pos(q.hi) };
      });
      return best && Object.assign(best, { w, h });
    }
    const cursor = (g) => (!g ? 'default' : g.part === 'thr' ? 'ns-resize' : g.part === 'move' ? 'grab' : 'ew-resize');
    cv.addEventListener('pointermove', (e) => {
      if (!drag) { hover = grab(e); cv.style.cursor = cursor(hover); say(hover && hover.b); return; }
      const r = cv.getBoundingClientRect(), x = Math.max(0, Math.min(r.width, e.clientX - r.left)), y = e.clientY - r.top, k = drag.b[2];
      if (drag.part === 'lo') panel.set(k + '_lo', Math.min(pos(fOf(x, r.width)), +P[k + '_hi'] - 0.01));
      else if (drag.part === 'hi') panel.set(k + '_hi', Math.max(pos(fOf(x, r.width)), +P[k + '_lo'] + 0.01));
      else if (drag.part === 'thr') panel.set(k + '_thr', Math.max(0.05, Math.min(1, Math.round(vOf(y, r.height) * 100) / 100)));
      else { let dv = (x - drag.x0) / r.width; dv = Math.max(-drag.lo, Math.min(1 - drag.hi, dv)); panel.set(k + '_lo', drag.lo + dv); panel.set(k + '_hi', drag.hi + dv); }
      say(drag.b);
    });
    cv.addEventListener('pointerdown', (e) => { const g = grab(e); if (!g) return; drag = g; S.dragSolo = g.b[0]; hearUi(); if (S.ctx && S.gain) hear(); cv.setPointerCapture(e.pointerId); if (g.part === 'move') cv.style.cursor = 'grabbing'; e.preventDefault(); });
    const letGo = () => { drag = null; if (S.dragSolo) { S.dragSolo = ''; hearUi(); if (S.ctx && S.gain) hear(); } };
    cv.addEventListener('pointerup', () => { letGo(); cv.style.cursor = cursor(hover); });
    cv.addEventListener('pointercancel', letGo);
    cv.addEventListener('pointerleave', () => { if (!drag) { hover = null; say(null); } });
    S.drawSpec = (dt) => {
      if (!cv.isConnected || !cv.offsetParent) return;
      const f = fit(cv); if (!f) return;
      const { g, w, h } = f, th = themed(cv), on = playing() && S.an;
      if (on) S.an.getFloatFrequencyData(S.buf);
      /* the spectrum: a column of squares every 7 px */
      const Sq = 5, gap = 2, cols = Math.floor(w / (Sq + gap)), rows = Math.floor((h - TOP - BOT) / (Sq + gap));
      const nyq = S.ctx ? S.ctx.sampleRate / 2 : 24000, n = S.buf ? S.buf.length : 0;
      S.spec = S.spec && S.spec.length === cols ? S.spec : new Float32Array(cols);
      for (let i = 0; i < cols; i++) {
        let v = 0;
        if (on) {
          const f0 = hz(i / cols), f1 = hz((i + 1) / cols), a = Math.max(1, Math.floor(f0 / nyq * n)), b = Math.max(a, Math.min(n - 1, Math.ceil(f1 / nyq * n)));
          let m = -200; for (let j = a; j <= b; j++) if (S.buf[j] > m) m = S.buf[j];
          v = Math.max(0, Math.min(1, (m + 100) / 80));
        }
        S.spec[i] = v > S.spec[i] ? v : S.spec[i] * Math.exp(-dt / 0.12);
        const lit = Math.round(S.spec[i] * rows), x = i * (Sq + gap), xc = x + Sq / 2;
        const inb = HB.find((b) => { const q = band(b[0]); return xc >= xOf(q.lo, w) && xc <= xOf(q.hi, w); });
        const blit = inb ? Math.round((S.hv[inb[0]] || 0) * rows) : 0;   // inside a band: its own level, in its colour
        for (let j = 0; j < rows; j++) {
          if (j < blit) { g.fillStyle = th.tint; g.globalAlpha = 1; }
          else if (j < lit) { g.fillStyle = th.ink; g.globalAlpha = 0.32; }
          else { g.fillStyle = th.track; g.globalAlpha = 0.6; }
          g.fillRect(x, h - BOT - (j + 1) * (Sq + gap) + gap, Sq, Sq);
        }
      }
      g.globalAlpha = 1;
      /* the bands */
      g.font = '10px ' + th.font; g.textBaseline = 'top';
      HB.forEach((b) => {
        const q = band(b[0]), x0 = xOf(q.lo, w), x1 = Math.max(x0 + 2, xOf(q.hi, w)), ty = yOf(q.thr, h);
        const act = (hover && hover.b === b) || (drag && drag.b === b), flash = S.hit[b[0]] || 0;
        g.fillStyle = th.tint;
        g.globalAlpha = 0.06 + (act ? 0.06 : 0) + flash * 0.22; g.fillRect(x0, TOP, x1 - x0, h - TOP - BOT);
        g.globalAlpha = act ? 1 : 0.7; g.fillRect(x0, TOP, 1, h - TOP - BOT); g.fillRect(x1 - 1, TOP, 1, h - TOP - BOT);   // edges
        g.globalAlpha = 1; g.fillStyle = th.ink; g.fillRect(x0, ty - 0.75, x1 - x0, 1.5);   // the threshold
        g.fillRect(x0 - 2, ty - 2.5, 5, 5); g.fillRect(x1 - 3, ty - 2.5, 5, 5);
        g.globalAlpha = act ? 1 : 0.75 + flash * 0.25; g.fillText(b[1], Math.min(x0 + 1, w - g.measureText(b[1]).width), 1);
      });
      g.globalAlpha = 0.5; g.fillStyle = th.ink; g.textBaseline = 'bottom';
      [[50, '50'], [200, '200'], [1000, '1k'], [5000, '5k']].forEach(([fq, t]) => g.fillText(t, xOf(fq, w) - g.measureText(t).width / 2, h));
      g.globalAlpha = 1;
      if (!on && !S.name) { g.fillStyle = th.ink; g.globalAlpha = .6; g.textBaseline = 'middle'; g.fillText('No sound playing', 6, TOP + (h - TOP - BOT) / 2); g.globalAlpha = 1; }
    };
  }

  /* four columns of squares, like the LFO's: what each band hears now, and a hit lights its column's top */
  function meterRow(d) {
    d.className = 'snd-meter';
    const cv = D.createElement('canvas'); cv.className = 'snd-cv'; cv.style.cssText = 'display:block;width:100%;height:64px;margin:4px 0 6px';
    d.appendChild(cv);
    const cols = [['bass', 'Bass', 'kick'], ['mid', 'Mids', 'snare'], ['high', 'Highs', 'hat'], ['level', 'Loud', 'loud']];
    S.drawMeter = (dt) => {
      if (!cv.isConnected || !cv.offsetParent) return;
      const r = Math.min(W.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
      if (!w) return;
      if (cv.width !== Math.round(w * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
      const g = cv.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
      const cs = getComputedStyle(cv), tint = (cs.getPropertyValue('--qs-tint') || cs.getPropertyValue('--th-fill') || '#ccc').trim();
      const track = (cs.getPropertyValue('--th-track') || '#444').trim(), ink = (cs.getPropertyValue('--th-ink') || '#fff').trim();
      const Sq = 6, gap = 3, rows = 5, cw = w / cols.length;
      g.font = '11px ' + (cs.getPropertyValue('--ctl-font') || 'sans-serif'); g.textBaseline = 'alphabetic';
      cols.forEach(([b, label, hk], i) => {
        const x0 = i * cw, lit = Math.round(S.lv[b] * rows);
        for (let j = 0; j < rows; j++) {
          g.globalAlpha = 1; g.fillStyle = j < lit ? tint : track;
          g.fillRect(x0, h - 18 - (j + 1) * (Sq + gap) + gap, Sq * 3, Sq);
        }
        if (S.hit[hk] > 0) { g.globalAlpha = S.hit[hk]; g.fillStyle = ink; g.fillRect(x0 + Sq * 3 + 5, h - 18 - rows * (Sq + gap) + gap, Sq, Sq); }
        g.globalAlpha = .6; g.fillStyle = ink; g.fillText(label, x0, h - 3);
      });
      g.globalAlpha = 1;
    };
  }

  const TAB = { id: 'audio', name: 'Sound', groups: [
    { name: 'Source', open: true, rows: [
      { type: 'custom', build: fileRow },
      sl('snd_vol', 'Volume', 0, 1, 0.01, 0.8, pct, 'How loud the file plays. It does not change what the picture hears.', { lfo: false }),
    ] },
    { name: 'Hits', open: true, rows: [
      { type: 'custom', build: specRow },
      sl('snd_vel', 'Hit strength', 0, 2, 0.01, 1, (v) => (v < 0.005 ? 'All full' : pct(v)), 'How much a hit\u2019s loudness sets how strongly it plays: kicks on knobs, triggers, and the glitch layers on Hits. All full: every hit the same. 100%: a hit 12 dB under the loudest lately plays at a tenth. 200%: 6 dB, so small differences show more.', { lfo: false }),
    ].concat(...HB.map(([h, name, k, lo, hi, thr]) => [   // each band's From / To / Threshold: set by dragging in the frequency view, rows kept hidden
      sl(k + '_lo', 'From', 0, 1, 0.001, Math.round(pos(lo) * 1000) / 1000, fmtHz, 'The lowest frequency this hit listens to.', { lfo: false, when: () => false }),
      sl(k + '_hi', 'To', 0, 1, 0.001, Math.round(pos(hi) * 1000) / 1000, fmtHz, 'The highest frequency this hit listens to.', { lfo: false, when: () => false }),
      sl(k + '_thr', 'Threshold', 0.05, 1, 0.01, thr, pct, 'How loud the band must get, against its loudest lately, to count as a hit. Lower: more hits.', { lfo: false, when: () => false }),
    ])).concat([
      { type: 'note', text: 'A hit fires when its band\u2019s level rises across the line. In Events, a trigger can start on a Bass hit, Snare hit, Hi-hat or Loud moment.' },
    ]) },
    { name: 'Levels', open: false, rows: [
      { type: 'custom', build: meterRow },
      sl('snd_gain', 'Sensitivity', 0.25, 3, 0.01, 1, times, 'How strongly the sound registers. Raise it for quiet tracks.', { lfo: false }),
      ch('snd_auto', 'Auto level', 'on', [['on', 'On'], ['off', 'Off']], 'On: follows how loud the track has been lately, so quiet and loud tracks both reach the top. Off: loud is loud.'),
      { type: 'note', text: 'What an LFO set to Follows: Sound hears. On any knob, open its LFO and set Follows to Sound.' },
    ] },
  ] };

  if (HOST) TAB.groups.forEach((g) => { g.flat = true; });   // [project] the project's Sound tab: separators, no accordions
  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    const own = (opt.tabs || []).some((t) => t && (t.id === 'sound' || t.id === 'audio'));   // Spectrogram: its own sound
    if (own) return create(opt);
    if (INPROJ) {                                        // [project] the project's song: its levels here, its hits sent in by the project
      opt.events = (opt.events || []).concat(EVENTS);
      const pn = create(opt);
      C.sound = { level: (b) => { const h = hostSound(); return h ? h.level(b) : 0; }, playing: () => { const h = hostSound(); return !!(h && h.playing()); }, get name() { const h = hostSound(); return h ? h.name : ''; }, hits: () => ({}), strength: () => ({}), load() {}, play() {}, stop() {} };
      return pn;
    }
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([TAB]);
    const KEYS = []; TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); }));
    opt.keep = (opt.keep || []).concat(KEYS);            // presets leave the sound alone
    opt.events = (opt.events || []).concat(EVENTS);
    if (!HOST) opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'snd', label: 'Sound', group: 'Sound › Source', on: () => playing(), run: toggle }]);
    if (opt.isPaused) isPaused = opt.isPaused;
    VID = !!opt.video;
    panel = create(opt);
    P = panel.values;
    C.sound = { level: (b) => S.lv[b] || 0, playing: () => playing() || S.replay, get name() { return S.name; }, hits: () => Object.assign({}, S.count), strength: () => Object.assign({}, S.str), load: (f) => take(f, true), play, stop, pick, el: () => S.el || S.rel || null,
      // [project] the project page: the song follows the timeline (t seconds; on: playing), Mute, the waveform for the timeline
      /* The song is the clock while it plays. A hitched frame (the timeline caps a frame at 0.1 s) used to leave the timeline
         behind, and the song was jumped back to it every few seconds: that was the choppy sound. Now the song is only moved
         when the playhead itself jumps (a click on the ruler, a restart: t moved unlike a frame's step); otherwise the drift
         is returned as where the timeline should be (eased 15% a frame, at once when far off), and the caller follows the
         song. Returns null when there is nothing to follow. */
      follow(t, on) {
        if (!S.el) return null;
        const lastT = S.flT; S.flT = null;
        if (!on) { S.want = false; if (playing()) S.el.pause(); return null; }
        if (!connect()) return null;
        const d = S.el.duration;
        if (isFinite(d) && t >= d - 0.02) { S.want = false; if (playing()) S.el.pause(); return null; }   // past its end: silent (want off, or the frame loop would start it again)
        S.want = true;
        const cur = S.el.currentTime, off = t - cur;
        if (!playing()) {
          if (Math.abs(off) > 0.03) { S.el.currentTime = Math.max(0, t); S.at = -1; }
          S.ctx.resume().catch(() => {}); S.el.play().then(() => { if (S.blocked) { S.blocked = false; ui(); } }, (e) => { if (e && e.name === 'AbortError') return; S.blocked = true; ui(); });
          return null;
        }
        const jumped = lastT == null || t - lastT < -0.05 || t - lastT > 0.25;   // a frame moves the playhead 0.1 s at most
        if (jumped) { if (Math.abs(off) > 0.03) { S.el.currentTime = Math.max(0, t); S.at = -1; } S.flT = t; return null; }
        if (S.el.seeking || S.el.readyState < 3) { S.flT = t; return null; }
        const st = Math.abs(off) > 0.35 ? cur : Math.abs(off) > 0.005 ? t - off * 0.15 : t;
        S.flT = st;
        return st === t ? null : st;
      },
      onseek: null,                                      // [project] the host sets it: the scrub bar moves the timeline (seconds)
      time: () => (S.el ? S.el.currentTime : 0), duration: () => (S.el && isFinite(S.el.duration) ? S.el.duration : 0), has: () => !!S.el,
      wave: () => S.wave, mute(on) { S.muted = !!on; hear(); }, buffer: storedBuffer,
      analyse, replay(fr) { S.replay = true; if (!fr) return; [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level] = fr.lv; (fr.h || []).forEach(([ev, sg]) => { const h = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' }[ev]; if (h) { S.hit[h] = Math.max(0.25, sg); S.count[h] = (S.count[h] || 0) + 1; } try { panel.trigger(ev, sg); } catch (e) {} }); },
      replayEnd() { S.replay = false; } };
    const tick = panel.tick;
    panel.tick = function (dt) { ticked = true; lastDt = Math.min(0.25, Math.max(0, +dt || 0)); return tick.apply(panel, arguments); };
    if (C.render && C.render.sound) C.render.sound({ state: () => (S.el ? { pos: S.el.currentTime, playing: playing(), dur: S.el.duration } : null), buffer: storedBuffer, untaken: () => VID });   // a video page: with no take, a render plays the file from its start
    if (C.render && C.render.action) {                   // a render plays back what the take heard
      C.render.action('snd', (p, a) => { if (!Array.isArray(a)) return; S.replay = true; [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level] = a; });
      C.render.action('snd-hit', (p, ev) => { S.replay = true; let sg = 1; if (Array.isArray(ev)) [ev, sg] = ev; const h = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' }[ev]; if (h) { S.hit[h] = Math.max(0.25, sg); S.count[h] = (S.count[h] || 0) + 1; } try { panel.trigger(ev, sg); } catch (e) {} });
    }
    if (RENDERING && VID && C.render && C.render.gate) {  // a render of a video page: the kept video, moved to its place before each frame
      const got = db().then((d) => new Promise((ok) => { const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); })).then((v) => {
        if (!(v && v.blob)) return null;
        const el = Object.assign(D.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
        el.src = URL.createObjectURL(v.blob);
        return new Promise((ok) => { el.addEventListener('loadeddata', () => { S.rel = el; ok(el); }, { once: true }); el.addEventListener('error', () => ok(null), { once: true }); setTimeout(() => ok(S.rel || null), 15000); });
      }).catch(() => null);
      C.render.gate(() => got.then((el) => {
        if (!el) return;
        const at = C.render.soundAt(), d = el.duration;
        let t = at && at.pos > 0 ? at.pos : 0; if (isFinite(d) && d > 0) t = Math.min(t % d, Math.max(0, d - 0.04));
        if (Math.abs(el.currentTime - t) < 1e-4 && !el.seeking) return;
        return new Promise((ok) => { let done = false; const fin = () => { if (!done) { done = true; ok(); } }; el.addEventListener('seeked', fin, { once: true }); setTimeout(fin, 3000); el.currentTime = t; });
      }));
    }
    if (!RENDERING) {
      restore();
      W.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); });
      W.addEventListener('drop', (e) => {
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f && take(f, true)) e.preventDefault();
      });
    }
    return panel;
  }

  // each frame, before the experiment's own (so its LFOs read this frame's sound), and the meter after it
  let ticked = false, lastDt = 1 / 60, prevT = 0;
  const rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, (ts) => {
      const first = ts !== prevT;                        // many callbacks share a frame: listen once a frame
      const dt = prevT && first ? Math.min(0.1, Math.max(0, (ts - prevT) / 1000)) : first ? 1 / 60 : 0;
      if (first) prevT = ts;
      if (HOST && first) lastDt = dt || 1 / 60;         // [project] the host has no experiment ticking the panel: its views draw every frame
      if (P && first) {
        try {
          clock += dt;
          const hold = isPaused();                       // the page paused: the sound waits too
          if (S.el && S.want) { if (hold && playing()) S.el.pause(); else if (!hold && !playing() && S.ctx) S.el.play().catch(() => {}); }
          if (S.gain) hear();
          listen(dt);
          Object.keys(S.hit).forEach((k) => { S.hit[k] = Math.max(0, S.hit[k] - dt * 4); });   // a hit's flash fades
        } catch (e) { console.error(e); }
      }
      ticked = false;
      const r = cb(ts);
      if (ticked || (HOST && first && P)) { ticked = false; try { if (S.drawMeter) S.drawMeter(lastDt); if (S.drawSpec) S.drawSpec(lastDt); if (S.drawScrub) S.drawScrub(); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
})();
