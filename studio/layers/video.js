/* Video or picture: a file of your own as a layer. A video keeps to the studio's clock (it is at the same place in the file whenever the
   playhead is at the same place in the piece), silent; Use its sound hands its sound to Signals. For a render it is moved frame by frame
   (prepare). The file is kept in this browser under `file`, so copies of the layer share it. Until there is one, a moving test card shows
   (the gallery's, from Time Blocks). */
import { program, draw } from '../core/gl.js';
import { HEAD } from '../effects/common.js';
import { keep, fetchKept } from '../core/sound.js';

const FS = HEAD + `uniform vec2 uSrc; uniform float uFit, uZoom, uMir; uniform vec2 uAt;
void main() {
  vec2 k = uRes / uSrc; float s = (uFit > .5 ? min(k.x, k.y) : max(k.x, k.y)) * uZoom;
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / s / uSrc; if (uMir > .5) p.x = -p.x;
  p += .5 + uAt * .5 * max(vec2(0.), 1. - uRes / s / uSrc);
  vec2 e = min(p, 1. - p) * uSrc * s + .5;                       // soft at the edge by one pixel
  float a = clamp(min(e.x, e.y), 0., 1.);
  vec4 c = texture(uTex, clamp(p, 0., 1.)); o = c * a;
}`;
const isPic = (f) => /^image\//.test(f.type || '') || /\.(png|jpe?g|webp|gif|avif)$/i.test(f.name || '');

/* the test card at time t */
function card(g, W, H, t) {
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#10131c'); bg.addColorStop(1, '#2a1a2e'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.save(); g.globalAlpha = 0.16; g.fillStyle = '#9fc4ff';
  for (let i = -8; i < 24; i++) { const x = ((i * 90 + t * 120) % (W + 720)) - 360; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 40, 0); g.lineTo(x - 320, H); g.lineTo(x - 360, H); g.fill(); }
  g.restore();
  ['#ff7a59', '#ffd166', '#7fd8be', '#8ab4ff', '#d6a2ff'].forEach((c, i) => {
    const a = t * (0.5 + i * 0.17) + i * 1.3;
    g.fillStyle = c; g.beginPath(); g.arc(W / 2 + Math.cos(a) * (W * 0.36 - i * 30), H / 2 + Math.sin(a * 1.31 + i) * (H * 0.34), 34 + i * 9, 0, 7); g.fill();
  });
  g.fillStyle = '#fff'; g.fillRect(((t * 0.25) % 1) * W - 3, 0, 6, H);
  g.font = '500 26px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText('Choose a video or a picture, or drop one here', W / 2, H - 60);
}

