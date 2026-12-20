#!/usr/bin/env node
/*
 * The safety net for engine work: a still of every built-in preset, made the same way each time, compared with the one
 * that was approved. Run it before and after a change under the hood: whatever it lists as changed, look at.
 *
 *   npm run preset-check -- emitters                  # compare with the approved stills (a a real GPU, one visible window)
 *   npm run preset-check -- emitters --approve        # what it draws now becomes the approved look, for every preset
 *   npm run preset-check -- emitters --approve --only "Silk,Sand"     # ... for these presets only
 *   npm run preset-check -- emitters --only "Silk"    # check just these
 *   npm run preset-check -- emitters --frames 240     # how far each preset runs before its still (default 120 = 2 s)
 *   npm run preset-check -- emitters --stat           # also print the page's own counters (frames, steps, clock) for each preset
 *   experiments/<slug>/checks/cases.json            # more looks to check: [{ "name", "preset", "set": { key: value } }] = settings on top of a preset
 *   npm run preset-check -- plasma-drift --software   # no GPU: software drawing, no window (WebGL pages only; the cloud sandbox)
 *
 * Approved stills live in experiments/<slug>/checks/<preset>.jpg (commit them). What a run draws goes to
 * check-shots/preset-check/<slug>/ with report.html: approved beside now for everything that changed.
 * With no slug: every experiment that has a checks folder.
 *
 * Each preset gets a fresh page in the kit's drive mode (?render=drive: a stepped clock and seeded random numbers), so a
 * still depends on nothing but the code and the preset. The same GPU gives the same still again to within a little
 * noise; another GPU or browser version can differ more, so approve and check on the same machine.
 */
const fs = require('fs');
const path = require('path');
const { startServer } = require('./lib/server');

const ROOT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments.json'), 'utf8'));
const argv = process.argv.slice(2);
const opts = { stat: false, software: false, approve: false, frames: 120, only: null, jobs: 1, slugs: [], w: 960, h: 600 };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--approve') opts.approve = true;
  else if (a === '--software') opts.software = true;
  else if (a === '--stat') opts.stat = true;
  else if (a === '--frames') opts.frames = Number(argv[++i]);
  else if (a === '--only') opts.only = argv[++i].split(',').map((s) => s.trim().toLowerCase());
  else if (a === '--jobs') opts.jobs = Math.max(1, Number(argv[++i]));
  else if (a.startsWith('--')) { console.error('Unknown option ' + a); process.exit(1); }
  else opts.slugs.push(a);
}
// how different two stills may be and still count as the same (240 px wide, grey, 0..255): the mean difference, and the
// share of pixels more than 24 apart. Two runs of one build on one GPU stay well under both.
const LIMIT = { mean: 1.5, share: 0.02 };

