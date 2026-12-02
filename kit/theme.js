/* [surface] Theme editor for the Control Surface trial. Add ?theme to an experiment's address:
   a small box at the top left changes the panel's colours, corners and drop shadow live, keeps them
   in this browser (localStorage 'cs-theme'), and "Copy for Claude" copies them as text to paste back.
   Without ?theme nothing here runs. The colours are the --th-* variables at the end of bundle.css. */
(function () {
  // ?theme may be on this page's address, or on the gallery's around it (also after its #/slug).
  var where = location.search + location.hash;
  try { if (window.top !== window) where += ' ' + window.top.location.search + window.top.location.hash; } catch (e) {}
  if (!/[?&]theme\b/.test(where) || /[?&](clean|render=)/.test(location.search)) return;
  var KEY = 'cs-theme-6';  // new key: the defaults changed, so old saved values are dropped
  var COLOURS = [
    ['Panel', [['th-panel-top', 'Top', '#161719'], ['th-panel-bottom', 'Bottom', '#161719'], ['th-tabs', 'Tab strip', '#161719']]],
    ['Text', [['th-ink', 'Main', '#ffffff'], ['th-ink2', 'Second', '#969696'], ['th-dim', 'Faint', '#ebebeb']]],
    ['Buttons', [['th-card', 'Ground', '#444444'], ['th-btn-ink', 'Text', '#ffffff'], ['th-sel', 'Chosen ground', '#c0c0c0'], ['th-sel-ink', 'Chosen text', '#1d1d1f']]],
    ['Controls', [['th-accent', 'Accent', '#ffad66'], ['th-fill', 'Fill', '#aaaaaa'], ['th-track', 'Track', '#444444'], ['th-rec', 'Record', '#e2453a']]],
    ['LFO', [['th-lfo', 'Colour', '#ffad66'], ['th-lfo-ed', 'Editor ground', '#222324'], ['th-lfo-scope', 'Wave box', '#1a1b1c'], ['th-lfo-handle', 'Dial handle', '#5c5d62']]],
    ['Black bar', [['th-rail-top', 'Top', '#161719'], ['th-rail-bottom', 'Bottom', '#141415'], ['th-rail-icon', 'Icons', '#b6b9bc'], ['th-rail-on', 'Icon on', '#ffffff']]],
    ['Floating bar', [['th-bar', 'Ground', '#1d1d1f'], ['th-bar-ink', 'Text', '#919191']]]
  ];
  var NUMS = [ // id, label, min, max, step, default, unit
    ['lfoband', 'Band strength', 0, 100, 1, 100, '%'],
    ['dring', 'Dial ring', 1, 12, 0.5, 2.5, ''], ['dvalue', 'Dial value', 1, 12, 0.5, 3, ''], ['slider', 'Slider', 1, 10, 0.5, 2.5, 'px'],
    ['radius', 'Corners', 0, 40, 1, 22, 'px'],
    ['sx', 'Across', -40, 40, 1, 0, 'px'], ['sy', 'Down', -40, 60, 1, 3, 'px'],
    ['sblur', 'Blur', 0, 120, 1, 54, 'px'], ['sspread', 'Spread', -30, 40, 1, -3, 'px'],
    ['sop', 'Opacity', 0, 100, 1, 45, '%'],
    ['stw', 'Width', 0, 3, 0.5, 1.5, 'px'], ['stt', 'Top', 0, 100, 1, 48, '%'], ['stb', 'Bottom', 0, 100, 1, 0, '%'],
    ['lsize', 'Size', 7, 14, 0.5, 8, 'px'], ['idle', 'Idle controls', 30, 100, 1, 75, '%']
  ];
  // control names: the style sets font, capitals, spacing and weight; Size is separate
  var SF = 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif', HV = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  var LSTYLE = { mono: ['Mono capitals', 'var(--cs-mono)', 'uppercase', '1.2px', 400, 8.5], caps: ['Sans capitals', 'var(--ctl-font)', 'uppercase', '.7px', 600, 9],
    sans: ['Same as the panel', 'var(--ctl-font)', 'none', '0px', 500, 11],
    helv: ['Helvetica', HV, 'none', '0px', 400, 11.5], helvcaps: ['Helvetica capitals', HV, 'uppercase', '.8px', 500, 9],
    sf: ['SF', SF, 'none', '0px', 400, 11.5], sfcaps: ['SF capitals', SF, 'uppercase', '.6px', 500, 9],
    sfcond: ['SF condensed', SF, 'none', '0px', 450, 12.5, '75%'], sfcondcaps: ['SF condensed capitals', SF, 'uppercase', '.8px', 550, 10, '75%'] };
  // the panel's own font (names of groups, tabs, buttons, menus); the numbers keep theirs
  var UFONT = { inter: ['Inter', "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", '100%'], sf: ['SF', SF, '100%'],
    sfsemi: ['SF semi-condensed', SF, '87.5%'], sfcond: ['SF condensed', SF, '75%'], helv: ['Helvetica', HV, '100%'] };
  var DEF = { scol: '#000000', stcol: '#444444', lstyle: 'sfcondcaps', ufont: 'sf' };
  COLOURS.forEach(function (g) { g[1].forEach(function (c) { DEF[c[0]] = c[2]; }); });
  NUMS.forEach(function (n) { DEF[n[0]] = n[5]; });
  var v = {};
  try { v = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  for (var k in DEF) if (!(k in v)) v[k] = DEF[k];

  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + (+a).toFixed(2) + ')';
  }
  function shadow() { return v.sx + 'px ' + v.sy + 'px ' + v.sblur + 'px ' + v.sspread + 'px ' + rgba(v.scol, v.sop / 100); }
  function apply() {
    var s = document.documentElement.style;
    COLOURS.forEach(function (g) { g[1].forEach(function (c) { s.setProperty('--' + c[0], v[c[0]]); }); });
    s.setProperty('--th-radius', v.radius + 'px');
    s.setProperty('--th-lfo-band', v.lfoband + '%');
    s.setProperty('--th-dial-ring', v.dring); s.setProperty('--th-dial-value', v.dvalue); s.setProperty('--th-slider', v.slider + 'px');
    s.setProperty('--th-shadow', shadow());
    s.setProperty('--th-stroke', v.stcol); s.setProperty('--th-stroke-w', v.stw + 'px'); s.setProperty('--th-stroke-top', v.stt + '%'); s.setProperty('--th-stroke-bottom', v.stb + '%');
    var L = LSTYLE[v.lstyle] || LSTYLE.mono;
    s.setProperty('--th-label-font', L[1]); s.setProperty('--th-label-case', L[2]); s.setProperty('--th-label-track', L[3]); s.setProperty('--th-label-weight', L[4]); s.setProperty('--th-label-size', v.lsize + 'px'); s.setProperty('--th-label-stretch', L[6] || '100%'); s.setProperty('--th-idle', v.idle + '%');
    var U = UFONT[v.ufont] || UFONT.inter; s.setProperty('--ctl-font', U[1]); s.setProperty('--th-ui-stretch', U[2]);
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
  }
  function text() {
    var out = ['Control surface theme'];
    COLOURS.forEach(function (g) {
      out.push(g[0] + ': ' + g[1].map(function (c) { return c[1] + ' ' + v[c[0]] + (v[c[0]].toLowerCase() !== c[2] ? ' *' : ''); }).join(', '));
    });
    out.push('LFO band strength: ' + v.lfoband + '%');
    out.push('Thickness: dial ring ' + v.dring + ', dial value ' + v.dvalue + ', slider ' + v.slider + 'px');
    out.push('Corners: ' + v.radius + 'px');
    out.push('Shadow: x ' + v.sx + 'px, y ' + v.sy + 'px, blur ' + v.sblur + 'px, spread ' + v.sspread + 'px, colour ' + v.scol + ', opacity ' + v.sop + '%');
    out.push('Highlight: colour ' + v.stcol + ', width ' + v.stw + 'px, top ' + v.stt + '%, bottom ' + v.stb + '%');
    out.push('Panel font: ' + (UFONT[v.ufont] || UFONT.inter)[0]);
    out.push('Control names: ' + (LSTYLE[v.lstyle] || LSTYLE.mono)[0] + ', ' + v.lsize + 'px');
    out.push('Idle controls: ' + v.idle + '%');
    out.push('(* = changed)');
    out.push('--th-shadow: ' + shadow());
    return out.join('\n');
  }

  var css = document.createElement('style');
  css.textContent =
    '.th-box{position:fixed;z-index:2147483000;top:12px;left:12px;width:264px;max-height:calc(100vh - 24px);max-height:calc(100vh - 12px - var(--th-top, 12px));overflow:auto;' +
    'background:#fff;color:#232527;border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.28);font:12px/1.3 Inter,system-ui,sans-serif;}' +
    '.th-box *{box-sizing:border-box}' +
    '.th-hd{position:sticky;top:0;display:flex;align-items:center;gap:6px;padding:10px 12px;background:#fff;border-bottom:1px solid rgba(0,0,0,.07);font-weight:600;cursor:pointer}' +
    '.th-hd span{flex:1}.th-hd i{font-style:normal;color:#8f959b;font-weight:400}' +
    '.th-box.th-min .th-bd{display:none}.th-bd{padding:4px 12px 12px}' +
    '.th-g{margin:10px 0 4px;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:#8f959b}' +
    '.th-r{display:flex;align-items:center;gap:8px;min-height:28px}.th-r label{flex:1;color:#3d4145}' +
    '.th-r input[type=color]{width:30px;height:22px;padding:0;border:1px solid rgba(0,0,0,.12);border-radius:6px;background:none;cursor:pointer}' +
    '.th-r input[type=range]{flex:1.4;accent-color:#2c2f33}.th-r code{width:44px;text-align:right;font:11px "JetBrains Mono",ui-monospace,monospace;color:#5f6b7c}' +
    '.th-r select{flex:1.4;height:24px;font:12px Inter,system-ui,sans-serif}' +
    '.th-hex{width:62px;font:11px "JetBrains Mono",ui-monospace,monospace;color:#5f6b7c;text-align:right}' +
    '.th-act{display:flex;gap:6px;margin-top:12px}.th-act button{flex:1;height:32px;border-radius:9px;border:1px solid rgba(0,0,0,.1);background:#f3f4f5;font:600 12px Inter,system-ui,sans-serif;color:#232527;cursor:pointer}' +
    '.th-act button.th-go{background:#232527;color:#fff;border-color:transparent}' +
    '.th-out{width:100%;height:120px;margin-top:8px;font:10.5px/1.4 "JetBrains Mono",ui-monospace,monospace;border:1px solid rgba(0,0,0,.1);border-radius:8px;padding:6px;resize:vertical}' +
    '@media (max-width:819px){.th-box{left:8px;right:8px;width:auto;max-height:46vh}}';
  document.head.appendChild(css);

  var box = document.createElement('div');
  box.className = 'th-box';
  if (window.top !== window) { box.style.top = '64px'; box.style.setProperty('--th-top', '64px'); }   // inside the gallery: clear of its Back and version buttons
  var h = '<div class="th-hd"><span>Theme</span><i>tap to fold</i></div><div class="th-bd">';
  COLOURS.forEach(function (g) {
    h += '<div class="th-g">' + g[0] + '</div>';
    g[1].forEach(function (c) {
      h += '<div class="th-r"><label for="th-' + c[0] + '">' + c[1] + '</label><span class="th-hex" data-hex="' + c[0] + '"></span>' +
        '<input type="color" id="th-' + c[0] + '" data-k="' + c[0] + '"></div>';
    });
  });
  h += '<div class="th-g">LFO band</div>';
  NUMS.forEach(function (n, i) {
    if (i === 1) h += '<div class="th-g">Thickness</div>';
    if (i === 4) h += '<div class="th-g">Panel shape</div>';
    if (i === 10) h += '<div class="th-g">Highlight</div><div class="th-r"><label for="th-stcol">Colour</label><span class="th-hex" data-hex="stcol"></span><input type="color" id="th-stcol" data-k="stcol"></div>';
    if (i === 14) h += '<div class="th-g">Hover</div>';
    if (i === 13) h += '<div class="th-g">Panel font</div><div class="th-r"><label for="th-ufont">Font</label><select id="th-ufont" data-k="ufont">' +
      Object.keys(UFONT).map(function (k) { return '<option value="' + k + '">' + UFONT[k][0] + '</option>'; }).join('') + '</select></div>' +
      '<div class="th-g">Control names</div><div class="th-r"><label for="th-lstyle">Style</label><select id="th-lstyle" data-k="lstyle">' +
      Object.keys(LSTYLE).map(function (k) { return '<option value="' + k + '">' + LSTYLE[k][0] + '</option>'; }).join('') + '</select></div>';
    if (i === 5) h += '<div class="th-g">Drop shadow</div><div class="th-r"><label for="th-scol">Colour</label><span class="th-hex" data-hex="scol"></span><input type="color" id="th-scol" data-k="scol"></div>';
    h += '<div class="th-r"><label for="th-' + n[0] + '">' + n[1] + '</label><input type="range" id="th-' + n[0] + '" data-k="' + n[0] + '" min="' + n[2] + '" max="' + n[3] + '" step="' + n[4] + '"><code data-out="' + n[0] + '"></code></div>';
  });
  h += '<div class="th-act"><button class="th-go" data-do="copy">Copy for Claude</button><button data-do="reset">Reset</button></div>' +
    '<textarea class="th-out" readonly hidden></textarea></div>';
  box.innerHTML = h;

  function sync() {
    box.querySelectorAll('[data-k]').forEach(function (el) { el.value = v[el.dataset.k]; });
    box.querySelectorAll('[data-hex]').forEach(function (el) { el.textContent = v[el.dataset.hex]; });
    NUMS.forEach(function (n) { box.querySelector('[data-out="' + n[0] + '"]').textContent = v[n[0]] + n[6]; });
  }
  box.addEventListener('input', function (e) {
    var k = e.target.dataset && e.target.dataset.k;
    if (!k) return;
    v[k] = e.target.type === 'range' ? +e.target.value : e.target.value;
    if (k === 'lstyle') v.lsize = (LSTYLE[v.lstyle] || LSTYLE.mono)[5];   // each style starts at its own size
    apply(); sync();
  });
  // Keep typing and key presses inside the box away from the experiment's shortcuts.
  ['keydown', 'keyup', 'pointerdown', 'wheel'].forEach(function (t) { box.addEventListener(t, function (e) { e.stopPropagation(); }); });
  box.querySelector('.th-hd').addEventListener('click', function () { box.classList.toggle('th-min'); });
  box.addEventListener('click', function (e) {
    var d = e.target.dataset && e.target.dataset.do;
    var out = box.querySelector('.th-out');
    if (d === 'reset') { for (var k in DEF) v[k] = DEF[k]; apply(); sync(); out.hidden = true; }
    if (d === 'copy') {
      out.value = text(); out.hidden = false;
      var done = function () { e.target.textContent = 'Copied'; setTimeout(function () { e.target.textContent = 'Copy for Claude'; }, 1400); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out.value).then(done, function () { out.select(); });
      else { out.select(); try { document.execCommand('copy'); done(); } catch (er) {} }
    }
  });

  apply();
  var mount = function () { document.body.appendChild(box); sync(); };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
