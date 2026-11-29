#!/usr/bin/env node
/*
 * Switch an experiment from its own embedded copy of the Confluence kit to the shared one.
 *
 *   npm run use-kit -- tunnel            # rewrites experiments/tunnel/index.html
 *   npm run use-kit -- tunnel --check    # only report what it would do
 *
 * Experiments built as one self-contained file carry the kit inline: a <style> block that starts
 * "panel.css / Drop-in styles for panel.js" and a <script> block that starts "panel.js / The
 * Confluence control kit". This replaces those two blocks with
 *   <link rel="stylesheet" href="../../kit/confluence.css">
 *   <script src="../../kit/confluence.js"></script>
 * and leaves everything else, including the experiment's own styles and code, as it was.
 * Test the result (and compare with the saved version) before saving it as a new version.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const KIT_CSS = '<link rel="stylesheet" href="../../kit/confluence.css">';
const KIT_JS = '<script src="../../kit/confluence.js"></script>';

function useSharedKit(html) {
  const blocks = (tag) => [...html.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi'))];
  const css = blocks('style').filter((m) => /Drop-in styles for panel\.js|\.ctl-panel\s*\{/.test(m[2]) && /panel\.css/.test(m[2]));
  const js = blocks('script').filter((m) => !/\bsrc=/.test(m[1] || '') && /The Confluence control kit|=+\s*panel\.js/.test(m[2]) && /function createPanel|createPanel\s*=/.test(m[2]));
  const report = { css: css.length, js: js.length, already: html.includes('kit/confluence.js') };
  if (css.length !== 1 || js.length !== 1) return { html: null, report };
  let out = html.replace(css[0][0], KIT_CSS).replace(js[0][0], KIT_JS);
  return { html: out, report, removed: css[0][0].length + js[0][0].length };
}

module.exports = { useSharedKit };

if (require.main === module) {
  const [slug, flag] = process.argv.slice(2);
  if (!slug) { console.log('Usage: npm run use-kit -- <slug> [--check]'); process.exit(1); }
  const file = path.join(ROOT, 'experiments', slug, 'index.html');
  if (!fs.existsSync(file)) { console.error(`No experiments/${slug}/index.html`); process.exit(1); }
  const { html, report, removed } = useSharedKit(fs.readFileSync(file, 'utf8'));
  if (report.already && !html) { console.log(`${slug} already uses the shared kit.`); process.exit(0); }
  if (!html) {
    console.error(`Couldn't find exactly one embedded kit stylesheet and script (found ${report.css} and ${report.js}). Nothing changed.`);
    process.exit(1);
  }
  if (flag === '--check') { console.log(`${slug}: would replace the embedded kit (${Math.round(removed / 1024)} KB).`); process.exit(0); }
  fs.writeFileSync(file, html);
  console.log(`${slug}: now uses the shared kit (removed ${Math.round(removed / 1024)} KB of embedded kit).`);
  console.log(`Test it, then: npm run save -- ${slug} "Uses the shared kit"`);
}