export default {
  kind: 'video', name: 'Video or picture',
  create(host) {
    const gl = host.gl, prog = program(gl, FS, 'video'), V = host.values, tex = gl.createTexture();
    const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const g = cv.getContext('2d');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    let blob = null, url = '', el = null, pic = null, has = '', opening = null, shown = -1, size = [1280, 720], dead = false, note = null, cardT = -1;
    const say = (t) => { if (note) note.textContent = t; };
    const mb = (b) => (b.size / 1048576).toFixed(b.size > 1e7 ? 0 : 1) + ' MB';
    const told = () => say(blob ? blob.name + ' · ' + size.join(' × ') + (el ? ' · ' + el.duration.toFixed(1) + ' s' : '') + ' · ' + mb(blob) : V.file ? '“' + V.fileName + '” is not kept in this browser. Choose it again.' : 'No file yet.');
    function close() { if (el) { el.pause(); el.removeAttribute('src'); el.load(); el = null; } if (url) URL.revokeObjectURL(url); url = ''; if (pic && pic.close) pic.close(); pic = null; blob = null; shown = -1; }
    /* open the file the layer names, from what the browser kept */
    async function open(key, given) {
      has = key; close(); cardT = -1;
      if (!key) { size = [1280, 720]; told(); return; }
      say('Opening…');
      const b = given || await fetchKept(key).catch(() => null); if (dead || has !== key) return;
      if (!b) { told(); return; }
      if (isPic(b)) { const p = await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }).catch(() => null); if (dead || has !== key) return; if (!p) { say('This picture could not be opened.'); return; } blob = b; pic = p; size = [p.width, p.height]; told(); return; }
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; const u = URL.createObjectURL(b);
      const ok = await new Promise((res) => { v.onloadeddata = () => res(true); v.onerror = () => res(false); v.src = u; });
      if (dead || has !== key) { URL.revokeObjectURL(u); return; }
      if (!ok || !v.videoWidth) { URL.revokeObjectURL(u); say('This browser cannot play that video.'); return; }
      blob = b; url = u; el = v; size = [v.videoWidth, v.videoHeight]; told();
    }
    const check = () => { if (V.file !== has) opening = open(V.file).finally(() => { opening = null; }); };
    /* a new file: kept in the browser, then named by the layer */
    async function take(f) {
      const key = 'vid:' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      say('Keeping ' + f.name + '…');
      let kept = true; try { await keep(key, f); } catch (e) { kept = false; }
      opening = open(key, f).finally(() => { opening = null; });
      host.set('fileName', f.name); host.set('file', key);
      await opening; if (!kept) say(f.name + ' is too large to keep: after a reload you will have to choose it again.');
    }
    const choose = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*,image/*'; i.style.display = 'none'; document.body.appendChild(i); i.addEventListener('change', () => { if (i.files[0]) take(i.files[0]); i.remove(); }); i.addEventListener('cancel', () => i.remove()); i.click(); };
    /* where in the file the piece's time t is */
    function place(t) {
      const D = el.duration || 1, a = Math.min(+V.start, D), b = +V.end > a + 0.05 ? Math.min(+V.end, D) : D, len = Math.max(0.04, b - a);
      let x = t * V.speed; if (V.loop === 'pong') { x = ((x % (2 * len)) + 2 * len) % (2 * len); if (x > len) x = 2 * len - x; } else if (V.loop === 'loop') x = ((x % len) + len) % len; else x = Math.max(0, x);
      return a + Math.min(x, len - 0.02);
    }
    const mine = () => { const id = host.layer.id.replace('~', ''), c = host.engine.comp; return (c && c.layers.find((l) => l.id === id)) || host.layer; };
    const timeOf = (f) => { const L = mine(), s = V.from === 'clip' ? (+L.in || 0) * 60 / (f.tempo || 120) : 0; return f.t - s; };
    const seek = (to) => new Promise((res) => { if (!el || Math.abs(el.currentTime - to) < 1e-3) return res(); const done = () => { clearTimeout(tm); if (el) el.removeEventListener('seeked', done); res(); }, tm = setTimeout(done, 4000); el.addEventListener('seeked', done); el.currentTime = to; });
    function load(source) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, source !== pic); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, source !== pic); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    const sl = (k, label, min, max, step, value, format, tip, when) => ({ k, label, min, max, step, value, format, tip, when });
    return {
      tabs: [{ id: 'video', name: 'Video', groups: [
        { name: 'File', rows: [
          { type: 'custom', build(d) { d.className = 'st-read'; note = d; told(); } },
          { type: 'buttons', buttons: [{ label: 'Choose a file…', onClick: choose }, { label: 'Use its sound', onClick: () => { if (el && blob) host.useSound(blob); else say('Choose a video first.'); } }] },
          { k: 'file', type: 'text', label: 'File', value: '', when: () => false }, { k: 'fileName', type: 'text', label: 'Name', value: '', when: () => false },
        ] },
        { name: 'Picture', rows: [
          { k: 'fit', type: 'chips', label: 'Fits', value: 'fill', options: [['fill', 'Fill'], ['fit', 'Whole picture']], seg: true, tip: 'Fill covers the frame and crops what does not fit. Whole picture shows all of it; the sides stay see-through.' },
          sl('zoom', 'Zoom', 1, 4, 0.01, 1, (v) => v.toFixed(2) + '×', 'Closer into the picture.'),
          sl('ax', 'Across', -1, 1, 0.01, 0, (v) => Math.round(v * 100) + '%', 'Which part shows, where the picture is wider than the frame.'),
          sl('ay', 'Up and down', -1, 1, 0.01, 0, (v) => Math.round(v * 100) + '%', 'Which part shows, where the picture is higher than the frame.'),
          { k: 'mirror', type: 'chips', label: 'Mirrored', value: 'off', options: [['off', 'Off'], ['on', 'On']] },
        ] },
        { name: 'Playing', rows: [
          { k: 'from', type: 'chips', label: 'Starts with', value: 'piece', options: [['piece', 'The piece'], ['clip', 'Its clip']], seg: true, tip: 'Its clip: the video begins where this layer\'s clip begins on the timeline.' },
          sl('start', 'From', 0, 120, 0.05, 0, (v) => v.toFixed(2) + ' s', 'Skip this much of the start of the file.'),
          sl('end', 'Until', 0, 120, 0.05, 0, (v) => (v ? v.toFixed(2) + ' s' : 'the end'), 'Stop (or go round) at this place in the file.'),
          { ...sl('speed', 'Speed', 0, 4, 0.01, 1, (v) => (v ? v.toFixed(2) + '×' : 'still'), 'Changing it moves the place in the file as well: the place is always time × speed.'), lfo: false },
          { k: 'loop', type: 'chips', label: 'At its end', value: 'loop', options: [['loop', 'Loop'], ['pong', 'There and back'], ['stop', 'Stop']] },
        ] },
      ] }],
      keep: ['file', 'fileName', 'start', 'end'], heavyKeys: ['file', 'fileName'],
      open: take,
      /* a render: the video brought to this moment before the frame is drawn */
      async prepare(f) { check(); if (opening) await opening; if (el) { el.pause(); await seek(place(timeOf(f))); shown = -1; } },
      render(out, f) {
        check();
        if (el) {
          const to = place(timeOf(f)), off = Math.abs(el.currentTime - to), run = f.playing && !f.rendering && f.dt > 0 && V.loop !== 'pong' && V.speed >= 0.1;
          if (!f.rendering) {
            if (run) {
              if (el.playbackRate !== +V.speed) el.playbackRate = Math.min(16, +V.speed);
              if (off > 0.15 && !el.seeking) el.currentTime = to;                          // fell behind, or went round
              if (el.paused) el.play().catch(() => {});
            } else { if (!el.paused) el.pause(); if (off > 0.02 && !el.seeking) el.currentTime = to; }
          }
          if (el.readyState >= 2 && !el.seeking && (el.currentTime !== shown || run)) { load(el); shown = el.currentTime; }
        } else if (pic) { if (shown < 0) { load(pic); shown = 1; } }
        else if (cardT !== f.t) { card(g, 1280, 720, f.t); load(cv); cardT = f.t; }
        draw(gl, prog, out, { uTex: { tex }, uRes: [out.w, out.h], uSrc: size, uFit: V.fit === 'fit' ? 1 : 0, uZoom: +V.zoom, uMir: V.mirror === 'on' ? 1 : 0, uAt: [+V.ax, +V.ay] });
      },
      dispose() { dead = true; close(); gl.deleteTexture(tex); },
    };
  },
};
