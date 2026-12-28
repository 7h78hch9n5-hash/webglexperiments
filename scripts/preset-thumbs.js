#!/usr/bin/env node
/*
 * Pictures of each experiment's built-in presets: experiments/<slug>/presets/<preset-name>.jpg (480 px wide), shown when the
 * Presets tab is a grid (the grid button by "Built in").
 *
 *   npm run preset-thumbs                        # every preset that has no picture yet (a real GPU, visible window)
 *   npm run preset-thumbs -- --background        # the same without a window, on the Mac's GPU (Metal), so the Mac stays usable
 *   npm run preset-thumbs -- --all               # every preset again
 *   npm run preset-thumbs -- gradient dust       # just these experiments
 *   npm run preset-thumbs -- splat-tide --only "X-ray,Web"   # just these presets, again
 *   npm run preset-thumbs -- --delay 5000        # wait longer after each preset (default 3500 ms; the first waits 2 s more)
 *
 * It opens each experiment, waits for the picture to get going, then picks each preset in turn, waits, and takes the
 * picture the page draws (the kit's C.render.grab, so no panel or bar is in it): four over two seconds, of which the one with
 * the most to see is kept (a strobe or a cut may be dark just then).
 * WebGPU experiments need a real GPU. Each picture is written at once, so a stopped run goes on where it was.
 */
const fs = require('fs');
const path = require('path');
const { startServer } = require('./lib/server');

const ROOT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments.json'), 'utf8'));
const argv = process.argv.slice(2);
const opts = { all: false, background: false, software: false, delay: 0, only: null, slugs: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--all') opts.all = true;
  else if (a === '--background') opts.background = true;
  else if (a === '--software') opts.software = true;         // no GPU at all (WebGL pages only, slow)
  else if (a === '--delay') opts.delay = Number(argv[++i]);
  else if (a === '--only') opts.only = argv[++i].split(',').map((x) => x.trim());
  else if (a.startsWith('--')) { console.error('Unknown option ' + a); process.exit(1); }
  else opts.slugs.push(a);
}

// What some pages need. full: with the shared effect layers, which ?clean leaves out and these looks are made with.
// fresh: load the page anew for each preset (Ribbon Light: once Orbit has turned the light away, the next ones stay in the dark).
// still: no pointer over the picture (in Splat Tide and Emitters it pushes a hole into the points).
// delay: ms after each preset (things that take time to build up).
const PAGES = {
  'light-leaks': { full: true },
  'ribbon-light': { full: true, fresh: true, delay: 2000 },
  'time-blocks': { delay: 7000 },
  'fluid-noise': { delay: 6000 },
  emitters: { delay: 9000, still: true },
  'splat-tide': { delay: 6500, still: true },
};

