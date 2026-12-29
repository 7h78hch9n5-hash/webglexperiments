/* Tracker: boxes that lock onto things in the picture and follow them, like a camera tracker, with labels and lines between them,
   and a blur or darkening outside the boxes. From the gallery's Tracker (kit/tracker.js). Every other frame a small copy of the
   picture is read back; its bright spots, dark spots or what moved are what the boxes can lock onto. It remembers what it follows,
   so a jump of the clock starts it afresh; shapes and numbers come from each box's place in the count, never from chance. */
import { program, target, draw, uploadCanvas } from '../core/gl.js';
import { HEAD, pct, offOr, sl, ch, seg, sub, times, px, px0 } from './common.js';
import { FS_OVER } from './gridlines.js';
import { hash } from './when.js';

const FS_BLUR = HEAD + 'uniform vec2 uDir;\nvoid main(){ vec2 p=gl_FragCoord.xy/uRes; vec4 c=vec4(0.); float s=0.; for(int i=-6;i<=6;i++){ float f=float(i)/6., w=exp(-2.*f*f); c+=w*texture(uTex,p+uDir*float(i)); s+=w; } o=c/s; }';
const FS_OUT = HEAD + 'uniform sampler2D uB;\nuniform vec4 uBox[64];\nuniform int uN;\nuniform vec4 uK;\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes, y=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); float m=0.; for(int k=0;k<64;k++){ if(k>=uN) break; vec4 b=uBox[k]; vec2 d=abs(y-b.xy)-b.zw; float sd=length(max(d,0.))+min(max(d.x,d.y),0.); m=max(m,1.-smoothstep(0.,uK.x,sd)); }\n' +
  '  vec4 a=texture(uTex,p), s=texture(uB,p); s.rgb=uK.y<0.?s.rgb*(1.+uK.y):s.rgb+(s.a-min(s.rgb,s.a))*uK.y; o=mix(s,a,m); }';
const GW = 112, n0 = (v) => String(Math.round(v)), linked = (v) => v.links !== 'off', outer = (v) => v.blur > 0 || Math.abs(v.light) > 0.005;

