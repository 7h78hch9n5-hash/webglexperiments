#!/usr/bin/env node
/*
 * Builds the shared UI kit every experiment loads:
 *   kit/src/bundle.js + kit/gallery.js + kit/render.js + words.js + glitch.js + tracker.js + audio.js + theme.js  ->  kit/confluence.js
 *   (kit/lib/ holds libraries loaded only when needed, e.g. the MP4 writer)
 *   kit/src/bundle.css                  ->  kit/confluence.css
 *
 * kit/src/ holds the Confluence design system's files exactly as exported (components/bundle.js
 * and components/bundle.css). To update the UI everywhere: replace those two files, run
 * `npm run kit`, commit and push.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KIT = path.join(__dirname, '..', 'kit');
const read = (p) => fs.readFileSync(path.join(KIT, p), 'utf8');

// Fixes the design system doesn't have yet. Each is applied only while its `find` text is still
// there, so once the design system itself is fixed, the patch quietly stops applying.
const PATCHES = [
  // none right now. Shape: { name, find: 'exact text in bundle.js', replace: 'fixed text' }
];

let js = read('src/bundle.js');
for (const p of PATCHES) {
  if (js.includes(p.find)) { js = js.replace(p.find, p.replace); console.log(`patched: ${p.name}`); }
}
const css = read('src/bundle.css');
const extra = read('gallery.js') + '\n;\n' + read('render.js') + '\n;\n' + read('words.js') + '\n;\n' + read('glitch.js') + '\n;\n' + read('tracker.js') + '\n;\n' + read('audio.js') + '\n;\n' + read('theme.js');
const hash = crypto.createHash('sha256').update(js).update(css).update(extra).digest('hex').slice(0, 10);
const stamp = `Built by scripts/build-kit.js from kit/src/ (build ${hash}). Do not edit; edit kit/src/ or kit/gallery.js.`;

fs.writeFileSync(path.join(KIT, 'confluence.js'), `/* ${stamp} */\n${js}\n;\n${extra}`);
fs.writeFileSync(path.join(KIT, 'confluence.css'), `/* ${stamp} */\n${css}`);
// the studio loads the design system on its own, plus this one engine (its Words layer): its own copy, so it is published with it
fs.mkdirSync(path.join(KIT, '..', 'studio', 'lib'), { recursive: true });
fs.writeFileSync(path.join(KIT, '..', 'studio', 'lib', 'words.js'), `/* Copied from kit/words.js by npm run kit. Do not edit; edit that file. */\n${read('words.js')}`);
console.log(`kit/confluence.js and kit/confluence.css written (build ${hash}).`);
