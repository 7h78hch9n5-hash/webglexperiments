#!/usr/bin/env node
/* Pictures for the studio's gallery (left panel): studio/thumbs/<kind>.jpg for the building blocks, fx-<kind>.jpg for every effect,
   each drawn by the studio itself (an effect on the same picture every time, so they can be compared).

     npm run studio-thumbs                 only the ones that are missing
     npm run studio-thumbs -- --all        all of them
     npm run studio-thumbs -- fx-glow text these */
const fs = require('fs'), path = require('path');
const { startServer } = require('./lib/server.js');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'studio', 'thumbs');
// effects that are gentle to begin with are turned up here, so a small picture shows what they do
const STRONG = { blur: { amt: 60 }, colour: { hue: 150, con: 1.3, steps: 5 }, echo: { keep: 0.94, zoom: 1.4, turn: 0.8, how: 'bright' }, glow: { amt: 2.2, rad: 90, thr: 0.5 }, grain: { amt: 1, size: 5, dark: 1 },
  captions: { size: 24, layout: 'detail', lw: 3, lop: 1 },
  gridlines: { size: 130, lw: 5, op: 1 }, sort: { len: 420, lw: 10, thr: 0.35 }, tracker: { size: 150, lw: 6, count: 6, style: 'box', links: 'nearest', text: 30 }, prism: { amt: 130 }, split: { amt: 60 }, timeblocks: { smax: 0.6, ow: 6, oshow: 'always' } };
const args = process.argv.slice(2), all = args.includes('--all'), only = args.filter((a) => !a.startsWith('--'));

(async () => {
  const { chromium } = require('playwright');
  fs.mkdirSync(OUT, { recursive: true });
  const { server, url } = await startServer(ROOT);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 620 } });
  page.on('pageerror', (e) => console.warn('  page error:', e.message));
  // a composition of its own, so nothing slow starts
  await page.addInitScript(() => {
    localStorage.setItem('studio-comp:thumbs', JSON.stringify({ v: 1, id: 'thumbs', name: 'Thumbs', w: 640, h: 400, bg: '#000000', tempo: 120, len: 64, loop: true, markers: [], keys: {}, layers: [], master: { fx: [] }, sel: 'comp', n: 0 }));
    localStorage.setItem('studio-current', 'thumbs');
  });
  await page.goto(url + '/studio/'); await page.waitForFunction(() => window.__studio);
  const kinds = await page.evaluate(async () => { const e = await import('./effects/index.js'); return Object.keys(e.EFFECTS); });
  const jobs = ['text', 'shape', 'light', 'video', 'adjust'].concat(kinds.map((k) => 'fx-' + k)).filter((n) => (only.length ? only.includes(n) : all || !fs.existsSync(path.join(OUT, n + '.jpg'))));
  for (const name of jobs) {
    const data = await page.evaluate(async ([name, STRONG]) => {
      const S = window.__studio, c = S.comp, fx = name.startsWith('fx-') ? name.slice(3) : '';
      const { newLayer } = await import('./core/comp.js');
      c.layers.length = 0; c.master.fx.length = 0; S.select('comp');
      const put = (kind, v) => { const l = newLayer(c, kind, kind, v); c.layers.push(l); return l; };
      const word = { text: 'Aa', size: 520, weight: 700, track: 0, _y: 50 };
      if (name === 'text') put('text', word);
      else if (name === 'shape') put('shape', {});
      else if (name === 'light') put('light', { core: 22, glow: 190, col: '#9fd3ff' });
      else if (name === 'video') put('video', {});
      else { put('plasma', {}); put('text', word); }
      S.engine.sync(c);
      const on = fx || (name === 'adjust' ? 'mirror' : ''); if (on) { S.fxAct(c.master, 'add', on); const f = c.master.fx[0]; Object.assign(f.values, STRONG[fx] || {}); if (f.play && f.play.m !== 'steps') f.play.m = 'always'; }
      for (let i = 0; i < 100 && c.layers.some((l) => !S.engine.layerInst(l.id)); i++) await new Promise((r) => setTimeout(r, 50));
      // played by hand from a fixed place, two seconds, so what builds up over time shows
      const { clock } = S; clock.playing = false; S.engine.resize(640, 400); clock.seekBeats(8);
      let t = performance.now(); clock.tick(t); S.stepOnce(); clock.playing = true;
      for (let i = 0; i < 49; i++) { t += 1000 / 24; clock.tick(t); S.stepOnce(); }
      clock.playing = false;
      const cv = document.getElementById('stage'), gl = cv.getContext('webgl2'); cv.width = 640; cv.height = 400; void gl;
      S.engine.show([0, 0, 640, 400], [0, 0, 0]);
      const o = document.createElement('canvas'); o.width = 384; o.height = 240; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, 384, 240);
      return o.toDataURL('image/jpeg', 0.8);
    }, [name, STRONG]);
    fs.writeFileSync(path.join(OUT, name + '.jpg'), Buffer.from(data.split(',')[1], 'base64'));
    console.log(name);
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
