/* ======================================================================= gallery.js
   What the gallery adds on top of the Confluence kit. Appended to kit/confluence.js by
   `npm run kit`. Edit this file, not kit/confluence.js.

   1. Clean mode. With ?clean in the URL (the thumbnail script and the gallery's hover
      previews use it) the panel starts closed and the kit's chrome is hidden, so only the
      picture shows.
   2. Phones. Below 820px the panel starts closed unless the page sets `start`.
   3. Settings per file. storageKey gets the page's path added, so v1.html, v2.html and
      index.html of the same experiment each keep their own saved settings.
   4. panel.inset(). How many pixels the open panel covers at the right edge, eased so it
      glides when the panel opens or closes. Centre the picture in what is left:
        const inset = panel.inset();   // every frame
        centreX = (innerWidth - inset) / 2;
   5. panel.sizeGuide(keys, fn). While one of those controls is being changed (and a moment after),
      two rings are drawn over the picture: the largest and the smallest size it will make, as
      Voids II does for its voids. fn() returns { hi, lo } radii in the page's CSS pixels, and
      optionally hiLabel and loLabel. Not for particle sizes: too small to read as a ring.
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__gallery) return;

  var clean = /[?&]clean\b/.test(location.search);
  if (clean) {
    var st = document.createElement('style');
    st.textContent = '.ctl-panel,.ctl-fab,.ctl-bar,.ctl-dock,.ctl-cambtn,.ctl-camhint{display:none!important}';
    (document.head || document.documentElement).appendChild(st);
  }

  var create = C.createPanel;
  /* [quiet] 2026-12-07: dials on the shared tabs (Sound, Rhythm, Datamosh, Grid, the glitch families, Tracker, Render), as Voids II
     draws its own: the main amounts as circles (c), times as tilting lines (l), counts as their number (v). Added to every page's quiet.hero. */
  var KIT_LOOKS = {
    c: 'snd_vel snd_k_thr snd_s_thr snd_h_thr snd_gain gx_chspeed gx_glbreak gx_glamt gx_glkicktail gx_glhold gx_glint ' +
      'gx_dmfade gx_dmamt gx_dmgain gx_gramt gx_grgap gx_slshare gx_sldx gx_sldy gx_slsq gx_slsmear gx_slblur gx_sldrift gx_sltravel gx_slslide ' +
      'gx_grshx gx_grshy gx_grsqueeze gx_grrshift gx_grrscale gx_grempty gx_grwlen gx_grwshift gx_grwsq gx_grwsize gx_grscspeed gx_grswamt gx_grswn gx_grswspeed gx_grbamt ' +
      'gx_glrw gx_glrh gx_glcd gx_glpl gx_glpt gx_glxs gx_glxa gx_gljit gx_gledge gx_glsplit gx_glshift gx_glcrush gx_glneg ' +
      'gx_glstretch gx_glbandw gx_glbarbright gx_glflick gx_glwarp gx_glwarpamt gx_glsmear gx_glghost gx_glcsplit gx_glhsl gx_glrb gx_glrbamt gx_glrbdark ' +
      'gx_glstip gx_glblocks gx_glgrain gx_mzuneven gx_mzmos gx_mzcover gx_mzout gx_mzpan gx_mzneg gx_mzdim gx_mznet ' +
      'tk_thr tk_size tk_lw tk_op tk_linkreach tk_linkop tk_blur tk_bwin gx_sdamt gx_sdscale',
    l: 'gx_sddir gx_tap gx_dmlen gx_grin gx_grhold gx_grout2 gx_grbrate gx_grbglide gx_glmovet gx_mzmovet cfx_warm',
    v: 'gx_chlen gx_glkickn gx_grcols gx_grrows gx_slrows gx_sln gx_glslices gx_glrbbands gx_mzcols gx_mzlk tk_count cfx_secs',
  };
  function kitLooks(opt) {
    if (opt.quiet === false) return;
    var q = Object.assign({}, opt.quiet && opt.quiet !== true ? opt.quiet : {}), L = function (k) { return KIT_LOOKS[k].split(' '); };
    q.hero = (q.hero || []).concat(L('c'), L('l'), L('v')); q.line = (q.line || []).concat(L('l')); q.value = (q.value || []).concat(L('v'));
    opt.quiet = q;
  }
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    kitLooks(opt);
    // The design system: below 820px the panel is a bottom sheet and starts closed.
    if (clean || (!opt.start && innerWidth < 820)) opt.start = 'closed';
    if (opt.storageKey) opt.storageKey = opt.storageKey + '@' + location.pathname.replace(/index\.html$/, '');
    if (opt.storageKey && /[?&]project\b/.test(location.search)) opt.storageKey += '#project';   // inside a project: its own settings, so the page on its own is left as it was
    // [surface] the frame rate on the bar opens the Quality group, when the page has one and names no other
    if (!opt.statusGroup) {
      var hasQ = function (x) { return Array.isArray(x) && x.some(function (t) { return t && ((t.name === 'Quality' && t.rows) || hasQ(t.groups)); }); };
      if (hasQ(opt.tabs) || hasQ(opt.groups)) opt.statusGroup = 'Quality';
    }
    var panel = create(opt);

    var shown = 0, last = performance.now();
    // [surface] the panel floats with a margin and its tab rail beside it: count those too
    function railed(el) { var t = el.querySelector('.cs-rail'); return el.offsetWidth + (t && getComputedStyle(t).position === 'absolute' ? t.offsetWidth : 0); }
    panel.inset = function () {
      var now = performance.now(), dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      var target = (!clean && panel.isOpen() && innerWidth >= 820) ? railed(panel.element) : 0;
      // ~320ms glide, matching the bar's re-centring
      shown += (target - shown) * (1 - Math.exp(-dt * 12));
      if (Math.abs(target - shown) < 0.5) shown = target;
      return shown;
    };
    if (!clean) nav(panel);
    panel.sizeGuide = function (keys, fn) { if (!clean && !/[?&]render=/.test(location.search)) sizeGuide(panel, keys, fn); return panel; };
    return panel;
  }

  // The bar starts with a way back to the gallery and the page's versions (the working copy and each saved vN.html)
  function nav(panel) {
    var bar = panel.bar && panel.bar(), row = bar && bar.querySelector('.ctl-brow');
    var m = /\/experiments\/([^/]+)\/(?:(index|v(\d+))\.html)?$/.exec(location.pathname);
    if (!row || !m) return;
    var slug = m[1], here = m[3] ? +m[3] : 0;
    var back = document.createElement('a');
    back.className = 'ctl-bar-back'; back.href = '../../'; back.title = 'Back to the gallery';
    back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>Gallery';
    var ver = document.createElement('button');
    ver.className = 'ctl-bar-ver'; ver.textContent = here ? 'v' + here : 'Latest'; ver.title = 'Versions'; ver.setAttribute('aria-haspopup', 'menu'); ver.setAttribute('aria-expanded', 'false');
    var sep = document.createElement('i');
    if (/[?&]project\b/.test(location.search)) return;   // inside a project: the project has its own way back, and no versions to switch
    row.insertBefore(sep, row.firstChild); row.insertBefore(ver, sep); row.insertBefore(back, ver);
    // shown inside the gallery's viewer: let the gallery close it or switch version, so its address stays right
    var host = null;
    try { host = window.parent !== window && window.parent.__galleryViewer; } catch (e) {}
    if (host) back.addEventListener('click', function (e) { e.preventDefault(); host.close(); });
    if (host && host.ownBar) host.ownBar();
    var menu = null;
    function close() { if (menu) { menu.hidden = true; ver.setAttribute('aria-expanded', 'false'); } }
    ver.addEventListener('click', function () {
      if (menu && !menu.hidden) { close(); return; }
      fetch('../../experiments.json').then(function (r) { return r.json(); }).then(function (list) {
        var e = list.filter(function (x) { return x.slug === slug; })[0];
        var vs = (e && e.versions) || [];
        if (!menu) {
          menu = document.createElement('div'); menu.className = 'ctl-vmenu'; menu.setAttribute('role', 'menu');
          ['pointerdown', 'touchstart', 'wheel'].forEach(function (ev) { menu.addEventListener(ev, function (x) { x.stopPropagation(); }, { passive: true }); });
          document.body.appendChild(menu);
          document.addEventListener('pointerdown', function (x) { if (menu && !menu.hidden && !menu.contains(x.target) && !ver.contains(x.target)) close(); }, true);
          document.addEventListener('keydown', function (x) { if (x.key === 'Escape') close(); });
        }
        var it = function (href, name, note, cur) {
          return '<a role="menuitem" href="' + href + '"' + (cur ? ' aria-current="true"' : '') + '><span>' + name + '</span><small>' + note + '</small></a>';
        };
        var esc = function (t) { return String(t || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
        menu.innerHTML = it('index.html', 'Latest', 'working copy', !here) + vs.slice().reverse().map(function (v) {
          return it('v' + v.v + '.html', 'v' + v.v, esc(v.date), here === v.v);
        }).join('');
        vs.slice().reverse().forEach(function (v, i) { menu.children[i + 1].title = v.note || ''; });
        var r = ver.getBoundingClientRect();
        if (host) [].forEach.call(menu.children, function (a) {
          a.addEventListener('click', function (e) { var mv = /v(\d+)\.html$/.exec(a.getAttribute('href')); e.preventDefault(); close(); host.open(slug, mv ? +mv[1] : 0); });
        });
        menu.style.left = r.left + 'px'; menu.style.top = (r.bottom + 8) + 'px';
        menu.hidden = false; ver.setAttribute('aria-expanded', 'true');
      }).catch(function () {});
    });
  }

  function sizeGuide(panel, keys, fn) {
    var ui = null, timer = 0, want = {};
    keys.forEach(function (k) { want[k] = true; });
    var ring = function (dash) {
      return 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;box-sizing:border-box;border:1.5px ' + dash +
        ' rgba(255,255,255,.95);box-shadow:0 0 0 1px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.55)';
    };
    var lab = 'position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap';
    function show() {
      var g; try { g = fn(); } catch (e) { return; }
      if (!g) return;
      if (!ui) {
        ui = document.createElement('div'); ui.setAttribute('aria-hidden', 'true');
        ui.style.cssText = 'position:fixed;z-index:8;pointer-events:none;overflow:hidden;font:600 11px/1.2 -apple-system,system-ui,sans-serif;color:#fff;letter-spacing:.02em;text-shadow:0 0 4px #000,0 0 2px #000';
        ui.innerHTML = '<div style="' + ring('solid') + '"></div><div style="' + ring('dashed') + '"></div><div style="' + lab + '"></div><div style="' + lab + '"></div>';
        document.body.appendChild(ui);
      }
      // over the picture: the main canvas as it shows on screen (scaled, when the Render tab gives it a fixed size)
      var cv = null, area = 0;
      try { cv = C.render && C.render.canvas && C.render.canvas(); } catch (e) {}   // the page's own canvas, not a full-window overlay
      if (!cv) document.querySelectorAll('canvas').forEach(function (c) { if (c.closest && c.closest('.ctl-panel, .ctl-bar')) return; var a = c.width * c.height; if (a > area) { area = a; cv = c; } });
      // the canvas as it really shows (render.js tells the page it fills a window of its own size: that is the scale of fn's numbers)
      var r = cv ? Element.prototype.getBoundingClientRect.call(cv) : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      var pw = cv ? cv.getBoundingClientRect().width : 0;
      var w = r.width, h = r.height, wide = document.documentElement.clientWidth >= 820, pr = panel.element.getBoundingClientRect();
      if (wide && panel.isOpen() && pr.left > r.left + 240 && pr.left < r.left + r.width) w = pr.left - r.left;   // what the panel leaves
      if (!wide) h = h * 0.42;                                                                                   // above the sheet on a phone
      var k = r.width / Math.max(1, pw && pw !== r.width ? pw : window.innerWidth), hi = Math.max(g.hi, g.lo) * k, lo = Math.min(g.hi, g.lo) * k, c = ui.children;
      ui.style.left = r.left + 'px'; ui.style.top = r.top + 'px'; ui.style.width = w + 'px'; ui.style.height = h + 'px';
      c[0].style.width = c[0].style.height = Math.max(2, hi * 2) + 'px';
      c[1].style.width = c[1].style.height = Math.max(2, lo * 2) + 'px';
      c[2].textContent = g.hiLabel || 'largest'; c[2].style.top = Math.max(2, h / 2 - hi - 16) + 'px';
      c[3].textContent = g.loLabel || 'smallest'; c[3].style.top = (h / 2 + lo + 4) + 'px';
      clearTimeout(timer);
      timer = setTimeout(function () { if (ui) { ui.remove(); ui = null; } }, 1100);
    }
    // only for a person's own change (a drag, a typed number, a key), not an LFO, a preset or a scene moving it
    var held = false, lastIn = -1e9, mark = function () { lastIn = performance.now(); };
    panel.element.addEventListener('pointerdown', function () { held = true; mark(); }, true);
    window.addEventListener('pointerup', function () { held = false; }, true);
    panel.element.addEventListener('keydown', mark, true);
    panel.element.addEventListener('wheel', mark, { capture: true, passive: true });
    panel.on('change', function (k) { if (want[k] && (held || performance.now() - lastIn < 400)) show(); });
  }

  /* GLSL shared by pages and the effect layers (2026-12-17), so each exists once. spectrum(t): the colours of light, t 0 (red) .. 1 (violet),
     as Slitfield's Prism wrote it; the three channels overlap, so seven taps weighted by it add back up to white. */
  /* the encoder's way of working: 'quality' where it works. Safari 27 takes frames in that mode and never gives one back, not even when
     told to finish (measured on the Mac, 2026-12-29); in 'realtime' all come, in order. Every browser on an iPhone is Safari inside. */
  const encoderMode = () => (/AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent) ? 'realtime' : 'quality');
  /* wait until the browser's encoder has room for another frame (most = how many may wait). Safari's holds on to some frames until
     more come, so a count that has to fall first never does: when it has not moved for half a second, more frames are let in (as far
     as memory goes, about 1 GB), then it is told to finish what it has. nap(ms) = a wait in real time, failed() = its error, if any,
     px = pixels a frame. The studio has a copy (studio/core/render.js): change both. */
  async function encoderRoom(enc, most, nap, failed, px) {
    const top = Math.max(most * 2, Math.min(60, Math.floor(1e9 / ((px || 1) * 4))));
    let q = enc.encodeQueueSize, still = 0, flushed = 0;
    while (enc.encodeQueueSize > (enc.__room || most)) {
      const e = failed(); if (e) throw e;
      if (enc.state === 'closed') return;
      await nap(5);
      if (enc.encodeQueueSize !== q) { q = enc.encodeQueueSize; still = 0; continue; }
      if (++still < 100) continue;
      still = 0;
      if ((enc.__room || most) < top) enc.__room = Math.min(top, (enc.__room || most) * 2);
      else if (!flushed) { flushed = 1; enc.flush().catch(() => {}); }
      else if (++flushed > 60) throw new Error('the browser\'s video encoder stopped answering');
    }
  }
  var glsl = { spectrum: 'vec3 spectrum(float t){ return clamp(vec3(1.5-abs(t*4.-1.), 1.5-abs(t*4.-2.), 1.5-abs(t*4.-3.)),0.,1.); }' };
  window.Confluence = { createPanel: createPanel, clean: clean, glsl: glsl, encoderRoom: encoderRoom, encoderMode: encoderMode, __gallery: true };
  window.createPanel = createPanel;
})();