async function still(browser, url, slug, name, frames, extra) {
  const ctx = await browser.newContext({ viewport: { width: opts.w, height: opts.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
  // nothing real reaches the page: the Mac's own pointer over the window, keys, focus changes (a page reacts to them, and they come when they come)
  await page.addInitScript(() => {
    for (const t of ['pointermove', 'pointerdown', 'pointerup', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointercancel', 'mousemove', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave',
      'click', 'wheel', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup', 'focus', 'blur', 'focusin', 'focusout'])
      window.addEventListener(t, (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
  });
  try {
    await page.goto(url + '/experiments/' + encodeURIComponent(slug) + '/?render=drive&clean&seed=1', { waitUntil: 'load', timeout: 30000 });
    // (asked from here every 200 ms: Playwright's own waiting runs on the page's frames and timers, which stand still while it is driven)
    let up = false;
    const upAt = Date.now();
    for (let t = 0; t < 300 && !up; t++) {
      up = await page.evaluate(() => !!(window.Confluence && Confluence.render && Confluence.render.drive && Confluence.render.panel && Confluence.render.drive.started() && !(Confluence.render.busy && Confluence.render.busy())));   // (busy: the page says it is still starting, so no frame is stepped before its own loop runs)
      if (!up) await new Promise((r) => setTimeout(r, 200));
    }
    if (!up) return { error: 'the page never started' };
    // every load takes exactly the same steps: 16 frames, the preset, then the frames asked for. A page that builds things in real
    // time (Emitters' shaders) holds each step until it is done (Confluence.render.busy), so nothing here watches the clock.
    await page.evaluate(async () => { for (let i = 0; i < 16; i++) await Confluence.render.drive.step(1000 / 60); });
    await page.evaluate((nm) => Confluence.render.panel.applyPreset(nm), extra ? extra.preset : name);
    if (extra && extra.set) {                         // a case: settings on top of the preset, two frames after it (a preset may finish its own changes a tick later)
      await page.evaluate(async (set) => { const D = Confluence.render.drive, P = Confluence.render.panel; await D.step(1000 / 60); await D.step(1000 / 60); for (const k in set) P.set(k, set[k]); }, extra.set);
    }
    const shot = await page.evaluate(async (n) => {
      const D = Confluence.render.drive;
      for (let i = 0; i < n; i++) await D.step(1000 / 60);
      let out = null;                               // the canvas holds its picture only right after its frame is drawn
      requestAnimationFrame(() => { try { out = Confluence.render.canvas().toDataURL('image/jpeg', 0.92); } catch (e) { out = 'ERR ' + e.message; } });
      await D.step(1000 / 60);
      return out;
    }, frames);
    if (!/^data:image\/jpeg;base64,/.test(shot || '')) return { error: 'no picture (' + String(shot).slice(0, 80) + ')' };
    const jpg = Buffer.from(shot.split(',')[1], 'base64');
    if (jpg.length < 6000) return { error: 'the picture came out blank' };   // (a single flat colour at this size)
    const stat = opts.stat ? await page.evaluate(() => (globalThis.__IIstat ? JSON.stringify(globalThis.__IIstat()) : '')) : '';
    return { jpg, errors, stat };
  } catch (err) { return { error: err.message.split('\n')[0] }; } finally { await ctx.close(); }
}

/* how far apart two JPEGs are, measured in a blank page */
async function differ(page, a, b) {
  return page.evaluate(async ([ua, ub]) => {
    const load = (u) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('unreadable still')); im.src = u; });
    const [ia, ib] = [await load(ua), await load(ub)];
    const W = 240, H = Math.round(240 * ia.height / ia.width);
    const grey = (im) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(im, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, o = new Float32Array(W * H); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; return o; };
    const A = grey(ia), B = grey(ib); let sum = 0, far = 0;
    for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); sum += d; if (d > 24) far++; }
    return { mean: sum / A.length, share: far / A.length };
  }, ['data:image/jpeg;base64,' + a.toString('base64'), 'data:image/jpeg;base64,' + b.toString('base64')]);
}

(async () => {
  const { chromium } = require('playwright');
  const has = (slug) => fs.existsSync(path.join(ROOT, 'experiments', slug, 'checks'));
  const slugs = opts.slugs.length ? opts.slugs : manifest.map((e) => e.slug).filter(has);
  if (!slugs.length) { console.log('Name an experiment, for example: npm run preset-check -- emitters --approve'); return; }
  const { server, url } = await startServer(ROOT);
  const browser = await chromium.launch(opts.software
    ? { headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }
    : { headless: false, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  let bad = 0;
  try {
    for (const slug of slugs) {
      const list = await browser.newPage();
      await list.goto(url + '/experiments/' + encodeURIComponent(slug) + '/?clean', { waitUntil: 'load', timeout: 30000 });
      await list.waitForFunction(() => window.Confluence && Confluence.render && Confluence.render.panel, null, { timeout: 60000 }).catch(() => {});
      let names = await list.evaluate(() => {
        const l = document.querySelector('.ctl-presets .ctl-plist');
        return l ? [...l.querySelectorAll('.ctl-pitem')].map((b) => [b.dataset.name, Confluence.render.presetFile(b.dataset.name)]) : [];
      });
      await list.goto('about:blank');
      { const cf = path.join(ROOT, 'experiments', slug, 'checks', 'cases.json');   // more looks to keep an eye on: [{ name, preset, set: { key: value } }]
        if (fs.existsSync(cf)) for (const c of JSON.parse(fs.readFileSync(cf, 'utf8'))) names.push([c.name, 'case-' + c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), c]); }
      if (opts.only) names = names.filter(([n]) => opts.only.includes(n.toLowerCase()));
      if (!names.length) { console.log(slug + ': no presets' + (opts.only ? ' by those names' : '')); await list.close(); continue; }
      const okDir = path.join(ROOT, 'experiments', slug, 'checks'), nowDir = path.join(ROOT, 'check-shots', 'preset-check', slug);
      fs.mkdirSync(nowDir, { recursive: true });
      console.log(slug + ': ' + names.length + ' presets, ' + opts.frames + ' frames each');
      const rows = []; let next = 0;
      const worker = async () => {
        while (next < names.length) {
          const [name, file, extra] = names[next++];
          let r = await still(browser, url, slug, name, opts.frames, extra);
          if (r.error && /blank/.test(r.error)) { console.log('  (' + name + ' came out blank once: trying it again)'); r = await still(browser, url, slug, name, opts.frames, extra); }   // seen once in about 250 stills (Sand, 2M particles)
          const row = { name, file };
          if (r.error) { row.state = 'failed'; row.note = r.error; }
          else {
            fs.writeFileSync(path.join(nowDir, file + '.jpg'), r.jpg);
            if (r.errors.length) row.note = 'page errors: ' + r.errors.slice(0, 2).join(' | ');
            if (r.stat) row.note = (row.note ? row.note + '  ' : '') + r.stat;
            const okFile = path.join(okDir, file + '.jpg');
            if (opts.approve) { fs.mkdirSync(okDir, { recursive: true }); fs.writeFileSync(okFile, r.jpg); row.state = 'approved'; }
            else if (!fs.existsSync(okFile)) row.state = 'new';
            else { const d = await differ(list, fs.readFileSync(okFile), r.jpg); row.d = d; row.state = d.mean > LIMIT.mean || d.share > LIMIT.share ? 'changed' : 'same'; }
          }
          rows.push(row);
          console.log('  ' + (row.state + '        ').slice(0, 9) + name + (row.d ? '  (difference ' + row.d.mean.toFixed(2) + ', ' + (row.d.share * 100).toFixed(1) + '% of the picture)' : '') + (row.note ? '  ' + row.note : ''));
        }
      };
      await Promise.all(Array.from({ length: Math.min(opts.jobs, names.length) }, worker));
      await list.close();
      rows.sort((a, b) => names.findIndex((n) => n[0] === a.name) - names.findIndex((n) => n[0] === b.name));
      const count = (s) => rows.filter((r) => r.state === s).length;
      bad += count('changed') + count('failed');
      if (!opts.approve) {
        const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const rel = (p) => path.relative(nowDir, p).split(path.sep).map(encodeURIComponent).join('/');
        const show = rows.filter((r) => r.state !== 'same');
        const html = '<!doctype html><meta charset="utf-8"><title>Preset check: ' + esc(slug) + '</title><style>body{background:#111;color:#ddd;font:14px/1.4 system-ui;margin:24px}h1{font-size:18px}section{margin:28px 0}.pair{display:flex;gap:12px}figure{margin:0;flex:1}img{width:100%;display:block;background:#000}figcaption{color:#888;margin-top:4px}</style>' +
          '<h1>' + esc(slug) + ': ' + count('same') + ' the same, ' + count('changed') + ' changed, ' + count('new') + ' without an approved still, ' + count('failed') + ' failed</h1>' +
          show.map((r) => '<section><h2>' + esc(r.name) + ' · ' + r.state + (r.d ? ' (difference ' + r.d.mean.toFixed(2) + ', ' + (r.d.share * 100).toFixed(1) + '%)' : '') + '</h2>' + (r.note ? '<p>' + esc(r.note) + '</p>' : '') +
            (r.state === 'failed' ? '' : '<div class="pair">' + (r.state === 'changed' ? '<figure><img src="' + rel(path.join(okDir, r.file + '.jpg')) + '"><figcaption>Approved</figcaption></figure>' : '') + '<figure><img src="' + encodeURIComponent(r.file) + '.jpg"><figcaption>Now</figcaption></figure></div>') + '</section>').join('');
        fs.writeFileSync(path.join(nowDir, 'report.html'), html);
        console.log('  ' + count('same') + ' the same, ' + count('changed') + ' changed, ' + count('new') + ' new, ' + count('failed') + ' failed. Report: ' + path.relative(ROOT, path.join(nowDir, 'report.html')));
      } else console.log('  ' + count('approved') + ' approved' + (count('failed') ? ', ' + count('failed') + ' failed' : '') + '. Stills: ' + path.relative(ROOT, okDir));
    }
  } finally { await browser.close(); server.close(); }
  if (bad) process.exitCode = 1;
})();
