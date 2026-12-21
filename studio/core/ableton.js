/* Ableton's tracks by name. A small add-on in Live (ableton/Confluence_Studio, a Control Surface that only reads the set) sends
   the track list, the notes of the clips and the meters over a WebSocket on this computer, and Live's place in the song.
   The studio asks for the tracks it uses only (follow), and plays their notes itself, on its own beat: exact, whatever the
   connection does. A track plays its Session clip while one runs, else its Arrangement; so without Live in the lead, and in a
   render, the Arrangement still plays along (from what was last heard; kept while the page is open).
   On the bus: { type: 'note', on, note, vel, len, ch: 1, src: 'track:<name>' }, { type: 'hit', band: 'track:<name>', strength }. */
const PORT = 17613;

/* every note of a clip that starts in (a, z], as [beat, length, pitch, velocity] */
export function notesOf(clip, a, z, out) {
  const span = clip.loop ? clip.le - clip.ls : 0, ses = clip.at != null;
  // where the clip is at one beat (p0 at b0), the beat it starts and the beat it ends
  const b0 = ses ? clip.b : clip.a, p0 = ses ? clip.at : clip.sm, from = ses ? Math.min(clip.from, clip.b) : clip.a, to = ses ? Infinity : clip.z;
  const lo = Math.max(a, from - 1e-4), hi = Math.min(z, to - 1e-6); if (hi <= lo) return out;
  for (const n of clip.n) {
    const len = (b) => Math.min(n[1], to - b);
    if (!(span > 0)) { const b = b0 + n[0] - p0; if (b > lo && b <= hi && n[0] < clip.le - 1e-6 && n[0] >= clip.sm - 1e-4) out.push([b, len(b), n[2], n[3]]); continue; }
    if (n[0] >= clip.le - 1e-6) continue;
    if (n[0] < clip.ls - 1e-6) { const b = b0 + n[0] - p0; if (n[0] >= clip.sm - 1e-4 && b > lo && b <= hi) out.push([b, len(b), n[2], n[3]]); continue; }     // before the loop: once
    // in the loop: every round, from the clip's own first beat on
    const first = b0 + n[0] - p0; let k = Math.floor((lo - first) / span) + 1; if (!ses && first + k * span < clip.a - 1e-4) k = Math.ceil((clip.a - 1e-4 - first) / span);
    for (let b = first + k * span; b <= hi; b += span) if (b > lo) out.push([b, len(b), n[2], n[3]]);
  }
  return out;
}

