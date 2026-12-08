#!/usr/bin/env node
/*
 * Pictures of each experiment's built-in presets: experiments/<slug>/presets/<preset-name>.jpg (480 px wide), shown when the
 * Presets tab is a grid (the grid button by "Built in").
 *
 *   npm run preset-thumbs                        # experiments that have no preset pictures yet (a real GPU, visible window)
 *   npm run preset-thumbs -- --all               # every experiment again
 *   npm run preset-thumbs -- gradient dust       # just these
 *   npm run preset-thumbs -- --delay 5000        # wait longer after each preset (default 3500 ms; the first waits 2 s more)
 *
 * It opens each experiment, waits for the picture to get going, then picks each preset in turn, waits, and takes the
 * picture the page draws (the kit's C.render.grab, so no panel or bar is in it).
 * Runs on the real GPU in a visible window, like `npm run thumbs -- --gpu` (WebGPU experiments need it).
 */
const fs = require('fs');
const path = require('path');
const { startServer } = require('./lib/server');

const ROOT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments.json'), 'utf8'));
const argv = process.argv.slice(2);
const opts = { all: false, delay: 3500, slugs: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--all') opts.all = true;
  else if (a === '--delay') opts.delay = Number(argv[++i]);
  else if (a.startsWith('--')) { console.error('Unknown option ' + a); process.exit(1); }
  else opts.slugs.push(a);
}

(async () => {
  const { chromium } = require('playwright');
  let todo = opts.slugs.length ? manifest.filter((e) => opts.slugs.includes(e.slug)) : manifest;
  if (!opts.slugs.length && !opts.all) todo = todo.filter((e) => !fs.existsSync(path.join(ROOT, 'experiments', e.slug, 'presets')));
  if (!todo.length) { console.log('Every experiment has preset pictures. Use --all to make them again.'); return; }
  const { server, url } = await startServer(ROOT);
  const browser = await chromium.launch({ headless: false, args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  let made = 0;
  try {
    for (const exp of todo) {
      const ctx = await browser.newContext({ viewport: { width: 1200, height: 750 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      process.stdout.write('• ' + exp.slug + ' … ');
      try {
        await page.goto(url + '/experiments/' + encodeURIComponent(exp.slug) + '/?clean', { waitUntil: 'load', timeout: 30000 });
        await page.waitForTimeout(1500);
        const names = await page.evaluate(() => {
          const l = document.querySelector('.ctl-presets .ctl-plist');
          return l && document.querySelector('.ctl-presets .ctl-kline-nav') ? [...l.querySelectorAll('.ctl-pitem')].map((b) => b.dataset.name) : [];
        });
        if (!names.length) { console.log('no presets'); continue; }
        const dir = path.join(ROOT, 'experiments', exp.slug, 'presets');
        fs.mkdirSync(dir, { recursive: true });
        await page.mouse.move(600, 375);
        await page.waitForTimeout(2000);                     // the simulation gets going before the first picture
        let n = 0;
        for (const name of names) {
          await page.evaluate((nm) => window.Confluence.render.panel.applyPreset(nm), name);
          await page.waitForTimeout((exp.thumbnail && exp.thumbnail.delay) || opts.delay);
          const shot = await page.evaluate(() => window.Confluence.render.grab(480).catch((e) => 'ERR ' + e.message));
          if (!/^data:image\/jpeg;base64,/.test(shot)) { console.log('\n  ' + name + ': ' + shot); continue; }
          const file = await page.evaluate((nm) => window.Confluence.render.presetFile(nm), name);
          fs.writeFileSync(path.join(dir, file + '.jpg'), Buffer.from(shot.split(',')[1], 'base64'));
          n++; made++;
        }
        console.log(n + ' of ' + names.length);
      } catch (err) {
        console.log('FAILED: ' + err.message.split('\n')[0]);
        process.exitCode = 1;
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
  console.log('\nMade ' + made + ' preset picture(s).');
})();
