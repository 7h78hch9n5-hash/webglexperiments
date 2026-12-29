/* ======================================================================== render.js
   The Render tab: canvas size, takes and offline video export. Added to every experiment's
   panel by the shared kit (appended to kit/confluence.js by `npm run kit`, after gallery.js).
   Edit this file, not kit/confluence.js.

   CANVAS SIZE
     The picture can be made a fixed size (1080p, 4K or any width × height). The experiment is
     told the window is that size (innerWidth, innerHeight, devicePixelRatio) and its canvas is
     shown scaled to fit in the space beside the panel, with pointer positions translated to match.
     "Same look" renders as a 1080p screen would, with more pixels (devicePixelRatio > 1);
     "More detail" renders at the full size with devicePixelRatio 1.

   TAKES
     A take records what a person does while the scene runs: every value set in the panel
     (knobs, presets, scenes, macros: LFO movement is left out, since LFOs re-run in the render),
     LFO settings, the bar's buttons and the panel's button rows, the pointer over the picture
     and keys pressed. Takes are kept in the browser (IndexedDB) and can be saved as files.

   EXPORT EDITS
     While "Export edits" is on, every control changed is kept for the export: it is used for the
     whole render, over the take. Turning it off puts the values from before back.

   RENDER
     Reloads the page with ?render=<job>. From its first line, that page runs on a virtual clock
     (performance.now, Date.now, requestAnimationFrame, setTimeout, setInterval) and seeded
     Math.random. The renderer steps the clock one frame at a time, replays the take, captures
     each frame when it is drawn and encodes an H.264 MP4 (WebCodecs + kit/lib/mp4-muxer.js).

   SOUND
     A layer that plays an audio file registers it (C.render.sound: its state and the decoded file).
     A take notes where in the file it was and whether it played ('cfx-snd' marks: at the start, and
     when it starts, stops or jumps). The render puts that stretch of the file in the MP4 (AAC, else
     Opus) and tells the layer where the file is at each frame (C.render.soundAt(C.render.time)).
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__render || window.CFX_HOST) return;   // [project] the project page itself runs the kit only for its left panel
  var W = window, D = document;
  var here = D.currentScript && D.currentScript.src;
  var KIT_BASE = here ? here.replace(/[^/]*$/, '') : '../../kit/';
  var params = new URLSearchParams(location.search);
  var CLEAN = !!C.clean;
  var RENDER = params.get('render');
  var PROJECT = /[?&]project\b/.test(location.search);
  var SIM = null;                                          // [project] the page's own pause: SIM(true) runs, SIM(false) stops
  var MUTE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';   // inside a project (project/): it reads each frame, or drives the clock
  var DRIVE = RENDER === 'drive';                        // a project's render: the project steps this page's virtual clock
  /* [gallery] rendering: every WebGL canvas keeps what it drew until it draws again. Otherwise the browser may show it and wipe it
     between the frame and the moment the frame is copied into the video (a project's render waits for the GPU in between), and the
     glitch overlay, which has no transparency, then comes out as a black frame over everything (seen: every other frame black at 4K). */
  if (RENDER && W.HTMLCanvasElement) {
    var realGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
      return realGetContext.call(this, type, attrs);
    };
  }
  var PATH = location.pathname.replace(/index\.html$/, '');
  var KEY_SIZE = 'cfx.size:' + PATH, KEY_EDITS = 'cfx.edits:' + PATH;
  var lsGet = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  /* ------------------------------------------------------------------------- clock */
  var realNow = performance.now.bind(performance);
  var realRAF = W.requestAnimationFrame.bind(W);
  var realST = W.setTimeout.bind(W), realCT = W.clearTimeout.bind(W);
  var realRandom = Math.random;
  var virtual = !!RENDER;
  var vt = RENDER ? 1000 : realNow();                   // virtual ms, used when rendering: a fixed start, so every run counts time alike
                                                        // (from the real load time, sums of steps rounded differently run to run: a 0.3 s puff lived 18 or 19 frames)
  var now = function () { return virtual ? vt : realNow(); };
  var rafQ = [], rafSeq = 0, timers = [], timerSeq = 1e7;
  if (virtual) {
    var dateBase = Date.now() - realNow();
    performance.now = now;
    Date.now = function () { return Math.floor(dateBase + vt); };
    W.requestAnimationFrame = function (cb) { var id = ++rafSeq; rafQ.push({ id: id, cb: cb }); return id; };
    W.cancelAnimationFrame = function (id) { rafQ = rafQ.filter(function (r) { return r.id !== id; }); };
    var addTimer = function (fn, ms, args, every) {
      var id = ++timerSeq;
      if (typeof fn === 'function') timers.push({ id: id, due: vt + Math.max(0, +ms || 0), fn: fn, args: args, every: every ? Math.max(1, +ms || 0) : 0 });
      return id;
    };
    W.setTimeout = function (fn, ms) { return addTimer(fn, ms, [].slice.call(arguments, 2), false); };
    W.setInterval = function (fn, ms) { return addTimer(fn, ms, [].slice.call(arguments, 2), true); };
    W.clearTimeout = W.clearInterval = function (id) { timers = timers.filter(function (t) { return t.id !== id; }); };
    var seed = (+params.get('seed') >>> 0) || 1;
    /* [2026-12-19] the panel draws a random id for every group while it is built, so one more group moved every later
       draw and a page's seeded motion with it. reseed() (called when the panel is made) starts the page's own draws at a
       fixed place whatever the panel holds: 418 draws in, where Emitters' panel left it when its check stills were approved. */
    var seed0 = seed, reseed = function () { seed = (seed0 + Math.imul(418, 0x6D2B79F5)) >>> 0; };
    Math.random = function () {                          // mulberry32: the same take renders the same way twice
      seed = (seed + 0x6D2B79F5) >>> 0; var t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function runTimers() {
    for (var guard = 0; guard < 1000; guard++) {
      var due = null;
      for (var i = 0; i < timers.length; i++) if (timers[i].due <= vt && (!due || timers[i].due < due.due)) due = timers[i];
      if (!due) return;
      if (due.every) due.due += due.every; else timers.splice(timers.indexOf(due), 1);
      try { due.fn.apply(W, due.args); } catch (e) { console.error(e); }
    }
  }
  // WebGPU: remember the queue the page submits to, so the renderer can wait for the GPU between frames.
  var lastQueue = null;
  if (W.GPUQueue && virtual) {
    var submit = GPUQueue.prototype.submit;
    GPUQueue.prototype.submit = function () { lastQueue = this; return submit.apply(this, arguments); };
  }

  /* [gallery] inside a project: after each frame of the page (its own, then the glitch and tracker layers, which wrap
     requestAnimationFrame later, so their work runs inside this), the project is told, so it can take the picture */
  var ticked = false;
  /* [project] in a project the floating bar's buttons sit in the timeline's header (the bar stays here, unseen, at the foot of
     the picture so what it opens appears there); History is the project's (its panel, on the left), and so are undo and redo */
  if (PROJECT && !virtual) {
    var pst = D.createElement('style');
    pst.textContent = '.ctl-bar{opacity:0!important;pointer-events:none!important;top:auto!important;bottom:calc(var(--cfx-bh,0px) + 6px)!important;left:12px;transition:none!important}' +
      '.ctl-dock{bottom:calc(var(--cfx-bh,0px) + 18px)!important}.ctl-qpop{margin-bottom:var(--cfx-bh,0px)}.cs-rb[data-sec="history"]{display:none!important}';
    (D.head || D.documentElement).appendChild(pst);
    W.addEventListener('keydown', function (e) {
      var t = e.target; if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      var z = String(e.key).toLowerCase(), h = null; try { h = W.parent !== W && W.parent.__project; } catch (x) {}
      if (!h || !h.undo || !(z === 'z' || (z === 'y' && e.ctrlKey))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (z === 'y' || e.shiftKey) h.redo(); else h.undo();
    }, true);
  }
  /* [gallery] a picture of the page as it is drawn (a preset's thumbnail): taken right after a frame, in the same task, so a
     WebGL canvas still holds it. grab(w) → Promise<data URL> */
  var GRABQ = [];
  function doGrab() {
    var q = GRABQ; GRABQ = [];
    try {
      var ls = C.render.layers(), c = ls[0]; if (!c) throw new Error('no canvas');
      q.forEach(function (g) {
        var w = g.w, h = Math.max(2, Math.round(w * c.height / Math.max(1, c.width))), o = D.createElement('canvas'); o.width = w; o.height = h;
        var x = o.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
        ls.forEach(function (L) { try { x.drawImage(L, 0, 0, w, h); } catch (e) {} });
        g.ok(o.toDataURL('image/jpeg', 0.8));
      });
    } catch (e) { q.forEach(function (g) { g.no(e); }); }
  }
  if (!virtual) {
    W.requestAnimationFrame = function (cb) {
      return realRAF(function (ts) {
        var r = cb(ts);
        if (ticked) { ticked = false; if (GRABQ.length) doGrab(); if (PROJECT) { try { if (W.parent !== W && W.parent.__cfxFrame) W.parent.__cfxFrame(W); } catch (e) {} } }
        return r;
      });
    };
  }

  /* ------------------------------------------------------------------- canvas size */
  var desc = function (o, k) { return Object.getOwnPropertyDescriptor(o, k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(o), k) || Object.getOwnPropertyDescriptor(Window.prototype, k); };
  var dIW = desc(W, 'innerWidth'), dIH = desc(W, 'innerHeight'), dDPR = desc(W, 'devicePixelRatio');
  var realIW = function () { return dIW.get.call(W); }, realIH = function () { return dIH.get.call(W); }, realDPR = function () { return dDPR.get.call(W); };
  var dOW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  var presetFile = function (n) { return String(n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset'; };
  var even = function (n) { return Math.max(2, Math.round(n / 2) * 2); };

  var SIZE = { on: false, w: 0, h: 0, k: 1, lw: 0, lh: 0, dock: false, dw: 0, bh: 0 };   // bh: [project] the strip at the foot the project's timeline covers   // output pixels, pixel ratio, size the page is told
  /* [dock] The panel and its rail are fixed to the right edge of the window, full height. With the canvas at Window size,
     the page is told the window is only what they leave (innerWidth = that width) and its canvas sits there, so nothing is
     drawn under the panel. On a phone (under 820 px) the panel is a sheet over the picture and the window is the window. */
  function dockW() {                                   // how much of the window's right side the panel and rail take
    if (!panelRef || realIW() < 820) return 0;
    var root = panelRef.__root, rail = root && root.querySelector('.cs-rail');
    var rw = rail && getComputedStyle(rail).position === 'absolute' ? dOW.get.call(rail) : 0;
    return (panelRef.isOpen() ? dOW.get.call(root) : 0) + rw;
  }
  function syncDock() {
    if (CLEAN || RENDER) return;
    var on = !SIZE.on && !!panelRef && realIW() >= 820, dw = on ? Math.max(200, realIW() - dockW()) : 0;
    if (on === SIZE.dock && dw === SIZE.dw) return;
    SIZE.dock = on; SIZE.dw = dw;
    layout();
    W.dispatchEvent(new Event('resize'));
  }
  // Same look: drawn as on a screen whose short side is 1080, with more pixels (4K = 2 × in each direction).
  // More detail: drawn at the full size, one pixel each.
  function lookOf(look) {
    SIZE.k = look === 'detail' ? 1 : Math.max(1, Math.min(SIZE.w, SIZE.h) / 1080);
    SIZE.lw = SIZE.w / SIZE.k; SIZE.lh = SIZE.h / SIZE.k;
  }
  function setSize(w, h, look) {
    if (!w || !h) { SIZE.on = false; }
    else {
      SIZE.on = true; SIZE.w = even(w); SIZE.h = even(h);
      lookOf(look);
    }
    SIZE.dock = false; SIZE.dw = -1;
    if (!SIZE.on) syncDock();
    layout();
    W.dispatchEvent(new Event('resize'));
  }
  // Aspect ratios and resolutions. A resolution is the short side: 1080p 16:9 is 1920 × 1080, 1080p 9:16 is 1080 × 1920.
  var ASPECTS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '4:3': [4, 3], '21:9': [21, 9] };
  function sizeFor(aspect, res) {
    var r = ASPECTS[aspect], short = +res;
    if (!r || !short) return null;
    return r[0] >= r[1] ? [even(short * r[0] / r[1]), even(short)] : [even(short), even(short * r[1] / r[0])];
  }
  if (!CLEAN) {
    try {
      Object.defineProperty(W, 'innerWidth', { configurable: true, get: function () { return SIZE.on ? SIZE.lw : SIZE.dock ? SIZE.dw : realIW(); } });
      Object.defineProperty(W, 'innerHeight', { configurable: true, get: function () { return SIZE.on ? SIZE.lh : realIH() - SIZE.bh; } });
      Object.defineProperty(W, 'devicePixelRatio', { configurable: true, get: function () { return SIZE.on ? SIZE.k : realDPR(); } });
    } catch (e) { console.warn('Render: cannot set the canvas size in this browser', e); }
    if (RENDER) {
      setSizeQuiet(+params.get('w'), +params.get('h'), params.get('look'));
    } else {
      var saved = lsGet(KEY_SIZE);
      if (saved && saved.w) setSizeQuiet(saved.w, saved.h, saved.look);
    }
  }
  function setSizeQuiet(w, h, look) {                    // before the page's own code runs: no resize event needed
    SIZE.on = !!(w && h);
    if (SIZE.on) { SIZE.w = even(w); SIZE.h = even(h); lookOf(look); }
  }

  // The picture: the biggest canvas that isn't part of the kit.
  var mainCanvas = null, panelRef = null;
  function isKitUI(el) { return !!(el && el.closest && el.closest('.ctl-panel, .ctl-bar, .ctl-fab, .ctl-cambtn, .ctl-camhint, .cfx-ui')); }
  function findCanvas() {
    var best = null, area = 0;
    D.querySelectorAll('canvas').forEach(function (c) {
      if (isKitUI(c)) return;
      var a = (c.width || 0) * (c.height || 0);
      if (a > area) { area = a; best = c; }
    });
    return best;
  }
  // Layers: other full-window canvases over the picture (e.g. a 2D layer for labels). They are part of the
  // artwork: placed with the picture and drawn into the video in stacking order.
  function findLayers(main) {
    var out = [];
    D.querySelectorAll('canvas').forEach(function (c) {
      if (c === main || isKitUI(c) || !c.width || !c.height) return;
      var cs = getComputedStyle(c);
      if (cs.display === 'none' || (cs.position !== 'fixed' && cs.position !== 'absolute')) return;
      var big = c.__cfxStyled || (c.clientWidth >= realIW() * 0.9 && c.clientHeight >= (realIH() - SIZE.bh) * 0.9);
      if (big) out.push(c);
    });
    return out;
  }
  function stackOrder(list) {
    var z = function (c) { var v = parseInt(getComputedStyle(c).zIndex, 10); return isNaN(v) ? 0 : v; };
    return list.slice().sort(function (a, b) { return z(a) - z(b) || (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1); });
  }
  var STYLE_PROPS = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'transform', 'transform-origin', 'max-width', 'max-height', 'box-shadow', 'margin', 'inset'];
  function unstyle(c) {
    STYLE_PROPS.forEach(function (p) { c.style.removeProperty(p); });
    if (c.__cfxStyle != null) c.setAttribute('style', c.__cfxStyle);
    delete c.getBoundingClientRect;
    c.__cfxStyled = false;
  }
  var styledList = [];
  function layout() {
    var c = findCanvas();
    var want = c && (SIZE.on || SIZE.dock) ? [c].concat(findLayers(c)) : [];
    styledList.forEach(function (x) { if (want.indexOf(x) === -1) unstyle(x); });
    styledList = want;
    mainCanvas = c;
    if (!want.length) return;
    var m = RENDER ? 0 : 24;
    var pw = RENDER ? 0 : dockW();
    var aw = realIW() - pw - 2 * m, ah = realIH() - SIZE.bh - 2 * m;
    var s = Math.min(aw / SIZE.lw, ah / SIZE.lh, 1);
    var x = m + (aw - SIZE.lw * s) / 2, y = m + (ah - SIZE.lh * s) / 2;
    var LW = SIZE.lw, LH = SIZE.lh;
    if (!SIZE.on) { s = 1; x = 0; y = 0; LW = SIZE.dw; LH = realIH() - SIZE.bh; }   // [dock] the window beside the panel, as it is
    SIZE.x = x; SIZE.y = y; SIZE.s = s;
    want.forEach(function (el, i) {
      if (!el.__cfxStyled) { el.__cfxStyle = el.getAttribute('style'); el.__cfxStyled = true; }
      var set = function (p, v) { el.style.setProperty(p, v, 'important'); };
      set('position', 'fixed'); set('inset', 'auto'); set('left', x + 'px'); set('top', y + 'px'); set('right', 'auto'); set('bottom', 'auto');
      set('width', LW + 'px'); set('height', LH + 'px'); set('max-width', 'none'); set('max-height', 'none'); set('margin', '0');
      set('transform', s === 1 ? 'none' : 'scale(' + s + ')'); set('transform-origin', '0 0');
      set('box-shadow', RENDER || i || !SIZE.on ? 'none' : '0 0 0 ' + (1 / s) + 'px var(--ctl-line, rgba(255,255,255,.14))');
      // The page works in the size it was told: its canvases sit at 0,0 at that size.
      el.getBoundingClientRect = function () { return new DOMRect(0, 0, LW, LH); };
    });
  }
  if (!CLEAN) {
    W.addEventListener('resize', function (e) { if (e.isTrusted) { SIZE.dw = -1; syncDock(); layout(); } });
    var mo = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
        var n = list[i].addedNodes[j];
        if (n.nodeName === 'CANVAS' || (n.querySelector && !isKitUI(n) && n.querySelector('canvas'))) { realST(layout, 0); return; }
      }
    });
    var startMO = function () { mo.observe(D.documentElement, { childList: true, subtree: true }); layout(); };
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', startMO); else startMO();
  }

  /* --------------------------------------------- pointer: translate, record, block */
  var REC = null;                                       // the take being recorded
  var EXTRA = {};                                       // actions other layers register for takes (C.render.action)
  var SOUND = null;                                     // the audio file a layer plays: { state(), buffer(), untaken }
  var GATES = [];                                       // rendering: things to wait for before each frame is drawn (a video seeking to its place)
  function gates() { var ps = []; GATES.forEach(function (g) { try { var r = g(RT); if (r && r.then) ps.push(r); } catch (e) { console.error(e); } }); return ps.length ? Promise.all(ps) : null; }
  var RT = null, MARKS = null;                          // rendering: the video's time (s; below 0 while warming up) and the take's sound marks
  var SHORTCUT_KEYS = { '/': true, escape: true };      // keys the panel answers itself: recorded as actions, not as keys
  var POINTER = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick', 'contextmenu', 'wheel', 'mousedown', 'mousemove', 'mouseup'];
  function logical(e) {
    if (!SIZE.on || SIZE.s == null) return { x: e.clientX, y: e.clientY, w: W.innerWidth, h: W.innerHeight };
    return { x: (e.clientX - SIZE.x) / SIZE.s, y: (e.clientY - SIZE.y) / SIZE.s, w: SIZE.lw, h: SIZE.lh };
  }
  function cloneEvent(e, x, y) {
    var init = {
      bubbles: e.bubbles, cancelable: e.cancelable, composed: e.composed, clientX: x, clientY: y, screenX: e.screenX, screenY: e.screenY,
      ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, button: e.button, buttons: e.buttons, detail: e.detail,
      movementX: (e.movementX || 0) / (SIZE.s || 1), movementY: (e.movementY || 0) / (SIZE.s || 1), relatedTarget: e.relatedTarget,
    };
    if (W.PointerEvent && e instanceof PointerEvent) Object.assign(init, { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, pressure: e.pressure, width: e.width, height: e.height, tiltX: e.tiltX, tiltY: e.tiltY });
    if (W.WheelEvent && e instanceof WheelEvent) Object.assign(init, { deltaX: e.deltaX, deltaY: e.deltaY, deltaZ: e.deltaZ, deltaMode: e.deltaMode });
    var m = new e.constructor(e.type, init);
    m.__cfx = true;
    return m;
  }
  if (!CLEAN) POINTER.forEach(function (type) {
    W.addEventListener(type, function (e) {
      if (e.__cfx) return;
      if (RENDER) { if (e.isTrusted && !isKitUI(e.target)) { e.stopImmediatePropagation(); e.preventDefault(); } return; }
      if (isKitUI(e.target)) return;
      var p = logical(e);
      if (REC && /^pointer/.test(type) && !(panelRef && panelRef.camera && panelRef.camera())) {
        REC.events.push([REC.t(), 'p', type, +(p.x / p.w).toFixed(5), +(p.y / p.h).toFixed(5), e.button, e.buttons, e.pointerId, e.pointerType, e.isPrimary]);
      }
      if (!SIZE.on) return;
      e.stopImmediatePropagation();
      var m = cloneEvent(e, p.x, p.y);
      e.target.dispatchEvent(m);
      if (m.defaultPrevented) e.preventDefault();
    }, { capture: true, passive: false });
  });
  // keys: recorded for takes (not while typing, not in the panel, not with ⌘/Ctrl, not the panel's own shortcuts,
  // which are recorded as actions); blocked while rendering
  if (!CLEAN) ['keydown', 'keyup'].forEach(function (type) {
    W.addEventListener(type, function (e) {
      if (RENDER) { if (e.isTrusted && e.key !== 'Escape') e.stopImmediatePropagation(); return; }
      if (!REC || !e.isTrusted || e.metaKey || e.ctrlKey || e.repeat || SHORTCUT_KEYS[String(e.key).toLowerCase()]) return;
      var t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || isKitUI(t))) return;
      REC.events.push([REC.t(), 'k', type, e.key, e.code, e.shiftKey, e.altKey]);
    }, true);
  });
  // a pointer capture asked for by a replayed pointer has no real pointer behind it: let it pass quietly
  if (RENDER) ['setPointerCapture', 'releasePointerCapture'].forEach(function (m) {
    var f = Element.prototype[m];
    Element.prototype[m] = function () { try { return f.apply(this, arguments); } catch (e) {} };
  });

  // Was the caller code from the kit (this file), or the experiment's own? Read from the call stack:
  // line 0 is this function, line 1 the patched getter, line 2 whoever asked.
  var KIT_FILE = here ? here.split('?')[0] : 'kit/confluence.js';
  function calledByKit() {
    var lines = String(new Error().stack || '').split('\n').filter(function (l) { return /(https?|file):\/\//.test(l); });
    var caller = lines[2];
    return !caller || caller.indexOf(KIT_FILE) !== -1;
  }

  /* ------------------------------------------------------------------ storage (IDB) */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('confluence-render', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('takes', { keyPath: 'id' }); r.result.createObjectStore('jobs', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function idb(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(store, mode), s = tx.objectStore(store), out = fn(s);
        tx.oncomplete = function () { res(out && 'result' in out ? out.result : undefined); }; tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  var takesFor = function () { return idb('takes', 'readonly', function (s) { return s.getAll(); }).then(function (all) { return (all || []).filter(function (t) { return t.path === PATH; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; }); }); };
  var putTake = function (t) { return idb('takes', 'readwrite', function (s) { return s.put(t); }); };
  var delTake = function (id) { return idb('takes', 'readwrite', function (s) { return s.delete(id); }); };

  /* --------------------------------------------------------------------- the panel */
  var create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    if (RENDER) { opt.start = 'closed'; if (opt.storageKey) opt.storageKey += ':render'; }
    else if (PROJECT && realIW() >= 820) opt.start = 'open';   // in a project every copy keeps its panel open, so their pictures are the same size
    var actions = {}, labels = {}, actionNames = {};
    // actions people take: the bar's buttons and the panel's button rows, wrapped so a take can record them
    var wrap = function (id, fn, name) {
      actions[id] = fn; actionNames[id] = name || id;
      return function () { if (REC) REC.events.push([REC.t(), 'a', id]); return fn.apply(this, arguments); };
    };
    // [project] inside a project the bar's Pause plays and stops the whole project (timeline, sound, every experiment);
    // the page's own pause is kept for the project to call (C.render.sim)
    var host = function () { try { return PROJECT && !RENDER && parent !== W && parent.__project; } catch (e) { return null; } };
    if (PROJECT && !RENDER && Array.isArray(opt.bar)) opt.bar = opt.bar.map(function (it) {
      if (!it || it === '|' || typeof it.run !== 'function' || !(it.id === 'pause' || it.icon === 'pause')) return it;
      var own = it.run, isP = opt.isPaused;
      SIM = function (on) { var p = !!(isP && isP()); if (p === !!on) own(); };
      return Object.assign({}, it, { noRecord: true, run: function () { var h = host(); if (h) h.togglePlay(); else own(); } });
    });
    if (Array.isArray(opt.bar)) opt.bar = opt.bar.map(function (it) {
      if (!it || typeof it !== 'object' || typeof it.run !== 'function' || it.noRecord) return it;
      return Object.assign({}, it, { run: wrap('bar:' + (it.id || it.label), it.run, it.label) });
    });
    if (opt.shortcuts && typeof opt.shortcuts === 'object') {
      var sc = {};
      Object.keys(opt.shortcuts).forEach(function (key) {
        var it = opt.shortcuts[key];
        SHORTCUT_KEYS[key.toLowerCase()] = true;
        sc[key] = it && typeof it.run === 'function' ? Object.assign({}, it, { run: wrap('key:' + key, it.run, it.label) }) : it;
      });
      opt.shortcuts = sc;
    }
    Object.keys(EXTRA).forEach(function (id) { actions[id] = EXTRA[id].fn; if (EXTRA[id].name) actionNames[id] = EXTRA[id].name; });
    var tabs = Array.isArray(opt.tabs) ? opt.tabs : null;
    if (tabs) {
      opt.tabs = tabs.map(function (tab) {
        return Object.assign({}, tab, { groups: (tab.groups || []).map(function (g) {
          if (!g || !Array.isArray(g.rows)) return g;
          return Object.assign({}, g, { rows: g.rows.map(function (r) {
            if (Array.isArray(r)) { labels[r[0]] = r[1]; return r; }
            if (r && r.k) labels[r.k] = r.label;
            if (r && Array.isArray(r.colors)) r.colors.forEach(function (c) { labels[c.k] = c.label; });
            if (r && r.type === 'buttons' && Array.isArray(r.buttons)) {
              return Object.assign({}, r, { buttons: r.buttons.map(function (b) {
                return typeof b.onClick === 'function' ? Object.assign({}, b, { onClick: wrap('btn:' + tab.id + '/' + g.name + '/' + b.label, b.onClick, b.label) }) : b;
              }) });
            }
            return r;
          }) });
        }) });
      });
      if (!CLEAN && !RENDER) opt.tabs.push(Object.assign(renderTab(actionNames), host() ? { hidden: true } : {}));   // always the last tab; in a project the project's left panel renders, so this one is hidden (its Canvas keys still follow the project's shape)
    }
    opt.keep = (opt.keep || []).concat(CFX_KEYS);
    delete opt.presetTabName;                              // the design system: the first tab is always Presets
    if (!CLEAN && !RENDER) {                               // Record on the floating bar: starts and stops a take
      // Record is a red dot right after Pause, as in a music program; Canvas (size and shape) is an icon at the end that
      // opens its controls by the bar
      var items = Array.isArray(opt.bar) ? opt.bar.slice() : [];
      var rec = host() ? { id: 'cfx-rec', label: 'Record into the scenes', icon: 'record', noRecord: true, on: function () { var h = host(); return !!(h && h.armed()); }, run: function () { var h = host(); if (h) h.toggleRec(); } }
        : { id: 'cfx-rec', label: 'Record', icon: 'record', run: function () { toggleTake(panelRef); } };
      var pi = items.findIndex(function (a) { return a && a !== '|' && (a.id === 'pause' || a.icon === 'pause'); });
      if (pi >= 0) items.splice(pi + 1, 0, rec); else items.unshift(rec);
      if (host()) items.splice(items.indexOf(rec) + 1, 0, { id: 'cfx-mute', label: 'Mute', icon: MUTE_ICON, noRecord: true,
        on: function () { var h = host(); return !!(h && h.muted()); }, run: function () { var h = host(); if (h) h.toggleMute(); } });
      if (!host()) items.push('|', { id: 'cfx-canvas', label: 'Canvas', icon: CANVAS_ICON, pop: 'Canvas' });   // in a project the shape is set in the left panel's Render tab
      opt.bar = items;
    }
    if (host()) {                                          // [project] the project keeps the macros: they are made and turned in its left panel
      opt.scenesHidden = 'macros'; opt.scenesTabName = 'Macros';   // 2026-12-09: the experiment's own Macros tab (its knobs' ranges); scenes and setlist are the project's
    }
    // [gallery] preset pictures: the page's own are experiments/<slug>/presets/<name>.jpg (npm run preset-thumbs), yours are taken as you save
    if (!opt.presetThumb) opt.presetThumb = function (name) { return 'presets/' + presetFile(name) + '.jpg'; };
    if (!opt.snapPreset) opt.snapPreset = function () { return C.render.grab(360); };
    var userChange = opt.onChange;
    opt.onChange = function (k, v, def) {
      if (k.indexOf('cfx_') === 0) { if (panel) onCfx(k, v); return; }
      if (userChange) return userChange.apply(this, arguments);
    };

    var panel = create(opt);
    panelRef = panel;
    var root = panel.element;
    panel.__root = root;
    // What the page sees of the panel: while the canvas has a fixed size, the panel takes no room from it
    // (the picture is already placed beside it). The kit's own code still gets the real size, for its popovers and bar.
    if (!CLEAN) {
      var realRect = Element.prototype.getBoundingClientRect;
      root.getBoundingClientRect = function () {
        if ((SIZE.on || SIZE.dock) && !calledByKit()) return new DOMRect(W.innerWidth, 0, 0, W.innerHeight);
        return realRect.call(root);
      };
      ['offsetWidth', 'clientWidth'].forEach(function (prop) {
        var d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop) || Object.getOwnPropertyDescriptor(Element.prototype, prop);
        Object.defineProperty(root, prop, { configurable: true, get: function () { return (SIZE.on || SIZE.dock) && !calledByKit() ? 0 : d.get.call(root); } });
      });
    }
    var inset = panel.inset;
    if (inset) panel.inset = function () { var v = inset.call(panel); return SIZE.on || SIZE.dock ? 0 : v; };
    if (!CLEAN && !RENDER) {                             // [dock] opening, closing or widening the panel changes the window
      new MutationObserver(function () { syncDock(); realST(syncDock, 260); }).observe(root, { attributes: true, attributeFilter: ['class'] });
      syncDock();
    }
    panel.__actions = actions; panel.__labels = labels;

    var tick = panel.tick;
    panel.tick = function () {
      var r = tick.apply(panel, arguments);
      if (REC || EDITS.on) watch(panel);
      ticked = true;
      return r;
    };
    if (RENDER && !DRIVE) bootRender(panel);
    else if (!CLEAN && tabs) initUI(panel);
    if (virtual) reseed();
    return panel;
  }

  /* ---------------------------------------------------------------- the Render tab */
  var CANVAS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v14h14"/><path d="M3 7h14v14"/></svg>';   // crop marks
  var CFX_KEYS = ['cfx_aspect', 'cfx_res', 'cfx_w', 'cfx_h', 'cfx_look', 'cfx_secs', 'cfx_fps', 'cfx_quality', 'cfx_start', 'cfx_warm', 'cfx_first', 'cfx_edits'];
  var savedSize = lsGet(KEY_SIZE) || {};
  function renderTab(names) {
    // the experiment's own actions, for "First press" (pausing is never what you want there)
    var acts = [['', 'Nothing']], seen = {};
    Object.keys(names).forEach(function (id) {
      var name = String(names[id]);
      if (/^(pause|play)\b/i.test(name) || seen[name.toLowerCase()]) return;
      seen[name.toLowerCase()] = true; acts.push([id, name]);
    });
    var px = function (v) { return Math.round(v) + ' px'; };
    return { id: 'render', name: 'Render', groups: [
      { name: 'Canvas', id: 'cfx-canvas', open: true, rows: [
        { type: 'note', text: 'Give the picture a fixed size to work at and to export. It is shown scaled to fit beside the panel.' },
        { k: 'cfx_aspect', type: 'chips', shapes: true, label: 'Aspect', value: savedSize.aspect || 'window',
          options: [['window', 'Window'], ['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1'], ['4:5', '4:5'], ['4:3', '4:3'], ['21:9', '21:9'], ['free', 'Free']],
          tip: 'The shape of the picture. Window follows the window as it is; Free lets width and height be anything.' },
        { k: 'cfx_res', type: 'chips', label: 'Resolution', value: savedSize.res || '1080', options: [['1080', '1080p'], ['1440', '1440p'], ['2160', '4K'], ['custom', 'Custom']],
          tip: 'The short side of the picture: 1080p 16:9 is 1920 × 1080, 1080p 9:16 is 1080 × 1920, 4K 16:9 is 3840 × 2160.' },
        { k: 'cfx_w', label: 'Width', min: 256, max: 7680, step: 2, value: savedSize.w || 1920, format: px, lfo: false, tip: 'In pixels; the height follows to keep the aspect, unless the aspect is Free. Double-click to type a number.' },
        { k: 'cfx_h', label: 'Height', min: 256, max: 7680, step: 2, value: savedSize.h || 1080, format: px, lfo: false, tip: 'In pixels; the width follows to keep the aspect, unless the aspect is Free. Double-click to type a number.' },
        { k: 'cfx_look', type: 'chips', label: 'Larger than the screen', value: savedSize.look || 'same', options: [['same', 'Same look'], ['detail', 'More detail']],
          tip: 'Same look draws as a 1080p screen would, only sharper. More detail draws at the full size, so particles, grain and lines come out finer.' },
      ] },
      { name: 'Takes', id: 'cfx-takes', rows: [
        { type: 'note', text: 'A take records what you do while the scene runs: knobs, presets, scenes, macros, the bar, the pointer and keys. Render it afterwards at full quality.' },
        { type: 'buttons', buttons: [{ label: 'Record take', onClick: function (p) { toggleTake(p); } }] },
        { type: 'custom', build: function (el, p) { takesEl = el; drawTakes(); } },
      ] },
      { name: 'Export', id: 'cfx-export', rows: [
        { k: 'cfx_secs', label: 'Length', min: 1, max: 600, step: 1, value: 10, format: function (v) { return v >= 60 ? Math.floor(v / 60) + ':' + String(Math.round(v % 60)).padStart(2, '0') : Math.round(v) + ' s'; }, lfo: false, tip: 'Picking a take sets this to its length.' },
        { k: 'cfx_fps', type: 'chips', label: 'Frame rate', value: 30, options: [[24, '24'], [30, '30'], [60, '60']] },
        { k: 'cfx_quality', type: 'chips', label: 'Quality', value: 'good', options: [['small', 'Small file'], ['good', 'Good'], ['high', 'High']] },
        { k: 'cfx_start', type: 'chips', label: 'Start', value: 'fresh', options: [['fresh', 'From the beginning'], ['warm', 'After a warm-up']],
          tip: 'A render always starts the scene afresh. From the beginning records from its very first frame; After a warm-up lets it run unrecorded first, so it has settled.' },
        { k: 'cfx_warm', label: 'Warm-up', min: 0, max: 30, step: .5, value: 3, format: function (v) { return v ? v.toFixed(1) + ' s' : 'none'; }, lfo: false, tip: 'Used when Start is After a warm-up. With a take, rounded up to land on the beat the take started on.' },
        { k: 'cfx_first', type: 'chips', label: 'First press', value: '', options: acts,
          tip: 'One of the scene\'s own actions, pressed just before the first recorded frame: Clear, say, so the picture builds up from nothing.' },
        { k: 'cfx_edits', type: 'chips', label: 'Export edits', value: 'off', options: [['off', 'Off'], ['on', 'On']],
          tip: 'While on, any control you change is kept for the export and used for the whole render, over the take. Turning it off puts back what you had.' },
        { type: 'custom', build: function (el, p) { editsEl = el; drawEdits(); } },
        { type: 'buttons', buttons: [{ label: 'Render video', onClick: function (p) { startRender(p); } }] },
        { type: 'custom', build: function (el) { noteEl = el; el.className = 'ctl-note cfx-msg'; } },
      ] },
    ] };
  }

  // Aspect: the kit draws it as a row of shapes (chips with shapes: true)

  var KEY_PICK = 'cfx.take:' + PATH;                    // the picked take survives a render's reload
  var takesEl = null, editsEl = null, noteEl = null, TAKES = [], SELECTED = lsGet(KEY_PICK);
  function pickTake(id) { SELECTED = id || null; lsSet(KEY_PICK, SELECTED); }
  var EDITS = { on: false, vals: lsGet(KEY_EDITS) || {}, before: {}, last: null };
  var say = function (t) { if (noteEl) noteEl.textContent = t || ''; };
  function label(p, k) { return (p.__labels && p.__labels[k]) || k; }
  function fmtT(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function initUI(p) {
    // the Canvas group's own values are the truth once the panel exists
    var v = p.values;
    applySizeFrom(p, true);
    EDITS.on = false; if (v.cfx_edits === 'on') p.set('cfx_edits', 'off');
    takesFor().then(function (t) {
      TAKES = t;
      if (SELECTED && !TAKES.some(function (x) { return x.id === SELECTED; })) pickTake(null);
      drawTakes();
    }).catch(function () {});
    var st = D.createElement('style');
    st.textContent = CSS;
    D.head.appendChild(st);
    realST(layout, 0);
    // the panel opening or closing changes the room beside it
    new MutationObserver(function () { layout(); }).observe(p.__root, { attributes: true, attributeFilter: ['class'] });
  }
  var syncing = false;
  function onCfx(k, v) {
    var p = panelRef;
    if (!p || syncing || RENDER) return;
    var V = p.values, set = function (key, val) { syncing = true; try { p.set(key, val); } finally { syncing = false; } };
    if (k === 'cfx_aspect' || k === 'cfx_res') {
      if (k === 'cfx_res' && V.cfx_aspect === 'window' && v !== 'custom') set('cfx_aspect', '16:9');   // a resolution needs a shape
      var sz = sizeFor(V.cfx_aspect, V.cfx_res);
      if (k === 'cfx_aspect' && V.cfx_res === 'custom' && ASPECTS[V.cfx_aspect]) {           // keep the width, fit the height
        var r = ASPECTS[V.cfx_aspect]; sz = [even(V.cfx_w), even(V.cfx_w * r[1] / r[0])];
      }
      if (sz) { set('cfx_w', sz[0]); set('cfx_h', sz[1]); }
      applySizeFrom(p);
    } else if (k === 'cfx_w' || k === 'cfx_h') {
      if (V.cfx_aspect === 'window') set('cfx_aspect', 'free');
      var ar = ASPECTS[V.cfx_aspect];
      if (ar) {                                             // the other side follows, to keep the aspect
        if (k === 'cfx_w') set('cfx_h', even(V.cfx_w * ar[1] / ar[0])); else set('cfx_w', even(V.cfx_h * ar[0] / ar[1]));
      }
      var match = ['1080', '1440', '2160'].filter(function (res) { var z = sizeFor(V.cfx_aspect, res); return z && z[0] === even(V.cfx_w) && z[1] === even(V.cfx_h); })[0];
      set('cfx_res', match || 'custom');
      applySizeFrom(p);
    } else if (k === 'cfx_look') applySizeFrom(p);
    else if (k === 'cfx_edits') setEdits(p, v === 'on');
  }
  function applySizeFrom(p, quiet) {
    var v = p.values, win = v.cfx_aspect === 'window';
    var w = win ? 0 : v.cfx_w, h = win ? 0 : v.cfx_h;
    lsSet(KEY_SIZE, { aspect: v.cfx_aspect, res: v.cfx_res, w: w, h: h, look: v.cfx_look });
    if (quiet && SIZE.on === !!w && (!w || (SIZE.w === even(w) && SIZE.h === even(h)))) { layout(); return; }
    setSize(w, h, v.cfx_look);
  }

  /* --- export edits */
  function setEdits(p, on) {
    if (on === EDITS.on) return;
    if (on && REC) { say('Stop the take first.'); p.set('cfx_edits', 'off'); return; }
    EDITS.on = on;
    var snap = p.snapshot();
    if (on) {
      EDITS.before = {};
      Object.keys(snap).forEach(function (k) { if (k.indexOf('cfx_') !== 0 && k.indexOf('__') !== 0) EDITS.before[k] = snap[k]; });
      Object.keys(EDITS.vals).forEach(function (k) { if (k in snap) p.set(k, EDITS.vals[k]); });   // show the export as it will be
      EDITS.last = p.snapshot();
      say('Export edits on: what you change now is kept for the export.');
    } else {
      Object.keys(EDITS.vals).forEach(function (k) { if (k in EDITS.before) p.set(k, EDITS.before[k]); });
      EDITS.last = null;
      say('Back to the live settings. The export edits are kept.');
    }
    drawEdits();
  }
  function drawEdits() {
    if (!editsEl) return;
    var p = panelRef, ks = Object.keys(EDITS.vals);
    editsEl.className = 'cfx-list';
    if (!ks.length) { editsEl.innerHTML = '<div class="cfx-empty">No export edits.</div>'; return; }
    editsEl.innerHTML = ks.map(function (k) {
      var v = EDITS.vals[k];
      return '<div class="cfx-item"><span class="cfx-name">' + esc(label(p, k)) + '</span><span class="cfx-val">' + esc(typeof v === 'number' ? +v.toFixed(3) : v) +
        '</span><button type="button" class="cfx-x" data-k="' + esc(k) + '" aria-label="Remove">×</button></div>';
    }).join('') + '<button type="button" class="cfx-link" data-clear>Clear all</button>';
    editsEl.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-clear')) EDITS.vals = {}; else delete EDITS.vals[b.dataset.k];
      lsSet(KEY_EDITS, EDITS.vals); drawEdits();
    };
  }

  /* --- watching the panel: takes and export edits */
  /* a take notes the sound file's place when the take starts and whenever it starts, stops or jumps (a loop wraps by itself) */
  function soundMark(force) {
    if (!REC || !SOUND) return;
    var s = null; try { s = SOUND.state(); } catch (e) {} if (!s) return;
    var t = REC.t(), m = REC.snd, on = !!s.playing, pos = +s.pos || 0, dur = isFinite(+s.dur) ? +s.dur : 0;
    if (!force && m) {
      var want = m.on ? m.pos + (t - m.t) : m.pos; if (dur > 0) want = want % dur;
      var off = Math.abs(pos - want); if (dur > 0) off = Math.min(off, dur - off);
      if (m.on === on && (!on || off < 0.25)) return;
    }
    REC.snd = { t: t, pos: pos, on: on };
    REC.events.push([t, 'a', 'cfx-snd', [+pos.toFixed(4), on ? 1 : 0, +dur.toFixed(4)]]);
  }
  function soundMarks(job) {
    var ev = (job.take && job.take.events) || [], out = [];
    ev.forEach(function (e) { if (e[1] === 'a' && e[2] === 'cfx-snd' && Array.isArray(e[3])) out.push({ t: e[0], pos: +e[3][0] || 0, on: !!e[3][1], dur: +e[3][2] || 0 }); });
    if (!job.take && SOUND && SOUND.untaken && SOUND.untaken()) out.push({ t: 0, pos: 0, on: true, dur: 0 });   // no take: the file from its start
    return out;
  }
  function soundAt(t) {                                 // where the file is at video time t, by the marks
    var m = null; if (!MARKS || t == null) return { on: false, pos: 0 };
    for (var i = 0; i < MARKS.length && MARKS[i].t <= t + 1e-6; i++) m = MARKS[i];
    if (!m || t < 0) return { on: false, pos: 0 };
    var pos = m.on ? m.pos + (t - m.t) : m.pos; if (m.dur > 0) pos = ((pos % m.dur) + m.dur) % m.dur;
    return { on: m.on, pos: pos };
  }
  /* the stretch of the file the take heard, as plain samples */
  function soundPcm(buf, secs) {
    var sr = buf.sampleRate, n = Math.max(1, Math.round(secs * sr)), L = buf.length, chs = Math.min(2, buf.numberOfChannels);
    var src = [], out = [], F = Math.round(sr * 0.004);
    for (var c = 0; c < chs; c++) { src.push(buf.getChannelData(c)); out.push(new Float32Array(n)); }
    for (var i = 0; i < MARKS.length; i++) {
      var m = MARKS[i]; if (!m.on) continue;
      var a = Math.max(0, Math.round(m.t * sr)), b = i + 1 < MARKS.length ? Math.min(n, Math.round(MARKS[i + 1].t * sr)) : n;
      var p0 = Math.round(m.pos * sr) - a;
      for (var c2 = 0; c2 < chs; c2++) {
        var s = src[c2], o = out[c2];
        for (var j = a; j < b; j++) {
          var k = (p0 + j) % L; if (k < 0) k += L;
          var g = Math.min(1, (j - a + (a === 0 ? F : 0)) / F, (b - j + (b === n ? F : 0)) / F);   // a few ms of fade where it starts or stops
          o[j] = s[k] * g;
        }
      }
    }
    return { sr: sr, chs: chs, n: n, data: out };
  }
  async function soundCodec(sr, chs) {
    if (!W.AudioEncoder) return null;
    var tries = [{ codec: 'mp4a.40.2', mux: 'aac', bitrate: 256000 }, { codec: 'opus', mux: 'opus', bitrate: 192000 }];
    for (var i = 0; i < tries.length; i++) {
      var c = { codec: tries[i].codec, sampleRate: sr, numberOfChannels: chs, bitrate: tries[i].bitrate };
      try { var r = await AudioEncoder.isConfigSupported(c); if (r.supported) return { enc: c, mux: tries[i].mux }; } catch (e) {}
    }
    return null;
  }
  async function soundEncode(muxer, cfg, pcm) {
    var err = null, enc = new AudioEncoder({ output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); }, error: function (e) { err = e; } });
    enc.configure(cfg.enc);
    var block = 4096;
    for (var a = 0; a < pcm.n; a += block) {
      var len = Math.min(block, pcm.n - a), planar = new Float32Array(len * pcm.chs);
      for (var c = 0; c < pcm.chs; c++) planar.set(pcm.data[c].subarray(a, a + len), c * len);
      var ad = new AudioData({ format: 'f32-planar', sampleRate: pcm.sr, numberOfFrames: len, numberOfChannels: pcm.chs, timestamp: Math.round(a * 1e6 / pcm.sr), data: planar });
      enc.encode(ad); ad.close();
      if (err) throw err;
      await C.encoderRoom(enc, 20, sleep, function () { return err; });
    }
    await enc.flush(); enc.close();
    if (err) throw err;
  }

  function watch(p) {
    var snap = p.snapshot();
    if (REC) {
      soundMark(false);
      var t = REC.t(), last = REC.last;
      for (var k in snap) if (k.indexOf('cfx_') !== 0 && snap[k] !== last[k]) REC.events.push([t, 'v', k, snap[k]]);
      REC.last = snap;
      var lf = JSON.stringify(p.lfos());
      if (lf !== REC.lfos) { REC.lfos = lf; REC.events.push([t, 'l', JSON.parse(lf)]); }
      var lbl = fmtT(t);
      if (lbl !== REC.shown) { REC.shown = lbl; if (REC.btn) REC.btn.textContent = 'Stop take · ' + lbl; recBar(p, lbl); }
      if (t > 1800) toggleTake(p);                          // half an hour is plenty
    }
    if (EDITS.on && EDITS.last) {
      var changed = false;
      for (var k2 in snap) if (k2.indexOf('cfx_') !== 0 && k2.indexOf('__') !== 0 && snap[k2] !== EDITS.last[k2]) { EDITS.vals[k2] = snap[k2]; changed = true; }
      EDITS.last = snap;
      if (changed) { lsSet(KEY_EDITS, EDITS.vals); drawEdits(); }
    }
  }

  /* --- takes */
  function takeButton(p) {
    var bs = p.__root.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) if (/^(Record take|Stop take)/.test(bs[i].textContent.trim())) return bs[i];
    return null;
  }
  function recBar(p, lbl) {                                // the bar's red dot: pulsing with the time beside it while a take runs
    var b = p.bar && p.bar() && p.bar().querySelector('[data-icon="record"]'); if (!b) return;
    b.classList.toggle('cfx-recording', lbl != null);
    var t = b.querySelector('.cfx-rtime');
    if (lbl == null) { if (t) t.remove(); b.setAttribute('aria-label', 'Record'); b.title = 'Record a take'; return; }
    if (!t) { t = D.createElement('span'); t.className = 'cfx-rtime'; b.appendChild(t); }
    t.textContent = lbl; b.setAttribute('aria-label', 'Stop the take, ' + lbl); b.title = 'Stop the take';
  }
  function toggleTake(p) {
    if (!REC) {
      if (EDITS.on) p.set('cfx_edits', 'off');
      var t0 = now();
      REC = { t: function () { return +((now() - t0) / 1000).toFixed(4); }, events: [], last: p.snapshot(), lfos: JSON.stringify(p.lfos()),
        start: p.exportJson(), page: pageState(), beats: p.beats ? p.beats() : 0, btn: takeButton(p), size: lsGet(KEY_SIZE), shown: '' };
      soundMark(true);
      if (REC.btn) REC.btn.textContent = 'Stop take · 0:00';
      recBar(p, '0:00');
      say('Recording. Everything you do is in the take until you stop it.');
      return;
    }
    var r = REC; REC = null;
    if (r.btn) r.btn.textContent = 'Record take';
    recBar(p, null);
    var dur = r.t();
    if (dur < 0.5) { say('That take was too short to keep.'); return; }
    var take = { id: 't' + Date.now().toString(36), path: PATH, name: 'Take ' + (TAKES.length + 1), at: new Date().toISOString(), dur: dur,
      beats: r.beats, start: r.start, page: r.page, size: r.size, events: r.events, seed: (realRandom() * 4294967295) >>> 0, v: 1 };
    TAKES.push(take); pickTake(take.id);
    p.set('cfx_secs', Math.max(1, Math.ceil(dur)));
    putTake(take).then(function () { say(take.name + ' kept: ' + fmtT(dur) + '.'); }).catch(function () { say(take.name + ' recorded, but this browser could not keep it. Save it as a file.'); });
    drawTakes();
  }
  function drawTakes() {
    if (!takesEl) return;
    takesEl.className = 'cfx-list';
    var row = function (id, name, meta, sel, tools) {
      return '<div class="cfx-item cfx-pick" data-id="' + id + '" aria-current="' + sel + '"><span class="cfx-dot"></span><span class="cfx-name">' + esc(name) +
        '</span><span class="cfx-val">' + esc(meta) + '</span>' + tools + '</div>';
    };
    takesEl.innerHTML = row('', 'Current settings', 'no take', !SELECTED, '') + TAKES.map(function (t) {
      return row(t.id, t.name, fmtT(t.dur), SELECTED === t.id,
        '<button type="button" class="cfx-x" data-save="' + t.id + '" title="Save as a file" aria-label="Save as a file">↓</button>' +
        '<button type="button" class="cfx-x" data-del="' + t.id + '" title="Delete (click twice)" aria-label="Delete">×</button>');
    }).join('') + '<button type="button" class="cfx-link" data-open>Open a take file…</button>';
    takesEl.onclick = function (e) {
      var b = e.target.closest('button');
      if (b && b.dataset.del) {
        if (b.dataset.armed) { delTake(b.dataset.del).catch(function () {}); TAKES = TAKES.filter(function (t) { return t.id !== b.dataset.del; }); if (SELECTED === b.dataset.del) pickTake(null); drawTakes(); }
        else { b.dataset.armed = '1'; b.textContent = 'Delete?'; realST(function () { if (b.isConnected) { delete b.dataset.armed; b.textContent = '×'; } }, 2500); }
        return;
      }
      if (b && b.dataset.save) {
        var t = TAKES.find(function (x) { return x.id === b.dataset.save; });
        download(new Blob([JSON.stringify({ format: 'confluence-take', version: 1, take: t })], { type: 'application/json' }), fileStem() + '-' + slug(t.name) + '.take.json');
        return;
      }
      if (b && b.hasAttribute('data-open')) { openTakeFile(); return; }
      var it = e.target.closest('.cfx-pick');
      if (!it) return;
      pickTake(it.dataset.id);
      var tk = TAKES.find(function (x) { return x.id === SELECTED; });
      if (tk && panelRef) panelRef.set('cfx_secs', Math.max(1, Math.ceil(tk.dur)));
      drawTakes();
    };
    takesEl.ondblclick = function (e) {
      var it = e.target.closest('.cfx-pick'); if (!it || !it.dataset.id) return;
      var tk = TAKES.find(function (x) { return x.id === it.dataset.id; });
      var n = prompt('Name this take', tk.name);
      if (n && n.trim()) { tk.name = n.trim(); putTake(tk).catch(function () {}); drawTakes(); }
    };
  }
  function openTakeFile() {
    var inp = D.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () {
      var f = inp.files[0]; if (!f) return;
      f.text().then(function (txt) {
        var d = JSON.parse(txt), t = d && d.take;
        if (!t || !Array.isArray(t.events)) throw new Error('not a take');
        t.id = 't' + Date.now().toString(36); t.path = PATH;
        TAKES.push(t); pickTake(t.id); putTake(t).catch(function () {}); drawTakes();
        say('Opened ' + t.name + '.');
      }).catch(function () { say('That file is not a take.'); });
    };
    inp.click();
  }
  var slug = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  var fileStem = function () { var m = PATH.match(/experiments\/([^/]+)\//); return (m ? m[1] : slug(D.title)) || 'experiment'; };
  function download(blob, name) {
    var a = D.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    D.body.appendChild(a); a.click(); a.remove();
    realST(function () { URL.revokeObjectURL(a.href); }, 60000);
  }

  /* --- starting a render: the job goes to IndexedDB, the page reloads with ?render */
  function startRender(p, untaken) {                     // untaken: whatever take is picked, this one is made from the settings
    if (untaken) { pickTake(null); drawTakes(); }
    if (REC) { say('Stop the take first.'); return; }
    if (!W.VideoEncoder) { say('This browser cannot make videos. Use a recent Chrome or Safari.'); return; }
    var v = p.values, take = SELECTED ? TAKES.find(function (t) { return t.id === SELECTED; }) : null;
    var w, h, look = v.cfx_look;
    if (v.cfx_aspect === 'window') { var dpr = Math.min(realDPR(), 2); w = even(realIW() * dpr); h = even((realIH() - SIZE.bh) * dpr); look = 'same'; }
    else { w = v.cfx_w; h = v.cfx_h; }
    var start = take ? take.start : p.exportJson();
    if (EDITS.on) { // the live values are the export's now; the start keeps the ones from before
      start = JSON.parse(JSON.stringify(start));
      Object.keys(EDITS.before).forEach(function (k) { if (start.values && k in EDITS.vals) start.values[k] = EDITS.before[k]; });
    }
    var job = { id: 'j' + Date.now().toString(36), path: PATH, at: Date.now(), take: take ? { events: take.events, beats: take.beats, name: take.name, dur: take.dur } : null,
      start: start, page: take ? take.page : pageState(), edits: Object.assign({}, EDITS.vals), secs: v.cfx_secs, fps: +v.cfx_fps, quality: v.cfx_quality, warm: v.cfx_start === 'warm' ? v.cfx_warm : 0, first: v.cfx_first || '', w: even(w), h: even(h), look: look,
      name: fileStem() + (take ? '-' + slug(take.name) : '') + '-' + even(w) + 'x' + even(h) };
    var q = new URLSearchParams(location.search);          // keep the page's own settings (e.g. ?mosh), add the render's
    var add = { render: job.id, w: job.w, h: job.h, look: look, view: SIZE.on && SIZE.s ? +SIZE.s.toFixed(4) : 1, seed: take ? take.seed : (realRandom() * 4294967295) >>> 0 };
    Object.keys(add).forEach(function (k) { q.set(k, add[k]); });
    say('Starting the render…');
    idb('jobs', 'readwrite', function (s) { return s.put(job); }).then(function () {
      location.href = location.pathname + '?' + q.toString();
    }).catch(function (e) { say('Could not start the render: ' + e.message); });
  }

  /* ------------------------------------------------------------- the render itself */
  var ui = null;
  function overlay() {
    var st = D.createElement('style');
    st.textContent = CSS + '.ctl-panel,.ctl-fab,.ctl-bar,.ctl-cambtn,.ctl-camhint{display:none!important}';
    D.head.appendChild(st);
    var block = D.createElement('div'); block.className = 'cfx-ui cfx-block'; D.body.appendChild(block);
    var el = D.createElement('div'); el.className = 'cfx-ui cfx-progress';
    el.innerHTML = '<div class="cfx-line"><span></span></div><span class="cfx-text">Getting ready…</span><span class="cfx-div"></span>' +
      '<button type="button" class="cfx-btn" data-act="cancel">Cancel</button>';
    D.body.appendChild(el);
    ui = { el: el, text: el.querySelector('.cfx-text'), bar: el.querySelector('.cfx-line span') };
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'cancel') { cancelled = true; back(); }
      if (b.dataset.act === 'back') back();
      if (b.dataset.act === 'again' && lastBlob) download(lastBlob, lastName);
    });
    W.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cancelled = true; back(); } });
  }
  // what a page keeps outside its panel (where the camera has walked to): { get: () => plain data, set: (data, taken) }, see C.render.state
  function pageState() { try { return C.render.state ? C.render.state.get() : null; } catch (e) { console.error(e); return null; } }
  var cancelled = false, lastBlob = null, lastName = '';
  function back() {                                      // the page as it was, without the render's settings
    var q = new URLSearchParams(location.search);
    ['render', 'w', 'h', 'look', 'seed'].forEach(function (k) { q.delete(k); });
    var rest = q.toString();
    location.href = location.pathname + (rest ? '?' + rest : '');
  }
  function show(t, frac) { if (ui) { ui.text.textContent = t; if (frac != null) ui.bar.style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(2) + '%'; } }
  function done(msg, ok) {
    if (!ui) return;
    ui.text.textContent = msg;
    ui.el.querySelector('[data-act="cancel"]').outerHTML = (ok ? '<button type="button" class="cfx-btn" data-act="again">Download again</button>' : '') +
      '<button type="button" class="cfx-btn cfx-primary" data-act="back">Back to the experiment</button>';
  }
  function loadScript(src) {
    return new Promise(function (res, rej) { var s = D.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('could not load ' + src)); }; D.head.appendChild(s); });
  }
  var sleep = function (ms) { return new Promise(function (r) { realST(r, ms); }); };

  function bootRender(panel) {
    var start = function () { overlay(); runRender(panel).catch(function (e) { console.error(e); done('The render stopped: ' + (e && e.message || e), false); }); };
    if (D.body) start(); else D.addEventListener('DOMContentLoaded', start);
  }

  // one frame of the page: due timers, then every frame callback, waiting for any that is async
  function step(dtMs) {
    vt += dtMs;
    runTimers();
    var q = rafQ; rafQ = [];
    var pending = [];
    for (var i = 0; i < q.length; i++) {
      try { var r = q[i].cb(vt); if (r && typeof r.then === 'function') pending.push(r); } catch (e) { console.error(e); }
    }
    return pending.length ? Promise.all(pending).catch(function (e) { console.error(e); }) : null;
  }

  // [gallery] a page that builds things in real time (shaders compiling) says so with C.render.busy = () => bool: a stepped clock
  // waits for it after each frame, so a render or a check never runs on with half-built parts, and comes out the same every time
  async function settle() {
    var t0 = realNow();
    while (C.render.busy && C.render.busy() && realNow() - t0 < 120000) await sleep(40);
  }

  async function runRender(panel) {
    var job = await idb('jobs', 'readonly', function (s) { return s.get(RENDER); });
    if (!job) { done('This render was already made or has expired.', false); return; }
    idb('jobs', 'readwrite', function (s) { return s.delete(job.id); }).catch(function () {});
    if (!W.Mp4Muxer) await loadScript(KIT_BASE + 'lib/mp4-muxer.js');

    // 1. let the page start: real time passes until it asks for its first frame
    show('Getting ready…', 0);
    var t0 = realNow();
    while (!rafQ.length) {
      if (realNow() - t0 > 30000) throw new Error('the experiment did not start drawing');
      var a = realNow(); await sleep(16); vt += realNow() - a; runTimers();
    }
    vt = Math.round(vt);                                // (whole ms from here on, for the same reason)
    if (SOUND && SOUND.ready) { show('Reading the sound…', 0); try { await SOUND.ready(); } catch (e) { console.error(e); } }   // a layer that reads the file itself (Spectrogram)
    // 2. the settings the take started from, then the export edits on top
    C.render.take = job.take ? job.take.events : null;  // other layers (glitch.js) replay from it
    if (job.start) panel.importJson(job.start);
    if (C.render.state && job.page) try { C.render.state.set(job.page, !!job.take); } catch (e) { console.error(e); }
    // the settings presets leave alone (Glitch, Grid, Tracker, Sound: the panel's keep list) aren't loaded by importJson; set them here
    if (job.start && job.start.values) Object.keys(job.start.values).forEach(function (k) { if (k in panel.values && panel.values[k] !== job.start.values[k]) panel.set(k, job.start.values[k]); });
    var edits = job.edits || {};
    if (job.start && job.start.values && 'autores' in job.start.values && !('autores' in edits)) edits.autores = 'off';  // a render must not lower its own resolution
    Object.keys(edits).forEach(function (k) { if (k in panel.values) panel.set(k, edits[k]); });
    layout();
    MARKS = soundMarks(job);                              // after the settings: whether the page listens to its file can depend on them

    var fps = job.fps || 30, dt = 1000 / fps, total = Math.max(1, Math.round((job.secs || 10) * fps));
    // warm-up, rounded up so the beat lands where it was when the take started
    var tempo = +(panel.values.__tempo || (job.start && job.start.values && job.start.values.__tempo) || 120);
    var warm = Math.max(0, job.warm || 0);
    if (job.take && tempo > 0 && warm > 0) {
      var spb = 60 / tempo, want = (((job.take.beats || 0) % 16) + 16) % 16;   // where in a four-bar phrase the take began
      var n = Math.max(0, Math.ceil((warm / spb - want) / 16));
      warm = (want + 16 * n) * spb;
    }
    var warmFrames = Math.round(warm * fps);
    var pressFirst = function () {                        // "First press": one of the scene's actions, just before frame 0
      var fn = job.first && panel.__actions[job.first];
      if (fn) try { fn(panel); } catch (x) { console.error(x); }
    };
    if (!warmFrames) pressFirst();
    for (var i = 0; i < warmFrames && !cancelled; i++) {
      RT = (i - warmFrames) / fps;
      var gw = gates(); if (gw) await gw;
      var pw = step(dt); if (pw) await pw; await settle();
      if (lastQueue) await lastQueue.onSubmittedWorkDone();
      if (i % 10 === 0) { show('Warming up · ' + Math.round(i / fps) + ' s of ' + Math.round(warm) + ' s', 0); await sleep(0); }
    }

    if (warmFrames) pressFirst();

    // 3. the encoder
    var W_ = job.w, H_ = job.h;
    // bits per pixel per frame: grainy, particle-heavy pictures need plenty (4K30 High ≈ 90 Mbps)
    var bpp = { small: 0.08, good: 0.18, high: 0.35 }[job.quality] || 0.18;
    var bitrate = Math.round(Math.min(W_ * H_ * fps * bpp, 240e6));
    var mbps = Math.ceil(W_ / 16) * Math.ceil(H_ / 16) * fps;
    var levels = [[0x28, 245760], [0x2a, 522240], [0x32, 589824], [0x33, 983040], [0x34, 2073600], [0x3c, 4177920], [0x3d, 8355840], [0x3e, 16711680]];
    var tries = [];
    levels.forEach(function (l) { if (l[1] >= mbps) tries.push({ codec: 'avc1.6400' + l[0].toString(16).padStart(2, '0'), mux: 'avc' }); });
    tries.push({ codec: 'hvc1.1.6.L153.B0', mux: 'hevc' }, { codec: 'hvc1.1.6.L186.B0', mux: 'hevc' });
    var cfg = null;
    for (var c = 0; c < tries.length && !cfg; c++) {
      var probe = { codec: tries[c].codec, width: W_, height: H_, bitrate: bitrate, framerate: fps, latencyMode: C.encoderMode() };
      if (tries[c].mux === 'avc') probe.avc = { format: 'avc' };
      try { var sup = await VideoEncoder.isConfigSupported(probe); if (sup.supported) cfg = { enc: probe, mux: tries[c].mux }; } catch (e) {}
    }
    if (!cfg) throw new Error('this browser cannot encode a ' + W_ + ' × ' + H_ + ' video. Try 4K or smaller');
    // the sound the take heard, if the page played a file
    var pcm = null, acfg = null, noSound = '';
    if (SOUND && MARKS.some(function (m) { return m.on; })) {
      show('Reading the sound…', 0);
      try {
        var abuf = await SOUND.buffer();
        if (abuf) { pcm = soundPcm(abuf, total / fps); acfg = await soundCodec(pcm.sr, pcm.chs); if (!acfg) { pcm = null; noSound = 'this browser cannot encode sound'; } }
        else noSound = 'the sound file is no longer on this page';
      } catch (e) { console.error(e); pcm = null; noSound = 'the sound file could not be read'; }
    }
    var muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: cfg.mux, width: W_, height: H_, frameRate: fps },
      audio: pcm ? { codec: acfg.mux, numberOfChannels: pcm.chs, sampleRate: pcm.sr } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    if (pcm) { show('Encoding the sound…', 0); await soundEncode(muxer, acfg, pcm); }
    var encErr = null;
    var enc = new VideoEncoder({ output: function (chunk, meta) { try { muxer.addVideoChunk(chunk, meta); } catch (e) { encErr = encErr || e; } }, error: function (e) { encErr = e; } });
    enc.configure(cfg.enc);
    var out = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(W_, H_) : Object.assign(D.createElement('canvas'), { width: W_, height: H_ });
    var octx = out.getContext('2d');

    // 4. frames: replay the take, draw, capture, encode
    var events = (job.take && job.take.events) || [], ei = 0;
    var t1 = realNow(), canvas = null, layers = [];
    var stage = getComputedStyle(D.body).backgroundColor;      // what shows through a see-through picture
    if (!stage || stage === 'rgba(0, 0, 0, 0)' || stage === 'transparent') stage = getComputedStyle(D.documentElement).backgroundColor;
    if (!stage || stage === 'rgba(0, 0, 0, 0)' || stage === 'transparent') stage = '#000';
    for (var f = 0; f < total; f++) {
      if (cancelled) return;
      if (encErr) throw encErr;
      var tSec = f / fps; RT = tSec;
      while (ei < events.length && events[ei][0] <= tSec) { replay(panel, events[ei], edits); ei++; }
      var gr = gates(); if (gr) await gr;
      var pr = step(dt); if (pr) await pr; await settle();
      canvas = canvas && canvas.isConnected ? canvas : findCanvas();
      if (!canvas) throw new Error('no canvas to record');
      if (f % 15 === 0) layers = stackOrder([canvas].concat(findLayers(canvas)));
      octx.fillStyle = stage; octx.fillRect(0, 0, W_, H_);
      for (var li = 0; li < layers.length; li++) {       // in the same task the frame was drawn in
        var L = layers[li];
        if (L === canvas || getComputedStyle(L).visibility !== 'hidden') octx.drawImage(L, 0, 0, W_, H_);
      }
      var frame = new VideoFrame(out, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();
      if (lastQueue) await lastQueue.onSubmittedWorkDone();
      await C.encoderRoom(enc, 6, sleep, function () { return encErr; }, W_ * H_);
      if (f % 3 === 0 || f === total - 1) {
        var el = (realNow() - t1) / 1000, left = el / (f + 1) * (total - f - 1);
        show('Rendering ' + W_ + ' × ' + H_ + ' · frame ' + (f + 1) + ' of ' + total + ' · ' + (f > 5 ? fmtT(left) + ' left' : 'starting'), (f + 1) / total);
        await sleep(0);
      }
    }
    show('Finishing the file…', 1);
    await enc.flush();
    if (encErr) throw encErr;
    muxer.finalize();
    lastBlob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    lastName = job.name + '.mp4';
    download(lastBlob, lastName);
    done('Saved ' + lastName + ' (' + (lastBlob.size / 1048576).toFixed(1) + ' MB, ' + fmtT(total / fps) + (pcm ? ', with sound' : '') + ' in ' + fmtT((realNow() - t1) / 1000) + ')' +
      (noSound ? '. No sound: ' + noSound + '.' : '.'), true);
  }

  function replay(panel, e, edits) {
    var type = e[1];
    if (type === 'v') { if (!(e[2] in edits) && e[2] in panel.values) panel.set(e[2], e[3]); return; }
    if (type === 'l') {
      var cur = panel.lfos(), want = e[2] || {};
      Object.keys(cur).forEach(function (k) { if (!(k in want)) panel.clearLfo(k); });
      Object.keys(want).forEach(function (k) { if (JSON.stringify(cur[k]) !== JSON.stringify(want[k])) panel.setLfo(k, want[k]); });
      return;
    }
    if (type === 'a') { var fn = panel.__actions[e[2]] || (EXTRA[e[2]] && EXTRA[e[2]].fn); if (fn) try { fn(panel, e[3]); } catch (x) { console.error(x); } return; }
    if (type === 'p') {
      var c = findCanvas(); if (!c) return;
      var x = e[3] * W.innerWidth, y = e[4] * W.innerHeight;
      var init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: e[5], buttons: e[6], pointerId: e[7], pointerType: e[8], isPrimary: e[9] };
      var pe = new PointerEvent(e[2], init); pe.__cfx = true; c.dispatchEvent(pe);
      var mt = { pointerdown: 'mousedown', pointermove: 'mousemove', pointerup: 'mouseup' }[e[2]];
      if (mt && e[8] === 'mouse') { var me = new MouseEvent(mt, init); me.__cfx = true; c.dispatchEvent(me); }
      return;
    }
    if (type === 'k') {
      var ke = new KeyboardEvent(e[2], { key: e[3], code: e[4], shiftKey: e[5], altKey: e[6], bubbles: true, cancelable: true });
      (D.activeElement && !isKitUI(D.activeElement) ? D.activeElement : D.body).dispatchEvent(ke);
    }
  }

  /* ------------------------------------------------------------------------ styles */
  var CSS = [
    '.cfx-list{display:flex;flex-direction:column;gap:2px;margin:2px 0 10px;font:12.5px/1.3 var(--ctl-font);color:var(--ctl-ink)}',
    '.cfx-item{display:flex;align-items:center;gap:8px;min-height:28px;padding:0 6px 0 8px;border-radius:var(--ctl-r-band,7px)}',
    '.cfx-pick{cursor:pointer}.cfx-pick:hover{background:var(--ctl-section)}.cfx-pick[aria-current="true"]{background:var(--ctl-band)}',
    '.cfx-dot{width:6px;height:6px;border-radius:50%;flex:none;box-shadow:inset 0 0 0 1px var(--ctl-dim)}.cfx-pick[aria-current="true"] .cfx-dot{background:var(--ctl-accent);box-shadow:none}',
    '.cfx-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.cfx-val{color:var(--ctl-dim);font-variant-numeric:tabular-nums;font-size:11px}',
    '.cfx-x{appearance:none;border:0;background:none;color:var(--ctl-dim);font:12px var(--ctl-font);padding:2px 6px;border-radius:6px;cursor:pointer}.cfx-x:hover{color:var(--ctl-ink);background:var(--ctl-section)}',
    '.cfx-link{appearance:none;border:0;background:none;color:var(--ctl-dim);font:12px var(--ctl-font);padding:4px 8px;text-align:left;cursor:pointer}.cfx-link:hover{color:var(--ctl-ink)}',
    '.cfx-empty{color:var(--ctl-dim);font-size:12px;padding:2px 8px}',
    '.cfx-msg{min-height:1em}',
    '.ctl-bar button.ctl-bicon.cfx-recording{width:auto;padding:0 9px 0 6px;gap:5px}',
    '.ctl-bar button.cfx-recording svg circle{animation:cfx-pulse 1s ease-in-out infinite}',
    '@keyframes cfx-pulse{50%{opacity:.35}}@media (prefers-reduced-motion:reduce){.ctl-bar button.cfx-recording svg circle{animation:none}}',
    '.cfx-rtime{font-variant-numeric:tabular-nums;color:var(--ctl-rec,#ff3b30)}',
    '.ctl-body .ctl-group[data-gid="cfx-canvas"]{display:none}',
    '.cfx-block{position:fixed;inset:0;z-index:2147483000;cursor:progress}',
    '.cfx-progress{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:12px;max-width:calc(100vw - 32px);',
    'padding:0 6px 0 16px;height:40px;border-radius:var(--ctl-r-bar,16px);background:var(--ctl-sheet);border:1px solid var(--ctl-line);',
    '-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);font:12px/1 var(--ctl-font);color:var(--ctl-ink);font-variant-numeric:tabular-nums;overflow:hidden;user-select:none}',
    '.cfx-line{position:absolute;left:0;right:0;top:0;height:2px}.cfx-line span{display:block;height:100%;width:0;background:var(--ctl-accent)}',
    '.cfx-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ctl-dim)}',
    '.cfx-div{width:1px;height:18px;background:var(--ctl-line);flex:none}',
    '.cfx-btn{appearance:none;border:0;background:none;color:var(--ctl-ink);font:12px var(--ctl-font);height:30px;padding:0 10px;border-radius:10px;cursor:pointer;white-space:nowrap}',
    '.cfx-btn:hover{background:var(--ctl-section)}.cfx-btn:focus-visible{outline:2px solid var(--ctl-accent)}',
    '.cfx-primary{background:var(--ctl-accent);color:var(--ctl-on-accent)}.cfx-primary:hover{background:var(--ctl-accent)}',
  ].join('');

  var layerList = null, layerN = 0;
  C.createPanel = createPanel;
  C.__render = true;
  C.render = {
    size: SIZE, rendering: !!RENDER, get panel() { return panelRef; },   // for tests and the console
    // for other layers of the kit (glitch.js):
    action: function (id, fn, name) { EXTRA[id] = { fn: fn, name: name || '' }; },     // replayable; named ones join First press
    note: function (id, arg) { if (REC) REC.events.push(arg === undefined ? [REC.t(), 'a', id] : [REC.t(), 'a', id, arg]); },
    ignoreKeys: function (keys) { keys.forEach(function (k) { SHORTCUT_KEYS[String(k).toLowerCase()] = true; }); },
    get recording() { return !!REC; },
    sound: function (src) { SOUND = src; },                      // a layer's audio file: { state: () => ({ pos, playing, dur }), buffer: () => Promise<AudioBuffer>, ready, untaken: () => bool }
    get time() { return RT; },
    // [gallery] for a project: the picture's canvases as drawn (bottom first, hidden ones left out), and where they sit
    layers: function () {
      if (!layerList || ++layerN % 30 === 0 || !layerList[0] || !layerList[0].isConnected) { var c = findCanvas(); layerList = c ? stackOrder([c].concat(findLayers(c))) : []; }
      return layerList.filter(function (L, i) { return !i || L.style.visibility !== 'hidden'; });
    },
    // [gallery] a project's recording: the same events a take records (values, LFOs, actions and pads, pointer, keys),
    // without the take's UI; quiet() tells it a change came from the project (scene settings, a morph, a lane), not a person
    sim: function (on) { if (SIM) SIM(on); },
    // [project] the timeline covers this much of the window's foot: the picture stops above it, the panel goes on to the bottom
    bottom: function (px) { px = Math.max(0, Math.round(+px || 0)); if (px === SIZE.bh) return; SIZE.bh = px; D.documentElement.style.setProperty('--cfx-bh', px + 'px'); layout(); W.dispatchEvent(new Event('resize')); },
    canvas: function () { return mainCanvas || findCanvas(); },
    grab: function (w) { return new Promise(function (ok, no) { GRABQ.push({ w: w || 360, ok: ok, no: no }); setTimeout(function () { var i = GRABQ.findIndex(function (g) { return g.ok === ok; }); if (i >= 0) { GRABQ.splice(i, 1); no(new Error('no frame')); } }, 3000); }); },
    presetFile: function (n) { return presetFile(n); },
    // How big one page pixel is on screen while the picture has a fixed size (scaled to fit). Overlays sized in screen
    // pixels (the Tracker) divide by it so they keep their size whatever the canvas; a render uses the preview's value.
    view: function () { var v = +params.get('view'); if (RENDER && v > 0) return v; return SIZE.on && SIZE.s > 0 ? SIZE.s : 1; },   // the page's main canvas (sizeGuide draws over it)
    dockW: function () { return dockW(); },                // [project] the page's simulation runs (true) or stops
    rec: {
      start: function () {
        if (REC || !panelRef) return false; var t0 = now(), p = panelRef;
        REC = { t: function () { return +((now() - t0) / 1000).toFixed(4); }, events: [], last: p.snapshot(), lfos: JSON.stringify(p.lfos()), start: null, beats: 0, btn: null, size: null, shown: '' };
        return true;
      },
      stop: function () { var r = REC; REC = null; if (panelRef) recBar(panelRef, null); return r ? r.events : []; },
      get on() { return !!REC; },
      get events() { return REC ? REC.events : []; },
      quiet: function (k, v) { if (REC) { if (k === null) REC.lfos = JSON.stringify(panelRef.lfos()); else REC.last[k] = v; } },
      play: function (e) { if (panelRef) replay(panelRef, e, {}); },
    },
    // [gallery] a project's render (?render=drive): it steps this page's clock, frame by frame
    drive: DRIVE ? {
      started: function () { return rafQ.length > 0; },
      idle: function (ms) { vt += ms; runTimers(); },             // while the page loads: time passes, no frames
      step: function (ms) { var p = step(ms); return Promise.resolve(p).then(function () { return lastQueue ? lastQueue.onSubmittedWorkDone() : null; }).then(settle); },
    } : null,                                   // rendering: the video's time in seconds
    state: null,                                // a page sets this: { get(), set(data, taken) }, carried into takes and renders, so they start where the page was
    start: function () { startRender(panelRef, true); }, // make a video of the settings as they are (no take)
    busy: null,                                 // a page sets this: () => true while it is still building something in real time (see settle)
    gate: function (fn) { GATES.push(fn); },             // rendering: fn(t) runs before each frame; a promise it returns is waited for
    soundAt: function (t) { return soundAt(t == null ? RT : t); },   // rendering: { on, pos } of the file at that time
  };
  W.createPanel = createPanel;
})();