export function createAbleton(emit) {
  const A = { on: false, wanted: false, live: '', tracks: [], onchange: null, onlead: null, onseek: null, latency: 0 };
  const T = new Map();                       // name → { arr, ses, off, held, lv, peak, avg, hot }
  let ws = null, tries = 0, timer = 0, asked = '', prev = null;
  const at = { b: 0, t: 0, tempo: 0, play: false };
  const of = (name) => { let t = T.get(name); if (!t) T.set(name, t = { arr: [], ses: null, off: false, held: [], lv: 0, peak: 0.3, avg: 0, hot: -1, was: 0 }); return t; };
  const changed = () => { if (A.onchange) A.onchange(); };

  /* the beat now, from Live's place and tempo; small differences are eased out so nothing jitters */
  const guess = (now) => (at.play && at.tempo ? at.b + Math.min(0.25, Math.max(0, (now - at.t) / 1000)) * at.tempo / 60 : at.b);
  A.sync = { get running() { return at.play; }, get tempo() { return at.tempo; }, beatsAt: (now) => guess(now - A.latency) };

  function got(m) {
    const now = performance.now();
    if (m.hello) { A.live = m.live || ''; tries = 0; asked = ''; changed(); }
    if (m.tracks) { A.tracks = m.tracks; changed(); }
    if (m.t != null) {
      const g = guess(now), d = m.t - g, was = at.play;
      if (!at.tempo || !at.play || !m.play || Math.abs(d) > 0.2) { at.b = m.t; if (was !== m.play || Math.abs(d) > 0.2) { if (A.onseek) A.onseek(m.t); } } else at.b = g + d * 0.12;
      at.t = now; at.tempo = m.tempo; const p = !!m.play; at.play = p; if (p && !was && A.onlead) A.onlead();
    }
    if (m.arr != null) of(m.arr).arr = m.clips || [];
    if (m.ses != null) { const t = of(m.ses); t.ses = m.clip || null; t.off = !!m.off; }
    if (m.lv) for (const k in m.lv) of(k).lv = m.lv[k];
  }
  function dial() {
    clearTimeout(timer); if (ws || !A.wanted) return;
    try { ws = new WebSocket('ws://127.0.0.1:' + PORT); } catch (e) { ws = null; return; }
    const mine = ws; let was = false;
    ws.onopen = () => { was = A.on = true; prev = null; changed(); };
    ws.onmessage = (e) => { try { got(JSON.parse(e.data)); } catch (x) { console.error(x); } };
    ws.onclose = () => { if (ws !== mine) return; ws = null; A.on = false; at.play = false; T.forEach((t) => { t.lv = 0; t.ses = null; t.off = false; }); changed(); tries = was ? 0 : tries + 1; if (A.wanted && !document.hidden) timer = setTimeout(dial, Math.min(15000, 1500 * (tries + 1))); };
  }
  A.connect = () => { A.wanted = true; tries = 0; dial(); };
  A.stop = () => { A.wanted = false; clearTimeout(timer); if (ws) ws.close(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && A.wanted && !ws) dial(); });

  /* the tracks something in the composition listens to */
  A.follow = (notes, levels) => { const s = JSON.stringify({ follow: { notes, levels } }); if (s === asked || !ws || ws.readyState !== 1) return; asked = s; ws.send(s); };
  A.level = (name) => { const t = T.get(name); return t ? Math.min(1, t.lv / Math.max(0.2, t.peak)) : 0; };
  /* the notes a track has, to pick one (a kick in a drum rack) */
  A.pitches = (name) => { const t = T.get(name), s = new Set(); if (t) [t.ses].concat(t.arr).forEach((c) => c && c.n.forEach((n) => s.add(n[2]))); return [...s].sort((a, b) => a - b); };
  A.receive = got;

  /* once a frame: the notes that begin and end, the hits in the meters. rendering: the Arrangement alone */
  A.step = (clock, rendering) => {
    const b = clock.beats, fresh = prev == null || clock.jumped || b < prev, a = fresh ? b - clock.dt * clock.tempo / 60 - 1e-6 : prev; prev = b;
    for (const [name, t] of T) {
      const src = 'track:' + name, off = (h) => emit({ type: 'note', on: false, ch: 1, note: h[1], vel: 0, src });
      if (fresh || !clock.playing) { t.held.forEach(off); t.held = []; }
      if (clock.playing) {
        t.held = t.held.filter((h) => { if (h[0] <= b) { off(h); return false; } return true; });
        const led = clock.sync === A.sync && !rendering, l = [];
        if (led && t.ses) notesOf(t.ses, t.ses !== t.heard ? Math.min(a, t.ses.from - 1e-3, b - 1e-6) : a, b, l).splice(0, t.ses !== t.heard ? l.filter((n) => n[0] < b - 0.25).length : 0);
        else if (!(led && t.off)) for (const c of t.arr) notesOf(c, a, b, l);
        t.heard = led ? t.ses : null;
        l.sort((x, y) => x[0] - y[0]).forEach((n) => {
          t.held = t.held.filter((h) => { if (h[1] === n[2]) { off(h); return false; } return true; });
          emit({ type: 'note', on: true, ch: 1, note: n[2], vel: n[3], len: n[1], src }); t.held.push([n[0] + n[1], n[2]]);
        });
      }
      if (rendering) { t.lv = 0; continue; }
      // a hit: the meter jumps above its own last quarter of a second
      const dt = clock.dt || 1 / 60; t.peak = Math.max(t.lv, t.peak - dt * 0.03, 0.2);
      const u = t.lv / t.peak; if (u - t.avg > 0.12 && u > t.was && u > 0.3 && clock.t - t.hot > 0.1) { t.hot = clock.t; emit({ type: 'hit', band: src, strength: Math.min(1, u) }); }
      if (clock.t < t.hot) t.hot = -1;
      t.was = u; t.avg += (u - t.avg) * (1 - Math.exp(-dt / 0.12));
    }
  };
  return A;
}
