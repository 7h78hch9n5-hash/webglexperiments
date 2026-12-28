'use strict';
/* Black Cube: a video or picture of your own on the faces. createMedia({ rendering, changed, say }) keeps the file in this browser (IndexedDB) and hands the
   engine one texture source. Live, the video plays by itself (muted; its sound can be handed to the Sound tab); while a video is exported every frame is looked up by its
   time (at). With no file there is a moving picture of soft colours, worked out from the clock, so the looks that need one show something. */
Cube.createMedia = function (o) {
  const M = { name: '', file: null, el: null, ratio: 16 / 9, kind: 'demo', ready: null }; let url = '', drawn = -1, dirty = true, want = false;
  const store = (mode, run) => new Promise((res, rej) => { const q = indexedDB.open('black-cube', 1); q.onupgradeneeded = () => q.result.createObjectStore('files'); q.onerror = () => rej(q.error); q.onsuccess = () => { const t = q.result.transaction('files', mode), r = run(t.objectStore('files')); t.oncomplete = () => { q.result.close(); res(r.result); }; t.onerror = () => { q.result.close(); rej(t.error); }; }; });
  const isVideo = f => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name), isPicture = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|avif)$/i.test(f.name);
  function clear() { if (M.kind === 'video') { M.el.pause(); M.el.removeAttribute('src'); M.el.load(); } if (url) URL.revokeObjectURL(url); url = ''; M.el = null; M.file = null; M.name = ''; M.kind = 'demo'; M.ratio = 16 / 9; drawn = -1; dirty = true; }
  function open(f) {
    return new Promise((ok, no) => {
      const u = URL.createObjectURL(f), video = isVideo(f), el = video ? document.createElement('video') : new Image(), bad = () => { URL.revokeObjectURL(u); no(new Error('This browser can\'t play “' + f.name + '”. An MP4 (H.264) works everywhere.')); };
      el.onerror = bad; const done = () => { const w = video ? el.videoWidth : el.naturalWidth, h = video ? el.videoHeight : el.naturalHeight; if (!w) return bad(); el.onerror = null; clear(); url = u; M.el = el; M.file = f; M.name = f.name; M.kind = video ? 'video' : 'picture'; M.ratio = w / h; dirty = true; ok(); o.changed(); };
      if (video) { el.muted = true; el.loop = true; el.playsInline = true; el.preload = 'auto'; el.onloadeddata = () => { el.onloadeddata = null; done(); }; } else el.onload = done;
      el.src = u;
    });
  }
  const pad = document.createElement('canvas'); pad.width = 320; pad.height = 180;
  function demo(t) {
    const g = pad.getContext('2d'), blob = (x, y, r, c) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 320, 180); };
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, 320, 180); g.globalCompositeOperation = 'lighter';
    blob(150 + 130 * Math.sin(t * .31), 90 + 60 * Math.cos(t * .43), 170, '#ff3d12'); blob(170 + 130 * Math.cos(t * .23 + 1), 90 + 60 * Math.sin(t * .37), 180, '#1238e0'); blob(160 + 120 * Math.sin(t * .47 + 3), 90 + 60 * Math.sin(t * .29 + 2), 120, '#d81f74'); blob(160 + 100 * Math.cos(t * .61), 90 + 50 * Math.sin(t * .53), 60, '#ffe6c4');
    g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 9; i++) { const x = ((i * 42 + t * 14) % 378) - 50, q = g.createLinearGradient(x, 0, x + 42, 0); q.addColorStop(0, '#333'); q.addColorStop(.3, '#fff'); q.addColorStop(1, '#fff'); g.fillStyle = q; g.fillRect(x, 0, 42.5, 180); }
  }
  Object.assign(M, {
    async load(f, keep) { if (!f) return; if (!isVideo(f) && !isPicture(f)) throw new Error('That is not a video or a picture.'); await open(f); if (keep !== false) store('readwrite', s => s.put(f, 'faces')).catch(() => o.say('Too large to keep in this browser: load it again next time.')); },
    remove() { clear(); store('readwrite', s => s.delete('faces')).catch(() => {}); o.changed(); },
    takes: f => !!f && (isVideo(f) || isPicture(f)),
    length: () => (M.kind === 'video' && isFinite(M.el.duration) ? M.el.duration : 0),
    now: () => (M.kind === 'video' ? M.el.currentTime : 0),
    seek(t) { if (M.kind === 'video' && !o.rendering) M.el.currentTime = Math.max(0, Math.min(M.length() - .05, t)); },
    run(on, speed) { if (M.kind !== 'video' || o.rendering) return; if (M.el.playbackRate !== Math.max(.0625, speed)) M.el.playbackRate = Math.max(.0625, speed); on = on && speed > 0; if (on && M.el.paused && !want) { want = true; M.el.play().catch(() => {}).finally(() => { want = false; }); } else if (!on && !M.el.paused) M.el.pause(); },
    at(t) { const d = M.length(), el = M.el; if (!d) return null; t = ((t % d) + d) % d; if (Math.abs(el.currentTime - t) < 1e-4 && !el.seeking) return null; return new Promise(ok => { el.addEventListener('seeked', ok, { once: true }); el.currentTime = t; }); },
    // the picture as it is now, or null when nothing changed since it was last asked for
    fresh(t) { if (M.kind === 'demo') { if (drawn === t && !dirty) return null; drawn = t; dirty = false; demo(t); return pad; } if (M.kind === 'picture') { if (!dirty) return null; dirty = false; return M.el; } if (M.el.readyState < 2 || (M.el.currentTime === drawn && !dirty)) return null; drawn = M.el.currentTime; dirty = false; return M.el; },
    again() { dirty = true; },
  });
  M.ready = store('readonly', s => s.get('faces')).then(f => (f ? open(f) : null)).catch(() => {});
  return M;
};
