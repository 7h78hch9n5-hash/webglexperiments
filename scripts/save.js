#!/usr/bin/env node
/*
 * Save the current state of an experiment as a numbered version.
 *
 *   npm run save -- particle-field "Softer fog, longer waves"
 *
 * Copies experiments/<slug>/index.html to experiments/<slug>/v<N>.html and records
 * { v, date, note } in that experiment's "versions" list in experiments.json.
 * index.html stays the working copy you keep editing; saved versions are never changed.
 * The gallery shows index.html, and lets you open any saved version.
 *
 *   npm run save -- --list particle-field     show saved versions
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MANIFEST = path.join(ROOT, 'experiments.json');
const die = (m) => { console.error(`Error: ${m}`); process.exit(1); };

// A page may keep its own code in files beside it (<script src="src/name.js">, as Emitters does). A saved version is one
// self-contained file that never changes, so those are put back into the page here. Shared kit files (../../kit/...) stay links.
function whole(dir) {
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  return Buffer.from(html.replace(/<script src="((?!\.\.\/|\/|[a-z]+:)[^"]+\.js)"><\/script>/g, (m, src) => {
    const file = path.join(dir, src);
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) return m;
    const code = fs.readFileSync(file, 'utf8');
    if (/<\/script/i.test(code)) die(`${src} holds "</script", which cannot go inside a page`);
    return '<script>\n' + code + '</script>';
  }));
}

function saveVersion(slug, note, { quiet = false, force = false } = {}) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const entry = manifest.find((e) => e.slug === slug);
  if (!entry) die(`No experiment "${slug}" in experiments.json`);
  const dir = path.join(ROOT, 'experiments', slug);
  const current = whole(dir);

  entry.versions = entry.versions || [];
  const latest = entry.versions[entry.versions.length - 1];
  if (latest && !force) {
    const prev = path.join(dir, `v${latest.v}.html`);
    if (fs.existsSync(prev) && fs.readFileSync(prev).equals(current)) {
      console.log(`Nothing to save: ${slug}/index.html is the same as v${latest.v}.`);
      return null;
    }
  }
  const v = (latest ? latest.v : 0) + 1;
  fs.writeFileSync(path.join(dir, `v${v}.html`), current);
  const record = { v, date: new Date().toISOString().slice(0, 10), note: note || '' };
  entry.versions.push(record);
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  if (!quiet) console.log(`Saved ${slug} v${v}${note ? ` — ${note}` : ''}  (experiments/${slug}/v${v}.html)`);
  return record;
}

module.exports = { saveVersion, whole };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--list') {
    const e = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).find((x) => x.slug === args[1]);
    if (!e) die(`No experiment "${args[1]}"`);
    (e.versions || []).forEach((r) => console.log(`v${r.v}  ${r.date}  ${r.note}`));
    if (!(e.versions || []).length) console.log('No saved versions yet.');
  } else if (!args[0] || args[0].startsWith('-')) {
    console.log('Usage: npm run save -- <slug> "what changed"\n       npm run save -- --list <slug>');
    process.exit(args[0] ? 0 : 1);
  } else {
    saveVersion(args[0], args.slice(1).join(' '));
  }
}
