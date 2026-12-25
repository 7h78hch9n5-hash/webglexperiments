/* The studio's one clock. Everything that moves reads it: layers, effects, modulation, the timeline.
   Live it follows real time, or Ableton's MIDI clock (sync), or a playing sound file (follow); a render steps it one frame at a
   time, so a video is exact. */

export const clock = {
  t: 0,            // seconds since the start, paused time not counted
  dt: 0,           // seconds since the last frame (0 while paused)
  beats: 0,        // beats since the start, at the tempo as it was along the way
  tempo: 120,
  playing: true,
  frame: 0,
  rendering: false,
  jumped: false,   // true for the one frame after a restart or a seek (players start again from there)
  sync: null,      // { beatsAt(now), tempo, running } while following a MIDI clock (core/midi.js)
  follow: null,    // () => seconds or null: a playing sound file sets the time
  _last: 0,
  _jump: false,

  /* live: called once per animation frame with the browser's time */
  tick(now) {
    const real = this._last ? Math.min((now - this._last) / 1000, 0.1) : 0;
    this._last = now;
    this.jumped = this._jump; this._jump = false;
    const S = this.sync;
    if (S) {
      // Ableton leads: its clock says where the beat is and how fast; it starts and stops us
      this.playing = S.running;
      const b = S.beatsAt(now);
      if (this._syncWas !== S) { this._syncWas = S; this.beats = b; this._jump = true; }   // just started following: take its beat
      if (S.tempo > 0) this.tempo = S.tempo;
      const db = this.playing ? Math.max(0, b - this.beats) : 0;
      this.dt = this.playing ? real : 0;
      this.t += this.dt;
      this.beats += db;
      this.frame++;
      return;
    }
    this._syncWas = null;
    const f = this.playing && this.follow ? this.follow() : null;
    if (f != null && !this.jumped) {
      const d = f - this.t;
      if (d >= 0 && d < 0.25) { this.advance(d); return; }   // the sound's own clock, smooth enough
      if (Math.abs(d) >= 0.25) { this.seek(f); this.dt = 0; this.frame++; return; }
    }
    this.advance(this.playing ? real : 0);
  },
  /* render: one exact step */
  advance(dt) {
    this.dt = dt;
    this.t += dt;
    this.beats += dt * this.tempo / 60;
    this.frame++;
  },
  seek(t) { this.t = Math.max(0, t); this.beats = this.t * this.tempo / 60; this._jump = true; },
  seekBeats(b) { this.beats = Math.max(0, b); this.t = this.beats * 60 / this.tempo; this._jump = true; },
  restart() { this.seek(0); },
  get bar() { return Math.floor(this.beats / 4); },
};
