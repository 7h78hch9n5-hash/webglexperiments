'use strict';
/* Time Trails: how the filming camera moved, worked out from the clip itself, so that everything stands still in space but what really moved.
   For every frame: spots of the background are found again in the next picture (Lucas-Kanade on three sizes), and the camera's move is the one
   that carries their 3D places onto where they are now (Gauss-Newton, spots that disagree count for little). The depth guess of each frame has a
   size of its own; the same spots tell how much to scale it. Plain sums on plain arrays: no library. */
window.Trails = window.Trails || {};
(() => {
const half = (a, w, h) => { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; o[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; } return { a: o, w: W, h: H }; };
const at = (p, x, y) => { const X = Math.max(0, Math.min(p.w - 1.001, x)), Y = Math.max(0, Math.min(p.h - 1.001, y)), i = X | 0, j = Y | 0, u = X - i, v = Y - j, k = j * p.w + i; return (p.a[k] * (1 - u) + p.a[k + 1] * u) * (1 - v) + (p.a[k + p.w] * (1 - u) + p.a[k + p.w + 1] * u) * v; };
const pyramid = (a, w, h) => { const p = [{ a, w, h }]; for (let i = 0; i < 3; i++) p.push(half(p[i].a, p[i].w, p[i].h)); return p; };
const median = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

// spots with structure in both directions, spread evenly: the best one of each tile
function spots(p, ok, tile) {
  const { a, w, h } = p, out = [];
  for (let ty = 8; ty < h - 8 - tile; ty += tile) for (let tx = 8; tx < w - 8 - tile; tx += tile) {
    let best = 2e-4, bx = 0, by = 0;
    for (let y = ty; y < ty + tile; y += 2) for (let x = tx; x < tx + tile; x += 2) {
      if (!ok[y * w + x]) continue; let xx = 0, yy = 0, xy = 0;
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const k = (y + v) * w + x + u, gx = a[k + 1] - a[k - 1], gy = a[k + w] - a[k - w]; xx += gx * gx; yy += gy * gy; xy += gx * gy; }
      const e = ((xx + yy) - Math.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 98; if (e > best) { best = e; bx = x; by = y; }
    }
    if (bx) out.push([bx, by]);
  }
  return out;
}
// where a spot of picture P is in picture Q
function follow(P, Q, x, y, gx, gy) {
  let dx = gx / 8, dy = gy / 8; const R = 5;
  for (let l = 3; l >= 0; l--) {
    const p = P[l], q = Q[l], px = x / (1 << l), py = y / (1 << l); let xx = 0, yy = 0, xy = 0; const I = [], X = [], Y = [];
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const a = px + u, b = py + v, ix = (at(p, a + 1, b) - at(p, a - 1, b)) / 2, iy = (at(p, a, b + 1) - at(p, a, b - 1)) / 2; I.push(at(p, a, b)); X.push(ix); Y.push(iy); xx += ix * ix; yy += iy * iy; xy += ix * iy; }
    const D = xx * yy - xy * xy; if (D < 1e-9) return null;
    for (let n = 0; n < 12; n++) { let bx = 0, by = 0, k = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++, k++) { const e = I[k] - at(q, px + u + dx, py + v + dy); bx += e * X[k]; by += e * Y[k]; } const sx = (yy * bx - xy * by) / D, sy = (xx * by - xy * bx) / D; dx += sx; dy += sy; if (sx * sx + sy * sy < 1e-4) break; }
    if (l) { dx *= 2; dy *= 2; } else { let e = 0, k = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++, k++) e += Math.abs(I[k] - at(q, px + u + dx, py + v + dy)); if (e / k > .09) return null; }
  }
  const X = x + dx, Y = y + dy; return X > 6 && Y > 6 && X < P[0].w - 7 && Y < P[0].h - 7 ? [X, Y] : null;
}
const mul = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
const turn = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const flip = R => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
function small(w) { const a = Math.hypot(...w); if (a < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; const [x, y, z] = w.map(v => v / a), c = Math.cos(a), s = Math.sin(a), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; }
function solve(A, b) { const n = b.length; for (let i = 0; i < n; i++) { let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; [A[i], A[m]] = [A[m], A[i]];[b[i], b[m]] = [b[m], b[i]]; if (Math.abs(A[i][i]) < 1e-12) return null; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c]; b[i] /= A[i][i]; } return b; }
// the move (R, t) that takes the points X onto the places q in the new picture, in pixels round the middle; f = the lens in pixels
function move(X, q, f, R, t) {
  let left = 0;
  for (let n = 0; n < 25; n++) {
    const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = new Array(6).fill(0), es = []; const rows = [];
    for (let i = 0; i < X.length; i++) { const p = turn(R, X[i]), x = p[0] + t[0], y = p[1] + t[1], z = p[2] + t[2]; if (z < .02) continue; const u = f * x / z - q[i][0], v = f * y / z - q[i][1]; es.push(Math.hypot(u, v)); rows.push([p, x, y, z, u, v]); }
    if (rows.length < 12) return null; const s = Math.max(.25, median(es) * 1.5); left = median(es);
    for (let i = 0; i < rows.length; i++) {
      const [p, x, y, z, u, v] = rows[i], w = 1 / (1 + (es[i] / s) ** 2) ** 2, a = f / z, g = -f * x / z / z, h = -f * y / z / z;
      const J1 = [g * p[1], a * p[2] - g * p[0], -a * p[1], a, 0, g], J2 = [-a * p[2] + h * p[1], -h * p[0], a * p[0], 0, a, h];
      for (let r = 0; r < 6; r++) { b[r] -= w * (J1[r] * u + J2[r] * v); for (let c = 0; c < 6; c++) A[r][c] += w * (J1[r] * J1[c] + J2[r] * J2[c]); }
    }
    for (let r = 0; r < 6; r++) A[r][r] *= 1.0001; const d = solve(A, b); if (!d) return null; R = mul(small(d.slice(0, 3)), R); t = t.map((v, i) => v + d[3 + i]); if (Math.hypot(...d) < 1e-7) break;
  }
  return { R, t, left };
}

