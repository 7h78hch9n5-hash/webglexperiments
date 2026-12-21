/* The studio's one clock. Everything that moves reads it: layers, effects, LFOs, the timeline.
   Live it follows real time (or, later, Ableton's MIDI clock); a render steps it one frame at a time, so a video is exact. */

export const clock = {
  t: 0,            // seconds since the start, paused time not counted
  dt: 0,           // seconds since the last frame (0 while paused)
  beats: 0,        // beats since the start, at the tempo as it was along the way
  tempo: 120,
  playing: true,
  frame: 0,
  rendering: false,
  _last: 0,

  /* live: called once per animation frame with the browser's time */
  tick(now) {
    const real = this._last ? Math.min((now - this._last) / 1000, 0.1) : 0;
    this._last = now;
    this.advance(this.playing ? real : 0);
  },
  /* render: one exact step */
  advance(dt) {
    this.dt = dt;
    this.t += dt;
    this.beats += dt * this.tempo / 60;
    this.frame++;
  },
  seek(t) { this.t = Math.max(0, t); this.beats = this.t * this.tempo / 60; },
  get bar() { return Math.floor(this.beats / 4); },
};
