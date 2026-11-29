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
  - `npm run kit` builds `kit/confluence.js` and `kit/confluence.css` from those. Experiments
    load those built files with `../../kit/...` paths. Commit the built files.
  - A kit update affects every experiment, including saved versions, so keep it
    backwards-compatible.
  - `scripts/build-kit.js` has a PATCHES list for design-system bugs that aren't fixed upstream yet
    (currently: custom rows built before `api` exists). Offer to fix them in the design system itself.
  - The owner's experiments arrive as self-contained files with the kit inline (older ones carry an
    early version of the kit). Add them with `npm run add` (keeps the original as v1), then
    `npm run use-kit -- <slug>`, then compare panels with v1 in a browser before saving v2.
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

- tunnel, gradient, dust, voids-ii: the working copy uses the shared kit, but it hasn't been checked on a real
  GPU yet. Once the owner confirms it looks right (Current vs v1 in the version picker), save each as v2,
  then make their thumbnails with `--gpu`.
- Fix the custom-row bug in the design system itself (the patch in build-kit.js covers it meanwhile).

- A GitHub Actions check that opens the live site after each deploy and screenshots it.
- Removing the personal email from the first commit (see above).
