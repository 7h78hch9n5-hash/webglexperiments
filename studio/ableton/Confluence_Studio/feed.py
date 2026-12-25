"""What the studio wants to know about the Live set. It only reads: nothing here changes anything in Live.

To the studio:
  { hello, live }                                   once, on connecting
  { tracks: [{ name, color, midi, audio, group }] } on connecting and when they change
  { t: beat, tempo, play }                          the song's place, about 50 times a second while it plays
  { arr: name, clips: [clip] }                      a followed track's MIDI clips in the Arrangement, when they change
  { ses: name, clip | null }                        the Session clip that plays on it now: clip + at (its place) at the beat b, from (the beat it began)
  { lv: { name: 0..1 } }                            followed tracks' meters
  clip = { a, z (song beats, Arrangement only), ls, le, loop, sm, n: [[start, length, pitch, velocity 0..1]] }
From the studio:
  { follow: { notes: [names], levels: [names] } }"""


def _same(a, b):
    return abs(a - b) < 0.02


class Feed(object):
    def __init__(self, song, send, version=""):
        self.song, self.send, self.version = song, send, version      # song: a function that gives the Live set
        self.notes, self.levels = {}, {}                                # client -> the names it follows
        self.reset()

    def reset(self):
        self.count, self.last, self.tracks, self.arr, self.ses, self.lv = 0, None, None, {}, {}, None

    def opened(self, client):
        self.send({"hello": 1, "live": self.version}, client)
        self.reset()                      # everything again, for everyone: simple, and it is little

    def closed(self, client):
        self.notes.pop(client, None)
        self.levels.pop(client, None)

    def message(self, client, m):
        f = m.get("follow") if isinstance(m, dict) else None
        if isinstance(f, dict):
            self.notes[client] = set(str(x) for x in f.get("notes") or [])
            self.levels[client] = set(str(x) for x in f.get("levels") or [])
            self.arr, self.ses = {}, {}

    def _named(self, names):
        """the tracks of those names; of two with the same name, the first"""
        out = {}
        if names:
            for t in self.song().tracks:
                if t.name in names and t.name not in out:
                    out[t.name] = t
        return out

    def tick(self):
        song = self.song()
        now = (round(song.current_song_time, 4), round(song.tempo, 3), bool(song.is_playing))
        if now != self.last or self.count % 50 == 0:
            self.last = now
            self.send({"t": now[0], "tempo": now[1], "play": now[2]})
        if self.count % 25 == 0:
            self._tracks(song)
        notes = self._named(set().union(*self.notes.values()) if self.notes else set())
        for name, t in notes.items():
            if t.has_midi_input:
                self._session(name, t, now)
                if self.count % 50 == 0:
                    self._arrangement(name, t)
        self._meters(self._named(set().union(*self.levels.values()) if self.levels else set()))
        self.count += 1

    def _tracks(self, song):
        l = [{"name": t.name, "color": "#%06x" % (t.color & 0xFFFFFF), "midi": bool(t.has_midi_input), "audio": bool(t.has_audio_output), "group": bool(t.is_foldable)} for t in song.tracks]
        if l != self.tracks:
            self.tracks = l
            self.send({"tracks": l})

    def _clip(self, c):
        a, z = min(c.start_marker, c.loop_start), max(c.end_marker, c.loop_end)
        got = c.get_notes_extended(0, 128, a, max(0.01, z - a))
        n = sorted([round(x.start_time, 4), round(x.duration, 4), x.pitch, round(x.velocity / 127.0, 3)] for x in got if not x.mute)
        return {"ls": c.loop_start, "le": c.loop_end, "loop": bool(c.looping), "sm": c.start_marker, "n": n}

    def _arrangement(self, name, t):
        l = []
        for c in t.arrangement_clips:
            if c.is_midi_clip and not c.muted:
                d = self._clip(c)
                d["a"], d["z"] = c.start_time, c.end_time
                l.append(d)
        if self.arr.get(name) != l:
            self.arr[name] = l
            self.send({"arr": name, "clips": l})

    def _session(self, name, t, now):
        """the clip playing from the Session, if any (a track without one plays its Arrangement)"""
        i = t.playing_slot_index if hasattr(t, "playing_slot_index") else -1
        c = t.clip_slots[i].clip if i >= 0 and now[2] else None
        was = self.ses.get(name, "new")
        if c is None or not c.is_midi_clip or c.muted:
            # stopped by hand in the Session: silent, not back to the Arrangement
            state = "off" if i == -2 or (c is not None) or getattr(t, "back_to_arranger", False) else None
            if was != state:
                self.ses[name] = state
                self.send({"ses": name, "clip": None, "off": state == "off"})
            return
        at, shift = c.playing_position, c.playing_position - now[0]
        span = c.loop_end - c.loop_start if c.looping else 0
        if isinstance(was, dict) and was["i"] == i and self.count % 25:
            d = shift - was["shift"]
            d = d - span * round(d / span) if span > 0 else d
            if _same(d, 0):
                return
        clip = self._clip(c)
        moved = not isinstance(was, dict) or was["i"] != i or was["clip"] != clip
        if not moved:
            d = shift - was["shift"]
            moved = not _same(d - span * round(d / span) if span > 0 else d, 0)
        if moved:
            self.ses[name] = {"i": i, "clip": clip, "shift": shift}
            self.send({"ses": name, "clip": dict(clip, at=round(at, 4), b=now[0], **{"from": round(c.start_time, 4)})})

    def _meters(self, tracks):
        l = {}
        for name, t in tracks.items():
            l[name] = round(max(t.output_meter_left, t.output_meter_right), 3) if t.has_audio_output else 0
        if l and l != self.lv:
            self.lv = l
            self.send({"lv": l})
