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
  render.js                 the Render tab: canvas size, takes, video export
  glitch.js                 the Glitch tab: eight glitch effects over any experiment
  lib/mp4-muxer.js          writes MP4 files (MIT licence), loaded only while rendering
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

`scripts/build-kit.js` can also apply **patches** for kit bugs the design system hasn't fixed yet. There are none right now. Each patch stops applying by itself once the design system includes the fix.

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

## Videos: the Render tab

Every experiment's panel gets a **Render** tab (always the last tab) and a **Record** button at the end of its floating bar, from the shared kit. Nothing needs adding to the experiment. The kit also makes sure the first tab is always called **Presets**.

- **Canvas:** pick an **Aspect** from the row of shapes (Window, 16:9, 9:16, 1:1, 4:5, 4:3, 21:9 or Free) and a **Resolution** (1080p, 1440p, 4K: the short side, so 4K 9:16 is 2160 × 3840). Width and height follow; turning one keeps the aspect unless it's Free. The picture is drawn at exactly that size and shown scaled to fit beside the panel, with a hairline around it. It's remembered per experiment.
  - *Same look* draws as a screen with a 1080-pixel short side would, only sharper (4K = twice the pixels in each direction). *More detail* draws at the full size, so particles, grain and lines come out finer.
- **Takes:** press **Record** on the bar (or **Record take** in the tab), perform, press **Stop**. A take keeps every value you set (knobs, presets, scenes, macros; LFOs re-run by themselves), LFO settings, the bar's buttons, shortcuts, the pointer over the picture and keys. Takes are kept in the browser; ↓ saves one as a file, "Open a take file…" loads it back, double-click renames, × twice deletes.
- **Export edits:** while on, any control you change is kept for the export and used for the whole render, over the take. Use it to turn quality back up after performing at a lighter setting. Turning it off puts the live values back.
- **Render video:** pick a take (or *Current settings*), length, frame rate (24/30/60) and quality. The page reloads into render mode: the experiment's clock is stepped one frame at a time, so every frame is drawn in full however long it takes, and the take is replayed at exactly the right moments. The MP4 (H.264) downloads when it's done, named like `dust-take-2-3840x2160.mp4`.

What to expect:
- The same take renders the same way every time (random numbers repeat from the take's seed). Compared with the live take, timing is exact, but simulations and randomness can differ in detail, especially if export edits change how much there is to simulate.
- Every render starts the scene afresh. **Start: From the beginning** records from its very first frame; **After a warm-up** lets it run unrecorded first (with a take, rounded so the beat lines up). **First press** triggers one of the scene's own actions (Clear, New seed…) just before the first frame.
- Rendering happens in the browser on your computer's GPU, so keep the tab visible while it works. Chrome is the most reliable; very large sizes (beyond 4K) depend on what the browser's video encoder accepts.
- Sound isn't recorded yet (planned: Spectrogram first).

## Glitch

Every experiment gets a **Glitch** tab (just before Render) and a **Glitch** button on its bar, from the shared kit. The effects are drawn over the experiment's finished picture, so they work on any experiment and come out in renders.

- **Pads:** Cut, Tear, Datamosh, Stretch, Smear, Colour split, Negative, Warp. Tap a pad (or keys **1–8**) for one hit of *Length*; hold it to keep it going.
- **The mix:** the bar's **Glitch** button (key **G**, or **0** where the experiment already uses G, as Spectrogram does) plays an effect picked by each effect's **In the mix** setting: Often, Sometimes, Rarely or Never.
- **Feel:** Amount, Length and Safe flashing (on by default: at most three flashes a second, negatives softened, strobes slowed).
- **Each effect has its own group:** In the mix, Strength, its own Length (0 = use Feel's), and its shape:
  - Cut: frame size and shape, what goes inside and outside (as it is, crushed, negative, blue, held frame, bars, black, or any), edge, re-cut when held.
  - Tear: slices, shift, how much tears, direction, flicker. Stretch: band size, direction, flicker.
  - Smear: length, how many rows, rows, direction, flicker. Colour split: distance, angle, random angle, flicker.
  - Datamosh: push, bleed, block refresh, stuck blocks, block size. Negative: strobe. Warp: depth, waves, speed, direction.
- **Triggers:** "Glitch (mix)" and "Glitch: <effect>" are reactions, so a trigger can fire them on the beat, the bar or a scene event; "A glitch hits" is an event other things can react to (kicks, for example).
- **Takes and renders:** glitches you play by hand are recorded with the effect and its exact variation, so a render shows what you played. Ones fired by triggers fire again in the render by themselves.
- Spectrogram keeps its own Glitch tab too; the shared one is called **Glitch pads** there.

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

`.github/workflows/pages.yml` deploys on every push to `main`. It publishes `index.html`, `experiments.json`, `experiments/`, the built kit and `kit/lib/`. Pages is set to **Settings → Pages → Source: GitHub Actions**.
