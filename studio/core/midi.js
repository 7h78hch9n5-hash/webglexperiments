/* Live MIDI through the browser (Chrome and Edge; Safari has no Web MIDI). On a Mac, Ableton reaches the browser over the
   IAC bus: notes, CCs and its clock. Every message becomes an event on the bus:
     { type: 'note', on, ch 1..16, note 0..127, vel 0..1, src: 'live' }    (a note on with velocity 0 is a note off)
     { type: 'cc', ch, cc, value 0..1, src: 'live' }
   The clock (24 pulses a beat), Start, Stop, Continue and Song position become clock.sync (see core/clock.js): when Follow
   is on, Ableton sets the tempo, where the beat is, and starts and stops the studio. */

export function createMidi(emit) {
  const M = {
    supported: !!navigator.requestMIDIAccess,
    access: null, status: '', inputs: [], want: 'all',
    follow: false, latency: 0,            // ms: a positive latency draws the beat that much later
    last: '',                             // the last message, for the panel
    cc: new Float32Array(16 * 128),       // every CC's last value, 0..1, by (ch - 1) × 128 + cc
    held: new Map(),                      // notes held now: 'ch:note' → vel
    learn: null,                          // fn(event) once: the next note or CC is given to it
    onchange: null,
  };
  const changed = () => { if (M.onchange) M.onchange(); };

  /* ---- the clock */
  const C = { ticks: 0, times: [], tempo: 0, lastAt: 0, running: false, seen: false };
  M.sync = {
    get running() { return C.running; },
    get tempo() { return C.tempo; },
    beatsAt(now) {
      // the last pulse's beat, moved on by the time since at the measured tempo, never past the next pulse
      const at = now - M.latency;
      const base = C.ticks / 24;
      if (!C.tempo || !C.running) return base;
      const ahead = Math.max(0, (at - C.lastAt) / 1000 * C.tempo / 60);
      return base + Math.min(ahead, 1 / 24);
    },
  };
  function pulse(t) {
    C.seen = true;
    if (!C.running) return;
    C.ticks++; C.lastAt = t;
    C.times.push(t); if (C.times.length > 49) C.times.shift();
    if (C.times.length >= 7) {
      // tempo from the pulses of the last two beats, fitted with a straight line (jitter averages out)
      const n = C.times.length, t0 = C.times[0];
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < n; i++) { const y = C.times[i] - t0; sx += i; sy += y; sxx += i * i; sxy += i * y; }
      const ms = (n * sxy - sx * sy) / (n * sxx - sx * sx);
      if (ms > 0) {
        const bpm = 60000 / (ms * 24);
        C.tempo = C.tempo ? C.tempo + (bpm - C.tempo) * 0.25 : bpm;
      }
    }
  }
  M.clockInfo = () => ({ seen: C.seen, running: C.running, tempo: C.tempo, beats: C.ticks / 24 });

  function onMsg(e) {
    const d = e.data, st = d[0], t = e.timeStamp || performance.now();
    if (st === 0xf8) { pulse(t); return; }
    if (st === 0xfa) { C.ticks = 0; C.times = []; C.running = true; C.lastAt = t; if (M.onstart) M.onstart(); changed(); return; }
    if (st === 0xfb) { C.running = true; C.times = []; C.lastAt = t; changed(); return; }
    if (st === 0xfc) { C.running = false; changed(); return; }
    if (st === 0xf2) { C.ticks = ((d[2] << 7) | d[1]) * 6; C.times = []; if (M.onseek) M.onseek(C.ticks / 24); return; }
    if (st >= 0xf0) return;
    const type = st & 0xf0, ch = (st & 0x0f) + 1;
    if (type === 0x90 || type === 0x80) {
      const on = type === 0x90 && d[2] > 0, note = d[1], vel = d[2] / 127, key = ch + ':' + note;
      if (on) M.held.set(key, vel); else M.held.delete(key);
      const ev = { type: 'note', on, ch, note, vel: on ? vel : 0, src: 'live' };
      M.last = (on ? 'Note ' : 'Note off ') + noteName(note) + ' · ch ' + ch + (on ? ' · vel ' + d[2] : '');
      if (on && M.learn) { const f = M.learn; M.learn = null; f(ev); }
      emit(ev);
    } else if (type === 0xb0) {
      const cc = d[1], value = d[2] / 127;
      M.cc[(ch - 1) * 128 + cc] = value;
      M.last = 'CC ' + cc + ' · ch ' + ch + ' · ' + d[2];
      const ev = { type: 'cc', ch, cc, value, src: 'live' };
      if (M.learn) { const f = M.learn; M.learn = null; f(ev); }
      emit(ev);
    }
  }

  function wire() {
    if (!M.access) return;
    M.inputs = [];
    M.access.inputs.forEach((inp) => {
      M.inputs.push({ id: inp.id, name: inp.name });
      inp.onmidimessage = (M.want === 'all' || M.want === inp.id || M.want === inp.name) ? onMsg : null;
    });
    M.status = M.inputs.length ? 'Connected · ' + M.inputs.length + (M.inputs.length > 1 ? ' inputs' : ' input') : 'Connected, but no MIDI inputs. Is the IAC bus on?';
    changed();
  }
  M.connect = async () => {
    if (!M.supported) { M.status = 'This browser has no MIDI. Use Chrome or Edge.'; changed(); return false; }
    if (M.access) { wire(); return true; }
    M.status = 'Asking for MIDI…'; changed();
    try {
      M.access = await navigator.requestMIDIAccess({ sysex: false });
      M.access.onstatechange = () => wire();
      wire();
      return true;
    } catch (e) { M.status = 'MIDI was not allowed.'; changed(); return false; }
  };
  M.receive = onMsg;                    // a message as if it came in (tests, and later other sources)
  M.choose = (id) => { M.want = id || 'all'; wire(); };
  M.ccValue = (ch, cc) => {
    if (!ch) { let v = 0; for (let c = 0; c < 16; c++) v = Math.max(v, M.cc[c * 128 + cc]); return v; }
    return M.cc[(ch - 1) * 128 + cc];
  };
  return M;
}

/* Ableton's names: middle C (60) is C3 */
const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (n) => NN[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 2);
