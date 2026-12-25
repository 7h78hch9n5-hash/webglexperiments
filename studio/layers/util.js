/* Small helpers the experiment layers share. */

/* a number 0..1 from any number, the same every time (so a variation picked from the clock's time repeats in a render) */
export const hash1 = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/* the pointer in Interact mode, eased: step() gives where the picture leans, -0.5..0.5 each way, times how much it follows.
   The pointer comes as u, v (0..1 across the picture from the top left); with no pointer it rests in the middle. On a jump of the
   clock it snaps to where it is heading, so a render does not start with an ease. */
export function follower() {
  const at = [0, 0], cur = [0, 0];
  return {
    pointer(e) { if (!e) return; at[0] = Math.max(-0.5, Math.min(0.5, (e.x == null ? 0.5 : e.x) - 0.5)); at[1] = Math.max(-0.5, Math.min(0.5, 0.5 - (e.y == null ? 0.5 : e.y))); },
    step(f, amt) {
      const k = f.jumped ? 1 : 1 - Math.exp(-(f.dt || 0) * 3);
      cur[0] += (at[0] * amt - cur[0]) * k; cur[1] += (at[1] * amt - cur[1]) * k;
      return [cur[0], cur[1]];
    },
  };
}

/* a running phase (time × speed added up frame by frame): on a jump it is set to clock time × speed, so scrubbing, looping
   and renders show a moment the same way (a speed that moved on the way is taken as it is now) */
export function phase() {
  let p = 0;
  return { step(f, speed) { if (f.jumped) p = f.t * speed; else p += (f.dt || 0) * speed; return p; }, get v() { return p; } };
}

/* has any setting changed since the last frame? A layer that keeps its last frames stands still while the clock does; with this it
   notices a setting changed meanwhile and makes its picture again */
export function watch() {
  let was = '';
  return (values) => { let k = ''; for (const n in values) if (n[0] !== '_') k += values[n] + ';'; const c = k !== was; was = k; return c; };
}

/* a camera's lens (its upright angle in degrees) on this canvas: on one narrower than 16:9 it opens up until as much shows from
   side to side as at 16:9, so the view shrinks with the canvas instead of being cut off */
export const lens = (deg, H, ref) => (ref < H - 0.5 ? Math.min(Math.max(deg, 140), 2 * Math.atan(Math.tan(deg * Math.PI / 360) * H / ref) * 180 / Math.PI) : deg);
