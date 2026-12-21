/* .mid files: read once into plain notes, kept in the composition (so they save and export with it), and played along
   with the clock. Notes are kept in beats, so they follow the composition's tempo (or Ableton's, when following its clock).

   parseMidi(ArrayBuffer) → { name, tempo, len (beats), notes: [[start, length, ch, note, vel], …] }   (beats; vel 0..1)
   createFilePlayer(emit): step(file, clock, opts) sends note on / off events with src: 'file' as the clock passes them. */

export function parseMidi(buf) {
  const d = new DataView(buf);
  let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
  if (str(4) !== 'MThd') throw new Error('This is not a MIDI file.');
  const hl = u32(), fmt = u16(), ntr = u16(), div = u16();
  p = 8 + hl;
  if (div & 0x8000) throw new Error('This MIDI file counts in timecode, which the studio does not read yet.');
  const ppq = div;
  const notes = [], tempos = [];
  let name = '';
  for (let t = 0; t < ntr && p < d.byteLength; t++) {
    const id = str(4), len = u32(), end = p + len;
    if (id !== 'MTrk') { p = end; continue; }
    let tick = 0, run = 0;
    const open = new Map();
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (p < end) {
      tick += vlq();
      let st = d.getUint8(p);
      if (st & 0x80) p++; else st = run;
      if (st === 0xff) {
        const type = d.getUint8(p++), l = vlq();
        if (type === 0x51 && l === 3) tempos.push([tick, 60000000 / ((d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2))]);
        if (type === 0x03 && !name) { const q = p; name = str(l); p = q; }
        p += l; continue;
      }
      if (st === 0xf0 || st === 0xf7) { p += vlq(); continue; }
      run = st;
      const type = st & 0xf0, ch = (st & 0x0f) + 1;
      if (type === 0xc0 || type === 0xd0) { p += 1; continue; }
      const a = d.getUint8(p++), b = d.getUint8(p++);
      if (type === 0x90 && b > 0) {
        const k = ch * 128 + a;
        if (!open.has(k)) open.set(k, []);
        open.get(k).push([tick, b]);
      } else if (type === 0x80 || (type === 0x90 && b === 0)) {
        const q = open.get(ch * 128 + a);
        if (q && q.length) { const [t0, v] = q.shift(); notes.push([t0 / ppq, Math.max(1, tick - t0) / ppq, ch, a, v / 127]); }
      }
    }
    for (const [k, q] of open) for (const [t0, v] of q) notes.push([t0 / ppq, Math.max(1, tick - t0) / ppq, Math.floor(k / 128), k % 128, v / 127]);
    p = end;
  }
  notes.sort((x, y) => x[0] - y[0] || x[3] - y[3]);
  const last = notes.reduce((m, n) => Math.max(m, n[0] + n[1]), 0);
  const r = (x) => Math.round(x * 10000) / 10000;
  return {
    name, fmt, tempo: tempos.length ? Math.round(tempos.sort((x, y) => x[0] - y[0])[0][1] * 100) / 100 : 120,
    len: Math.max(4, Math.ceil(last / 4 - 1e-6) * 4),           // whole bars
    notes: notes.map((n) => [r(n[0]), r(n[1]), n[2], n[3], r(n[4])]),
  };
}

export function createFilePlayer(emit) {
  let pos = -1;                      // where in the file the last frame ended (beats), -1 = not started
  const on = new Map();              // notes sounding now: index → [ch, note, end beat in the file]
  const offAll = () => { for (const [, n] of on) emit({ type: 'note', on: false, ch: n[0], note: n[1], vel: 0, src: 'file' }); on.clear(); };
  return {
    reset() { offAll(); pos = -1; },
    get pos() { return pos; },
    /* file = { notes, len }, opts = { loop, offset (beats) } */
    step(file, clock, opts = {}) {
      if (!file || !file.notes || !file.notes.length) { if (on.size) offAll(); return; }
      const L = file.len;
      let b = clock.beats - (opts.offset || 0);
      if (opts.loop) b = ((b % L) + L) % L;
      const fresh = pos === -1 || clock.jumped;
      const wrapped = !fresh && opts.loop && b < pos && pos - b > L / 2;       // came round the loop's end
      if (fresh || (b < pos && !wrapped)) {
        // from here: this frame's own stretch still plays (a note right at the start is not missed)
        offAll(); pos = Math.max(-1e-6, b - clock.dt * clock.tempo / 60 - 1e-6);
      }
      if (!clock.playing) return;
      const N = file.notes;
      const play = (a, z) => {                       // notes that end, then notes that start, in (a, z]
        for (const [i, n] of on) if (n[2] <= z) { emit({ type: 'note', on: false, ch: n[0], note: n[1], vel: 0, src: 'file' }); on.delete(i); }
        for (let i = 0; i < N.length; i++) {
          const n = N[i];
          if (n[0] > z) break;
          if (n[0] <= a) continue;
          if (on.has(i)) emit({ type: 'note', on: false, ch: n[2], note: n[3], vel: 0, src: 'file' });
          emit({ type: 'note', on: true, ch: n[2], note: n[3], vel: n[4], len: n[1], src: 'file' });
          on.set(i, [n[2], n[3], n[0] + n[1]]);
        }
      };
      if (wrapped) { play(pos, L); for (const [, n] of on) n[2] -= L; play(-1e-6, b); }
      else play(pos, b);
      pos = b;
    },
  };
}
