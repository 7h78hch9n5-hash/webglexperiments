#!/usr/bin/env node
/*
 * Look at pages in the real Safari (or any browser) on this Mac, without steering it: a local server hands every page a
 * small helper, one check page opens the experiments one after another in a frame, and stills, errors, frame rates and
 * short videos are sent back here.
 *
 *   node scripts/safari-check.js                              # what LIST below says, in Safari
 *   node scripts/safari-check.js --only "Neon,Subway"         # only the entries whose name has one of these in it
 *   node scripts/safari-check.js --app "Google Chrome"        # another browser
 *   node scripts/safari-check.js --no-open                    # only serve; open the printed address yourself
 *   node scripts/safari-check.js --video-only                 # only the videos
 *   node scripts/safari-check.js --no-video                   # leave the videos out
 *
 * Results go to check-shots/safari/ (stills, .mp4 files, report.json). The browser's window has to stay in front:
 * a hidden page draws nothing.
 */
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const { startServer } = require('./lib/server');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'check-shots', 'safari');
const argv = process.argv.slice(2), val = (n, d) => { const i = argv.indexOf(n); return i < 0 ? d : argv[i + 1]; };
const only = val('--only', '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
// presets: 'all', or a list of names; video: the preset a two second video is made of
const LIST = [
  { name: 'Gallery', url: 'index.html', plain: true },
  { name: 'Black Cube', url: 'experiments/black-cube/', presets: 'all', video: 'Crater' },
  { name: 'Neon Field', url: 'experiments/neon-field/', presets: 'all', video: 'Scanner' },
  { name: 'Cloud Flight', url: 'experiments/cloud-flight/', presets: 'all', video: 'Neon gates' },
  { name: 'Subway', url: 'experiments/splat-tide/?scene=subway', presets: ['Subway', 'Subway platform', 'Subway light trails'], video: 'Subway' },
  { name: 'Highway grid', url: 'experiments/splat-tide/?scene=grid', presets: ['Highway on a grid', 'Neon Highway', 'Light trails'], video: 'Highway on a grid' },
  { name: 'Fog City', url: 'experiments/splat-tide/?scene=dusk', presets: ['Fog City Dusk', 'Fog City light trails', 'Fog City slow shutter', 'Fog City ring'], video: 'Fog City Dusk' },
].filter((e) => !only.length || only.some((o) => e.name.toLowerCase().includes(o)));

// put into every page first: errors go to the check page, and a file that would be downloaded goes there instead
const HELP = `<script>(function () { var top = window.parent; if (top === window || !top.__check) return; var C = top.__check;
  addEventListener('error', function (e) { C.err((e.message || 'missing ' + (e.target && (e.target.src || e.target.href))) + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')); }, true);
  addEventListener('unhandledrejection', function (e) { C.err('promise: ' + (e.reason && e.reason.message || e.reason)); });
  ['error', 'warn'].forEach(function (k) { var was = console[k]; console[k] = function () { C.err(k + ': ' + [].map.call(arguments, function (a) { return a && a.message || String(a); }).join(' ')); return was.apply(console, arguments); }; });
  var click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) C.file(this.href, this.download); else click.call(this); }; })();</script>`;
const PAGE = `<!doctype html><meta charset="utf-8"><title>Checking the experiments</title><style>html,body{margin:0;height:100%;background:#111;color:#ccc;font:14px system-ui}iframe{position:fixed;inset:0 0 28px;width:100%;height:calc(100% - 28px);border:0}p{position:fixed;left:10px;bottom:5px;margin:0}</style><iframe id="f"></iframe><p id="s">Leave this window in front until it says it is done.</p><script>
var LIST = ${JSON.stringify(LIST)}, VIDEO = ${!argv.includes('--no-video')}, f = document.getElementById('f'), errs = [], got = null;
window.__check = { err: function (t) { t = String(t).slice(0, 400); if (errs.indexOf(t) < 0) errs.push(t); }, file: function (href, name) { got = f.contentWindow.fetch(href).then(function (r) { return r.blob(); }); } };
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }, say = function (t) { document.getElementById('s').textContent = t + '   (leave this window in front)'; };
var post = function (o) { return fetch('/__note', { method: 'POST', body: JSON.stringify(o) }); };
async function until(fn, s) { for (var i = 0; i < s * 5; i++) { try { if (fn()) return true; } catch (e) {} await wait(200); } return false; }
function open(url) { return new Promise(function (r) { f.onload = function () { f.onload = null; r(); }; f.src = url; }); }
function fps(w, ms) { return new Promise(function (r) { var n = 0, t0 = performance.now(); (function go() { n++; var t = performance.now() - t0; if (t > ms) r(Math.round(n * 1000 / t)); else w.requestAnimationFrame(go); })(); }); }
var ready = function (e) { var w = f.contentWindow, R = w.Confluence && w.Confluence.render; return R && R.panel && R.canvas() && !(R.busy && R.busy()); };
async function one(e) {
  errs = []; say(e.name); await open('/' + e.url); if (e.plain) { await wait(4000); return post({ name: e.name, look: '', errs: errs, fps: await fps(f.contentWindow, 1000) }); }
  if (!await until(function () { return ready(e); }, 180)) return post({ name: e.name, look: '', errs: errs.concat('never got ready') });
  var w = f.contentWindow, P = w.Confluence.render.panel, names = e.presets === 'all' ? [].map.call(f.contentDocument.querySelectorAll('.ctl-presets .ctl-plist .ctl-pitem'), function (b) { return b.dataset.name; }) : e.presets;
  if (${argv.includes('--video-only')}) names = [];
  for (var i = 0; i < names.length; i++) { errs = []; say(e.name + ': ' + names[i]); var pic = null, n = 0; try { P.applyPreset(names[i]); await wait(400); await until(function () { return ready(e); }, 120); await wait(3000); n = await fps(w, 1500); pic = await w.Confluence.render.grab(640); } catch (x) { errs.push('still: ' + x.message); } await post({ name: e.name, look: names[i], errs: errs, fps: n, pic: typeof pic === 'string' ? pic : null }); }
  if (!VIDEO || !e.video) return; errs = []; got = null; say(e.name + ': a video of ' + e.video); P.applyPreset(e.video); P.set('cfx_aspect', '16:9'); P.set('cfx_w', 1280); P.set('cfx_secs', 2); P.set('cfx_fps', 30); await wait(1500);
  var t = performance.now(), last = ''; w.Confluence.render.start(); var ok = await until(function () { var x = f.contentDocument && f.contentDocument.querySelector('.cfx-progress .cfx-text'); if (x) last = x.textContent; return got || /could not|failed|cannot|stopped/i.test(last); }, 420);
  var blob = got && await got; if (blob) await fetch('/__video?name=' + encodeURIComponent(e.name), { method: 'POST', body: blob }); await wait(300); var end = f.contentDocument.querySelector('.cfx-progress .cfx-text'); await post({ name: e.name, look: 'video of ' + e.video, errs: errs.concat(blob ? [] : ['no video: ' + last]), said: end && end.textContent, took: Math.round((performance.now() - t) / 1000), size: blob && blob.size });
}
(async function () { await post({ name: 'Browser', look: navigator.userAgent, errs: [] }); for (var i = 0; i < LIST.length; i++) { try { await one(LIST[i]); } catch (x) { await post({ name: LIST[i].name, look: '', errs: ['check broke: ' + x.message] }); } } say('Done.'); f.src = 'about:blank'; await post({ done: true }); })();
</script>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { server: files, url } = await startServer(ROOT), report = [], file = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const srv = http.createServer((req, res) => {
    const html = (t) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(t); };
    if (req.url === '/__check') return html(PAGE);
    if (req.method === 'POST') {
      const parts = []; req.on('data', (d) => parts.push(d)).on('end', () => {
        const body = Buffer.concat(parts); res.writeHead(200).end('ok');
        if (req.url.startsWith('/__video')) { fs.writeFileSync(path.join(OUT, file(new URL(req.url, 'http://x').searchParams.get('name')) + '.mp4'), body); return; }
        const o = JSON.parse(body); if (o.done) { fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1)); console.log('Done. ' + report.filter((r) => r.errs.length).length + ' of ' + report.length + ' had something to say. Results: ' + OUT); process.exit(0); }
        if (o.pic) { fs.writeFileSync(path.join(OUT, file(o.name + ' ' + o.look) + '.jpg'), Buffer.from(o.pic.split(',')[1], 'base64')); o.pic = true; }
        report.push(o); console.log((o.errs.length ? 'LOOK ' : 'ok   ') + o.name + (o.look ? ' · ' + o.look : '') + (o.fps ? '  ' + o.fps + ' fps' : '') + (o.pic === null ? '  NO PICTURE' : '') + (o.said ? '  ' + o.said : '') + (o.errs.length ? '\n       ' + o.errs.slice(0, 6).join('\n       ') : ''));
      }); return;
    }
    http.get(url + req.url, (r) => {
      if (!/text\/html/.test(r.headers['content-type'] || '')) { res.writeHead(r.statusCode, r.headers); r.pipe(res); return; }
      const parts = []; r.on('data', (d) => parts.push(d)).on('end', () => { if (r.statusCode !== 200) { res.writeHead(r.statusCode, r.headers); res.end(Buffer.concat(parts)); return; } html(Buffer.concat(parts).toString('utf8').replace(/<head[^>]*>|<meta charset[^>]*>/i, (m) => m + HELP)); });
    }).on('error', () => res.writeHead(500).end());
  });
  srv.listen(0, '127.0.0.1', () => { const at = 'http://localhost:' + srv.address().port + '/__check'; console.log('Check page: ' + at); if (!argv.includes('--no-open')) spawn('open', ['-a', val('--app', 'Safari'), at], { stdio: 'inherit' }); });
})();
