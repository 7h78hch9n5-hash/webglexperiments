/* Tracker: boxes and frames that lock onto things in the picture and follow them, like a camera tracker.
   A layer of the gallery's kit, on every experiment, after Spectrogram's own Tracking (which follows the tops of its
   land and stays as it is there). Here the targets come from the finished picture itself: each frame a small copy of
   the experiment's canvas is read back, and its bright spots (or what moved since the last look) are the candidates.
   So it works on any experiment, WebGL or WebGPU, and in renders (the overlay is a full-window canvas, which the
   Render tab captures with the picture).
   Keys are prefixed tk_. A Tracker tab (before Glitch) and a Tracker switch on the bar (T). Spectrogram gets only the
   bar switch, for its own Tracking. */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__tracker || window.CFX_HOST) return;
  C.__tracker = true;
  if (C.clean) return;
  const W = window, D = document;

  const pct = (v) => Math.round(v * 100) + '%';
  const offOr = (f) => (v) => (v <= 0.001 ? 'off' : f(v));
  const times = (v) => v.toFixed(2) + '×';
  const sl = (k, label, min, max, step, value, format, tip, extra) => Object.assign({ k, label, min, max, step, value, format, tip }, extra || {});
  const ch = (k, label, value, options, tip) => ({ k, type: 'chips', label, value, options, tip });

  const TAB = { id: 'tracker', name: 'Tracker', groups: [
    { name: 'Targets', open: true, rows: [
      ch('tk_on', 'Tracking', 'off', [['off', 'Off'], ['on', 'On']], 'Boxes and frames lock onto things in the picture and follow them as they move, like a camera tracker. Drawn over the finished picture. T or Tracker on the bar.'),
      ch('tk_src', 'Lock onto', 'bright', [['bright', 'Bright spots'], ['move', 'Movement'], ['dark', 'Dark spots'], ['any', 'Anywhere']], 'Bright spots: the brightest points of the picture. Movement: whatever changed since the last look. Dark spots: holes and shadows. Anywhere: any spot, bright or dark.'),
      ch('tk_pick', 'Pick', 'strong', [['strong', 'Strongest first'], ['random', 'At random']], 'Strongest first: the brightest (or most moving) spots are locked first. At random: strong and weak alike, spread over the picture.'),
      sl('tk_count', 'Targets', 1, 64, 1, 8, (v) => Math.round(v) + '', 'How many things are tracked at once.', { lfo: false }),
      sl('tk_thr', 'Only above', 0, 1, 0.01, 0.25, pct, 'How strong a spot must be to be tracked: how bright, or how much it moved.'),
      sl('tk_space', 'Spacing', 1, 4, 1, 2, (v) => Math.round(v) + '', 'How far round a spot must be weaker for it to count, so the boxes spread out.', { lfo: false }),
      sl('tk_hold', 'Hold', 0, 20, 0.1, 0, (v) => (v < 0.05 ? 'until lost' : v.toFixed(1) + ' s'), 'How long a box stays locked before it lets go and finds something new. Until lost: it holds while its target stays in view.'),
      sl('tk_follow', 'Follow', 1, 40, 0.5, 14, (v) => v.toFixed(1), 'How tightly boxes follow their target. Low: they lag and glide behind it.'),
      sl('tk_reach', 'Search', 20, 300, 5, 80, (v) => Math.round(v) + ' px', 'How far a target may jump between looks and still be the same one.'),
    ] },
    { name: 'Look', rows: [
      ch('tk_style', 'Style', 'corners', [['corners', 'Corners'], ['box', 'Box'], ['boxcross', 'Box + cross'], ['cross', 'Cross'], ['labels', 'Labels only']], 'Labels only: no frames, just each target\'s label beside a small mark.'),
      ch('tk_shape', 'Shape', 'mixed', [['square', 'Squares'], ['rect', 'Rectangles'], ['mixed', 'Both']]),
      sl('tk_ratio', 'Longest rectangle', 1.3, 10, 0.1, 5, (v) => v.toFixed(1) + ' : 1', 'How long the longest rectangles get. Most stay moderate; a few stretch out to this, tall or wide.'),
      sl('tk_size', 'Size', 8, 220, 1, 46, (v) => Math.round(v) + ' px'),
      sl('tk_lw', 'Line width', 0.5, 4, 0.05, 1.2, (v) => v.toFixed(2) + ' px'),
      sl('tk_op', 'Opacity', 0.05, 1, 0.01, 0.85, pct),
      { type: 'color', colors: [{ k: 'tk_col', label: 'Tracking colour', value: '#ffffff' }] },
      ch('tk_label', 'Labels', 'data', [['none', 'None'], ['id', 'ID'], ['data', 'ID + data']], 'ID + data: each box shows its number, where it is and how strong its spot is.'),
      ch('tk_acquire', 'Lock-on', 'blink', [['none', 'Instant'], ['blink', 'Snap and blink']], 'Snap and blink: a new box closes in from wide and blinks as it locks.'),
      ch('tk_readout', 'Readout', 'on', [['off', 'Off'], ['on', 'On']], 'A small status line in the corner: how many are locked, and a frame counter.'),
      { type: 'sub', text: 'Network' },
      ch('tk_links', 'Lines', 'off', [['off', 'Off'], ['nearest', 'To nearest'], ['chain', 'Chain'], ['all', 'All in reach']], 'Lines join the targets on screen. To nearest: each to its closest few. Chain: one path through them all. All in reach: every pair within Reach.'),
      sl('tk_linkk', 'Links each', 1, 6, 1, 2, (v) => Math.round(v) + '', '', { lfo: false }),
      sl('tk_linkreach', 'Reach', 30, 2000, 5, 420, (v) => Math.round(v) + ' px', 'Targets further apart than this on screen are not joined.'),
      ch('tk_dash', 'Line style', 'solid', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]),
      sl('tk_linkw', 'Line width', 0.2, 3, 0.05, 1, times), sl('tk_linkop', 'Line opacity', 0.05, 1, 0.01, 0.75, pct),
    ] },
    { name: 'Outside the boxes', rows: [   /* [gallery] 2026-12-06: drawn by the glitch overlay (kit/glitch.js tkBlurPass) */
      sl('tk_blur', 'Blur', 0, 60, 0.5, 0, offOr((v) => Math.round(v) + ' px'), 'Everything outside the boxes goes out of focus; what is tracked stays sharp.'),
      sl('tk_blight', 'Light', -1, 1, 0.01, 0, (v) => (Math.abs(v) < 0.005 ? 'as is' : (v > 0 ? 'brighter ' : 'darker ') + Math.round(Math.abs(v) * 100) + '%'), 'Everything outside the boxes gets brighter (right) or darker (left).', { neutral: 0 }),
      Object.assign(sl('tk_bwin', 'Clear area', 0.5, 3, 0.01, 1, times, 'How big the sharp window is around each box: 1× = the box itself.'), { when: (v) => v.tk_blur > 0 || Math.abs(v.tk_blight) > 0.005 }),
      Object.assign(sl('tk_bsoft', 'Soft edge', 0, 120, 1, 0, offOr((v) => Math.round(v) + ' px'), 'Off: a hard edge right on the box. Higher: the sharp window fades into the blur.'), { when: (v) => v.tk_blur > 0 || Math.abs(v.tk_blight) > 0.005 }),
    ] },
  ] };

  /* ------------------------------------------------ reading a WebGPU picture on the GPU
     Drawing a WebGPU canvas into a 2D canvas (drawImage) makes Safari keep a snapshot of it, which it then shows now
     and then instead of the live picture: old frames (an earlier preset) blink in. So for WebGPU canvases the small copy
     is made on the GPU (a downsampling pass into a tiny texture, copied to a buffer and read back a frame later), and the
     canvas is never drawn anywhere. For that, every canvas context gets TEXTURE_BINDING and COPY_SRC usage when the
     page configures it, and the texture of the current frame is remembered. */
  let epoch = 0;
  const GPUX = (function () {
    const CC = window.GPUCanvasContext, TU = window.GPUTextureUsage;
    if (!CC || !TU || !CC.prototype.configure) return null;
    const conf = CC.prototype.configure, cur = CC.prototype.getCurrentTexture;
    CC.prototype.configure = function (c) {
      if (c && c.device && !(this.canvas && this.canvas.__gx)) {
        this.__cfxDev = c.device;
        c = Object.assign({}, c, { usage: (c.usage == null ? TU.RENDER_ATTACHMENT : c.usage) | TU.TEXTURE_BINDING | TU.COPY_SRC });
      }
      return conf.call(this, c);
    };
    CC.prototype.getCurrentTexture = function () {
      const t = cur.apply(this, arguments);
      this.__cfxTex = t; this.__cfxEp = epoch;
      return t;
    };
    return true;
  })();
  const GR = { dev: null, pipe: null, samp: null, tex: null, w: 0, h: 0, bufs: [], data: null, dw: 0, dh: 0, fail: false };
  const WGSL = 'struct O { @builtin(position) p: vec4f, @location(0) u: vec2f };\n' +
    '@vertex fn vs(@builtin(vertex_index) i: u32) -> O { var o: O; let x = f32((i << 1u) & 2u); let y = f32(i & 2u);\n' +
    '  o.p = vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0); o.u = vec2f(x, y); return o; }\n' +
    '@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;\n' +
    '@fragment fn fs(i: O) -> @location(0) vec4f { let d = vec2f(dpdx(i.u.x), dpdy(i.u.y)) * 0.25; var c = vec4f(0.0);\n' +
    '  c += textureSampleLevel(t, s, i.u + vec2f(-d.x, -d.y), 0.0); c += textureSampleLevel(t, s, i.u + vec2f(d.x, -d.y), 0.0);\n' +
    '  c += textureSampleLevel(t, s, i.u + vec2f(-d.x, d.y), 0.0); c += textureSampleLevel(t, s, i.u + vec2f(d.x, d.y), 0.0);\n' +
    '  return vec4f(clamp(c.rgb * 0.25, vec3f(0.0), vec3f(1.0)), 1.0); }';
  // returns 'gpu' when the canvas is WebGPU (pixels arrive in GR.data later), else null (use drawImage)
  function gpuLook(cv, w, h) {
    if (!GPUX || GR.fail) return null;
    let ctx = null;
    try { ctx = cv.getContext('webgpu'); } catch (e) { return null; }   // a WebGL canvas gives null here
    if (!ctx || !ctx.__cfxDev) return null;
    if (!ctx.__cfxTex || ctx.__cfxEp !== epoch) return 'gpu';           // nothing drawn this frame: keep the last copy
    const dev = ctx.__cfxDev, tex = ctx.__cfxTex;
    try {
      if (GR.dev !== dev) {
        GR.dev = dev; GR.tex = null; GR.bufs = [];
        const m = dev.createShaderModule({ code: WGSL });
        GR.pipe = dev.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' },
          fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-list' } });
        GR.samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      }
      if (!GR.tex || GR.w !== w || GR.h !== h) {
        GR.tex = dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        GR.w = w; GR.h = h; GR.bufs = [];
      }
      const bpr = Math.ceil(w * 4 / 256) * 256;
      let b = GR.bufs.find((x) => !x.busy);
      if (!b) {
        if (GR.bufs.length >= 3) return 'gpu';                          // all still on their way back
        b = { buf: dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false };
        GR.bufs.push(b);
      }
      dev.pushErrorScope('validation');
      const bg = dev.createBindGroup({ layout: GR.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView() }, { binding: 1, resource: GR.samp }] });
      const enc = dev.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: GR.tex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      pass.setPipeline(GR.pipe); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
      enc.copyTextureToBuffer({ texture: GR.tex }, { buffer: b.buf, bytesPerRow: bpr }, [w, h]);
      dev.queue.submit([enc.finish()]);
      dev.popErrorScope().then((err) => { if (err) { GR.fail = true; console.warn('Tracker: reading the picture on the GPU failed, using a copy instead.', err.message); } });
      b.busy = true;
      const buf = b.buf;
      buf.mapAsync(GPUMapMode.READ).then(() => {
        const src8 = new Uint8Array(buf.getMappedRange()), out = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) out.set(src8.subarray(y * bpr, y * bpr + w * 4), y * w * 4);
        buf.unmap(); b.busy = false;
        if (GR.w === w && GR.h === h) { GR.data = out; GR.dw = w; GR.dh = h; }
      }, () => { b.busy = false; });
    } catch (e) { GR.fail = true; console.warn('Tracker: reading the picture on the GPU failed, using a copy instead.', e); return null; }
    return 'gpu';
  }

  /* ------------------------------------------------ reading the picture */
  const GW = 112;                                       // the small copy's width; its height follows the canvas
  let P = null, panel = null, src = null, hud = null, hctx = null, small = null, sctx = null, prev = null, frameN = 0, looks = 0;
  const TR = { tracks: [], cand: [], next: 1, shown: false, real: 0 };
  function findCanvas() {
    let best = null, area = 0;
    D.querySelectorAll('canvas').forEach((c) => {
      if (c.__gx || c.__tk || (c.closest && c.closest('.ctl-panel, .ctl-bar, .ctl-fab, .cfx-ui'))) return;
      const a = (c.width || 0) * (c.height || 0); if (a > area) { area = a; best = c; }
    });
    return best;
  }
  function ensure() {
    if (!src || !src.isConnected) src = findCanvas();
    if (!src) return false;
    if (!hud || !hud.isConnected) {
      hud = D.createElement('canvas'); hud.__tk = true; hud.setAttribute('aria-hidden', 'true');
      const z = parseInt(getComputedStyle(src).zIndex, 10);
      hud.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' + ((isNaN(z) ? 0 : z) + 2);
      src.after(hud);
      hctx = hud.getContext('2d');
    }
    if (!small) { small = D.createElement('canvas'); sctx = small.getContext('2d', { willReadFrequently: true }); }
    return true;
  }
  // candidates: local peaks of a score over a small copy of the picture, in the canvas's own pixels
  function look() {
    const own = SRCS[P.tk_src];
    if (own) {                                           // [gallery] the page's own things: it says where they are in the picture
      let list = []; try { list = own.points() || []; } catch (e) { console.error(e); }
      const thr = +P.tk_thr, out = [];
      list.forEach((q, i) => {
        const w = q.w === undefined ? 1 : Math.min(1, Math.max(0, +q.w));
        if (w < thr || !(q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1)) return;
        out.push({ x: q.x * src.width, y: q.y * src.height, w, l: q.l === undefined ? 1 : +q.l, r: Math.abs((Math.sin((q.id === undefined ? i : +q.id) * 78.233 + 1.7) * 43758.5453) % 1) });
      });
      TR.cand = out; looks++; prev = null;
      return;
    }
    const gh = Math.max(8, Math.round(GW * src.height / Math.max(1, src.width)));
    if (small.width !== GW || small.height !== gh) { small.width = GW; small.height = gh; prev = null; }
    let d;
    if (gpuLook(src, GW, gh) === 'gpu') {                // WebGPU: never drawImage the canvas (Safari blinks old frames)
      if (!GR.data || GR.dw !== GW || GR.dh !== gh) return;
      d = GR.data;
    } else {
      try { sctx.drawImage(src, 0, 0, GW, gh); } catch (e) { return; }
      d = sctx.getImageData(0, 0, GW, gh).data;
    }
    const n = GW * gh, L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
    const S = new Float32Array(n), mode = P.tk_src;
    for (let i = 0; i < n; i++) {
      S[i] = mode === 'move' ? (prev ? Math.min(1, Math.abs(L[i] - prev[i]) * 4) : 0)
        : mode === 'dark' ? 1 - L[i]
        : mode === 'any' ? 0.5 + 0.5 * Math.abs((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1)
        : L[i];
    }
    prev = L;
    const r = Math.max(1, Math.round(P.tk_space)), thr = +P.tk_thr, sx = src.width / GW, sy = src.height / gh, out = [];
    for (let y = r; y < gh - r; y++) for (let x = r; x < GW - r; x++) {
      const v = S[y * GW + x]; if (v < thr) continue;
      let peak = true;
      for (let j = -r; j <= r && peak; j++) for (let k = -r; k <= r; k++) { if ((j || k) && S[(y + j) * GW + x + k] > v) { peak = false; break; } }
      if (peak) out.push({ x: (x + 0.5) * sx, y: (y + 0.5) * sy, w: v, l: L[y * GW + x], r: Math.abs((Math.sin((y * GW + x) * 78.233 + 1.7) * 43758.5453) % 1) });
    }
    TR.cand = out; looks++;
  }

  function hexRGB(h) { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); const n = m ? parseInt(m[1], 16) : 0xffffff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

  function frame(dtR) {
    if (!P) return;
    if (P.tk_on !== 'on') { if (TR.shown) { hctx.clearRect(0, 0, hud.width, hud.height); TR.shown = false; TR.tracks = []; } return; }
    if (!ensure()) return;
    TR.shown = true; frameN++; TR.real += dtR;
    if (hud.width !== src.width || hud.height !== src.height) { hud.width = src.width; hud.height = src.height; }
    const Wd = hud.width, Hd = hud.height, dpr = Wd / Math.max(1, W.innerWidth) / (C.render && C.render.view ? C.render.view() : 1);   // [gallery] sizes are on-screen px, also at a fixed canvas size
    if (frameN % 2 === 0 || !TR.cand.length || SRCS[P.tk_src]) look();     // every other frame: reading back costs
    const margin = 0.04 * Math.min(Wd, Hd);
    const pts = TR.cand.filter((q) => q.x > margin && q.x < Wd - margin && q.y > margin && q.y < Hd - margin).map((q) => Object.assign({}, q, { used: false }));
    if (P.tk_pick === 'random') pts.sort((a, b) => b.r - a.r); else pts.sort((a, b) => b.w - a.w);
    const now = TR.real, R = P.tk_reach * dpr;
    for (const t of TR.tracks) {                         // keep each box on the nearest spot to where it was
      let best = null, bd = R * R;
      for (const q of pts) { if (q.used) continue; const e = (q.x - t.tx) ** 2 + (q.y - t.ty) ** 2; if (e < bd) { bd = e; best = q; } }
      if (best && !t.release) { best.used = true; t.tx = best.x; t.ty = best.y; t.w = best.w; t.l = best.l; t.lost = 0; }
      else t.lost += dtR;
      if (P.tk_hold > 0.05 && now - t.born > P.tk_hold) t.release = true;
      if (t.release) t.lost = Math.max(t.lost, 0.01);
    }
    TR.tracks = TR.tracks.filter((t) => t.lost < 0.25 && !(t.release && t.lost > 0));
    const want = Math.round(P.tk_count), sep = Math.max(P.tk_size * 1.6, 70) * dpr;
    for (const q of pts) {                               // lock onto new spots, strongest first, spread apart
      if (TR.tracks.filter((t) => !t.release).length >= want) break;
      if (q.used || TR.tracks.some((t) => (t.tx - q.x) ** 2 + (t.ty - q.y) ** 2 < sep * sep)) continue;
      q.used = true;
      const ext = () => 1.25 + (Math.max(1.3, P.tk_ratio) - 1.25) * Math.pow(Math.random(), 1.6);
      const shape = P.tk_shape === 'square' ? 1 : P.tk_shape === 'rect' ? ext() : (Math.random() < 0.4 ? 1 : ext());
      TR.tracks.push({ id: TR.next++ % 100, x: q.x, y: q.y, tx: q.x, ty: q.y, w: q.w, l: q.l, born: now, lost: 0, release: false, ar: shape, tall: Math.random() < 0.35 });
    }
    draw(dtR, Wd, Hd, dpr, now);
  }

  function draw(dtR, Wd, Hd, dpr, now) {
    hctx.clearRect(0, 0, Wd, Hd);
    const rgb = 'rgb(' + hexRGB(P.tk_col).join(',') + ')';
    hctx.strokeStyle = rgb; hctx.fillStyle = rgb; hctx.lineWidth = P.tk_lw * dpr; hctx.lineCap = 'square';
    hctx.font = Math.round(9.5 * dpr) + 'px ui-monospace, Menlo, monospace'; hctx.textBaseline = 'bottom';
    const k = 1 - Math.exp(-dtR * P.tk_follow);
    let locked = 0; TR.boxes = [];
    const labels = [], vis = [];
    for (const t of TR.tracks) {
      t.x += (t.tx - t.x) * k; t.y += (t.ty - t.y) * k;
      const age = now - t.born, a = Math.min(1, age / 0.35);
      let alpha = P.tk_op, grow = 1;
      if (P.tk_acquire === 'blink' && a < 1) { grow = 1 + 1.6 * (1 - a) * (1 - a); alpha *= Math.floor(a * 7) % 2 ? 0.25 : 1; }
      if (a >= 1 && !t.release) locked++;
      let w = P.tk_size * dpr * grow, h = w;
      if (t.ar > 1) { if (t.tall) h = w * t.ar; else w = w * t.ar; }
      const x0 = t.x - w / 2, y0 = t.y - h / 2, onlyLabel = P.tk_style === 'labels';
      TR.boxes.push([t.x, t.y, w / 2, h / 2]);           // [gallery] the sharp windows for Outside the boxes
      vis.push({ t, w: onlyLabel ? 6 * dpr : w, h: onlyLabel ? 6 * dpr : h, alpha });
      hctx.globalAlpha = alpha;
      hctx.beginPath();
      if (P.tk_style === 'corners') {
        const c = Math.min(w, h) * 0.28;
        for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + h, 1, -1], [x0 + w, y0 + h, -1, -1]]) {
          hctx.moveTo(cx + sx * c, cy); hctx.lineTo(cx, cy); hctx.lineTo(cx, cy + sy * c);
        }
      }
      if (P.tk_style === 'box' || P.tk_style === 'boxcross') hctx.rect(x0, y0, w, h);
      if (P.tk_style === 'boxcross' || P.tk_style === 'cross') {
        const c = Math.min(w, h) * (P.tk_style === 'cross' ? 0.5 : 0.18);
        hctx.moveTo(t.x - c, t.y); hctx.lineTo(t.x + c, t.y); hctx.moveTo(t.x, t.y - c); hctx.lineTo(t.x, t.y + c);
      }
      hctx.stroke();
      if (onlyLabel) hctx.fillRect(t.x - 1.5 * dpr, t.y - 1.5 * dpr, 3 * dpr, 3 * dpr);
      if (P.tk_label !== 'none' || onlyLabel) {          // a label, unless it would land on one already drawn
        let txt = 'T' + String(t.id).padStart(2, '0');
        if (P.tk_label === 'data') txt += '  X' + Math.round(t.x / dpr) + ' Y' + Math.round(t.y / dpr) + '  L' + t.l.toFixed(2);
        const lw = hctx.measureText(txt).width, lh = 11 * dpr;
        const lx = onlyLabel ? t.x + 5 * dpr : x0, by = onlyLabel ? t.y - 4 * dpr : y0 - 3 * dpr, ly = by - lh;
        if (!labels.some((r) => lx < r[0] + r[2] && lx + lw > r[0] && ly < r[1] + r[3] && ly + lh > r[1])) { hctx.fillText(txt, lx, by); labels.push([lx, ly, lw, lh]); }
      }
    }
    if (P.tk_links !== 'off' && vis.length > 1) {        // the network: lines between the targets on screen
      const reach = P.tk_linkreach * dpr, K = Math.round(P.tk_linkk), pairs = new Set(), list = [];
      const add = (i, j) => { const key = i < j ? i + ',' + j : j + ',' + i; if (!pairs.has(key)) { pairs.add(key); list.push([i, j]); } };
      const dist2 = (i, j) => (vis[i].t.x - vis[j].t.x) ** 2 + (vis[i].t.y - vis[j].t.y) ** 2;
      if (P.tk_links === 'chain') {
        const left = vis.map((_, i) => i); let cur = left.shift();
        while (left.length) { let bi = 0; for (let n = 1; n < left.length; n++) if (dist2(cur, left[n]) < dist2(cur, left[bi])) bi = n; const nx = left.splice(bi, 1)[0]; if (dist2(cur, nx) <= reach * reach) add(cur, nx); cur = nx; }
      } else {
        for (let i = 0; i < vis.length; i++) {
          const o = vis.map((_, j) => j).filter((j) => j !== i && dist2(i, j) <= reach * reach).sort((a2, b2) => dist2(i, a2) - dist2(i, b2));
          for (const j of (P.tk_links === 'all' ? o : o.slice(0, K))) add(i, j);
        }
      }
      const exitT = (v, dx, dy) => { const hx = v.w / 2 + 2 * dpr, hy = v.h / 2 + 2 * dpr; return Math.min(dx ? hx / Math.abs(dx) : 1e9, dy ? hy / Math.abs(dy) : 1e9); };
      hctx.setLineDash(P.tk_dash === 'dashed' ? [6 * dpr, 4 * dpr] : P.tk_dash === 'dotted' ? [1 * dpr, 4 * dpr] : []);
      hctx.lineWidth = P.tk_lw * dpr * P.tk_linkw;
      for (const [i, j] of list) {
        const A = vis[i], B = vis[j], dx = B.t.x - A.t.x, dy = B.t.y - A.t.y;
        if (Math.hypot(dx, dy) < 1) continue;
        const ta = exitT(A, dx, dy), tb = exitT(B, dx, dy);
        if (ta + tb >= 1) continue;
        hctx.globalAlpha = Math.min(A.alpha, B.alpha) * P.tk_linkop;
        hctx.beginPath(); hctx.moveTo(A.t.x + dx * ta, A.t.y + dy * ta); hctx.lineTo(B.t.x - dx * tb, B.t.y - dy * tb); hctx.stroke();
      }
      hctx.setLineDash([]);
    }
    if (P.tk_readout === 'on') {                         // a small status line in the corner
      hctx.globalAlpha = P.tk_op * 0.9; hctx.textBaseline = 'bottom';   // bottom left: the bar is top left
      hctx.fillText('TRK ' + String(locked).padStart(2, '0') + '/' + String(Math.round(P.tk_count)).padStart(2, '0') + '  F' + String(frameN).padStart(6, '0'), 14 * dpr, Hd - 12 * dpr);
    }
    hctx.globalAlpha = 1;
  }

  /* ------------------------------------------------ the panel */
  const create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    const own = (opt.tabs || []).some((t) => t && (t.id === 'track' || t.id === 'tracker'));    // Spectrogram: its own Tracking
    const KEY = own ? 'trk' : 'tk_on';
    const used = {}; Object.keys(opt.shortcuts || {}).forEach((k) => { used[k.toLowerCase()] = true; });
    const hot = used.t ? null : 't';
    const flip = () => { if (panel) panel.set(KEY, panel.values[KEY] === 'on' ? 'off' : 'on'); };
    if (hot) opt.shortcuts = Object.assign({}, opt.shortcuts, { [hot]: { label: 'Tracker', run: flip } });
    opt.bar = (Array.isArray(opt.bar) ? opt.bar : []).concat([{ id: 'tk', label: 'Tracker', key: hot ? hot.toUpperCase() : undefined, group: own ? 'Track › Targets' : 'Tracker › Targets',
      on: () => !!panel && panel.values[KEY] === 'on', run: flip }]);
    if (!own) {
      // [gallery] `track: [{ id, name, tip, points() }]`: things of its own a page offers under Lock onto, beside the
      // picture's bright spots and movement. points() gives [{ x, y, w, id }]: place as shares of the picture (0..1 from
      // its top left), strength 0..1 (Only above applies), and a steady number per thing if it has one.
      SRCS = {};
      let tab = TAB;
      const mine = (Array.isArray(opt.track) ? opt.track : []).filter((s) => s && s.id && typeof s.points === 'function' && !/^(bright|move|dark|any)$/.test(s.id));
      if (mine.length) {
        mine.forEach((s) => { SRCS[s.id] = s; });
        tab = Object.assign({}, TAB, { groups: TAB.groups.map((g) => Object.assign({}, g, { rows: g.rows.map((r) => (r.k !== 'tk_src' ? r : Object.assign({}, r, {
          options: mine.map((s) => [s.id, s.name || s.id]).concat(r.options),
          tip: mine.map((s) => (s.name || s.id) + ': ' + (s.tip || 'this page\u2019s own.')).join(' ') + ' ' + r.tip }))) })) });
      }
      if (Array.isArray(opt.tabs)) opt.tabs = opt.tabs.concat([tab]);
      const KEYS = [];
      TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k) KEYS.push(r.k); if (r.colors) r.colors.forEach((c) => KEYS.push(c.k)); }));
      opt.keep = (opt.keep || []).concat(KEYS);          // presets leave the tracker alone
      opt.reactions = (opt.reactions || []).concat([['tk-retarget', 'Tracker finds new targets', () => { TR.tracks.forEach((t) => { t.release = true; }); }]]);
    }
    panel = create(opt);
    if (own) return panel;
    P = panel.values;
    const tick = panel.tick;
    panel.tick = function (dt) { ticked = true; lastDt = Math.min(0.25, Math.max(0, +dt || 0)); return tick.apply(panel, arguments); };
    return panel;
  }

  // run straight after the experiment's frame (the frame callback that ticks the panel), in the same task, so the
  // picture can still be read
  let ticked = false, lastDt = 1 / 60, SRCS = {};
  const rafPrev = W.requestAnimationFrame;
  W.requestAnimationFrame = function (cb) {
    return rafPrev.call(W, (ts) => {
      ticked = false; epoch++;
      const r = cb(ts);
      if (ticked) { ticked = false; try { frame(lastDt); } catch (e) { console.error(e); } }
      return r;
    });
  };

  C.createPanel = createPanel; W.createPanel = createPanel;
  C.tracker = { blur: () => {                            // [gallery] for the glitch overlay: null unless Outside the boxes is in use
    if (!P || P.tk_on !== 'on' || !TR.shown) return null;
    const vw = C.render && C.render.view ? C.render.view() : 1, px = (+P.tk_blur || 0) / vw, light = +P.tk_blight || 0;
    return px > 0.001 || Math.abs(light) > 0.005 ? { boxes: TR.boxes || [], px, light, win: +P.tk_bwin || 1, soft: (+P.tk_bsoft || 0) / vw } : null;
  }, state: () => ({ on: !!P && P.tk_on === 'on', looks, cand: TR.cand.length, tracks: TR.tracks.length, gpu: !!GR.data, gpuFail: GR.fail }) };   // for tests
})();
