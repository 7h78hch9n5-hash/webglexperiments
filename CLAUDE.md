# Notes for Claude

A personal gallery of WebGL experiments, published with GitHub Pages at
https://7h78hch9n5-hash.github.io/webglexperiments/ (repo: 7h78hch9n5-hash/webglexperiments).
The README explains the project for humans; this file is the working context.

## Working with the owner

- They're a designer, not a developer. Explain in plain language, avoid jargon, give
  numbered steps for anything they have to do themselves, and say what you can't verify.
- Keep their email address out of the repo. Commit as
  `7h78hch9n5-hash <358839077+7h78hch9n5-hash@users.noreply.github.com>`.
  (The very first commit, 63cc437, still has their personal email. They've been offered a
  history rewrite to remove it but haven't decided yet. Don't do it without asking.)
- Push to `main` deploys the site (.github/workflows/pages.yml), so a push is publishing.
  Say so before pushing anything unfinished.

## How the project fits together

- Plain static files, no framework, and nothing has to be built for the site to deploy.
  Node scripts in `scripts/` are only helpers run by hand.
- `experiments.json` is the manifest (slug, title, date, tags, description, versions,
  optional `thumbnail` and `preview` settings). The gallery (`index.html`) reads it.
- `experiments/<slug>/index.html` is the **working copy**. `vN.html` files beside it are
  **saved versions and must never be edited**. `npm run save -- <slug> "note"` makes the next one.
  Save a version when the owner asks, or offer to when a change feels like a milestone.
- Every experiment uses the **Confluence** control kit, the owner's design system
  (a Claude design-system artifact: https://claude.ai/artifact/AjeM62THcxwizFfuyyGwEz).
  - `kit/src/bundle.js` and `kit/src/bundle.css` are its `components/bundle.js` and `.css`,
    copied unchanged. Don't edit them; update them by re-copying from the design system.
  - `kit/gallery.js` holds the gallery's own additions: `?clean` mode (thumbnails and hover
    previews hide the panel), panel closed below 820px, storage keys per file, `panel.inset()`.
  - `kit/render.js` adds the Render tab to every panel (canvas size, takes, export edits, offline MP4 render).
    How it works: fixed size = fake innerWidth/innerHeight/devicePixelRatio + the main canvas (and full-window
    overlay canvases) styled to that size and scaled to fit; pointer events re-dispatched in that space; the panel
    reports no width to experiment code (call-stack check), real width to the kit. Render = reload with
    `?render=<job>&w&h&look&seed`: virtual clock (performance.now, Date.now, rAF, timers), seeded Math.random,
    job (take, start state, edits) from IndexedDB, frames captured right after each frame callback, WebCodecs H.264 +
    `kit/lib/mp4-muxer.js`. `Confluence.render.panel` exposes the panel for tests.
    Canvas: Aspect × Resolution (short side) → width/height (locked to the aspect unless Free); Same look = short
    side drawn as 1080 (devicePixelRatio = short/1080). Export: Start fresh (default) or after a warm-up, and
    First press = one of the page's own actions (bar, shortcuts, button rows) just before frame 0.
    Render is always the last tab; `presetTabName` is removed so the first tab is always Presets; a Record item
    (id `cfx-rec`) is appended to every bar; Aspect is a row of shape icons (the cfx_aspect selector row is hidden).
    Tested in the sandbox on plasma-drift, particle-field (4K), spectrogram; WebGPU ones need the Mac Studio.
    Planned next: sound in takes and renders (Spectrogram first: analyse the recorded audio per frame, mux AAC).
  - `kit/glitch.js` adds the Glitch tab (before Render) and a Glitch bar item to every panel: 8 effects (cut, tear,
    datamosh, stretch, smear, colour split, negative, warp) drawn by a WebGL2 overlay canvas right after each
    experiment frame (detected as the rAF callback that calls panel.tick). Pads/keys 1–8 (tap or hold), mix key G
    (0 if the page uses G), reactions `gx-mix` / `gx-<fx>` and event `gx-hit`. Each effect has a group: `gx_w_<fx>`
    (mix weight), `gx_<fx>_amt`, `gx_<fx>_len` (0 = Feel's `gx_len`) and its own settings, sent to the shader as
    uC0/uC1/uT/uS/uM/uX/uW by settings(); flicker/re-cut rates by rateOf(). Hand-played hits are
    recorded through `Confluence.render.note('gx:on'…)` with their seed; render.js exposes `action`, `note`,
    `ignoreKeys` and replays `'a'` events with an argument. Datamosh is ported from Spectrogram (block flow).
    Spectrogram still has its own glitch; the shared tab is named "Glitch pads" there. Offer to remove the duplicate.
  - `npm run kit` builds `kit/confluence.js` and `kit/confluence.css` from those. Experiments
    load those built files with `../../kit/...` paths. Commit the built files.
  - A kit update affects every experiment, including saved versions, so keep it
    backwards-compatible.
  - `scripts/build-kit.js` has a PATCHES list for design-system bugs that aren't fixed upstream yet
    (empty now). Prefer fixing bugs in the design system itself (with the owner's OK), then re-copy.
  - The owner's experiments arrive as self-contained files with the kit inline (older ones carry an
    early version of the kit). Add them with `npm run add` (keeps the original as v1), then
    `npm run use-kit -- <slug>`, then compare panels with v1 in a browser before saving v2.
    The early kit had no floating bar (fps sat in the panel header) and took an `actions: [...]` toolbar
    that the current kit ignores: when converting, give the page a `bar` (Pause icon, then its actions as
    words with their keys), move any `actions` onto it, add `isPaused`, and make pause call `panel.barLabel`.
- Follow the design system's rules when writing controls (its README and `building.md`):
  knobs with units, short plain-word labels, actions on the floating bar,
  `panel.trigger()` for scene events, a `camera` option for 3D scenes, no emoji.
  `templates/experiment.html` is the starting point; the two placeholders are full examples.
- New experiments: `npm run add -- file.html --tags a,b` (copies, adds to the manifest,
  saves v1, takes the thumbnail). Thumbnails: `npm run thumbs` (missing only) or `-- --all`.
- Preview locally with `npm run serve` (http://localhost:8080). Opening the files directly
  won't work, because of `fetch` and the relative kit paths.

## Testing

- Use Playwright (`require('playwright')`) against `npm run serve` or `scripts/lib/server.js`:
  click through the gallery, open experiments, check for page errors, take screenshots and look at them.
  Check a phone size (390×844) as well as desktop.
- Thumbnails launch Chromium with SwiftShader (software WebGL), so they work without a GPU.
  Frame rates measured that way mean nothing.
- WebGPU experiments (tunnel, gradient, dust, voids-ii) can't render in the cloud sandbox: SwiftShader's
  WebGPU loses the device, and screenshots come out blank. Their panels can still be tested there.
  Thumbnails and visual checks need a real GPU: `npm run thumbs -- --gpu` (a visible window, on the Mac Studio).
- Particle Field loads three.js 0.170.0 from cdn.jsdelivr.net.

## Open offers, not yet decided

- Render tab on the WebGPU experiments: check on the Mac Studio that a 4K render looks right (Tunnel turns its
  auto resolution off for renders automatically).

- tunnel, gradient, dust, voids-ii: the working copy uses the shared kit, but it hasn't been checked on a real
  GPU yet. Once the owner confirms it looks right (Current vs v1 in the version picker), save each as v2,
  then make their thumbnails with `--gpu`.

- A GitHub Actions check that opens the live site after each deploy and screenshots it.
- Removing the personal email from the first commit (see above).