(async () => {
  const { chromium } = require('playwright');
  const todo = opts.slugs.length ? manifest.filter((e) => opts.slugs.includes(e.slug)) : manifest;
  const { server, url } = await startServer(ROOT);
  const gpu = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
  const browser = await chromium.launch(opts.software ? { args: ['--enable-unsafe-swiftshader'] }
    : opts.background ? { channel: 'chromium', headless: true, args: [...gpu, '--use-angle=metal'] } : { headless: false, args: gpu });
  let made = 0; const failed = [];
  try {
    for (const exp of todo) {
      const P = PAGES[exp.slug] || {}, delay = opts.delay || P.delay || (exp.thumbnail && exp.thumbnail.delay) || 3500;
      const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', (e) => errors.push(e.message.split('\n')[0]));
      process.stdout.write('• ' + exp.slug + ' … ');
      try {
        const open = async () => {
          await page.goto(url + '/experiments/' + encodeURIComponent(exp.slug) + '/' + (P.full ? '' : '?clean'), { waitUntil: 'load', timeout: 60000 });
          await page.waitForFunction(() => window.Confluence && Confluence.render && Confluence.render.panel, null, { timeout: 60000 });
          await page.waitForTimeout(1500);
        };
        await open();
        if (P.full) {                                        // the panel takes its part of the window: widen it so that the picture is 1200
          const w = await page.evaluate(() => innerWidth);
          if (w < 1200) await page.setViewportSize({ width: 2400 - w, height: 750 });
        }
        const list = await page.evaluate(() => {
          const l = document.querySelector('.ctl-presets .ctl-plist');
          const names = l && document.querySelector('.ctl-presets .ctl-kline-nav') ? [...l.querySelectorAll('.ctl-pitem')].map((b) => b.dataset.name) : [];
          return names.map((n) => {
            let scene = null;                                // Splat Tide: a preset keeps the scene, but some are made for one
            if (typeof MADE === 'object' && typeof LINKS === 'object') {
              for (const id in MADE) if (MADE[id].look === n) scene = id;
              for (const id in LINKS) if (LINKS[id][1] === n) scene = LINKS[id][0];
              if (!scene) scene = /^Fog City|^City flight/.test(n) ? 'dusk' : n === 'Faulty alley' ? 'bending' : 'jungle';
            }
            return { name: n, file: Confluence.render.presetFile(n) + '.jpg', scene };
          });
        });
        if (!list.length) { console.log('no presets'); continue; }
        const dir = path.join(ROOT, 'experiments', exp.slug, 'presets');
        const want = list.filter((p) => opts.only ? opts.only.includes(p.name) : opts.all || !fs.existsSync(path.join(dir, p.file)));
        if (!want.length) { console.log('all there'); continue; }
        const order = [...new Set(want.map((p) => p.scene))]; want.sort((a, b) => order.indexOf(a.scene) - order.indexOf(b.scene));   // each scene is built once
        fs.mkdirSync(dir, { recursive: true });
        if (!P.still) await page.mouse.move(600, 375);
        const settled = () => page.waitForFunction(() => !(Confluence.render.busy && Confluence.render.busy()), null, { timeout: 180000, polling: 250 });
        await settled(); await page.waitForTimeout(2000);    // the simulation gets going before the first picture
        let n = 0;
        for (const p of want) {
          if (P.fresh && p !== want[0]) await open();
          await page.evaluate(({ name, scene }) => {
            const panel = window.Confluence.render.panel; panel.applyPreset(name);
            if (scene && panel.values.source !== scene) panel.set('source', scene);
          }, p);
          await page.waitForTimeout(400); await settled(); 
          if (p.scene) await page.waitForFunction(() => S.asm >= Confluence.render.panel.values.asm - 0.01, null, { timeout: 180000, polling: 250 }).catch(() => {});   // (a new scene's points have come together)
          await page.waitForTimeout(delay);
          const shot = await page.evaluate(async () => {
            let best = null, most = -1, err = 'no picture';
            for (let i = 0; i < 4; i++) {
              if (i) await new Promise((r) => setTimeout(r, 500 + i * 70));
              const u = await Confluence.render.grab(480).catch((e) => { err = 'ERR ' + e.message; return null; }); if (!u) continue;
              const im = new Image(); im.src = u; await im.decode();
              const c = document.createElement('canvas'); c.width = 64; c.height = 40; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 64, 40);
              const d = x.getImageData(0, 0, 64, 40).data; let s = 0, q = 0, burnt = 0; const m = d.length / 4;
              for (let j = 0; j < d.length; j += 4) { const v = (d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11); s += v; q += v * v; if (v > 245) burnt++; }
              const spread = Math.sqrt(Math.max(0, q / m - (s / m) ** 2));
              const score = spread * (1 - burnt / m);        // (one that is mostly burnt out white is no good either)
              if (score > most) { most = score; best = u; }
            }
            return best ? { u: best, spread: most } : { err };
          });
          if (!shot.u) { failed.push(exp.slug + ': ' + p.name + ' (' + shot.err + ')'); continue; }
          if (shot.spread < 2) { failed.push(exp.slug + ': ' + p.name + ' (blank, not saved)'); continue; }
          fs.writeFileSync(path.join(dir, p.file), Buffer.from(shot.u.split(',')[1], 'base64'));
          n++; made++;
        }
        console.log(n + ' of ' + want.length + (errors.length ? '  page errors: ' + [...new Set(errors)].slice(0, 3).join(' / ') : ''));
      } catch (err) {
        console.log('FAILED: ' + err.message.split('\n')[0] + (errors.length ? ' / ' + errors[0] : ''));
        process.exitCode = 1;
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
  console.log('\nMade ' + made + ' preset picture(s).');
  if (failed.length) { console.log('Not made:\n  ' + failed.join('\n  ')); process.exitCode = 1; }
})();
