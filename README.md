# WebGL Experiments

A personal gallery of WebGL experiments, built from plain static files (no build step to deploy) and hosted on GitHub Pages. Every experiment uses the same control panel, the **Confluence** kit, so a UI change reaches all of them at once.

```
index.html                  the gallery page
experiments.json            manifest: slug, title, date, tags, description, versions
experiments/<slug>/
  index.html                the working copy (what the gallery shows)
  v1.html, v2.html, …       saved versions, never changed
  thumb.jpg                 1200×750 screenshot
kit/
  src/bundle.js, bundle.css the Confluence design system's files, exactly as exported
  gallery.js                small gallery additions (clean mode, phone defaults, panel.inset())
  confluence.js / .css      what experiments load (built from the above with `npm run kit`)
templates/experiment.html   a starting point with the kit already wired in
scripts/                    add, save, thumbnails, kit, serve
```

## One-time setup

```bash
npm install
npx playwright install chromium
```

## Updating the UI across every experiment

Every experiment loads `kit/confluence.js` and `kit/confluence.css`. To roll out a change to the design system:

1. Export `components/bundle.js` and `components/bundle.css` from the Confluence design system.
2. Replace `kit/src/bundle.js` and `kit/src/bundle.css` with them.
3. Run `npm run kit`, check it with `npm run serve`, then commit and push.

All experiments, including their saved versions, pick up the new kit. If the kit's API ever changes in a way that breaks old versions, they'll need updating too, so keep API changes backwards-compatible when you can.

Don't edit `kit/confluence.js` or `kit/confluence.css` directly, because `npm run kit` overwrites them.

`scripts/build-kit.js` also applies a short list of **patches** for kit bugs the design system hasn't fixed yet. Right now there's one: custom rows crashed with "Cannot access 'api' before initialization". Each patch stops applying by itself once the design system includes the fix.

### Experiments that carry their own copy of the kit

Files built as one self-contained page include the whole kit inline. After adding one, switch it to the shared kit:

```bash
npm run use-kit -- tunnel        # swaps the embedded kit for the shared one; nothing else changes
```

The version you added stays as v1. Compare the two in the gallery's version picker, then save the shared-kit one as v2.

## Versions

`index.html` is the working copy, so experiment in it freely. When you reach a state you want to keep:

```bash
npm run save -- particle-field "Softer fog, longer waves"
```

This copies `index.html` to the next `vN.html` and records the date and note in `experiments.json`. Saved versions are never changed.

- The gallery shows the working copy. In the full-screen view, the **version picker** next to "back to gallery" opens any saved version, and the card shows the latest version number.
- Links: `#/particle-field` is the working copy, and `#/particle-field@v1` is version 1.
- Each version keeps its own saved panel settings in the browser, so trying an old version won't mix up the settings of the new one.
- `npm run save -- --list particle-field` lists the saved versions.
- Git keeps the full history as well. Versions are the milestones you want to show and go back to.

## Add an experiment

Start from the template, which already has the kit wired in:

```bash
cp templates/experiment.html ~/my-sketch.html     # build your scene in it
npm run add -- ~/my-sketch.html --tags glass,lighting
```

`add` takes the title from `<title>`, creates `experiments/<slug>/`, adds the entry to `experiments.json`, saves the file as **v1**, and takes the thumbnail. Options: `--title`, `--slug`, `--tags`, `--description`, `--date YYYY-MM-DD`, `--force`, `--no-thumb`.

Experiments are written for their place in the repo: they load the kit from `../../kit/`. Open them through `npm run serve` (or the live site), not by double-clicking the file.

Writing controls for an experiment follows the design system's rules: knobs for numbers (with units), selectors for choices, actions on the floating bar, and `panel.trigger()` for events. `templates/experiment.html` shows the five parts, and the two placeholders are fuller examples. Particle Field includes camera mode.

The gallery adds one thing to the kit. Call `panel.inset()` every frame to get how many pixels the open panel covers, and centre the picture in what's left (`(innerWidth - inset) / 2`).

## Thumbnails

```bash
npm run thumbs                      # only experiments without a thumb.jpg
npm run thumbs -- --all             # regenerate everything
npm run thumbs -- plasma-drift      # specific experiments
npm run thumbs -- --delay 6000      # wait longer before the screenshot (default 3000 ms)
npm run thumbs -- --gpu             # use this computer's real GPU (needed for WebGPU experiments)
```

By default thumbnails use software rendering, which can't run **WebGPU**, so WebGPU experiments are skipped. To make theirs, run `npm run thumbs -- --gpu` on a Mac with a GPU. A browser window opens briefly for each one.

Thumbnails load each experiment with `?clean`, which hides the kit's panel and bar. They also hide other common control panels (lil-gui, dat.gui, Tweakpane) and floating overlays. You can set options for one experiment in `experiments.json`:

```json
"thumbnail": { "delay": 8000, "hide": ["#title-card"], "keepOverlays": true },
"preview": false
```

`preview: false` turns off the live hover preview in the gallery.

## Deployment

`.github/workflows/pages.yml` deploys on every push to `main`. It publishes `index.html`, `experiments.json`, `experiments/` and the built kit. Pages is set to **Settings → Pages → Source: GitHub Actions**.
