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
   ======================================================================================= */
(function () {
  'use strict';
  var C = window.Confluence;
  if (!C || C.__gallery) return;

  var clean = /[?&]clean\b/.test(location.search);
  if (clean) {
    var st = document.createElement('style');
    st.textContent = '.ctl-panel,.ctl-fab,.ctl-bar,.ctl-cambtn,.ctl-camhint{display:none!important}';
    (document.head || document.documentElement).appendChild(st);
  }

  var create = C.createPanel;
  function createPanel(opt) {
    opt = Object.assign({}, opt);
    // The design system: below 820px the panel is a bottom sheet and starts closed.
    if (clean || (!opt.start && innerWidth < 820)) opt.start = 'closed';
    if (opt.storageKey) opt.storageKey = opt.storageKey + '@' + location.pathname.replace(/index\.html$/, '');
    var panel = create(opt);

    var shown = 0, last = performance.now();
    panel.inset = function () {
      var now = performance.now(), dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      var target = (!clean && panel.isOpen() && innerWidth >= 820) ? panel.element.offsetWidth : 0;
      // ~320ms glide, matching the bar's re-centring
      shown += (target - shown) * (1 - Math.exp(-dt * 12));
      if (Math.abs(target - shown) < 0.5) shown = target;
      return shown;
    };
    return panel;
  }

  window.Confluence = { createPanel: createPanel, clean: clean, __gallery: true };
  window.createPanel = createPanel;
})();