/* one frame after another: add({ grey, inv, mask }) at w x h (inv = 1 / distance, 0 = endlessly far). Each comes back with .R, .T (from its own space into the
   space of the first frame) and .scale (what its distances are multiplied by) */
Trails.createTracker = (w, h, f) => {
  let was = null, moved = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] }; const tile = Math.max(8, Math.round(Math.sqrt(w * h / 700)));
  const dist = (F, x, y) => 1 / Math.max(1e-4, at({ a: F.inv, w, h }, x, y));
  return F => {
    const P = pyramid(F.grey, w, h), ok = new Uint8Array(w * h); let top = 0; for (let i = 0; i < w * h; i++) if (F.inv[i] > top) top = F.inv[i];
    for (let i = 0; i < w * h; i++) ok[i] = F.mask[i] < .04 && F.inv[i] > top * .035 ? 1 : 0;
    const now = { P, inv: F.inv, ok, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], T: [0, 0, 0], scale: 1, left: 0, seen: 0 };
    if (was) {
      const X = [], q = [], raw = [];
      for (const [x, y] of spots(was.P[0], was.ok, tile)) {
        const z = dist(was, x, y) * was.scale, p = [(x - w / 2) / f * z, (y - h / 2) / f * z, z], g = turn(moved.R, p), gz = g[2] + moved.t[2], gx = (g[0] + moved.t[0]) / gz * f + w / 2 - x, gy = (g[1] + moved.t[1]) / gz * f + h / 2 - y;
        const to = follow(was.P, P, x, y, gx, gy); if (!to || !ok[(to[1] | 0) * w + (to[0] | 0)]) continue; X.push(p); q.push([to[0] - w / 2, to[1] - h / 2]); raw.push(dist(F, to[0], to[1]));
      }
      let m = X.length >= 12 && move(X, q, f, moved.R, moved.t); if (m && (Math.hypot(...m.t) > 3 || m.R[8] < .9)) m = null;
      if (m) {
        moved = { R: m.R, t: m.t }; now.left = m.left; now.seen = X.length;
        now.scale = median(X.map((p, i) => (turn(m.R, p)[2] + m.t[2]) / raw[i])); now.scale = now.scale * .97 + .03 * (Trails.keepScale || 1);          // held near 1, or small mistakes would add up
      } else now.scale = was.scale;
      const Ri = flip(m ? m.R : [1, 0, 0, 0, 1, 0, 0, 0, 1]), ti = turn(Ri, (m ? m.t : [0, 0, 0]).map(v => -v)); now.R = mul(was.R, Ri); now.T = turn(was.R, ti).map((v, i) => v + was.T[i]);
    }
    was = now; return { R: now.R, T: now.T, scale: now.scale, left: now.left, seen: now.seen };
  };
};
Trails.m3 = { mul, turn, flip, small, median };
})();
