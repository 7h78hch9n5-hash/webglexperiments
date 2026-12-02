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
   the sound itself is not in the video yet. */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__audio) return;
  C.__audio = true;
  if (C.clean) return;
  const W = window, D = document;
  const RENDERING = /[?&]render=/.test(location.search);

  const pct = (v) => Math.round(v * 100) + '%';
  const times = (v) => v.toFixed(2) + '×';
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra || {});
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });

  const EVENTS = [['snd-kick', 'Bass hit'], ['snd-snare', 'Snare hit'], ['snd-hat', 'Hi-hat'], ['snd-loud', 'Loud moment']];
  const BANDS = {                                       // Hz: what each level listens to, and what each kind of hit listens to
    bass: [25, 250], mid: [250, 2000], high: [2000, 16000], level: [25, 16000],
    kick: [35, 130], snare: [1500, 4500], hat: [7000, 15000],
  };
  const GAP = { kick: 0.2, snare: 0.14, hat: 0.08, loud: 2.0 };   // seconds a hit waits before it can fire again

  /* ------------------------------------------------ the sound */
  const S = {
    name: '', url: '', el: null, ctx: null, src: null, gain: null, an: null, buf: null,
    want: false,                                         // the person pressed Play (pause of the page stops it for a while)
    lv: { bass: 0, mid: 0, high: 0, level: 0 }, hit: { kick: 0, snare: 0, hat: 0, loud: 0 },
    peak: {}, avg: {}, slow: 0, last: {}, count: {}, ui: null, replay: false,
  };
  const playing = () => !!(S.el && !S.el.paused && !S.el.ended);
  let panel = null, P = null, isPaused = () => false;

  function ensureCtx() {
    if (S.ctx) return S.ctx;
    const AC = W.AudioContext || W.webkitAudioContext; if (!AC) return null;
    S.ctx = new AC();
    S.gain = S.ctx.createGain();
    S.an = S.ctx.createAnalyser(); S.an.fftSize = 2048; S.an.smoothingTimeConstant = 0.35;
    S.an.minDecibels = -100; S.an.maxDecibels = -10;
    S.buf = new Float32Array(S.an.frequencyBinCount);
    S.gain.connect(S.ctx.destination);
    return S.ctx;
  }
  function attach(file) {
    if (!file) return;
    if (S.url) { try { URL.revokeObjectURL(S.url); } catch (e) {} }
    S.name = file.name || 'Audio file';
    S.url = URL.createObjectURL(file);
    if (!S.el) {
      S.el = new Audio(); S.el.loop = true; S.el.crossOrigin = 'anonymous';
      S.el.addEventListener('play', ui); S.el.addEventListener('pause', ui); S.el.addEventListener('ended', ui);
    }
    S.el.src = S.url;
    ui();
  }
  function connect() {
    if (!ensureCtx()) return false;
    if (!S.src) { S.src = S.ctx.createMediaElementSource(S.el); S.src.connect(S.an); S.an.connect(S.gain); }
    return true;
  }
  function play() {
    if (RENDERING) return;
    if (!S.el) { pick(); return; }
    S.want = true;
    if (!connect()) return;
    S.ctx.resume().catch(() => {});
    S.el.play().catch(() => { S.want = false; ui(); });
  }
  function stop() { S.want = false; if (S.el) S.el.pause(); ui(); }
  function toggle() { if (playing()) stop(); else play(); }
  function pick() {
    const i = D.createElement('input'); i.type = 'file'; i.accept = 'audio/*';
    i.addEventListener('change', () => { const f = i.files && i.files[0]; if (f) take(f, true); });
    i.click();
  }
  function take(f, start) {
    if (!f || !/^audio\//.test(f.type || '') && !/\.(mp3|wav|ogg|m4a|aac|flac|aiff?|webm)$/i.test(f.name || '')) return false;
    attach(f); store(f);
    if (start) play();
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
  const DB = 'cfx-audio', STORE = 'files', KEY = location.pathname.replace(/index\.html$/, '');
  function db() {
    return new Promise((ok, no) => {
      if (!W.indexedDB) return no(new Error('no indexedDB'));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  }
  function store(f) { db().then((d) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put({ name: f.name, type: f.type, blob: f }, KEY); }).catch(() => {}); }
  function unstore() { db().then((d) => { d.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY); }).catch(() => {}); }
  function restore() {
    db().then((d) => {
      const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      r.onsuccess = () => { const v = r.result; if (v && v.blob && !S.el) { const f = v.blob; try { Object.defineProperty(f, 'name', { value: v.name }); } catch (e) {} attach(f); } };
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
  function norm(id, dbv, dt) {
    const auto = P.snd_auto !== 'off';
    let top = -10, floor = -75;
    if (auto) {
      const pk = S.peak[id] == null ? dbv : S.peak[id];
      S.peak[id] = Math.max(dbv, pk - dt * 3);           // sinks 3 dB a second
      top = Math.max(S.peak[id], -70); floor = top - 40;
    }
    const x = (dbv - floor) / (top - floor);
    return Math.max(0, Math.min(1, x * +P.snd_gain));
  }
  function listen(dt) {
    if (S.replay) return;                                // a render: the levels come from the take
    if (!playing() || !S.an) { decay(dt); return; }
    S.an.getFloatFrequencyData(S.buf);
    ['bass', 'mid', 'high', 'level'].forEach((b) => { S.lv[b] = norm(b, bandDb(BANDS[b][0], BANDS[b][1]), dt); });
    const hs = +P.snd_hits;                              // how easily hits fire: 0 hardly ever, 1 at every bump
    const need = 0.42 - 0.34 * hs;
    const rise = {};                                     // how far each kind of hit's band jumped above what it has been lately
    ['kick', 'snare', 'hat'].forEach((h) => {
      const v = norm('h_' + h, bandDb(BANDS[h][0], BANDS[h][1]), dt);
      const a = S.avg[h] == null ? v : S.avg[h];
      S.avg[h] = a + (v - a) * (1 - Math.exp(-dt / 0.25));
      rise[h] = v > 0.62 - 0.3 * hs ? v - a : 0;          // and near the loudest that band has been
    });
    const ok = (h) => rise[h] > need && now() - (S.last[h] || -9) > GAP[h];
    if (ok('kick')) fire('kick');
    const near = (h) => now() - (S.last[h] || -9) < 0.07;   // a snare and a hi-hat a moment apart are one sound
    if (ok('snare') && rise.snare >= 0.75 * rise.hat && !near('hat')) fire('snare');   // a snare is broad; a hi-hat is mostly very high
    if (ok('hat') && rise.hat > 1.15 * rise.snare && !near('snare')) fire('hat');
    const L = S.lv.level;
    S.slow += (L - S.slow) * (1 - Math.exp(-dt / 3));
    if (L > 0.88 && L - S.slow > 0.18 + 0.2 * (1 - hs) && now() - (S.last.loud || -9) > GAP.loud) fire('loud');
    if (C.render && C.render.recording) C.render.note('snd', [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level].map((x) => Math.round(x * 100) / 100));
  }
  function decay(dt) { const k = Math.exp(-dt / 0.15); Object.keys(S.lv).forEach((b) => { S.lv[b] *= k; if (S.lv[b] < 1e-3) S.lv[b] = 0; }); }
  let clock = 0; const now = () => clock;
  function fire(h) {
    S.last[h] = now(); S.hit[h] = 1; S.count[h] = (S.count[h] || 0) + 1;
    const ev = h === 'kick' ? 'snd-kick' : h === 'snare' ? 'snd-snare' : h === 'hat' ? 'snd-hat' : 'snd-loud';
    if (C.render && C.render.recording) C.render.note('snd-hit', ev);
    try { panel.trigger(ev); } catch (e) {}
  }

  /* ------------------------------------------------ the panel */
  function fileRow(d) {
    d.className = 'snd-file';
    d.innerHTML = '<div class="ctl-note snd-name"></div><div class="ctl-btns"><button class="snd-load">Load file</button><button class="snd-play">Play</button><button class="snd-del">Remove</button></div>';
    const name = d.querySelector('.snd-name'), pb = d.querySelector('.snd-play'), del = d.querySelector('.snd-del');
    d.querySelector('.snd-load').addEventListener('click', pick);
    pb.addEventListener('click', toggle);
    del.addEventListener('click', remove);
    S.ui = () => {
      name.textContent = RENDERING ? 'Rendering: the levels and hits come from the take.'
        : !S.name ? 'No file yet. Drop one anywhere on the page, or Load file. It plays out loud and loops.'
        : S.name + (playing() ? ', playing' : ', stopped');
      pb.textContent = playing() ? 'Stop' : 'Play'; pb.disabled = !S.name || RENDERING; del.disabled = !S.name;
    };
    S.ui();
  }
  function ui() { if (S.ui) S.ui(); }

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
        S.hit[hk] = Math.max(0, S.hit[hk] - dt * 4);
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
    { name: 'Hearing', open: true, rows: [
      { type: 'custom', build: meterRow },
      sl('snd_gain', 'Sensitivity', 0.25, 3, 0.01, 1, times, 'How strongly the sound registers. Raise it for quiet tracks.', { lfo: false }),
      ch('snd_auto', 'Auto level', 'on', [['on', 'On'], ['off', 'Off']], 'On: follows how loud the track has been lately, so quiet and loud tracks both reach the top. Off: loud is loud.'),
      sl('snd_hits', 'Hits', 0, 1, 0.01, 0.5, pct, 'How easily a bass hit, snare hit, hi-hat or loud moment fires. Low: only clear hits. High: every bump.', { lfo: false }),
      { type: 'note', text: 'To use the sound: in Events, a trigger can start on a Bass hit, Snare hit, Hi-hat or Loud moment. On any knob, open its LFO and set Follows to Sound.' },
    ] },
  ] };

  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    const own = (opt.tabs || []).some((t) => t && (t.id === 'sound' || t.id === 'audio'));   // Spectrogram: its own sound
    if (own) return create(opt);
    if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([TAB]);
    const KEYS = []; TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); }));
    opt.keep = (opt.keep || []).concat(KEYS);            // presets leave the sound alone
    opt.events = (opt.events || []).concat(EVENTS);
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'snd', label: 'Sound', group: 'Sound › Source', on: () => playing(), run: toggle }]);
    if (opt.isPaused) isPaused = opt.isPaused;
    panel = create(opt);
    P = panel.values;
    C.sound = { level: (b) => S.lv[b] || 0, playing: () => playing() || S.replay, get name() { return S.name; }, hits: () => Object.assign({}, S.count), load: (f) => take(f, true), play, stop };
    const tick = panel.tick;
    panel.tick = function (dt) { ticked = true; lastDt = Math.min(0.25, Math.max(0, +dt || 0)); return tick.apply(panel, arguments); };
    if (C.render && C.render.action) {                   // a render plays back what the take heard
      C.render.action('snd', (p, a) => { if (!Array.isArray(a)) return; S.replay = true; [S.lv.bass, S.lv.mid, S.lv.high, S.lv.level] = a; });
      C.render.action('snd-hit', (p, ev) => { S.replay = true; const h = { 'snd-kick': 'kick', 'snd-snare': 'snare', 'snd-hat': 'hat', 'snd-loud': 'loud' }[ev]; if (h) S.hit[h] = 1; try { panel.trigger(ev); } catch (e) {} });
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
      if (P && first) {
        try {
          clock += dt;
          const hold = isPaused();                       // the page paused: the sound waits too
          if (S.el && S.want) { if (hold && playing()) S.el.pause(); else if (!hold && !playing() && S.ctx) S.el.play().catch(() => {}); }
          if (S.gain) S.gain.gain.value = +P.snd_vol;
          listen(dt);
        } catch (e) { console.error(e); }
      }
      ticked = false;
      const r = cb(ts);
      if (ticked && S.drawMeter) { ticked = false; try { S.drawMeter(lastDt); } catch (e) {} }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
})();