export default {
  kind: 'tracker', name: 'Tracker', marks: true, feeds: true, group: 'Graphics',
  rows: [
    Object.assign(ch('src', 'Lock onto', 'bright', [['bright', 'Bright spots'], ['move', 'Movement'], ['dark', 'Dark spots'], ['any', 'Anywhere']]), { things: true }),       // (things: and what the layers offer: Splat Tide's lasers, Threshold's peaks…)
    seg('pick', 'Pick', 'strong', [['strong', 'Strongest first'], ['random', 'At random']]),
    sl('count', 'Targets', 1, 64, 1, 8, n0), sl('thr', 'Only above', 0, 1, 0.01, 0.25, pct, 'How strong a spot must be: how bright, or how much it moved.'),
    sl('space', 'Spacing', 1, 4, 1, 2, n0, 'How far round a spot must be weaker for it to count.'),
    sl('hold', 'Hold', 0, 20, 0.1, 0, (v) => (v < 0.05 ? 'until lost' : v.toFixed(1) + ' s'), 'How long a box stays locked before it lets go and finds something new.'),
    sl('follow', 'Follow', 1, 40, 0.5, 14, (v) => v.toFixed(1), 'How tightly boxes follow. Low: they glide behind.'), sl('reach', 'Search', 20, 400, 5, 110, px0, 'How far a target may jump between looks and still be the same one.'),
    sub('Look'),
    ch('style', 'Style', 'corners', [['corners', 'Corners'], ['box', 'Box'], ['boxcross', 'Box and cross'], ['cross', 'Cross mark'], ['labels', 'Labels only']]),
    seg('shape', 'Shape', 'mixed', [['square', 'Squares'], ['rect', 'Rectangles'], ['mixed', 'Both']]),
    sl('ratio', 'Longest rectangle', 1.3, 10, 0.1, 5, (v) => v.toFixed(1) + ' : 1', '', (v) => v.shape !== 'square'),
    sl('size', 'Size', 8, 400, 1, 70, px0), sl('lw', 'Line width', 0.5, 8, 0.05, 1.8, px), sl('op', 'Opacity', 0.05, 1, 0.01, 0.9, pct),
    { type: 'color', colors: [{ k: 'col', label: 'Colour', value: '#ffffff' }] },
    seg('label', 'Labels', 'data', [['none', 'None'], ['id', 'Number'], ['data', 'With data']]), sl('text', 'Text size', 8, 40, 0.5, 14, px, '', (v) => v.label !== 'none' || v.readout === 'on' || v.style === 'labels'),
    seg('acquire', 'Lock-on', 'blink', [['none', 'Instant'], ['blink', 'Snap and blink']], 'A new box closes in from wide and blinks as it locks.'),
    seg('readout', 'Readout', 'on', [['off', 'Off'], ['on', 'On']], 'A small status line in the corner.'),
    sub('Network'),
    ch('links', 'Lines', 'off', [['off', 'Off'], ['nearest', 'To nearest'], ['chain', 'Chain'], ['all', 'All in reach']]),
    sl('linkk', 'Links each', 1, 6, 1, 2, n0, '', (v) => v.links === 'nearest'), sl('linkreach', 'Reach', 30, 2000, 5, 600, px0, '', linked),
    seg('dash', 'Line style', 'solid', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']], '', linked), sl('linkw', 'Lines', 0.2, 3, 0.05, 1, times, 'Their width, against the boxes\'.', linked), sl('linkop', 'Line opacity', 0.05, 1, 0.01, 0.75, pct, '', linked),
    sub('Outside the boxes'),
    sl('blur', 'Blur', 0, 100, 0.5, 0, offOr(px0), 'Everything outside the boxes goes out of focus.'),
    sl('light', 'Light', -1, 1, 0.01, 0, (v) => (Math.abs(v) < 0.005 ? 'as is' : (v > 0 ? 'brighter ' : 'darker ') + Math.round(Math.abs(v) * 100) + '%'), 'Everything outside the boxes gets brighter or darker.'),
    sl('win', 'Clear area', 0.5, 3, 0.01, 1, times, 'How big the sharp window is: 1× = the box itself.', outer), sl('soft', 'Soft edge', 0, 200, 1, 0, offOr(px0), '', outer),
  ],
  create(host) {
    const gl = host.gl, over = program(gl, FS_OVER, 'tracker'), blur = program(gl, FS_BLUR, 'tracker-blur'), out = program(gl, FS_OUT, 'tracker-out');
    const tex = gl.createTexture(), cv = document.createElement('canvas'), g = cv.getContext('2d'), BOX = new Float32Array(256);
    let small = null, T = null, tracks, cand, next, n, clock, prev;
    const reset = () => { tracks = []; cand = []; next = 1; n = 0; clock = 0; prev = null; }; reset();
    /* the spots it can lock onto: local peaks of a score over a small copy of the picture */
    function look(src, v) {
      const gh = Math.max(8, Math.round(GW * src.h / src.w)), N = GW * gh;
      if (!small) small = target(gl, GW, gh, {}); if (small.h !== gh) { small.resize(GW, gh); prev = null; }
      host.engine.blit(src, small);
      const d = new Uint8Array(N * 4), l = new Float32Array(N), S = new Float32Array(N), m = v.src;
      gl.bindFramebuffer(gl.FRAMEBUFFER, small.fb); gl.readPixels(0, 0, GW, gh, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let y = 0; y < gh; y++) for (let x = 0; x < GW; x++) { const i = y * GW + x, j = ((gh - 1 - y) * GW + x) * 4; l[i] = (d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114) / 255; }
      for (let i = 0; i < N; i++) S[i] = m === 'move' ? (prev ? Math.min(1, Math.abs(l[i] - prev[i]) * 4) : 0) : m === 'dark' ? 1 - l[i] : m === 'any' ? 0.5 + 0.5 * hash(i, 61) : l[i];
      prev = l; cand = [];
      const r = Math.max(1, Math.round(v.space)), sx = src.w / GW, sy = src.h / gh;
      for (let y = r; y < gh - r; y++) for (let x = r; x < GW - r; x++) {
        const s = S[y * GW + x]; if (s < v.thr) continue; let peak = true;
        for (let j = -r; j <= r && peak; j++) for (let k = -r; k <= r; k++) if ((j || k) && S[(y + j) * GW + x + k] > s) { peak = false; break; }
        if (peak) cand.push({ x: (x + 0.5) * sx, y: (y + 0.5) * sy, w: s, l: l[y * GW + x], r: hash(y * GW + x, 62) });
      }
    }
    function step(src, f, v) {
      const u = f.unit, dt = f.dt; n++; clock += dt;
      const things = /^(bright|move|dark|any)$/.test(v.src) || !f.things ? null : f.things(v.src);
      if (things) cand = things.filter((q) => q.w >= v.thr).map((q, i) => ({ x: q.x, y: q.y, w: q.w, l: q.w, tid: q.id, r: hash(i, 62) }));
      else if (n % 2 === 0 || !cand.length || cand[0].tid != null) look(src, v);
      const W = src.w, H = src.h, mg = 0.04 * Math.min(W, H), pts = cand.filter((q) => q.x > mg && q.x < W - mg && q.y > mg && q.y < H - mg).map((q) => Object.assign({ used: false }, q));
      pts.sort(v.pick === 'random' ? (a, b) => b.r - a.r : (a, b) => b.w - a.w);
      const R = v.reach * u;
      tracks.forEach((t) => {                                                 // each box stays on the nearest spot to where it was
        let best = null, bd = R * R;
        for (const q of pts) { if (q.used || (q.tid != null && q.tid !== t.tid)) continue; const e = (q.x - t.tx) ** 2 + (q.y - t.ty) ** 2; if (e < bd) { bd = e; best = q; } }
        if (best && !t.release) { best.used = true; t.tx = best.x; t.ty = best.y; t.l = best.l; t.lost = 0; } else t.lost += dt;
        if (v.hold > 0.05 && clock - t.born > v.hold) t.release = true;
      });
      tracks = tracks.filter((t) => t.lost < 0.25 && !t.release);
      const want = Math.round(v.count), sep = Math.max(v.size * 1.6, 100) * u;
      if (tracks.length > want) tracks.length = want;
      for (const q of pts) {
        if (tracks.length >= want) break;
        if (q.used || tracks.some((t) => (t.tx - q.x) ** 2 + (t.ty - q.y) ** 2 < sep * sep * (q.tid != null ? 0.1 : 1))) continue;
        q.used = true; const id = next++;
        tracks.push({ id, tid: q.tid, x: q.x, y: q.y, tx: q.x, ty: q.y, l: q.l, born: clock, lost: 0, release: false });
      }
      const k = 1 - Math.exp(-dt * v.follow); tracks.forEach((t) => { t.x += (t.tx - t.x) * k; t.y += (t.ty - t.y) * k; });
    }
    function paint(W, H, f, v) {
      const u = f.unit;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      g.clearRect(0, 0, W, H); g.strokeStyle = g.fillStyle = v.col; g.lineWidth = v.lw * u; g.lineCap = 'square'; g.font = v.text * u + 'px ui-monospace, Menlo, monospace'; g.textBaseline = 'bottom';
      const labels = [], vis = [], boxes = []; let locked = 0;
      tracks.forEach((t) => {
        const a = v.acquire === 'blink' ? Math.min(1, (clock - t.born) / 0.35) : 1, grow = 1 + 1.6 * (1 - a) * (1 - a), alpha = v.op * (a < 1 && Math.floor(a * 7) % 2 ? 0.25 : 1); if (a >= 1) locked++;
        const long = 1.25 + (Math.max(1.3, v.ratio) - 1.25) * Math.pow(hash(t.id, 63), 1.6), ar = v.shape === 'square' || (v.shape === 'mixed' && hash(t.id, 64) < 0.4) ? 1 : long, tall = hash(t.id, 65) < 0.35;
        let w = v.size * u * grow, h = w; if (tall) h *= ar; else w *= ar;
        const x = t.x - w / 2, y = t.y - h / 2, only = v.style === 'labels';
        boxes.push([t.x, t.y, w / 2 * v.win, h / 2 * v.win]); vis.push({ t, w: only ? 6 * u : w, h: only ? 6 * u : h, alpha });
        g.globalAlpha = alpha; g.beginPath();
        if (v.style === 'corners') { const c = Math.min(w, h) * 0.28; [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([cx, cy, sx, sy]) => { g.moveTo(cx + sx * c, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + sy * c); }); }
        if (v.style === 'box' || v.style === 'boxcross') g.rect(x, y, w, h);
        if (v.style === 'boxcross' || v.style === 'cross') { const c = Math.min(w, h) * (v.style === 'cross' ? 0.5 : 0.18); g.moveTo(t.x - c, t.y); g.lineTo(t.x + c, t.y); g.moveTo(t.x, t.y - c); g.lineTo(t.x, t.y + c); }
        g.stroke(); if (only) g.fillRect(t.x - 2 * u, t.y - 2 * u, 4 * u, 4 * u);
        if (v.label !== 'none' || only) {                                      // unless it would land on one already drawn
          let s = 'T' + String(t.id % 100).padStart(2, '0'); if (v.label === 'data') s += '  X' + Math.round(t.x / u) + ' Y' + Math.round(t.y / u) + '  L' + t.l.toFixed(2);
          const lw = g.measureText(s).width, lh = v.text * 1.15 * u, lx = only ? t.x + 7 * u : x, by = only ? t.y - 5 * u : y - 4 * u, ly = by - lh;
          if (!labels.some((r) => lx < r[0] + r[2] && lx + lw > r[0] && ly < r[1] + r[3] && ly + lh > r[1])) { g.fillText(s, lx, by); labels.push([lx, ly, lw, lh]); }
        }
      });
      if (linked(v) && vis.length > 1) {
        const reach = v.linkreach * u, pairs = new Set(), list = [], d2 = (i, j) => (vis[i].t.x - vis[j].t.x) ** 2 + (vis[i].t.y - vis[j].t.y) ** 2;
        const add = (i, j) => { const k = Math.min(i, j) + ',' + Math.max(i, j); if (!pairs.has(k)) { pairs.add(k); list.push([i, j]); } };
        if (v.links === 'chain') { const left = vis.map((_, i) => i); let c = left.shift(); while (left.length) { let b = 0; for (let i = 1; i < left.length; i++) if (d2(c, left[i]) < d2(c, left[b])) b = i; const q = left.splice(b, 1)[0]; if (d2(c, q) <= reach * reach) add(c, q); c = q; } }
        else vis.forEach((_, i) => { const o = vis.map((__, j) => j).filter((j) => j !== i && d2(i, j) <= reach * reach).sort((a, b) => d2(i, a) - d2(i, b)); (v.links === 'all' ? o : o.slice(0, Math.round(v.linkk))).forEach((j) => add(i, j)); });
        const exit = (q, dx, dy) => Math.min(dx ? (q.w / 2 + 2 * u) / Math.abs(dx) : 1e9, dy ? (q.h / 2 + 2 * u) / Math.abs(dy) : 1e9);     // a line starts at the box's edge
        g.setLineDash(v.dash === 'dashed' ? [9 * u, 6 * u] : v.dash === 'dotted' ? [1.5 * u, 6 * u] : []); g.lineWidth = v.lw * u * v.linkw;
        list.forEach(([i, j]) => { const A = vis[i], B = vis[j], dx = B.t.x - A.t.x, dy = B.t.y - A.t.y, a = exit(A, dx, dy), b = exit(B, dx, dy); if (Math.hypot(dx, dy) < 1 || a + b >= 1) return;
          g.globalAlpha = Math.min(A.alpha, B.alpha) * v.linkop; g.beginPath(); g.moveTo(A.t.x + dx * a, A.t.y + dy * a); g.lineTo(B.t.x - dx * b, B.t.y - dy * b); g.stroke(); });
        g.setLineDash([]);
      }
      if (v.readout === 'on') { g.globalAlpha = v.op * 0.9; g.fillText('TRK ' + String(locked).padStart(2, '0') + '/' + String(Math.round(v.count)).padStart(2, '0') + '  F' + String(Math.max(0, Math.round(f.t * 60))).padStart(6, '0'), 24 * u, H - 20 * u); }
      g.globalAlpha = 1; return boxes;
    }
    return {
      render(src, dst, f, v) {
        const W = src.w, H = src.h;
        if (f.jumped || (T && (T.w !== W || T.h !== H))) reset();
        if (f.dt > 0 || !n) step(src, f, v);
        const boxes = paint(W, H, f, v); uploadCanvas(gl, tex, cv);
        if (!T) T = { w: 0 }; if (T.w !== W || T.h !== H) { ['full', 'a', 'b'].forEach((k) => { if (T[k]) T[k].dispose(); T[k] = null; }); T.w = W; T.h = H; }
        let pic = src;
        if (outer(v)) {
          const R = v.blur * f.unit; let soft = src;
          if (R > 0.5) {                                                       // blurred small: at a half or a quarter of the size, 13 taps each way
            const s = R >= 12 ? 4 : 2, w = Math.ceil(W / s), h = Math.ceil(H / s);
            if (!T.a) { T.a = target(gl, w, h, { float: true }); T.b = target(gl, w, h, { float: true }); } T.a.resize(w, h); T.b.resize(w, h);
            host.engine.blit(src, T.a); const r = R / s / 6;
            draw(gl, blur, T.b, { uTex: { tex: T.a.tex }, uRes: [w, h], uDir: [r / w, 0] }); draw(gl, blur, T.a, { uTex: { tex: T.b.tex }, uRes: [w, h], uDir: [0, r / h] }); soft = T.a;
          }
          BOX.fill(0); boxes.slice(0, 64).forEach((b, i) => BOX.set(b, i * 4));
          if (!T.full) T.full = target(gl, W, H, { float: true });
          draw(gl, out, T.full, { uTex: { tex: src.tex }, uB: { tex: soft.tex }, uRes: [W, H], uBox: { v4: BOX }, uN: { i: Math.min(64, boxes.length) }, uK: [Math.max(0.5, v.soft * f.unit), v.light, 0, 0] }); pic = T.full;
        }
        draw(gl, over, dst, { uTex: { tex: pic.tex }, uB: { tex }, uRes: [W, H], uM: 0, uO: 1 });
      },
      dispose() { gl.deleteTexture(tex); if (small) small.dispose(); if (T) ['full', 'a', 'b'].forEach((k) => T[k] && T[k].dispose()); },
    };
  },
};
