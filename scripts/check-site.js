#!/usr/bin/env node
/*
 * Open the gallery and every experiment (working copy and saved versions) and report what went wrong.
 *
 *   node scripts/check-site.js                               # the local copy (starts its own server)
 *   node scripts/check-site.js https://.../webglexperiments/ # the live site (GitHub runs this after each publish)
 *   node scripts/check-site.js --out shots                   # where screenshots go (default: check-shots)
 *
 * A page fails when it throws an error, logs one, a file it asks for is missing, or the panel never appears.
 * Software rendering has no WebGPU, so on those pages "no WebGPU" messages are expected and not counted.
 * Without a graphics card some pages (Spectrogram) draw very slowly: a screenshot that takes too long is noted, not failed.
 * Each page opens in a fresh tab, so one stuck page can't spoil the next.
 * Exits 1 when anything failed, so the GitHub job turns red and GitHub sends its usual failure email.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { startServer } = require('./lib/server');

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const OUT = path.resolve(outAt >= 0 ? args[outAt + 1] : 'check-shots');
const base0 = args.find((a, i) => /^https?:/.test(a) && i !== outAt + 1);
// Expected without a GPU: WebGPU missing or lost.
const EXPECTED = /webgpu|navigator\.gpu|requestAdapter|GPUDevice|device (was )?lost|adapter/i;

(async () => {
  let server = null, base = base0;
  if (!base) { const s = await startServer(path.join(__dirname, '..')); server = s.server; base = s.url + '/'; }
  if (!base.endsWith('/')) base += '/';
  fs.mkdirSync(OUT, { recursive: true });
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments.json'), 'utf8'));
  const list = Array.isArray(man) ? man : man.experiments;
  const pages = [{ name: 'gallery', url: 'index.html', shot: true }];
  list.forEach((e) => {
    pages.push({ name: e.slug, url: 'experiments/' + e.slug + '/index.html', shot: true, panel: true });
    (e.versions || []).forEach((v) => pages.push({ name: e.slug + ' v' + v.v, url: 'experiments/' + e.slug + '/v' + v.v + '.html' }));
  });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const failed = [], slow = [], nogpu = [];
  for (const pg of pages) {
    const problems = [];
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    const onErr = (e) => { if (!EXPECTED.test(e.message)) problems.push('error: ' + e.message); };
    const onLog = (m) => { if (m.type() === 'error' && !EXPECTED.test(m.text()) && !/Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); };
    const onRes = (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) problems.push('missing ' + r.status() + ': ' + r.url().replace(base, '')); };
    page.on('pageerror', onErr); page.on('console', onLog); page.on('response', onRes);
    try {
      const r = await page.goto(base + pg.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      if (!r || r.status() >= 400) problems.push('page ' + (r ? r.status() : 'did not load'));
      await page.waitForTimeout(2500);
      if (pg.panel && !(await page.$('.ctl-panel'))) {
        // A page that needs a graphics card before it builds anything (Emitters) says so on screen: noted, not failed.
        const said = await page.evaluate(() => document.body.innerText).catch(() => '');
        if (EXPECTED.test(said)) nogpu.push(pg.name); else problems.push('the panel did not appear');
      }
      if (pg.shot) await page.screenshot({ path: path.join(OUT, pg.name.replace(/\W+/g, '-') + '.png'), timeout: 20000 }).catch(() => slow.push(pg.name));
    } catch (e) { problems.push('could not open: ' + e.message.split('\n')[0]); }
    page.off('pageerror', onErr); page.off('console', onLog); page.off('response', onRes);
    await page.close({ runBeforeUnload: false }).catch(() => {});
    const uniq = [...new Set(problems)];
    console.log((uniq.length ? 'FAIL ' : 'ok   ') + pg.name + (uniq.length ? '\n       ' + uniq.slice(0, 5).join('\n       ') : ''));
    if (uniq.length) failed.push(pg.name);
  }
  await browser.close(); if (server) server.close();
  if (slow.length) console.log('\nToo slow to screenshot without a graphics card (not counted): ' + slow.join(', '));
  if (nogpu.length) console.log('\nNeed a graphics card to start, so only their message was seen (not counted): ' + nogpu.join(', '));
  console.log('\n' + (pages.length - failed.length) + ' of ' + pages.length + ' pages fine' + (failed.length ? '; problems on: ' + failed.join(', ') : '.'));
  process.exit(failed.length ? 1 : 0);
})();
