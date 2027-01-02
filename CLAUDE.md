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
- Every other branch with work not yet in main is published too, at `/preview/<branch>/` (e.g.
  https://7h78hch9n5-hash.github.io/webglexperiments/preview/effect-chain/experiments/gradient/), so the owner can
  try it live while away from the Mac. A branch push asks main's workflow to redeploy (the `kick` job).
  Once a branch is in main its preview is gone; `404.html` sends its links on to the live page (list: `preview/merged.json`, written by
  pages.yml, so don't delete merged branches), and a preview that isn't published yet says so and opens by itself.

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
    Tested in the sandbox on plasma-drift, particle-field (4K), spectrogram; on the Mac Studio (2026-11-30) a 2 s 4K
    render worked on tunnel, gradient, dust, voids-ii (all four saved as v2 with the shared kit, thumbnails made with --gpu).
    Sound (2026-12-04): a layer playing a file registers it with `C.render.sound({state, buffer, ready, untaken})`
    (audio.js; Spectrogram itself). A take notes `cfx-snd` marks [pos, playing, dur] at its start and when the file starts,
    stops or jumps; the render puts that stretch of the file in the MP4 (AudioEncoder AAC, else Opus) and gives
    `C.render.time` / `C.render.soundAt(t)`. Spectrogram keeps its file in IndexedDB now (cfx-audio, like audio.js) and,
    rendering, computes the analyser's spectrum from the file itself (fileBytesAt: 4096-point Blackman FFT, same dB
    scaling; matched the live analyser byte for byte); without a take it renders the file from its start.
    Checked with a made-up stepped-tone file on Plasma Drift and Spectrogram (Chrome), not real music, not Safari.
  - `kit/glitch.js` adds the Glitch tab (before Render) and a Glitch bar item to every panel (Spectrogram too since
    branch `spectrogram-chain`: it dropped its own Glitch/Grid tabs and passes grid + chain; its kicks call
    `Confluence.glitch.kick()` (with the chain: mosh and grid only), camera cuts `.cut()` / `.mosh()`, its tracking HUD is
    drawn into its canvas while the kit glitch is on; old glon/dm…/gr…/mz… settings migrate to gx_ names; the Mosaic cuts
    preset sets its glitch keys through `preset.glitch` on the preset event, since presets leave gx_ keys alone).
    It is GENERATED by `scripts/glitch-port/port.py` from Spectrogram's glitch as saved in v3.html (frozen) (FS_GLITCH, the
    Glitch cut engine, GLITCH_TAB, GFX switches, DM_GROUP) + `scripts/glitch-port/glitch.template.js`; edit the
    template or port.py, not kit/glitch.js. Keys are prefixed gx_ (gx_glon, gx_dmgain, gx_fx_<id>). Edits to
    Spectrogram's engine are marked [gallery]: runs while pads/keys/bursts are active, cuts seeded by `rng`, cuts
    and moshes recorded (`gl:cut` with seed/feat, `gl:mosh`) and, when rendering a take with cuts, taken only from
    it (`C.render.take`). Pads 1–8 feature a look per cut (G.feature/G.after); reactions gx-cut, gx-kick, gx-mosh;
    event gx-hit. Drawn by a WebGL2 overlay right after each experiment frame (the rAF callback that ticks the
    panel). Mosaic & panels ported too (FS_MZ, mzPass; keys gx_mz…; drawn before the cut), its three Effects switches
    off by default so older pages look the same; the network's lines take the Tracker tab's line settings (tk_linkw…).
    Pages that pass `grid: true` to createPanel (Gradient) also get Spectrogram's Grid repeater, ported the same way
    (FS_GRID, GRID_TAB, GR logic, gridPass; keys gx_gr…): a Grid tab before Glitch, a Grid pad (key B unless used),
    reactions gx-gridin / gx-gridshuffle; Glitch kick also kicks it. [gallery] addition: Squeeze spread (gx_grsqspread, default 1:
    no squeeze in the middle, growing to twice at the edges; 0 = Spectrogram's even squeeze).
    Also [gallery]: Grid › Style Cells | Slices (gx_grstyle). Slices = template-only FS_SLICES/slicesPass (keys gx_sl…): a few
    rows of uneven height, each cut into its own vertical slices (wide in the middle, finer at the sides, some split into
    slivers); each slice a crisp piece, nudged and squeezed (more at the sides), mirrored at the picture's edge. Extras:
    smear (a pixel stretch: one line held and repeated to the slice edge), blur, opacity, soft edges, blocks, lines. From the owner's "slice glitch" references.
    Uses the grid's Shows / In and out / Mix / Reshuffle; Cells-only rows hide. In and out on Slices (2026-12-05): Unfold = slice by slice,
    each at its own moment; Grow = from the middle outward. Slide (gx_slslide, way gx_slslideway own/rows/same): pieces run sideways inside their slices; Travel (gx_sltravel, 2026-12-05, clock GS.slT, S6.z): the cut lines themselves run sideways round and round, each row its own speed and way, picture fixed
    (clock GS.slX, Motion kick speeds it). On chain pages Grid Always/Steps set gx_grwhen 'hold' (GR.want, gridHold): it eases in
    over In and out over Out, at the level it had; hits still use gridIn (In, Hold, Out),
    but only once it is fully out, so dense hits can't keep it in for good.
    Grid trim (2026-12-05): rotation (gx_grrot/rotmode/wrot) and Random motion (gx_grrand) hidden and drawn as 0; Motion's Speed and
    surge moved into Slices (they only drive Drift/Slide); Reshuffle shared by both styles. Chain pages: Mix hidden (the Level is the mix),
    Hold only for Hits, Each time not for Always; 'kicks' = the grid's lit steps and hits (Always: each beat), labelled Hit surge /
    Reshuffle on hits / New size on hits. Its "Jumps with kicks" clocks are dropped (steady).
    Drawn in the same overlay: mosh, then grid, then glitch, as in Spectrogram.
    [gallery] Frame › Slices run (gx_glslicedir): torn slices Upright (Spectrogram's, default), Lying flat or Mixed (per slice);
    a flat slice is stored with mode + 4 in its uniform.
    [gallery] Frame (2026-12-06, all in port.py's Frame block): Shape gx_glshape rect/circle/pillx/pilly/cross/mix (frameSd in FS_GLITCH, a distance
    in pixels, so the edge glow follows it); a rectangle splits into gx_glbarsn even bars (gx_glbarsdir, gx_glbarsgap); cross gx_glcrossw, gx_glturn,
    gx_glturnrnd. Inside shows gx_glinside as/zoom/whole/mirror/flip/tile/away/mix (inUV; gx_glzoom, gx_gltiles). Torn slices: gx_glslicew,
    gx_glslicevar (0 = all alike), gx_glsliceonly 'only' = the frame disappears when a cut tears slices, the slices take the inside's look.
    Colour split where gx_glcsplitwhere both/inside/outside/alt (gCs in tap()). Uniforms Q[27..30]; the new random draws come after c.seed
    in make(), so older cuts keep their draws. A choice option labelled like a bar icon ('Cross') is drawn as that icon: hence 'Cross shape'.
    [gallery] Where (2026-12-06), as Bars' Where: Warp, Smear & ghost, Sideways strips, Rainbow, Stipple, Blocks, Grain each have <name> where
    (gx_glwarpwhere, gx_glsmearwhere, gx_glhslwhere, gx_glrbwhere, gx_glstipwhere, gx_glblockswhere, gx_glgrainwhere): all / inside / outside /
    alt (each cut picks). Per cut one base-3 digit each in Q[30].z, read by whr(k) against gIn (the pixel inside the frame's shape).
    Colour split where uses its own slots (gCs). Mosaic (its own pass) has none yet.
    Where also has 'swap' (Alternate: frame, outside, frame... by altN, a count of make() calls). Outside shows gx_gloutside
    as/zoom/mirror/flip/tile/away/mix (outUV, Q[31]; gx_gloutzoom, gx_glouttiles in Q[30].w). Edge width 0 = no edge; Slices, up to 0 = none.
    Frame sizes in px (2026-12-06), CSS pixels (× PR / canvas size in make(), FSZ set by frame()), one per shape: gx_glrw/gx_glrh rectangle,
    gx_glcd circle, gx_glpl/gx_glpt both pills, gx_glxs/gx_glxa cross (arm → c.armr). gx_glw/gx_glh/gx_glcrossw/gx_glbarsgap stay hidden
    (Jitter's spread is still measured against gx_glw/gx_glh). Bars: gx_glbarsn up to 12, gx_glbarw + gx_glbargap px (the gap spreads them;
    the row's span replaces Width, or Height lying flat; ratio c.gapr). Bars blink gx_glbarblink (share off), gx_glbarblinkr (beats),
    gx_glbarblinkway rnd/chase/alt: a bitmask of the bars off this step in Q[32].x (Q is 33 long now) / uF[2].w for Mosaic's copy.
    Break / Show (2026-12-06, Rhythm on chain pages, Cuts otherwise): gx_glbreak ×0..2 scales the strength keys in BREAK (port.py, capped)
    at the start of frame(); gx_glamt is now Show: below 1 the glitch comes through in blocks (gx_gldisspx, Q[32].y = px×PR, Q[32].z a scatter
    seed per cut and sixteenth), or gx_glshowhow 'fade' = the old see-through mix.
    [gallery] Moving instead of only cutting (2026-12-10, port.py's last block): gx_glwarpin / gx_glsmearin / gx_glrbin = seconds over which a
    cut's warp, smear + ghost, rainbow grow from nothing (ease out, on S.clock - c.t0); gx_glwarpmove / gx_glsmearmove = after that the warp
    sways (depth, line, centre) and the smear swells while the ghost keeps drifting away. Only the numbers packed for the shader change (AN in
    frame()); all default 0 = as before. Checked that a cut grows in on Plasma Drift v2 (software GL); the feel not judged on a real GPU.
    Pads on chain pages play every glitch effect (all GFX switches on; a chance at 0 takes its default).
    No frame gx_glnoframe: the chance a cut has no frame (make() zeroes hw, hh, edge, slices; the whole picture is the outside).
    Frame Moves (gx_glmove cut/slide/land/fly/mix, gx_glmovet, gx_glmoveover): frameAt() eases cx, cy, hw, hh, turn from S.last (Slide), x1.9 (Land)
    or off the picture (Fly in, side c.mvs) over Move time on S.clock; torn slices travel with it; S.fr = the frame as drawn this frame.
    Mosaic where gx_mzwhere / Panels where gx_mzpanwhere (FS_MZ gets a copy of frameSd on uF[3] from Glitch.state.fr, uW), Panels move
    gx_mzmove cut/wipe/land/fly/mix + gx_mzmovet, gx_mzstagger, gx_mzmoveover (panAt in mzPass, on performance.now).
    Panels drift gx_mzdrift (x0.15 picture/s), gx_mzdriftvar, gx_mzdriftway own/same: c.dr per panel [speed, along y?]; wraps (FS_MZ tests
    copies shifted by 1 when uW.z); the network is redrawn each frame from the moved panels (mzNet: c.nf node spots, c.link).
    [gallery] Effect chain (branch `effect-chain`, a trial): pages that pass `chain: true` (Gradient) get a Chain group at the top
    of the Glitch tab (and lose the Effects switches group). Stages Datamosh / Grid / Glitch, dragged into any order (gx_chain);
    the Glitch stage holds the glitch effects added from the library (Add effect, families FAMS), drawn in one go in GFX order.
    Every box has a 16-step one-bar pattern (sixteenths of panel.beats()), each step off or level 1-3 (gx_pat JSON {fx, p, off}).
    chainTick() runs before each overlay frame and swaps P for a copy with the chain on top: lit glitch effects in (LV: per effect,
    what a level scales: chance, depth, length…), the rest zeroed; a step with lit glitch effects forces a new cut; Datamosh hits
    start a mosh; Grid shows while lit. Pads, keys and bursts play the glitch as without the chain (Effects switches at their
    defaults), always at full intensity. Steps: click cycles, press-and-draw sets heights, Alt or right-drag rubs out.
    Step clock chainClk: Steps follow Tempo (× gx_chspeed) or Free (gx_chrate steps/s), continuous so a change never jumps.
    Deal / Deal all / New recipe randomise.
    Rhythm group (chain pages) replaces Cuts and Build (their rows stay, hidden; Amount and Safe flashing move into it): a lit step
    = a new cut (Cuts' timing is pinned off: hold 1); Steps a hit lasts (gx_chlen, applies at once via chainLast.at); Build over
    (gx_chbuild bars = patterns: effects enter one by one in Glitch-box order and levels grow x0.4..1; chainClk.bs, Restart build);
    pads cut on every step. Own box: Warp, Smear, Colour split, Strips (SOLO: their uniform slots) can be their own stage
    'fx:<id>' in gx_chain (gx_pat.solo): the same cut's uniforms with only that effect (soloU), drawn at that place in the order.
    Recipes: Save recipe stores every Glitch/Grid key (RKEYS) by name in localStorage 'cfx-glitch-recipes', shared by all pages.
    Without `chain` nothing changes.
    Panel layout on chain pages (branch `panel-layers`, 2026-12-04): tabs Layers / Rhythm / Datamosh / Grid / one per glitch family
    (FAMS: Frame, Colour flip, Bars, Warp, Rainbow, Texture, Mosaic; ids cfx-gl-<family, dashed>) / Tracker, all in the rail's FX
    section (one strip that scrolls sideways: wheel, fades, chosen tab kept in view). Layers = only the stack (order, a kit switch
    per layer, Glitch's effects as the kit's dot lists by family, Own layer dots, recipes). Rhythm = Sequencer (every layer/effect
    that is on, in stack order: Plays dots, its steps or Level (kit ctl-stp squares) and hit sources) + Timing + Pads. Colour flip
    tab holds its Looks dots. All three views (chainEl/seqEl/looksEl) are drawn from kit classes (ctl-kseg2 qs-few/qs-many,
    ctl-ktog, ctl-ksteps), so they take the quiet look and the tab's tint; drawChain redraws them all.
    PLAYS (one rule for all): every effect (Datamosh, Grid, each lit glitch effect) is on in Layers, then plays Always (at its level 1-3) / Steps
    (its pattern) / Hits (gx_pat {fx, m: modes, lv: levels, src: hit sources, draw: Colour flip looks, p, off, solo, was: Datamosh/Grid's mode before
    their switch turned them off (m 'off')}). Hits = the
    panel's events (panel.trigger is wrapped: sound hits snd-*, the page's own like Spectrogram's kick/camcut) + beat/bar from the
    step clock. A step or hit lasts Rhythm › Hit lasts (gx_chlen); Always ones re-cut per Rhythm › Always changes (gx_chreroll).
    The old switches/when rows (gx_glon, gx_dmon/dmwhen/dmevery, gx_gron/grwhen/grchance/grevery/grrate, treatment weights) are
    hidden on chain pages and set by chainTick; cst() converts older states (no `m`: in the order = Steps; Grid on all the time =
    Always; treatments → one 'flip'). Every layer is always in the overlay's order and draws whenever it is playing, so pads, keys
    and Spectrogram's M mosh play even with a layer Off; Glitch's switch only stops the layers starting it.
    Colour flip ('flip', FLIP_LOOKS): Spectrogram's treatments as one effect; each cut draws one lit look, level = how much flips.
    The Tracker is a layer ('tracker' in gx_chain, its switch = tk_on, or Spectrogram's trk): when a layer after it draws, the overlay
    lays its canvas into the picture there (FS_HUD) and hides it; else its canvas stays on top. Spectrogram hands its HUD over with
    Confluence.glitch.hud(canvas) (its own needPre path is off) and skips its camera-cut glitch/mosh when Confluence.glitch.chain().
    Bar Grid switch / B = Grid's Layers switch (onOff).
    Canvas pads (2026-12-06): besides Glitch (a plain cut), Slices / Colour split / Negative / Datamosh are bar pads (CANVAS_FEATS, keys 2/5/7/8;
    pointerdown = press, up = lift, so tap = burst, hold = cuts keep coming); one the page already has by name is skipped (Spectrogram's Datamosh).
    Rainbow and Colour flip own layers (2026-12-07): 'fx:rainbow' / 'fx:flip' (SOLO entries; UNTIED) are not a cut's effect but drawn
    over the whole picture by FS_LAY / layPass from LAY {rainbow, flip: level, look, seed}, set in chainTick by their own Plays
    (Always/Steps/Hits); they play even with Glitch's switch off. Flip picks one lit look (crush/neg/blue/black/white) per step or hit
    (Always: per Always changes); below level 1 it flips blocks (a sixth of the short side), at full the whole picture.
    Glow layer (2026-12-08): 'lglow' in LAYERS (LAYK glow, LAY.glow), a bloom over the picture so far (gwPass: threshold with a soft knee
    + firefly weighting at half size, 6 more dual-Kawase halvings, summed back up with weights round log2(Radius), added × Amount × Tint;
    RGBA16F where EXT_color_buffer_float allows). chainAll appends it LAST (on top of everything, tracker included) until dragged; Off by
    default; switching it on = Always at Full (lv 3); New recipe leaves it as it was. Keys gx_gwamt (Amount), gx_gwrad (Radius px, × PR),
    gx_gwthr (Threshold), gx_gwknee (Softness), gx_gwtint (Tint, white = own colours). Chain pages and others: its own tab 'post-glow' (in the rail's Post section, after the page's own Post/Finish tab; 2026-12-08, was with the glitch, after
    the families); no chain: a Glow group at the end of the Glitch tab with gx_gwon, drawn after everything (even the tracker blur).
    Checked on Gradient, Plasma Drift (+ v2 without chain), Spectrogram, a 1 s MP4 render (Chrome); not Safari.
    Self displacement layer (2026-12-08): 'ldisp' in LAYERS (LAYK disp, LAY.disp), after Glitch until moved; tab 'cfx-gl-disp' (Displace);
    no chain: gx_sdon, drawn before Glow. sdPass/FS_SD into its own ping-pong pair (e.sdA/sdB; Melt reads last frame's, e.sdLive).
    gx_sdmode bright (pushed along gx_sddir by brightness round gx_sdscale px, gx_sdtwist turns it, gx_sdspeed deg/s) / melt (last frame
    pushed and kept × gx_sdfeed Trail) / glass (along the brightness slope); gx_sdamt px × level; gx_sdfringe splits red/blue. Kept by New recipe like Glow.
    Pixel sort layer (2026-12-10): 'lsort' in LAYERS (LAYK sort, LAY.sort), after Glitch until moved; tab 'cfx-gl-sort'; no chain: gx_pson,
    drawn after Self displacement (its own texture e.psT). psPass/FS_PS, one pass: along gx_psdir each line is cut into runs of at most 33
    lattice cells (gx_pslen px × level; per line a random start and length, gx_psvar, lines gx_psrw px thick, gx_psrows share of them);
    a pixel walks its run while the mask holds (gx_psmode bright/dark/all against gx_psthr), ranks the samples (brightness, or hue: gx_psby)
    and takes the one at its own place, mixed between neighbours; gx_psamt. Kept by New recipe. Checked on Time Blocks and Plasma Drift v2 (Chrome, software GL).
    Grid lines layer (2026-12-08): 'lgg' in LAYERS (LAYK gg, LAY.gg), on top under Glow until moved; tab 'cfx-gl-gg'; no chain: gx_ggon.
    ggDraw draws a 2D canvas (GG.cv): gx_ggstyle lines/dotted/dots/crosses, gx_ggsize px, gx_ggfit square/fit, gx_gglw, gx_gggap, gx_ggdot,
    gx_ggcol, gx_ggop × level, gx_ggarea full/inset (gx_gginset px), gx_ggframe, gx_ggticks none/ticks/numbers/both (gx_ggnum px; outside an
    inset grid, inside a full one), gx_ggdrift px/s + gx_ggdir; laid over by FS_GGO (gx_ggblend over/invert = difference). Its hits (GG.n:
    fresh steps/hits in chainTick, or each beat when Always / no chain): gx_ggjump (cell size jumps, holds), gx_ggswitch off/style/area/both. Changes every gx_ggevery (1..16 hits, GG.hc) at gx_ggchance.
    Mosaic › Looks like (gx_mzlook blocks/lines, port.py 2026-12-08 block): Outlines = only the cells' edges (subdivided grid, Tracker colour
    tk_col, gx_mzlw px, gx_mzlop); each outline draws round from a random corner over gx_mzldraw beats, cells staggered over gx_mzlstag,
    then gx_mzlafter erase/hold/fade after gx_mzlhold over gx_mzlout. The grid (c.ln, c.q = its gx_mz values) outlives its cut: later cuts
    don't remake it until it has drawn + held (mzLinesLive keeps the overlay drawing it between cuts, without panels/network; Hold stays until
    a new grid). Follows the picture is off for it (layout steady). Checked on Gradient and Plasma Drift (Chrome); not Safari.
    Kit bug seen (not fixed upstream yet): in a qs-few choice row a picked option after the first keeps a grey dot; the chain
    views override it for themselves only.
      `chainQuiet: true` (with chain; Word Field): the chain starts with Glitch's switch Off and Grid Off (CH_DEF), so the page's own
    picture shows clean until the owner turns layers on.
  - Renders (render.js, f261bea): while rendering every WebGL context gets preserveDrawingBuffer (a browser could wipe a
    canvas before the frame was copied). Safari project MP4s still flashed black every other frame before that fix; not re-tested in Safari.
- `kit/tracker.js` adds the Tracker tab (before Glitch) and a Tracker on/off switch on every bar (key T), modelled on
    Spectrogram's Tracking (keys tk_). Targets come from the finished picture: each frame (every other) a small copy of
    the main canvas is read back and its bright spots / movement / dark spots are the candidates. Overlay is a full-window
    2D canvas, so renders include it. On Spectrogram only the bar switch is added, bound to its own `trk`.
    WebGPU canvases are never drawImage'd (Safari then shows stale snapshots: old frames blink in): tracker.js wraps
    GPUCanvasContext configure (adds TEXTURE_BINDING|COPY_SRC usage) and getCurrentTexture, and downsamples on the GPU,
    read back a frame later (mapAsync).
    Sizes are on-screen px (2026-12-08): at a fixed canvas size tracker.js divides its scale by `C.render.view()` (render.js: how big a page
    pixel is on screen, SIZE.s; a render gets the preview's value as ?view=), so boxes, labels, lines, reach, blur keep their size
    whatever the canvas, and the MP4 matches the preview. (Before, they counted output pixels and shrank with the fit; thin lines broke up.)
    Outside the boxes (2026-12-06): tk_blur px / tk_bdim darken, tk_bwin clear area (× box), tk_bsoft soft edge px (defaults: hard edge on the box, 1×). tracker.js only
    hands its boxes over (`C.tracker.blur()`); the glitch overlay draws it (template tkBlurPass: half/quarter-size 13-tap blur, FS_TKM
    masks up to 64 boxes) at the Tracker's place in the chain order, under its boxes. Checked on Plasma Drift and Gradient (Chrome).
    A page's own things to track (2026-12-18, owner: track lights or peaks, not only brightness): createPanel takes
    `track: [{ id, name, tip, points() }]`; each is added in front of Lock onto's options (tk_src). points() returns [{ x, y, w, id }]:
    place as shares of the picture (0..1 from the top left), strength 0..1 (Only above applies), a steady number per thing. No
    read-back of the picture then; asked every frame. Threshold offers Lights (light, copies, portals), Lasers (beams, flashes),
    Scan lines (spots where each line crosses the land) and Peaks (findPeaks over the baked heights; tkSpot projects with the camera and
    drops spots behind a ridge via landAt). Checked as stills on Threshold; Plasma Drift's tracker unchanged. Other pages offer none yet.
  - `kit/audio.js` adds a Sound tab (id `audio`, under the rail's Sound icon, NAMES.audio = 'Sound' since 2026-12-03) and a Sound switch on the bar to every panel
    except Spectrogram (which has its own). An audio file, dropped on the page or loaded there, plays and loops and is kept
    in IndexedDB (cfx-audio, one per page). Keys snd_. It adds the events snd-kick / snd-snare / snd-hat / snd-loud (Bass hit,
    Snare hit, Hi-hat, Loud moment) for Triggers and LFO kicks, and `Confluence.sound.level('bass'|'mid'|'high'|'level')`,
    which an LFO with Follows: Sound reads (bundle.js, [gallery] LFO_BANDS; c.src 'sound', c.band, c.rise, c.fall).
    Takes record the levels and hits (render notes snd, snd-hit) and renders replay them; the MP4 carries the file's sound (see render.js).
    Hits are read from three filtered copies of the audio in 10 ms slices (not once a frame), so slow pages miss none.
    Checked against made-up beats (scratch tests), not real music.
    An LFO turned to Follows: Sound switches on, and a knob in the top half of its range follows (and kicks) downward.
    Hit strength (2026-12-05): a sound hit waits for its peak (30 ms at most) and fires with a strength 0..1, how far that peak is
    under the band's loudest lately (Sound › Hits › Hit strength snd_vel: 100% = 12 dB under plays at 0.1, 0 = all full).
    panel.trigger(ev, strength) ([gallery] in bundle.js, in the design system since version 43): kicks jump that share,
    reactions get it as their 2nd argument (and api.strength). The chain's Hits scale their level by it (hitS); moshes (DM.s),
    the grid's surge (GS.kS). Pages' own reactions use it (Voids II kick/shock/burst/ripple/bolt, Plasma surge, Particle ripple);
    Spectrogram's bass kicks have their own strength (rise vs the biggest rise lately, Sound › Hit strength skvel) scaling Kick hits.
    Load file keeps its <input> in the page until a file comes (a detached one could lose the file).
    Each band's From / To / Threshold rows are hidden since 2026-12-08 (the frequency view sets them; no per-band sub-sections).
    Hear (2026-12-05): under the frequency view, All / Bass hit / Snare hit / Hi-hat plays one hit band alone (its own filters, x1.6),
    and dragging a band plays it alone while the pointer is down (S.solo, S.dragSolo, hear(); not saved).
    Triggers shown on knobs (2026-12-05, [gallery] in bundle.js/.css, in the design system since version 43): a knob with a kick gets class
    ctl-kickon (--ka/--kan: its amount, --kf: its last hit fading, kickShow). Slider: a dashed line over the bar from the set value
    as far as a hit throws it (.ctl-skick), the fill follows the live value; circle: a dashed ring at the size a hit reaches; line:
    a dashed line at the angle; number: a dashed dash. LFO stays the solid line under the bar / solid ring; both can show.
  - The floating bar (2026-12-02, [dock] in bundle.js/.css) sits top left: Gallery link and version menu (gallery.js `nav`,
    reads experiments.json), readout, Pause, Record, Canvas, then Macros and Pads switches (keys M, P unless the page uses
    them). Bar items without an icon (words) are pads: a square grid over the picture, bottom centre, with the macro knobs
    above it (`.ctl-dock`). Pads are outlines with a shadow (no box behind). `pad: true/false` on an item forces it.
    Pads and macros are separate blocks (`.ctl-float`, bundle.js makeFloat/placeFloats): hover shows a grip (drag to move,
    snaps to edges, corners and the centre line; double-click resets) and a corner (resize: the column count and scale that
    best fill the drawn box). Saved per page in store `dock.lay[part]` {x: l|c|r|share, y: t|m|b|share, cols, scale}.
    Two arrows after the readout step through the presets (as the arrow keys; hidden with fewer than two; [dock] presetArrows).
    The gallery viewer (index.html) hides its own back/version buttons when the page has the bar; the bar's Gallery and
    version menu call `parent.__galleryViewer`.
    Which parts show is saved (store `dock`).
    The panel and its rail are one block fixed to the right edge, full height (desktop). render.js tells the page the
    window is only what they leave (innerWidth = SIZE.dw, `syncDock`, re-run on open/close/widen), so nothing is drawn
    under the panel; on phones the panel is a sheet over the full-window picture as before.
    Sound tab (audio.js): a scrub bar with the file's waveform; a frequency view with the three hit bands (Bass hit,
    Snare hit, Hi-hat) drawn on it, dragged to set From / To (knobs snd_k_lo/_hi etc., a 0..1 position on a log scale of
    20 Hz..16 kHz) and Threshold (snd_k_thr). A hit = the band's level (top 24 dB, auto-levelled) rising across its
    threshold. A play the browser blocks (Safari: after a drop or a reload) waits for the next click or key.
  - `kit/gallery.js` also has `panel.sizeGuide(keys, fn)`: largest/smallest rings over the picture while a person
    changes a size control (Voids II has its own). Used by Dust (size, sizeVar) and Gradient (size, sizevar);
    not for particle sizes.
  - The **quiet look** is every panel's look since 2026-12-02 (merged from the `quiet` branch, which came from
    `control-surface`; edits marked [surface]/[quiet] in bundle.js/.css). The design system artifact has had the quiet look
    since 2026-12-02 (bundle, guide, tokens, previews); bundle.js/.css last synced from kit/src on 2026-12-09 (version 46: everything marked [quiet]/[project] up to then, resets, presets grid, Copy/Paste, react/reactions, macros mode; README and index.d.ts updated too. Before that version 43: hit strength, kicks shown on knobs; before that version 41,
    with README notes on the top-left bar, pads, docked panel). The classic look is archived in it under `archived/classic-2026-11-30/`
    and in git as the tag `classic-look` (e6fbee1).
    `quiet: false` brings back the control-surface look. `quiet: { hero, line, value, tint }`: hero keys are drawn as
    circles (line: a tilting line, value: the number), everything else a name and a short bar; `tint(gid, values)`
    colours groups (else each tab takes a pastel of QPAL in turn). Choices are dots; slashes only for tabs and sections.
    A tab with id `camera` opens from the rail's cube icon together with camera mode; `into: 'tempo'` on a row moves
    it under Tempo & LFOs. Presets show 10, then View all.
    Colours (2026-12-07): no orange highlights. --th-accent is a light grey; inside a section (and on its tab's underline) the
    highlights take its pastel (--qs-tint; qsSubs sets it on groups and tabs); LFOs keep --th-lfo (orange). Shared tabs have fixed
    pastels (bundle KIT_TINT: Sound coral, Tracker mint, Render tan, every glitch tab sky) after the page's own tint(); pages tint
    by meaning (field/particles blue, shapes lilac, events coral, lines sand, light yellow, camera periwinkle, finish pink,
    pointer mint, motion teal). Dials on the shared tabs: gallery.js KIT_LOOKS (added to every page's quiet.hero/line/value);
    a row may also carry look: 'circle' | 'line' | 'value'. Flat groups (g.flat, or a tab's only group): no accordion heading,
    always open, the line between groups as separator (the project's left panel, the project's Sound tab).
    A choice that is a scale (3+ options, numeric values going up, names like ¼ beat/Bar, Low/Mid/High, 2×, 16 px, 520k)
    is drawn as the slider row with a square per step, lit up to the chosen one (makeSteps); `steps: true/false` on the row forces it either way.
  - Kit additions 2026-12-15 (bundle.js/.css, marked [quiet] 2026-12-15, NOT yet in the design system): a group with `pin: true`
    keeps the rows before its first section line always on show, above the section words (the first section then needs a line of its
    own); a chips row with `icons: { value: '<svg paths in a 28 box>' }` is drawn as the shapes row with those pictures and its label.
    glitch.template.js: every FX tab on chain pages starts with a flat "Plays" group (buildPlay / playHtml / playEls): per effect or
    layer of that tab a switch (glitch effects: act 'fxon' = light it, and the Glitch layer with it), Always / Steps / Hits, and its
    steps. Levels and hit sources stay in Rhythm. Checked on Plasma Drift (Chrome).
  - LFO Glide and full waves 2026-12-25 (bundle.js glideWave / fitWave, [gallery]; NOT yet in the design system; the same two functions in
    studio/core/mod.js, for knob LFOs and Modulation's LFO routes: change both together): Glide shows for every shape. S&H keeps its key
    `glide`; the others use `soft` (default 0 = the plain shape), because every LFO ever saved carries a glide of 0.3 it never used. Saw and
    square: the jump takes a slope of Glide x half a cycle; triangle turns round; sine rests longer at its ends. The owner felt the sine was
    abrupt at its peaks: the wave was right, but value + depth past the end of the range was cut flat (depth 100% = flat two thirds of the
    time). Slope `bend` (-1..1, 0 straight; saws and the studio's ramps only, bendRamp): above 0 the ramp starts slow and ends fast.
    Now the whole wave is fitted into the room there is (same reach). Follows: Sound, kicks and other sources still clamp.
    So looks whose LFO ran past a range move a little differently: `npm run preset-check -- emitters` on the Mac not run since.
  - Kit additions 2026-12-16 (bundle.js, marked [quiet] 2026-12-16, NOT yet in the design system): a preset removes every LFO and kick
    except those on `keep` keys (presetLfos) and brings back the ones saved with it (Save preset stores `lfos` beside `values`; presets
    saved earlier have none); built-in presets may carry `lfos` too. A file loaded with Import sets `keep` keys as well (counts, Sound,
    Tracker, effects, canvas: importJson(data, true) → applyValues(…, all)) and replaces all LFOs, also when the file has none.
    `panel.importJson(data)` without the flag (render jobs) is unchanged. Checked on Plasma Drift, Word Field, Time Blocks, Emitters.
  - Two-way controls (2026-12-21, owner: "split the bar in half so it's clear it's bi directional"; [quiet] 2026-12-21 in bundle.js/.css,
    NOT yet in the design system): a knob whose neutral point lies strictly inside its range (auto: 0 when min < 0 < max; or the row's
    `neutral: <value>`; not endless 360° angles) gets class ctl-bi. Bar: the rail is split by a gap and a thin upright line at the neutral
    point, the fill runs from there (also the live fill while an LFO or trigger moves it). Hero circle: grows with the distance from neutral
    (--pa, live --la, biMark) and fills only the half on its side (ctl-bneg / ctl-lneg) over an upright line; hero line lies flat at neutral
    (--zv). `neutral: false` on a row opts out (for a range like -50..150 % where 0 is not a middle, e.g. the studio's Across / Down).
    Audit: about 25 pages' worth of such controls (every min < 0 < max row, shared and own) pick it up; Gradient's Exposure / Saturation
    already pass neutral: 1. Checked on Plasma Drift (bars, circles, an LFO on each) in the sandbox; not Safari.
  - Segmented pickers (seg: true, and choices in pop-ups) always sit under their label across the whole width, options sharing it
    evenly, all at 11.5 px (2026-12-08c).
  - Kit additions 2026-12-08 (bundle.js/.css, marked [quiet]/[project] (synced, version 46):
    a dial alone in its section (between two section lines) is drawn as a slider (shape(), counted by data-hsec);
    chips rows take `seg: true` (the segmented picker, qs-seg), `list: true` (drawn as the preset list, for projects) and
    `shapes: true` (picture shapes '16:9'… 'window' 'free' as icons: the Render tab's Aspect and the project's video);
    pop-ups (qpop: the bar's Canvas…) get the quiet look, their choices as segmented pickers; the fold button (all open /
    closed / one) moved from the rail to the panel's top right (qs-top); the rail has a line on both long sides; preset lists
    are 28 px a line; a colours row with `palette: { loop, presets }` (Gradient) shows preset gradient bars (the page's, the kit's
    PAL_KIT, yours in localStorage 'cfx-palettes': Save palette, Shuffle), the gradient as a strip and the swatches in one row.
    render.js: C.render.canvas() = the main canvas (sizeGuide draws over its real on-screen rect and is clipped to it).
  - Bar items (design system, 2026-11-30): `on: () => bool` makes an on/off switch; `group: 'Group'`,
    `'Group › Section'` or `'Tab › Group'` is what a right-click opens by the bar (else a group or section named like,
    or near, the label); `pop: 'Group'` + an icon opens that group on click (the Render tab's Canvas uses it);
    `icon: 'record'` is the red dot. The readout ignores status('Paused').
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
- `project/` is the **project player** (branch `projects`, from 2026-12-07; the owner's plan: projects with a timeline instead of
  only a gallery). A project = tempo + scenes in a row; a scene = one experiment (slug), bars, transition in (cut /
  glitch cut / morph (2026-12-07: Fade dropped, old 'fade' = cut; morph only after the same experiment; trb beats), strobe (alt =
  another scene id, rate beats: the block flips between them after its way in) and its full state ({values: panel.snapshot(), lfos},
  all keys incl. gx_/tk_). One running copy (iframe, `?project`) per experiment (INST by slug; gallery.js: storageKey + '#project',
  no Gallery/version links): kept alive while showing, within WARM 6 s ahead, or in a strobe; a hidden copy takes its next
  scene's settings early (warm); a cut only brings it to the front; two scenes of one experiment share its copy (cut = settings
  swap, nothing restarts). Unused copies closed after 4 s. Glitch cut = the project's look P.gl (a glitch recipe copied in, or
  none = held pad burst via Confluence.glitch.hold) on the incoming copy for trb beats, then its own gx_ keys back. Morph =
  knob rows (.ctl-krow) interpolated via panel.set. While stopped, changes in the page's panel are kept into the shown scene.
  Projects in localStorage 'cfx-projects', Export/Import as `confluence-project` JSON. `window.__project` for tests.
  Owner's answers (2026-12-07): one experiment per scene (no layering at once), only cuts / glitch cuts / morph, strobe = simple rate,
  glitch cuts = one project-level look, free length (a song can be added, doesn't lead),
  recording replaces per control (automation lanes; LFOs keep running on top), MP4 render of a project needed early.
  Picture vs panel: FRONT = the copy whose picture shows, UI = the copy whose iframe (panel, bar, pointer) is in front = always the
  block's own scene (uiFollow), so a strobe or glitch cut never swaps the panel. When FRONT != UI, Comp (WebGL2, host) draws FRONT's
  layers (C.render.layers()) into a canvas injected into UI's document at z-index 8 (under the kit UI); each copy calls
  parent.__cfxFrame(win) after its frame (render.js live rAF wrapper, PROJECT mode).
  MP4 render (Render menu, P.render): copies load with ?render=drive (render.js DRIVE: virtual clock, C.render.drive {started, idle,
  step}); the host steps every needed copy frame by frame, waits until all are ready and started, composes, encodes (mp4-muxer).
  Recording (Rec, 2026-12-07): C.render.rec {start, stop, on, events, quiet(k, v), play(e)} in render.js; take events kept per scene in
  sc.lanes [beat in block, type, ...] ('v' value, 'l' LFOs, 'a' action/pad, 'p' pointer, 'k' key; the page's own gl:* cuts and cfx-snd
  are dropped). Recording again replaces, within the recorded stretch, only the channels touched (v:key, a:id, l, p, k). Lanes play
  in advance() (live and render); entering mid-block chases v/l. Host writes go through qset/qlfo so they are never recorded.
  Project effects (P.fx, top bar Effects): a glitch recipe {name, v} laid over every scene (valsOf) unless sc.ownFx; changes to those
  keys in a scene go to P.fx (keep()); an Own scene gets the experiment's defaults (x.def, taken by reset when a copy loads) for them.
  Gallery (index.html) lists projects (localStorage) above the experiments, '+ New project' = project/?new.
  Left panel (2026-12-07): the project page sets window.CFX_HOST and loads the kit itself; leftPanel() makes a kit panel with
  side: 'left' (bundle [project]: .cfx-left mirrors panel and rail; railNames/railIcons) with tabs Project (name, New/Duplicate/
  Export/Import/Delete, project list, Glitch cuts look, Effects) and Render, plus audio.js's Sound tab = the project's one song
  (CFX_HOST: IndexedDB key 'project:'+id, no loop; C.sound.follow(t, on) keeps it on the timeline from its start; its snd-* hits are
  forwarded to every copy's panel.trigger; copies with ?project read C.sound levels from the host). render.js, glitch, tracker skip
  the host. The experiment-only Scenes/Setlist groups, Settings and Keyboard are hidden there. Stage and timeline start at --lp.
  The song's waveform lies under the scene blocks (#wave, body.song). The timeline bar keeps only start, play, position,
  running, + Scene, fold (body.mini).
  Floating bar in a copy (render.js PROJECT): Pause = the project's play (also pauses every simulation via C.render.sim), Record = arm
  recording into the scenes, Mute (cfx-mute: song and copies). Since layout pass 2 (2026-12-07) the bar is unseen (opacity 0, at the
  foot of the copy's picture so its pop-ups open just above the header) and mirrored in the timeline's header (#cbar, mirrorBar every
  200 ms: copies of its buttons, clicks and right-clicks forwarded via press(), which slides the unseen bar under the clicked copy).
  The header's own: start, play, Record, Mute, position, tempo (drag / type, setTempo), then #cbar, running, Automation, + Scene, fold.
  Layout: #stage full height; each copy is told the timeline's height (C.render.bottom(px): innerHeight = window - it, --cfx-bh for
  its dock and pop-ups), so its panel runs to the bottom and its picture stops above the timeline; #tl runs from x 0 to --rp
  (C.render.dockW() of the copy in front); the left panel stops at --tl.
  Per project, not per experiment (P.ui {open, wide, dock}, syncUI every 200 ms): the copy's panel open/closed, rail wide/narrow
  (panel.wide(), [project] in bundle.js) and Macros/Pads shown and placed (panel.dockState()); a change in the copy in front becomes
  P.ui and goes to every copy. One search: the left panel's is hidden; / and Cmd-K on the host open the copy's.
  History (project level, left panel › History, the kit's list filled by drawHist): HIST of project snapshots (P minus edited/ui/render),
  a step 700 ms after the last save(), labelled by histLabel (scene added/moved/renamed, length, way in, automation, a value with its
  name and text, tempo, effects); a scene's first capture folds into the step before. Cmd/Ctrl-Z / Shift-Z on the host or in any
  copy (render.js forwards to parent.__project.undo/redo; the copies' own History is hidden). Undo restores P and reapplies.
  Glitch cut look per scene (2026-12-07): sc.gl {name, v} (a recipe) or null = every effect, picked in the scene bar beside
  Glitch cut; older projects fall back to P.gl. The left panel has no title and no accordions.
  The left panel is built only from kit rows (text lp_name, buttons, chips lp_list / lp_fx / lp_res / lp_aspect / lp_fps / lp_quality,
  notes updated in place); drawLeft writes P into them (panel.set silent, panel.options(k, list) = [project] setOptions in bundle.js,
  remakes a chips row when its options change), lpChange writes them back. Don't hand-build panel content: extend the kit.
  The timeline's bars take the kit's tokens (--th-*) and quiet look (28 px chips, dots for choices) via project/index.html CSS.
  Strobe is a way in (trb beats, rate down to 1/32 beat, flips with the previous scene). Lengths snap to a beat (Shift: ¼ beat).
  Rainbow and Colour flip layers are 'lrb' / 'lflip' in gx_chain (always listed in Layers; old fx:rainbow/fx:flip migrate).
  bundle.js/.css [project] edits (preset arrows in Built in, tempo on the bar, no More/header chips, left side, wide(), dockState()) are in the design system (version 46).
  Automation (2026-12-07, timeline bar › Automation, body.auto, localStorage 'cfx-tl-auto'): the picked scene's lanes as rows under
  the blocks (names in #alab, canvases in #ain under the block's span, scrolled with #track). A row per recorded value (v:key; its
  name/range from panel.spec(k), [project] in bundle.js, with panel.valText) drawn as a stepped line: numbers, choices (one level
  per option) or colours; pads (gx:down..up), pointer (down..up) and keys (keydown..keyup) as one bar per gesture. Drag points
  (Shift: ¼ beat), double-click adds, Alt-click deletes, box-select, Cmd/Ctrl-drag draws (1/16 beat points, the old value restored
  after), Delete, arrows nudge, Cmd/Ctrl-Z (the project's history), × clears a row. Song hits (snd*) are no longer recorded.
  2026-12-08: the Render tab = kit rows only (lp_aspect shapes incl. 4:3 and Free, lp_res seg incl. 720p and Custom, lp_w/lp_h when
  Custom or Free, lp_fps 24/30/60 and lp_quality Small file/Good/High as seg); vidOf()/vidSize(). The project list is a list: true row.
  The picture's shape is one project setting (P.render): the Render tab and each copy's Canvas (cfx_aspect/res/w/h) are kept the
  same (shapeTo pushes P.render into copies, shapeFrom takes the UI copy's change back); scene values never carry cfx_ keys.
  One Render: in a copy (?project with a host) render.js passes the Render tab with hidden: true ([project] in bundle.js: HIDE_TAB,
  no rail section, not searched; its cfx_ keys still work for shapeTo) and drops the bar's Canvas item; the left panel has no fold button.
  2026-12-08d: Macros are the project's (left panel › Macro tab 'macro', its own rail section): P.macros [{slot, name, maps: {slug: [{k, from, to}]}}],
  P.macv {slot: 0..1}. Copies hide their own Scenes & macros tab (opt.scenesHidden, [project]) but keep the kit's right-click "add to macro"
  menu and the floating Macros strip; host pushes each copy its slug's maps (panel.setMacros, no event) and listens to 'macros' (macFrom) and
  __macN changes (macTurn: every copy and the left knob follow). Scene values never carry __mac keys. Ranges are the kit's automatic ones
  (no range editor in the left panel yet). Left panel: name is a text row with title: true (headline, pencil on hover); the project list
  carries row actions (Duplicate, Delete icons on hover); Effects is seg; no fold button. A new project's first scene = the song's
  length (whole beats) or 16 bars; a new song in a one-scene project stretches that scene (P.songFit = song name:duration). The timeline
  shows exactly the project when it has one scene. Sound tab: once a file is loaded, Load file / Remove are gone, a bin shows on hover by its name.
  Window = the space the picture has here. Pop-ups are placed against the real window (clientWidth/Height), not innerWidth/Height.
  + Scene opens a gallery of thumbnails (.menu.gal). The timeline's height and left edge animate (@property --tl/--lp); --rp is
  measured each frame from where the copy's panel and rail really are (placeRight), so it follows the panel as it slides. The left
  panel's rail is pinned at left: 100% (widening grows it to the right). The song is the clock while it plays (audio.js follow
  returns the time, songFollow takes it), its scrub bar moves the playhead when stopped (C.sound.onseek).
  2026-12-09: macro ranges: copies get opt.scenesHidden 'macros' (render.js; the kit's Scenes tab named Macros, only its Macros group),
  so each experiment's ranges are edited with the kit's own editor; the left panel's macro list has a Ranges action (macRanges: UI copy's
  panel.editMacro(slot)); the kit emits 'macros' on range edits and renames (macFrom keeps names). Events (left panel › Events, P.events
  [{w, d}] x6): when snd-kick/snare/hat/loud, beat, bar, scene → panel.react(d) on FRONT ([project] api.react / api.reactions in
  bundle.js); reactions offered = every copy's seen so far (REACT_SEEN). Song in the MP4 render: audio.js analyse(fps, dur) hears the
  song offline (OfflineAudioContext + the live graph's copy, suspended each frame, listen() with the state swapped in), the render
  replays each frame's levels and hits (C.sound.replay → copies' triggers, Events), and the song is encoded (AAC, else Opus) from 0.
  Checked with a made-up beat file in Chrome. Still to do: Safari checks.
- Kit additions 2026-12-08d (synced, version 46): the segmented picker's chosen option takes the section pastel
  (--qs-tint) with a dark label; the rail's names fade and slide on Wide/Narrow (one layout, no cut-off); chips seg: true works with one
  option; list rows take `actions` (icons on hover); text rows `title: true`; tabs `hidden: true` (HIDE_TAB); panel.label(k, text),
  panel.refresh(), panel.setMacros(list), opt.onMacro, opt.scenesHidden. Copy / Paste icons at the panel's top right while in FX or Post:
  every key of that section's tabs + their LFOs via localStorage 'cfx-clip-fx' / 'cfx-clip-post' (what the other page has is set).
  Presets as a grid: a button by Built in ('cfx-preset-view', class cs-pgrid); pictures = opt.presetThumb(name) (render.js:
  presets/<C.render.presetFile(name)>.jpg next to the page) or u.thumb (taken on Save by opt.snapPreset = C.render.grab(360): drawn
  right after a frame from C.render.layers()). `npm run preset-thumbs` (scripts/preset-thumbs.js, real GPU, visible window) makes the
  built-in ones: each preset applied in turn, waits 3.5 s (2 s more before the first), 480 px JPEGs; --all, --delay, slugs.
  Since 2026-12-28 it makes only the missing pictures, `--background` runs it without a window on the Mac's GPU, `--only "A,B"` redoes some; pages with
  needs of their own (longer waits, the shared effects on, Splat Tide's scene for each preset) are in its PAGES list and the `scene` lines. New preset = run it again.
- Reset to defaults (2026-12-09, [quiet] in bundle.js/.css (synced, version 46): a group's header has a reset icon
  (.ctl-greset, on hover, only while something in it differs from its default), every tab ends with "Reset this tab" (.ctl-tabfoot,
  footOf/footDirty, not on the project's left panel), and in FX / Post the panel's top right has a reset by Copy / Paste (.qs-reset,
  keysOf(sec): includes the Layers stack gx_chain/gx_pat). resetKeys(ks, label): values to defaults, their LFOs/kicks removed, one undo
  step. Keys found in the DOM: [data-k] rows and [data-rk] colour rows (keysIn). Copy/Paste now carry colours too.
- `experiments/word-field/` (2026-12-08, from the owner's screen recording of a type piece): a 2D canvas of words only (an original
  word list, or the owner's own in Words › Your words), rebuilt as a new 'page' each cut. Looks, each its own tab (LOOKS [id, name,
  tip, key prefix, size × Words]): Scatter sc_, Highlight hi_, Big lines bg_, Spaced capitals cp_, Block fill fl_ (Redact and Broken
  letters dropped 2026-12-08; broken letters is now Words › Broken letters brk_ for every look, decided by hr() hashes of the word's number).
  Every look tab: How often (<pre>_w weight), Words appear (<pre>_ap, 'page' = Timing's), Type size As Words / Its own. Looks tab: the
  switches lk_<id>, All on/off, Show only (solo); all off = an empty page. A page is built from a seed (srand/R), so a changed setting
  rebuilds the same page (changed(), redo); travel/network/caps-live keys (LIVE) act without a rebuild.
  Travel (Scatter columns up/down, Big lines rows sideways): page.lanes {axis, span, pad, off}, each item rides lane it.lane and loops round
  it (posOf); laneSpeed from <pre>_speed/_dir/_var, per-lane variation by hr(). Scatter Network sc_net… (0 = nothing drawn): joined words
  (hash of it.seed) link to their K nearest within reach, across columns by default; straight/curved, solid/dotted, end dots/squares.
  Highlight: word spacing hi_wsp, block height hi_bh × type size (fpx), churn swaps only words that fit (it.slot), so no overlaps.
  Spaced capitals Keeps changing (capsStep every cp_step beats): cp_live letters change (flicker once/twice, it.fl), cp_mjump boxes, fills
  and bands (page.bands per row) cut elsewhere. Colour: base pal/dark/light, invmode chance/alt (every other cut, page.n), swapc flip/own (c5, c6).
  Network (drawNet, NET {scatter sc, big bg, caps cp}, rows netRows(pre, default, across)): Big lines joins other lines, Spaced capitals
  other rows (cell middles, under the letters); bg_/cp_net default 0. Churn keeps each look's shares (MARKS: Highlighted / Empty / Faded),
  so 0 Highlighted never gets a block. Words › Outlined (outl share by hr(…,13), ol_w px): strokeText instead of fillText, every look.
  Highlight blocks: side pad ≤ 45% of the word gap, height ≤ the line (never overlap).
  Fonts are system fonts. chain + grid + chainQuiet.
  Reacts to sound (2026-12-09, Words tab group, keys rs_, all LIVE: no rebuild): each part listens to a band (kick/snare/hat/loud =
  snd-* hits and C.sound.level bass/mid/high/level). Highlights rs_hl (hits: a share lights per hit, it.lt, fades rs_hlfade; or with the
  level by rank hr(…,17)); which: marked (it.fill, caps fills, bands page.blt) or any word (mark colour by hr(…,21)); unlit blocks hidden.
  Spacing rs_lead / rs_wide spread positions from the page middle × the band's envelope (SND.env, settles rs_spset; network follows).
  Size pulse rs_size × SND.pz on rs_szshare of the words (new set per hit). Switches: rs_ol outline flips per hit, rs_inv flash/toggle
  swaps bg/ink. Hits reach the engine through eng.hit(ev, sg): Word Field wraps panel.trigger, the Type layer too (glitch template).
  Checked with a made-up beat file in Chrome (Word Field and the Type layer on Plasma Drift); not in an MP4 render, not Safari.
  Since 2026-12-09 the engine is the kit's: kit/words.js (Confluence.words: tabs(H), engine({canvas, get, set, beats, inset, onLook, clear}),
  prefixRows, LOOKS, PALS, only), built into confluence.js before glitch.js. Word Field's page only holds its presets, bar and loop.
  v1/v2 keep their own inline engine. Edit the looks in kit/words.js.
- `experiments/aperture/` (2026-12-09, migrated from the owner's artifact "Aperture — floating-panel light box",
  https://claude.ai/artifact/2YCEGRxVbYj1sTVrCHraHk): a WebGL2 room of light. v1 = the artifact as it was (early kit inline, own
  audio loader, Export/Paste JSON toolbar). The working copy uses the shared kit: bar = Pause, Randomize (R), Grid in (B); its
  Render tab is now Quality (id `quality`, the kit owns `render`); Pulse › Sound reads `Confluence.sound` (bass, level) instead of
  its own track loader; Export/Paste JSON and Reset dropped (the kit's Presets › Settings and reset buttons). It keeps its own
  Grid FX tab (gron, gr… keys; no `grid`/`chain` passed to the kit). Heavy shader: software rendering manages ~12 fps, so test at
  a small window. Checked in the sandbox (Chrome, desktop and phone size), not on a real GPU, not Safari, not with real music.
  No v2 saved yet (offered).
- Six more migrated on 2026-12-09 (v1 = each file as it arrived; working copies on the shared kit; no v2 saved yet, offered):
  - `threshold` (artifact 1JhSorBesSFziv2E6X7NXM) and `ember-blocks`: carried the early kit inline, so `npm run use-kit` + a bar.
    Threshold: Pause / Light glitch (X) / New terrain (N). Ember Blocks: Pause / New seed (N) / Randomize (R).
  - `fluid-noise`, `slitfield`, `corridor`, `eternal-recurrence` (artifact E25d8bypcUj1UKstb3FSM9) had their own panels: the engine is kept,
    the panel is rebuilt as kit tabs from each page's own parameter table. Dropped everywhere, since the kit has them: own LFOs/tempo,
    scenes/morph/loop, WebM recorders, export/import, keyboard handlers, user presets. Their built-in presets became kit presets.
    Slitfield: "Follows tempo" reads the kit's tempo. Corridor: values live in its `P`, copied from the panel each frame (syncFromPanel,
    setP writes back; picks are stored as 'o'+index); its file loader is gone, it listens to the kit's Sound tab (generated track and
    microphone kept as buttons in Listen). Eternal Recurrence: the owner asked to leave out the type/headline features, so the Type tab
    (the headline over the picture, P.hlOn pinned false) and the autopilot are gone; letter-shaped circles and the Text & image field stay.
  - All seven (these six and Aperture) pass `chain: true, grid: true, chainQuiet: true` since 2026-12-10: the owner wants the FX panel
    (Layers, Rhythm sequencer, Grid, glitch tabs) the same on every experiment. New experiments should always pass chain + grid.
    Aperture's own Grid FX tab, its "Grid in" bar button, B key and gridin reaction are gone since 2026-12-20 (the project rule: one shared
    FX panel, no page keeps its own copy of an effect); its grid code stays in the file, pinned off (gridShowing = false). B is the shared Grid.
    Looks of a page's own that the shared panel has no twin of stay (Eternal Recurrence's Tiles and Feedback, Corridor/Tunnel/Voids II Feedback).
  - Threshold and Corridor load three.js r128 from cdnjs.cloudflare.com (blocked in the sandbox: tests route it to a local copy).
  - Checked in the sandbox (Chrome, software rendering, desktop and phone size, v1 beside the working copy); not on a real GPU,
    not Safari, not with real music.
- `experiments/threshold/` (three.js r128 from cdnjs; working copy on branch `threshold-orbit`, 2026-12-15): Camera › Still | Orbit
  (camera.mode; orbitSpeed deg/s, orbitDist, angle) circles LOOK_BASE (8, -150), angle 0 = the still view. The terrain mesh is a fan
  in front of the camera, turned by uGridO/uGridF (gridXZ in TERRAIN_COMMON); the sky plane follows; the camera is kept above heightAt.
  Haze (air.vol, volHeight, shafts, forward, patchy, volDrift, volQuality): HAZE_GLSL hazeAlong, marched in the terrain and sky shaders
  (equi-angular samples round the light, height falloff, drifting noise, ridge shadows via baseHN, Henyey-Greenstein). Checked in
  headless Chrome on the Mac's GPU (Metal), not Safari, not a phone.
  Orbit terrain (2026-12-15): in Orbit the land is re-baked in rings round ORB (cx, cz, R = orbitDist): inner relief (the still terrain,
  faded out by R-45), a clear valley the camera circles in at one height (detailH calmed there via uCarve), far peaks at R+170 all round.
  T / the height texture are re-made per mode (layoutTerrain, allocHeights, pushTerrain); the mesh fan is scaled by uGridS to reach across.
  Speed: measure with readPixels per frame and glitches off (rAF counts alone lie in headless). Costs at 1440x810: shadows and haze, ~6 ms
  each; polygons barely matter. Shadow marches stop once fully shadowed and are skipped where no light reaches; detailH stops at sub-pixel octaves.
  Scanner (2026-12-15): scan.haze / hazeWidth / ground, as the lasers' (SCAN_GLSL scanAlong in terrain and sky: each sheet's glow added up
  analytically along the ray in five stretches; lampS lights the slopes facing a sheet). In Orbit the X/Z sweep spans the ring.
  Lasers re-measure the ground on terrainVer (bumped by every bakeHeights), not on the seed: the seed changes before the terrain is rebuilt.
  Later the same day: the light can spin and turn (light.spin/spinSpeed, turn/turnSpeed; uRectM = its frame, used by the terrain, haze and
  sky halo); lasers light the land as line lights with 3-sample ridge blocking (laser.cast, reach; haze default 0.6); camera.tilt in Orbit;
  depth of field (image.dof, focusOn light/dist, focus, bokeh): dofMat, a 64-tap spiral gather on rtScene's DepthTexture into rtDof (WebGL2
  only; the rect now writes depth). The picture is fitted to innerWidth/Height every frame (fitView): the panel changes them without a
  resize event, which squeezed the picture on load. Orbit's sky backdrop is scaled out by uGridS (it used to cut far peaks beyond 630).
  2026-12-17 (branch `claude/project-thread-xxfn6z`): what the owner calls Threshold's "lasers" here is the Scan tab's lines. Each line is
  now its own (uniform uScanL[16]: place, brightness, way; SCAN_TRAIL scanTrailAt shared by terrain and dots): scan.edge = the stretch
  over which a line fades in after Start and out before End, line by line; scan.motion loop ("In groups": the next pack starts when the
  last line has left) / flow ("Constant": lines one Gap apart for good, 16 at most) / bounce (each line turns where the lead did).
  Light: Placement and Rotation are one group; light.tilt/tiltSpeed (order YXZ: turn, tilt, spin); light.depth makes it a solid (slab
  mesh: the box is drawn and the extruded shape found by stepping along the view ray, gl_FragDepth; uRectD half depth, uRectK 0..1 =
  how far the land's light, haze and sky halo treat it as a solid). Camera › Travel (camera.travelSpeed): camera and light stay, an
  endless valley (travelH/travelRow) streams toward the camera; the height texture is a belt (row r in slot r mod rows, bakeRow makes
  only rows that enter; uScroll), the shader's detail and surface noise slide with it by offsets kept inside the hash's 10000-cell
  period (uDetOff per octave, uTrv). Dots/wires overlay stays put while the land moves under it. Checked in the sandbox (software GL,
  stills only: no seams after a full wrap); the motion itself, a real GPU, Safari and a phone not checked.
  Same day, the owner's "do all your suggestions": scan.axis 'r' = rings out from the light (scanCoord/scanFacing in SCAN_DECL, uScanO;
  no glow in the haze for rings; Y top down already gives contour lines). scan.motion 'hits' (scan.hitOn kick/snare/hat from
  Confluence.sound.hits(), beat/bar from panel.beats(), or only the Send a line button; reaction 'scanline'; fireScan, scanShots).
  Row of lights: light.copies up to 8 (copyGap/copyShift/copyRise), uCopies[8] xyz + brightness; one rect and one slab mesh per light
  (rects/slabs, each material its own uW); the first lights the land in full, the others by a simple term with a 4-sample ridge check
  and no haze shafts; sky halo haloOf() summed over all. light.hollow + light.edge: Edges only (box = sdFrame, other shapes = the two
  face outlines as wires). Travel: light.rides 'pass' + light.every (lights planted in the land come by; fade in far off, out behind
  the camera; they keep to the valley floor), camera.bends (path width, rebuilds), camera.ride (camera slides with the floor and looks
  into the bend), camera.steer, camera.surge off/bass/level/beat × camera.surgeAmt on the travel speed. Stills checked in the sandbox only.
  2026-12-18: a round of beat cuts (cut.*, JUMP) and a shared Light trails layer ('ltrail', gx_tr…), made after a reference reel, was
  built, published to the preview and removed again at the owner's wish (commit 317c250, reverted): don't bring it back unasked.
  Lasers no longer ride with the camera in Travel. Scan lines that run into the distance (axis z) are carried by the land (carry =
  dir × the land's step, added to scanDist and to hit lines). The laser beams in Travel are single flashes (owner: "they blink one time
  to emit light and then disappear", no wave to wait for): updateFlashes keeps a pool `flashes` {x, zw (place in the land), age, life,
  base, w, wd}; each lights up at once and fades (env), planted in the land; laser.flashOn auto (flashRate a second) / bar / beat /
  kick / snare / hat (flashBurst each time), flashLen, flashRange (depth of the stretch round laser.depth; spread = width), Flash now
  button, reaction 'laserflash'. Count, Layout, Uneven spacing, Motion and Speed hide in Travel; Still and Orbit use updateBeams as
  before. Checked as stills in the sandbox (flashes at different spots, rows hide and show); the feel and real sound hits not.
  Portals (same day, owner: the lights in Travel should behave like the lasers, "almost like portals"; he disliked the passing row):
  light.rides 'portal' replaces 'pass' (an old 'pass' runs as portals; light.every is unused). updatePortals keeps `portals[8]`, one per
  light slot (lowest free; slot 0 lights the land in full): {x, y, zw, age, open, hold, close, size}; hitCounter() (shared with the
  flashes) for light.portalOn auto (portalRate) / bar / beat / kick / snare / hat (portalBurst); portalMax at once; portalWay wide /
  tall / grow / fade (PSC[i] = each portal's drawn size, the mesh is scaled; brightness in uCopies.w); portalOpen / Hold / Close s,
  portalVar (timing), portalSizeVar, portalSpread, portalRange, portalRise; button and reaction 'portal'. They spawn no nearer than
  z -40 and dim out from z -60 to 20 so none fills the view. The row controls (copies…) hide while portals are on (function `when`
  on P, not TRV.on, which is set later). Checked as stills (flat, ring, solid); the motion and real sound hits not. Note `?clean` switches the whole
  glitch kit off: test shared layers without it.
  Later 2026-12-18 (owner's list): in Travel the dots/wires overlay is an even grid that belongs to the land (buildOverlayGeo's Travel
  branch, OV {sz, far, trv}; uOv slides it by TRV.dist mod one row; rebuilt by regenTerrain when the mode or reach changes). A round
  portal (circle, ring, X) always opens and closes evenly from its middle. camera.roll / rollSpeed (all modes, camera.rotateZ after
  lookAt). camera.reach (Travel, default 1100, was 560): layoutTerrain makes the belt deeper and wider, the mesh fan is scaled by
  travelReach() through uGridS; fog unchanged, so the far end is lost in the air. Switching to Travel bakes about twice the land it
  did. Stills only in the sandbox.
  2026-12-18 evening (owner: simplify the glitches, rethink the panel): the light's glitches are only flicker, blackout, shape jump,
  stutter now (Brownout, Scanline and Signal tear removed: uTear is pinned 0; old tear/wScan/wBrown keys stay unused in DEFAULTS).
  Strobe as on Emitters (strobe.mode off/tempo/free, every, rate, rand, duty, depth, alt + hue2; strobeNow() scales the light's
  brightness; off with reduced motion), plus waves: strobe.when 'wave' = a run of flashes (waveLen s, waveFade) set off by
  strobe.waveOn bar/beat/kick/snare/hat (hitCounter), button and reaction 'strobewave'. New size: motion.changeOn off/time/bar/beat/
  kick/snare/hat (+ changeEvery; an old motion.auto = 'time'), button and reaction 'sizechange'.
  Tabs now: Light / Pulse (id anim: Strobe, Size changes, Glitches, Colour changes) / Scan / Lasers / Terrain / Camera (id view: Camera,
  Depth of field) / Air (Atmosphere, Haze) / Finish (Tone, Bloom and streaks, Split and grain, Performance). No key changed.
  A tab named "Glitch" would land in the rail's FX section with the shared tabs, hence "Pulse". Checked as stills in the sandbox.
- Type layer (2026-12-09, glitch.template.js): 'ltype' in LAYERS (LAYK type, LAY.type), first in the order (under everything) until
  moved; tab 'cfx-gl-type' "Type": its own group (gx_tyon, gx_tybg none/page, gx_tyblend over/invert, gx_tyop, gx_tyevery hits per new look)
  then Word Field's tabs as one group each, keys gx_ty_<Word Field key> (TY.def = defaults; every '0'). TY.eng draws into TY.cv (clear
  background), composited by FS_GGO (now with uO opacity). Hits TY.n like Grid lines; no chain: drawn first, new look each 4 beats.
- `studio/` is the **studio** (branch `studio`, from 2026-12-20): the new core, meant to grow into a motion-graphics-for-audio tool
  and replace the gallery/project player over time. Plan (owner's answers 2026-12-20): both music videos and live use; layers are
  elements of a composition (type, shapes, lights, an experiment as background); MIDI from Ableton (notes: pitch, velocity, length;
  CC; its clock) live over the IAC bus (Chrome) and from .mid files for renders; experiments moved in one by one, Threshold first.
  Phases: 1 engine + layers (done 2026-12-20), 2 modulation + MIDI + sound (built 2026-12-21), 3 timeline (with the layers list in it) + render (built 2026-12-21), 4 more effects/experiments (built 2026-12-21), 5 live mode.
  One page, one WebGL2 context, one clock (core/clock.js), no iframes. core/engine.js: each layer draws into its own target
  (premultiplied, half-float), runs its effects (ping-pong), is composited with _x _y (% of the frame), _scale, _rot, _op, _blend
  (separable blend modes in FS_COMP), then master effects, then shown fitted between the panels. Colours are screen colour (not linear).
  Sizes are px at 1080 high (f.unit = short side / 1080). Layer kinds (layers/*.js): { kind, name, ownsTransform?, blend?, load?(),
  create(host) → { tabs (kit tabs), presets?, keep?, actions?, render(target, f), change?(k, v), resize?, preset?, dispose? } };
  ownsTransform layers draw already moved (f.inv: target px → local px at 1080; f.xf) so type and shapes stay crisp. Effects
  (effects/*.js): { kind, name, rows, create(host) → { render(src, dst, f, values), dispose } }. Composition JSON (core/comp.js) saved
  in localStorage 'studio-comps' / 'studio-comp:<id>', export as 'confluence-studio'. UI: the bare kit (kit/src/bundle.js, not
  confluence.js: none of render/glitch/tracker/audio.js), a left panel (side 'left', keys: false) with the layers list and File, and an
  inspector rebuilt (panel.destroy()) for each selection: Layer tab (name, place, blend, effects list), the kind's tabs, one tab per
  effect (keys '<fx id>.<key>'). Drag on the picture moves the selected layer. `window.__studio` for tests.
  layers/threshold.js was generated once from experiments/threshold/index.html (scratch script; changes marked [studio]): three.js
  r128 gets the studio's context (WebGLRenderer({canvas, context})), resetState() before and after, renders its last pass into rtOut,
  copied into the layer's target; its panel spec became the inspector's tabs and presets; its reactions are `actions`. Edit Threshold's
  studio version there from now on. Glow and Displace are ports of gwPass/sdPass that keep alpha.
  Kit additions for it ([studio] in bundle.js, not yet in the design system): api.destroy() (window/document listeners on one
  AbortController, KA(); timers KI; page elements KE), opt.keys: false (no keyboard handling), opt.foot: false (no Settings / Keyboard
  block unless there is a Presets tab).
  Tested headless on the Mac's GPU (--use-angle=metal works for WebGL2 + three.js); not Safari.
  Phase 2 (2026-12-21, branch claude/project-thread-i3l5bx, from `studio`): modulation, reactions, MIDI, .mid files, sound.
  Live values: the engine draws from engine.liveOf(layer or fx) (one object per id for its whole life; host.values IS that object,
  host.saved = layer.values), refilled each frame by core/mod.js apply(): saved values, then reactions' sets, then routes. Nothing
  modulated is ever saved. engine.poke(id, k, v) writes a change straight into the live object. A layer with a showing reaction is
  drawn only while its envelope is open (_op × envelope; __hide skips it).
  comp.routes [{ id 'rN', on, to (layer/fx id), k, src lfo|sound|cc|react, shape/sync/rate/hz/phase, band, ch/cc, react, amt (share
  of the control's range), centre up|mid, smooth }]; comp.reacts [{ id 'eN', on, layer, when note|hit|beat|bar|cc, from any|live|file,
  ch, lo, hi, band, every, cc, chance, show hold|flash|toggle|none, len (beats), att, rel, vamt, sets [{to, k, by pitch|vel|rand|fixed,
  lo, hi}] x3, glide, back, act (one of the layer's actions) }]; comp.io { midiIn, follow own|midi, latency, mid (parsed .mid: notes
  [start, length, ch, note, vel] in beats, len, tempo, name), midOn, midLoop, snd off|file|input, sndName, vol, device, sens }.
  Bus events: note {on, ch, note, vel, src live|file}, cc {ch, cc, value}, hit {band kick|snare|hat|loud, strength}, beat {n}, bar {n}.
  core/midi.js: Web MIDI (Chrome/Edge), clock 0xF8 → tempo by a line fitted to the last 48 pulses; Start/Stop/Continue/Song position;
  clock.sync = midi.sync when Tempo from = Ableton (clock.tick then takes beats and tempo from it, never stepping back).
  Pulses alone count as playing (6 in a row, unless a Stop came since: the studio opened while Live was already playing); 0.5 s
  without a pulse = stopped; the first pulses switch Tempo from to Ableton (midi.onclock). The Claude app's browser blocks Web MIDI
  (permission 'denied'): use Chrome. midi.receive(msg)
  feeds a message by hand (tests). Learn: midi.learn = fn(ev) once. Notes named as Ableton does (60 = C3).
  core/midifile.js parseMidi (SMF 0/1, PPQ only) + createFilePlayer (notes in beats, so they follow the tempo; loops; a jump restarts).
  core/dsp.js: the listener (bass two 120 Hz low-passes, middle a 1 kHz band-pass, highs two 7 kHz high-passes, plus the whole) in
  10 ms slices: level (top 30 dB under the band's loudest lately) and rise (dB over its ~0.25 s average). A sound file is heard whole
  on load (listenAll), so hits are the same every play (and for phase 3's render); live input runs the same code in an AudioWorklet
  (core/sound-worklet.js). core/sound.js finds hits from the slices as the clock passes them (rise crossing 3..12 dB by Hits
  sensitivity, level > 0.2, a shortest gap per band), plays the file with the clock (clock.follow = its position), keeps it in
  IndexedDB 'studio-media' under 'snd:' + comp id.
  UI (studio/signals.js): left panel › Signals (Clock: position, play, back to start, Tempo from, Latency; MIDI; MIDI file; Sound with
  a level meter; Hits sensitivity), inspector › Modulation and Reactions tabs (a layer and its effects; the Composition's for master
  effects), a control picker = a kit 'custom' row holding a <select> by group. Controls something moves get a dot (.st-mod).
  Tested in the sandbox (Chrome, software GL): a note shows the light at the pitch's place and the velocity's brightness and hides it
  on note off; an LFO moves Level; a made-up .mid plays its 8 notes in time and loops; a made-up beat file gives its kicks and hats
  at the right times; 200 fake clock pulses at 125 bpm read as 125.0 and Stop pauses. NOT tried with real Ableton, IAC or music.
  Inline, 2026-12-21 (owner: modulation must be reachable in the flow, from each control): right-click or long-press any number
  control in the inspector (signals.js attachMenu; its own .ctl-cmenu, position fixed under the row) → LFO / Sound / Pointer / MIDI
  knob (moves it: a route), A note (sets it: a reaction with show 'none', pitch for _x/_y/_rot, else velocity) / A sound hit (kicks it:
  a reaction that falls back, back: true), the ones already on it (open them), Remove all. ctx.open = 'owner id|key': inlineTabs()
  puts that control's route and reaction-set editors right under its row (routeRows(…, inline) / setterRows; head .st-inl-head, foot
  with Done), and the Modulation / Reactions tabs show those as "Open under its control" (no key twice in one panel). Rebuilds keep the
  tab (lastTab read before createPanel, which reports its first tab), the open groups and the scroll (grabView / putView).
  Knob LFOs (2026-12-21, owner: the gallery's LFO editor was better): the inspector is made with lfo: true (areas: false, its Tempo &
  LFOs group in a hidden tab 'st-lfos', events KNOB_EVENTS kick/snare/hat/loud/note), so every movable number control has the kit's
  LFO button and editor (wave, Follows: Sound, kick on an event). Saved in comp.knobs[inspector id][panel key] (polled from
  insp.lfos(), keepKnobs); loaded with insp.setLfo. mod.apply works them out like the kit (kitWave = lfoWave, same hashes; phase from
  T = beats×60/tempo, and insp.tick gets (dt, T, KNOB_LOOP) so the knob's mark and the picture agree); onChange ignores the kit's
  tick (knobTick). C.sound = studio sound levels; bus events → insp.trigger for the kick marks. Right-click LFO / Sound / A sound hit
  open this editor (openKnobEd); old LFO/sound routes still play. Modulation tab doesn't list knob LFOs yet.
  Picture (2026-12-21): Select / Interact pill over the picture (key I). Select: a click picks the topmost layer under it
  (engine.pick: inst.hit(x, y) in layer px at 1080 for Text and Shape, else the alpha the layer drew last frame, read back; nothing =
  Composition) and a drag moves it. Interact: the pointer goes to layers with inst.pointer({type, x, y, buttons}) (none have one yet)
  and to Modulation's Pointer source (axis x / y / down). Checked in the sandbox (clicks, drag, pointer route).
  Phase 3 direction (owner, 2026-12-21): the layers list should live in the timeline (one row per layer, its clips / keyframes on it),
  not in a separate left-panel list. Build the timeline that way.
  Phase 3 (2026-12-21, branch claude/project-thread-81fdvu, from `studio` after phase 2): timeline + MP4 render.
  studio/timeline.js (createTimeline(T), a DOM strip fixed at the bottom between the two panels; stageRect leaves it room): header
  (start, play, position bar.beat.16th + time, + Marker, Snap, Bars, Loop, zoom, fold; top edge drags its height; 'studio-tl' in
  localStorage keeps height / open / which layers are opened), then the names column (DOM, rebuilt when signature() changes) beside
  canvases drawn every frame (ruler with markers + playhead; rows). Rows: the sound file's shape (sound.heard level 'all'), the
  Composition (only when master effects have keys), one row per layer top first (caret, eye, name: click selects, double-click
  renames, drag up/down reorders through layerAct('up'|'down', id, dragging); duplicate / delete on hover; + Layer in the corner)
  with its clip (layer.in / layer.out in beats, out null = to the end: drag ends to trim, middle to move with its keys; right-click
  Starts here / Ends here / Whole piece) and its keys' diamonds; the caret opens a lane per keyed control (value curve, readout,
  key-here toggle, clear). The left panel's Layers tab is gone (rail: File, Signals, Render).
  Keys (core/keys.js): comp.keys[layer or fx id][key] = [{ b (beats), v, e smooth|linear|hold }]; numbers and '#rrggbb' glide,
  anything else holds. mod.apply puts valueAt(keys, clock.beats) in place of the saved value before reactions, knob LFOs and
  routes, and sets __hide outside a layer's in/out. Making keys: the inspector's right-click menu (signals.js asks ctx.keyItems:
  Keyframe here / Remove the keyframe here / Previous / Next / Remove its keyframes); a keyed control's change (inspector or a drag
  on the picture) sets a key at the snapped playhead (tl.setKeyAt) instead of the saved value; lanes: double-click adds, drag moves
  the picked ones (Shift: no snap), right-click = ease / Remove, Delete removes. Keyed rows get .st-keyed (a diamond by the name)
  and follow the playhead (followKeys, not while a pointer is down in the inspector). comp.len (beats; a sound file sets it until
  lenSet), comp.loop (at the end: round again, else stop), comp.snap, comp.markers [{id, b, name}] (M, drag, double-click renames,
  right-click). Keys: Space play, Home start, M marker, Delete picked keys (main.js keydown; the inspector no longer binds Space).
  Rewind (2026-12-21, owner: "lets go"): a jump of the clock (scrub, loop, a render's first frame) reaches layers as f.jumped
  (engine base). Threshold's seekTo(t) sets everything it adds up over time from t (simTime, orbit, spin / turn, scan phase,
  haze drift and jitter, glitch schedule and tweens; motion split forgets its frame) and its light glitches draw from a seeded
  random (rng / reseedGlitch(t)); speeds that were themselves moving on the way are taken as they are now. Displace's melt trail
  restarts. stepOnce resets mod (reactions, kicks) and reseeds its random (mod.reseed) on a jump, unless Ableton leads.
  A render puts every layer's and effect's values back afterwards (Threshold's glitches adopt shapes by setting them) and calls
  S.restored. Two renders of the same stretch with glitches, Orbit, scan and spin on gave identical frames (sandbox).
  Render (studio/core/render.js, left panel › Render): range Whole piece / Between markers (r_from / r_to), 24/30/60 fps, quality;
  comp.render keeps them. renderVideo steps the studio clock (no MIDI clock, no sound leading, clock.rendering) frame by frame at
  comp.w × comp.h through stepOnce() (the live frame's own sound / .mid / mod / engine steps), draws engine.result flipped into an
  8-bit target, readPixels → VideoFrame RGBA → VideoEncoder (H.264 by level, else HEVC, VP9, AV1) + kit/lib/mp4-muxer.js, with
  the sound file's stretch (AAC, else Opus) when Signals › Sound is a file. Yields through a MessageChannel (a hidden tab keeps
  going). The live loop skips while rendering; the clock goes back where it was, paused. Downloads <name>.mp4.
  Tested in the sandbox (Playwright Chromium, software GL): keys from the menu and by changing a keyed knob glide as they should,
  a trimmed layer hides outside its stretch, markers, a 2-bar 320×180 render with a made-up beat file (H.264 + Opus there; AAC
  needs real Chrome) plays back with the picture. Not tried on the Mac's GPU, Safari, or with real music.
  Phase 4 (2026-12-21, branch claude/project-thread-i1au8w, from `studio` after phase 3): more experiments as layers, more effects.
  Layers: plasma.js (Plasma Drift), ribbon.js (Ribbon Light), leaks.js (Light Leaks; both taken from main, where the studio branch
  doesn't have them: experiments/ribbon-light, experiments/light-leaks). Their panels and presets are the gallery's (rows given
  type 'chips' / 'color', no `pin`; Ribbon's four Sound presets dropped: knob LFOs and reactions do that here); Ground Its colour /
  See-through (only the light, premultiplied, for Add / Screen over other layers). layers/util.js: phase() (speed added up, set to
  t × speed on a jump), follower() (Interact pointer, eased; snaps on a jump), hash1. Repeatability: Light Leaks' cuts take the
  variation from the cut's number and each beat's jolt from the beat's number; its dive is added up as exact steps of its sum
  (G: the beat kicks summed from the start); after a jump the Nested / Touching rings snap to their places (a glide still under
  way, Change takes, is the one thing a jump can't reproduce). New variation / New seed take a seed from the clock's time.
  A kind may have startFx(values) → [[effect kind, values]]: a new layer comes with those (Light Leaks: Smear, Prism, Glow, Grain,
  as the gallery's STYLE_FX for Leak; switching Style later doesn't change them).
  Effects (effects/*.js, `group` sorts the Add effect picker, a select in a kit custom row: Light, Colour, Distort, Time, Texture):
  prism, smear + rays (streak.js; two passes through their own target), grain (ports of the gallery's layers, keeping alpha;
  common.js layLight lays light over see-through parts), split (Colour split, Jitter), blur (Soft / Zoom / Motion), mirror (Left to
  right / Top to bottom / Four ways / Kaleidoscope), echo (feedback trails with zoom / turn / drift; empty after a jump, like Displace's
  melt), colour (exposure, contrast, saturation, hue turn, wash, negative, steps), pixelate (blocks / halftone / even dots), tear
  (sliding bands, a new pattern N a second). Anything random or stepped reads the clock (floor(t × rate + 1e-4)), never Math.random.
  gl.js: {v4: Float32Array} sets a vec4 array uniform. engine defaultsOf takes a colours row with or without type 'color'.
  __studio.stepOnce for tests. Tested in the sandbox (Chromium, software GL): every new layer and effect draws without errors; jumping to
  a moment twice gives identical frames, and playing into it gives the same frames as jumping there for all of them (Echo too on an
  opaque layer); a 2 s MP4 of Light Leaks with its effects renders. Not seen on the Mac's GPU, not Safari, the motion not judged.
  Threshold caught up (2026-12-21, branch claude/project-thread-zixqf0): the studio's copy was made from threshold-orbit as of
  2026-12-15 (06f8caf), so it lacked everything from 2026-12-17/18 (Travel, scan line fades / Constant / rings / hits, light tilt,
  depth, edges only, row of lights, portals, laser flashes, strobe and waves, size changes on beats, simpler glitches, roll, reach,
  the new tab layout). Brought in by a three-way merge (git merge-file: studio copy, base 06f8caf, main's experiments/threshold);
  the five clashes settled by hand. [studio] additions: panel.beats() = f.beats; C.sound.hits() in main.js (counts of the bus's
  hit events, a fresh copy each call) for the 'on a kick / snare / hat' choices; portals draw from the seeded rng; seekTo also
  sets Travel's distance (t x speed; the belt bakes what comes into view), roll, tilt, strobe clock, and clears scan shots,
  flashes, portals and hit counters. The Tracker's own targets came on 2026-12-25. Also fixed: a [studio]
  comment had swallowed the rest of its line, so motion split's sensitivity, last frame and radial mode were never set.
  Checked in the sandbox (software GL): Still, Travel, laser flashes, ring scan lines, portals, a scrub in Travel; no errors.
  Edit Threshold in both places for now: experiments/threshold/index.html and studio/layers/threshold.js.
  Phase 4b (2026-12-21, branch claude/project-thread-5u1j3t = phase 4 + the Threshold catch-up, owner's list):
  Ease per key (core/keys.js EASES: smooth, linear, in, out, in2, out2, back "Overshoot", anticip "Wind up", bounce, elastic, hold, and
  'curve' = key.bz [x1, y1, x2, y2], a CSS-style cubic Bezier, y may overshoot); easeAt(key, x). Timeline header › Ease = comp.ease,
  what a new key gets (else the one before it's). Right-click a key: the presets, Own curve… (the curve editor pop-up: drag the two
  handles, preset chips, a dot running along it; applies to every picked key), Loop…, Remove. Inspector right-click on a keyed
  control: Ease of this keyframe… (tl.editEase) and Loop its keyframes… (tl.loopMenu).
  Loops (comp.kloop[id][k] = { m loop|pingpong, n }): after the last key the control goes round over its last n keys (0 = all);
  loopBeat() maps a beat back into the keys, so it is exact for scrubs and renders. Lane: a loop button (off → loop → there and
  back), right-click the lane name or lane for Holds / Loops / Goes there and back and Round its keys all / last N; the
  repeats are drawn as hollow diamonds and the curve continues.
  Effects layer (layers/adjust.js, kind.adjust): draws nothing; the engine runs its effects on everything under it (acc) and lays
  the result back with its opacity and blend, only while its clip runs (so it has a clip, keys, loops, transitions like any
  layer). No Place group; its clip shows its effects' names. Not pickable on the picture. Per-layer and master effects stay.
  Transitions (core/trans.js, comp.trans [{ id, at (the cut), len, kind, a (out) / b (in) layer ids, rate, dir }]): strobe, glitch,
  fade, blocks, wipe, flash, zoom, push. mod.apply → applyTrans after the clip hiding: in [at − len/2, at + len/2] both layers
  draw; strobe / glitch flip __hide by numbered steps (hashed, from the beat only); fade / zoom / push change _op / _scale / _x;
  glitch, blocks, wipe set live.__tr [kind, amount, step, way] read by FS_COMP (torn bands + split colour + dropped blocks / block
  mask / soft wipe); flash sets __flash (white added after the layer). Made from a clip's right-click (Way in › kinds) or tl.transAdd:
  the layer whose clip ends within a beat of the start hands over (outgoingFor), else From in the pop-up picks one (its out is set
  to the cut). Drawn striped on the incoming row (named) and lighter on the outgoing one; drag moves the cut (both clips' ends),
  drag its ends sets the length, click opens the pop-up (kind, From, Lasts, Each flip, Comes in, Play it, Remove). Clip right-click
  › Split here (splitLayer: a copy above from that beat, keys and effects with it) so a transition can go between two parts.
  Outline: engine.bounds(layer) measures, right after that layer's effects in the next frame (E.wantBounds; every 4th frame, each
  frame while dragging), a 64×36 max-alpha copy of its picture (FS_BOUNDS) → the four corners on the picture (through its place
  for layers the engine moves). main.js drawOutline: a 2D canvas over the stage, the layer's tint, its name tag; dashed + "not
  showing here" outside its clip; an effects layer = the frame. Hidden in Interact.
  Inspector without accordions: flatTabs() makes every group flat; in a tab of several groups each starts with its name as a
  section line ('sub'). The Layer tab's Blend group is called Mix.
  One history: the inspector's History (rail and header button) is hidden by CSS; the left panel's History is the composition's
  (as the project player's: HIST of comp snapshots 600 ms after save(), labels from histLabel, the kit's list and Undo / Redo
  filled and taken over by hookHist). Cmd/Ctrl-Z and Shift-Cmd/Ctrl-Z (Ctrl-Y) anywhere except while typing, caught in the capture
  phase before the panels. histGo puts values back into the same layer / effect objects (hosts keep their references), calls
  inst.change for changed keys, keeps the id counter n.
  Tested in the sandbox (Chromium, software GL): ping-pong and loop values, every transition kind runs, strobe alternates by steps,
  undo / redo of a delete, a 1 bar MP4 with a wipe, desktop and 390 wide. Not on the Mac's GPU, not Safari, the feel not judged.
  The gallery's effects (2026-12-21, branch claude/project-thread-yo7568, owner: "migrate all the other great FX"): ports of
  kit/glitch.js and kit/tracker.js as studio effects: flip.js (Colour flip, Rainbow), stipple.js, warp.js (rows / pinch / wave),
  sort.js (Pixel sort), glitch.js (Glitch cut: the whole cut engine and FS_GLITCH), datamosh.js, grid.js (Grid, Slices),
  mosaic.js (blocks, drawn outlines, negative panels, network), tracker.js, gridlines.js, and Displace's Smoke mode. Groups Glitch and
  Graphics are new in FX_GROUPS. effects/when.js is the shared timing: gateRows / gate (Comes: Always, On the beat, Bass, Snare hit,
  Hi-hat; in, stays, out) and cutRows / cutter (Cuts come on the beat, at a rate, on a hit). Beat timing is worked out from the clock,
  sound hits are the only thing remembered; randomness is hash / rng from the cut's number. Effect steps should plug in there.
  common.js has row helpers sl, ch, seg, sub; gl.js takes {f1: Float32Array}. Left out: Grid's rotation, random motion and hit surges, the
  Tracker's page-own targets, Mosaic's "where" (it belonged to the glitch's frame). Glitch cut has Safe flashing on by default. With memory (playing into a moment
  differs from jumping to it): Datamosh, Displace's melt and smoke, Tracker.
  Tested in the sandbox (Chromium, software GL): each draws without errors, jumping to a moment twice gives identical frames, keeps
  see-through parts, plays on an injected sound hit (Colour flip, Glitch cut, Grid), its panel, a 2 s MP4 with Glitch cut + Mosaic, 390
  wide. Not on the Mac's GPU, not Safari, not with real music, the feel not judged.
  Sequencer (2026-12-21, plan agreed by the owner: https://claude.ai/artifact/HmqYJW6s39sFBhnDjvfpW2; build order: looks, effect steps, live scenes with
  MIDI launch and Record, Ableton tracks). Looks include the effects, scenes don't set the tempo, 16 steps a bar.
  Part 1, looks (core/looks.js; layer.looks = blocks {id, b, name, values, fx, src, edited, way}): a layer goes from preset to preset along its own Looks
  row (timeline.js drawLooks / dragLook / lookMenu / openWay). Way in: cut, morph (eased, own curve; choices and heavy keys switch at `sw`) or any
  kind of core/trans.js (applyOne, `same` = two looks of one layer; fade, blocks, wipe mix the picture without either look and with it: __mix in FS_COMP, uPrev).
  What shows is worked out from the beat: base values, then the look, then keys, reactions, LFOs, routes. A change in the inspector or on the picture goes into the look
  under the playhead, or while it plays the one being worked on (main.js setVal / setLookFx; valsNow, fxNow read it). Drawn ways and cuts between looks that must rebuild use a second instance, the ghost ('<id>~',
  engine.ghost), kept ready with the next look, and the two swap (engine.swap): never hold on to engine.layerInst(id), it changes; the inspector's buttons go through
  liveButtons. host.set on a layer with looks holds until the look changes (rec.over) unless engine.byHand. A layer kind may give heavyKeys, heavy(k), settle(keys)
  (Threshold: terrain, mesh). Engine: a layer that was not drawn for over a second, or that cut to another look, gets f.jumped; shorter gaps are caught up in f.dt.
  Saved looks: localStorage 'studio-looks' (kind, name, values, effects), the same list as the inspector's Presets › Yours (kit opt.user / opt.onUser, [studio], not in
  the design system). A preset in the inspector no longer resets the layer's place or its effects. Escape closes a timeline pop-up before the panel sees it.
  Tested in the sandbox: every way on Plasma and Text, jumping twice gives identical frames and playing into a moment equals jumping there (except in and after a morph of a
  speed, as with keyed speeds); menus, dragging, renaming, undo, duplicate, split, saved looks with effects, a 2 s MP4, 390 wide. Not on the Mac's GPU, not Safari.
  Part 2, effect steps (core/play.js, steps.js): every effect Plays Off / Always / Steps / Hits, the first rows of its tab (keys p_<fx id>_<field>). Saved as
  fx.play { m, pats [{id A.., bars 1|2|4, s: a digit 0..3 a sixteenth}], place [{b, p}] (which pattern from which beat; p null = nothing), slen, src (kick snare hat loud
  note beat), every, note, ch, stay, lv, vel, in, out, burst, chance }, outside the looks. mod.apply puts __play in each effect's live values (null = always): { e 0..1, n (a
  new number per step or hit = a new cut), run (the same for steps that follow on), age, dur, burst, turn, prev }. engine.runFx: a kind with `timed: true` is handed it as f.play
  (when.js gate / cutter); any other is skipped at e 0 (back after a gap = f.jumped) and below full uses the kind's `level(v, x)` (values scaled) or is mixed in; `feeds: true`
  (Echo, Tracker) runs on unseen between steps. A new effect should have timed, level or neither; `play` = the way it starts (Datamosh: every 2 bars). It replaced the effects'
  own Comes / In / Stays / Out rows (upgradeFx moves old values over). Timeline: a row per effect on Steps under its layer: the strip says which pattern plays from where (click:
  menu, drag: moves the change), the steps are painted (steps.js painter: click = full, then middle, low, off; draw; Alt rubs out); zoomed out too far a click opens the effect.
  Tested in the sandbox: levels, silence between steps and identical repeats for all 25 effects, hits, notes, undo, copies, a 2 s MP4, 390 wide. In headless screenshots 1440 wide the
  canvas's top 250 rows come out black: the screenshot, not the picture.
  Part 3, Live (core/live.js, live-ui.js, picture.js; the Timeline | Live switch in the timeline's header): comp.scenes [{ id 's#', name, note {n, ch}, lands, way (as a look's),
  next {do stay|next|random|back, after bars}, cells {[layer id]: a look + `off` + play {[fx id]: {m, p}}} }]; comp.lands = when a launch comes in (now, beat, bar, bars4). In Live each layer runs
  along a track of launched blocks at their beats, played by core/looks.js as if they were looks (mod.js M.live → live.comp(c)); clips, keyframes and transitions rest, LFOs, reactions and sound go on.
  Blocks hold the cells' own values (`of: cell`), so changes go into the scene that plays; identical cells play on untouched. Launch: head = the scene, cell = that layer alone,
  keys 1 to 0, a learned note. + Scene captures what shows. Record writes the stretch into the layers' looks and the effects' patterns (place p '*' = all the time, '!' = on hits). A jump of the clock in Live
  keeps what plays. Undo: live.relink(). A render leaves Live first. picture.js: the picture in a window of its own at full size (copied from the studio's canvas, so the studio must stay visible).
  The inspector stays closed across rebuilds when the person closed it. ctx.step names the next history step. On a phone the timeline keeps 58 px free for the closed panel's foot.
  Tested in the sandbox: every way in, landing on the beat, single cells, what comes after, patterns per scene, layers added / copied / deleted, undo, a 20-beat recording that plays back identical to what was
  launched frame by frame (from its start; a jump in differs after a change of speed, as with looks), the picture window, 390 wide. Not on the Mac's GPU, not a real second screen, not Safari, not real MIDI.
  Part 4, Ableton's tracks by name (core/ableton.js; studio/ableton/Confluence_Studio = a Control Surface script, plain Python, no Max or bridge program; `npm run ableton` zips it after a change, commit the zip).
  The script only reads the set and serves a WebSocket on 127.0.0.1:17613 (server.py: only the studio's own origins get in); feed.py sends tracks, the song's place, the clips' notes and the meters of the tracks the
  studio follows (tracksUsed in signals.js, sent every 300 ms). The studio plays those notes itself on its own beat: the Session clip while one runs, else the Arrangement (also in a render, while the page still has it).
  Bus: note src / hit band 'track:<name>', heard only by what names that track (onTrack). Used in: reactions (from 'track' / band 'track' + e.track), routes (src 'track', the meter), effects on Hits
  (src 'tnote' / 'thit' + play.track, play.note), the right-click menu. io.follow 'live' = Ableton's tempo and play through it. Meters are not in a render. Two tracks of one name: the first.
  Tested with a made-up Live (fake song, real server and feed code): on the beat within a frame, loops, a stopped clip, a render, 390 wide. NOT tried in real Live: the Live API calls are written from its
  documentation. Chrome asks once to allow a connection to this computer; Safari is likely to refuse ws:// from an https page. The sound itself by track still needs BlackHole.
  Gallery pages as layers, first batch (2026-12-21): layers/fluid.js (Fluid Noise), words.js (Word Field), slitfield.js, ember.js (Ember Blocks), aperture.js. Edit the studio's copies there; the gallery pages stay
  as they are. Words uses the shared engine: kit/words.js got `view()` (a page size of its own) and `at(m)` (the page worked out from the beat alone; `step()` for the gallery is unchanged), and `npm run kit` also
  writes studio/lib/words.js (generated, don't edit; the preview deploy doesn't copy kit/words.js). Layers that keep history (Fluid, Slitfield, Ember, Aperture) run a short stretch first after a jump; util.js
  watch() makes them redraw when a setting changes while stopped. gl.js takes {v3: Float32Array}. Left out: loading a picture or webcam (Slitfield, Ember Blocks), their own grain, Randomize, Aperture's old Grid FX.
  Aperture has no see-through ground. Slitfield and Aperture differ slightly between playing into a moment and jumping there.
  Tested in the sandbox (software GL): every preset draws, jumping twice is identical, panels, 390 wide, edits while stopped, morph and fade between looks, a 2 s MP4 each; the gallery's Word Field and the Type layer
  still work. Not on the Mac's GPU, not Safari.
  Second batch (2026-12-21): layers/eternal.js (Eternal Recurrence) + effects/tiles.js, corridor.js, particles.js (Particle Field), video.js (Video or picture: a file of the owner's own), spectrogram.js, and Time Blocks as an
  effect (effects/timeblocks.js: works on whatever it is put on). Each file's head says how it works and what was left out. Edit the studio's copies there.
  New in the core: inst.prepare(f) (awaited before every frame of a render; video.js seeks its file there), f.rendering, host.useSound(file) (hand a layer's sound to Signals), a file dropped on the page becomes a Video or picture
  layer; C.sound (main.js) .buffer() (the file, decoded), .ears() (an analyser on the live input), .all(band) (every hit in the file, [seconds, strength]; sound.allHits). An effect's "Start from" presets come first in its tab.
  Spectrogram: hears the file by its own spectrum of the buffer (60 a second, kept), else the live input, else a made-up sound on the tempo. After a jump the last stretch (History) is stepped again: heavy at full dots.
  Tested in the sandbox (software GL): every preset draws, jumping twice is identical, playing in is all but the same as jumping (Eternal Recurrence: single circles may lie elsewhere), see-through grounds, MP4s, panels, 390 wide,
  a made-up beat file (Spectrogram), a made-up clip (Video). NOT tried: the Mac's GPU, Safari, real music, live input into Spectrogram, real footage, the video's own sound, Corridor and Time Blocks see-through.
  The WebGPU pages (2026-12-21): Gradient, Dust, Tunnel, Voids II and Emitters are not copies: core/page.js runs the gallery page's own code inside the studio (startPage: read from experiments/<slug>, inline
  script or src/*.js, joined, a few words patched, run with a window, document, clock, timers, Math.random and createPanel of its own; one shared GPU device, shaders and pipelines kept by what they were made
  from, buffers and textures destroyed with the run) and copies its canvas into the layer (texImage2D right after its frame, ~1 ms). So edit the gallery page and both change; a patch whose words are gone throws.
  layers/gradient.js, dust.js, tunnel.js, voids.js, emitters.js only say what to patch, pin and leave out (pageLayer cfg). A new WebGPU page = such a file (+ layers/index.js).
  A jump starts the page again (seed = Ground › Variation and a mark every SPAN 4 s) and plays warm seconds up to the moment: in slices while the old picture stays, or awaited in prepare() for a render. Values go in
  by difference (sync: only what changed in the studio), the page's own panel.set comes back through host.set; host.refresh() re-checks which rows show. Presets' own LFOs are not brought (Silk's).
  Traps: Chrome never answers getCompilationInfo asked twice of one shader module (cached in deviceFor); timers sleep in a hidden tab (wait() goes by messages there); the browser keeps old modules up to 10 minutes.
  Checked on the Mac (Chrome engine, Metal, 1920 x 1080): all presets draw, a moment rendered twice is identical; ms a frame: Gradient 4, Dust 12, Tunnel 4, Voids II 5, Emitters 9 (512k). Emitters' Dust / Smoke looks
  (simulated air, born in puffs) cost 30 to 75 ms a frame, in the gallery page's own code too. Not Safari, not a phone (needs WebGPU). `npm run save` and the gallery are untouched.
  Level with the newest gallery work (2026-12-22, the owner found Corridor stale): before copying a page, look for newer work on EVERY branch (git log HEAD..origin/<branch> -- experiments/<slug> kit), main is often behind.
  Merged here: `claude/project-thread-0jvqxs` (Corridor of 2026-12-21, kit Smear / Rays fix) and `word-sound` (Words › Reacts to sound). Every copied layer's controls, options, ranges and presets were compared with its gallery page
  by catching createPanel: all there, but for what each file's head says was left out. Studio Corridor: reverse and the network keep the stretches made from numbers of their own (genLinks per stretch), mirror() = the wet floor.
  Words' sound (kit/words.js soundAt, for at()): worked out from the file's hit list (C.sound.all), each hit by its number, so jumps and renders repeat; live input goes hit by hit. C.sound.at(band, t) = a band's level at a second of the file.
  Gallery, canvas tool, Delete (2026-12-23, branch claude/project-thread-mvfe60, from `studio`; the owner's list):
  Left panel › Gallery (library.js; tabs gallery "Layers" and gallery-fx "Effects"): every kind in LAYERS and EFFECTS as a picture, so a new one turns up by itself. Click adds (a layer above the selected one, an effect
  on the selected layer or the whole picture); dragged (mouse, pen) onto the timeline a layer lands between two rows and starts at that beat, an effect goes on the layer under it or becomes an Effects layer (tl.dropAt); onto
  the picture: on top / on the layer there. + Layer opens it (a phone keeps the menu). Pictures: experiments/<slug>/thumb.jpg (kind.slug, else SLUGS in library.js, else the kind's name), the rest studio/thumbs/*.jpg from
  `npm run studio-thumbs` (software GL; the gentle effects turned up in STRONG): run it for a new effect or building block.
  The left panel has no search (CSS), and Gallery, File, Signals, Render each have a rail button: [studio] in bundle.js, railNames with an id the kit doesn't know = a section of its own, tabs 'id' and 'id-more' (not yet in the design system).
  Canvas tool (canvas-size.js; the Canvas button over the picture, key C, Composition › Crop or resize on the picture, shape Own): Crop = a frame with handles; type, shapes and lights stay where they are (cropLayers works _x _y _scale
  out again in values, looks, scenes and keys), layers that fill the picture fill the new one; it can also be made larger. Resize = everything keeps its place in %. A shape keeps the short side in px. One history step; while it is on stageRect leaves it room.
  Delete / Backspace: the picked keyframes, else the selected layer (nothing is selected after it; its own undo step).
  Tested in the sandbox (Chromium, software GL, 1440 and 390 wide): adding, all four kinds of drop, crop / extend / shapes / typed sizes / undo / reload, Delete with and without picked keys and while typing. Not on the Mac, not Safari, not touch.
  The canvas tool, second version (2026-12-29, branch `claude/project-thread-q9aao7`; the owner: it confuses aspect ratio, export pixels and the size on screen). Replaces what the paragraph above says about it. Shape, Export (short side + W x H, comp.w/h) and the size shown
  are apart. Resize (the default, remembered in 'studio-canvas-mode'): the stage takes the new shape live (`trying` in main.js; engine.refit). Crop: exactly what is in the frame, experiments too: a layer that fills the picture keeps the canvas it had, `layer.cv` = [w, h] in the picture's short sides, its middle at _x _y
  (engine.js sizeOf / placeOf: layer and its effects run at that size, at most 12 MP, in rec.rt / rec.tmp; a layer must size itself by f.W / host.W, never engine.W). `fxk` (layer, comp.master) = effects keep their px after a crop. Pulled outward past its canvas, an experiment fills the picture again; button Fill the picture again in its Layer tab.
  The short side always stays what Export says. On screen the engine's size changes only 220 ms after the room came to rest (drawnWidth), so sliding a panel no longer restarts trails. Checked in the sandbox: 14 experiments cropped = that part of the picture before, resize there and back identical, undo, phone, a cropped MP4. NOT: the WebGPU layers, Cloud Flight, video layers, a real GPU, Safari.
  Experiments follow the canvas (2026-12-23, owner: a smaller canvas left Threshold at its old size, cut off): f.ref / host.ref (engine.js) = the height a 16:9 picture as wide as the canvas would have, never more than H.
  A layer sizes what it shows by it (cameras: util.js lens(deg, H, ref), at most 140 degrees), so on anything narrower than 16:9 the whole view gets smaller and more shows above and below. A new layer should do the same.
  Tunnel and Emitters do it by a patch (`__page.lens`; NOT seen on a GPU). Not done: Gradient, Dust, Voids II (they go by the short side: nothing is lost in 9:16, but a square cut from 16:9 keeps their size), Words and Eternal Recurrence (sizes in px, as Text).
  Wider than 16:9 is as before. Tested in the sandbox at 16:9, 1:1 and 9:16, and through the crop tool with undo.
- `builder/` is the **panel builder** (not an experiment, not in the manifest): an outline editor on the left, the
  real panel on the right (`preview.html`, reloaded in a second iframe and swapped in on each change). It saves a
  `confluence-panel` JSON (format in `builder/spec.js`; the file's own `forClaude` says how to apply it). When the owner
  pastes one: if `from` names a page, rewrite that page's createPanel tabs and bar to match (rows with an existing `k`
  keep their code; `new: true` rows are new; `note`/`notes`/`does` are requests); else start a new experiment from the
  template. "New › From an experiment" reads a page's panel by loading it in a hidden srcdoc frame with createPanel
  replaced by a catcher that throws (so the page stops). Formats that use the page's own helpers show plain numbers
  in the preview. Particle Field can't be read in the sandbox (three.js CDN blocked).
  The preview uses the quiet look; a knob's `look` (circle/line/number) and a tab's `tint` become createPanel's
  quiet.hero/line/value and quiet.tint (spec.js toKit), and reading a page brings them back (builder.js fromKit).
  Since 2026-12-08d a choice's Shows as also offers Tabs / Shapes / List (seg, shapes, list) and a group can be flat (no heading).
- Follow the design system's rules when writing controls (its README and `building.md`):
  knobs with units, short plain-word labels, actions on the floating bar,
  `panel.trigger()` for scene events, a `camera` option for 3D scenes, no emoji.
  `templates/experiment.html` is the starting point; the two placeholders are full examples.
- New experiments: `npm run add -- file.html --tags a,b` (copies, adds to the manifest,
  saves v1, takes the thumbnail). Thumbnails: `npm run thumbs` (missing only) or `-- --all`.
- Preview locally with `npm run serve` (http://localhost:8080). Opening the files directly
  won't work, because of `fetch` and the relative kit paths.

## Ribbon Light and the shared Grain layer (2026-12-16, branch `claude/project-thread-jc409y`)

- `experiments/ribbon-light/`: soft light on a dark ground, after the owner's reference recording "Gradients made from code" (a red
  band, thin blue rim, white pinch, heavy grain). v1 = the first build with five styles (leaf, crescent, pools, wave, fan). The owner
  (2026-12-17): a good beginning, push it much further, keep only Crescent and Wave. Working copy since then (storageKey ribbon-light-2):
  Style crescent / wave, one fragment shader, plain WebGL 1 (phones). Each style adds up over its rings or layers: body, rim (a line of
  rimw px), hot (white core) and alt (the share of the body that takes c_alt "Second light", x tint). Its controls go as uA / uB / uC.
  Crescent (cr_): curve, glow, span (Arc; 4 on a small disc = a full ring), inner; at + orbit (deg/s, summed in JS), flare; corona
  (Streamers: the glow's reach by angular noise) + rays; echo (Rings 1..5, fractional = fading in), gap, lag.
  Wave (wv_): thick, wave, scale, fold, ripple, flow (Drift, a phase summed in JS); fibre (Curtain: strands by noise along x) + fine;
  layers 1..6 drawn back to front, spread, cover (a front sheet hides those behind), depth.
  Panel: the Style group is `pin: true` with the Style choice above the section words. A section line's `when` also gates every row
  after it (kit applyWhen: secOk), so each style's rows start with their own section line ('Edge'); without it Wave's first rows hid.
  Colours c_bg, c_body, c_deep, c_rim, c_hot, c_alt (a light ground lays the light on as ink). Bar: Pause, Pulse (S), Other style (N),
  Variation (V). chain + grid + chainQuiet + chainOn. It draws NO grain of its own (only half a step of dither against banding).
  No v2 saved yet (offered).
- Grain layer (glitch.template.js): 'lgrain' in LAYERS (LAYK grain, LAY.grain), the very last layer (over Glow) until moved; tab
  'post-grain' in the rail's Post section; no chain: gx_gnon, drawn last. gnPass / FS_GN, one pass: gx_gnamt (x level), gx_gnsize px
  (x PR; over 1 px the grains are soft), gx_gndark (how much shows in the dark parts), gx_gncol grey/colour, gx_gnmove frame/film/still.
  Off by default everywhere, kept by New recipe like Glow. `chainOn: ['lgrain']` (createPanel, with chain) = layers a page starts with
  on, Always at full. It is meant as the one grain: eleven older pages still draw their own in their shaders (not touched yet; folding
  them into this layer is open). `?clean` (thumbnails) skips the effects overlay, so thumbnails show no grain.
- Spectrum pass (2026-12-17, the owner's picks): one shared spectrum function, `Confluence.glsl.spectrum` (kit/gallery.js: a GLSL
  string `vec3 spectrum(float t)`, the one Slitfield has inline), pasted into shaders that need it. Slitfield and Aperture still carry
  their own copies (not touched; folding them in is open). Ribbon Light: Light › Rim › Rim spectrum (`rimspec`: the rim line splits
  into the spectrum across its width, rimc()), Light › Body › Dispersion (`disp`: spectral fringes spill off the edges, spill() /
  fringe()), Colour › Colour along the shape (`along`: the light runs from Rim colour to Second light along the arc / the sheet, sAt).
  All default 0 = as before. Presets Prism edge, Glass rings, Spectrum tide, Two-tone silk, and four that carry `lfos` (helpers FOLLOW
  = an LFO that follows a sound band, KICK = a hit on snd-kick / snd-hat...): Sound · Corona / Rings / Tide / Curtains; they do
  nothing until a file plays in the Sound tab.
- Prism layer (glitch.template.js): 'lprism' in LAYERS (LAYK prism, LAY.prism), under Glow and Grain until moved; tab 'post-prism'
  (Post section, before Glow); no chain: gx_pron 'on'/'off'. prPass / FS_PR, one pass: 7 taps weighted by the shared spectrum, gx_pramt
  px (x PR x level), gx_prway line (gx_prdir deg) / out (from the middle), gx_predge (more at the edges). Off by default, kept by New
  recipe. Checked on Ribbon Light, Plasma Drift (chain) and its v2 (no chain) in the sandbox; not on a GPU, not Safari, the sound
  presets not with real music.
- Checked in the sandbox (Chrome, software GL, desktop and 390x844; Grain also on Plasma Drift with and without the chain). Not on a
  real GPU or phone, not Safari, and the slow movement not judged (the sandbox runs at ~25 fps).

## Emitters III: one particle page (branch `emitters-merge`, started 2026-12-09)

The owner wants their Confluence particle experiments folded into one page instead of many. `experiments/emitters/` is that page.
Preview: https://7h78hch9n5-hash.github.io/webglexperiments/preview/emitters-merge/experiments/emitters/

- **What it is now:** the artifact "Confluence Emitters II" (v1.html, untouched) on the shared kit, with a floating bar and 13 built-in presets.
  Nothing from the other files is in it yet. "Emitters III" is a placeholder name.
- **Decided with the owner (after an audit of every file):** build on Emitters II, and move in from the artifact "Confluence Particles 3D"
  (claude.ai artifact slug 651dd0f3-35b1-4e91-b647-5f73d5292202) its simulated air (3D grid, pressure solve), puffs, the particles-to-smoke
  blend, touch, light shapes, lit air, particle shadows (count grid) and camera cuts. Bring only simulation and scene controls: none of its
  own glitch, export or panel code (the kit has those). Where both have a system, keep Emitters II's (camera, floating lights, key light,
  haze, film, core light, network) and add what only Particles 3D has (camera Cuts, lights' Roams and Swirl axis, Film › Contrast, mark sparkle).
  Smoke 3D is already inside Particles 3D (only Freshness and its Tone group are missing); Smoke (flat) and Wave add nothing; Spiral = an older
  Emitters II. Left out on purpose: Foam flow (Spiral), Free Dust, Lens, Nacre, Voids, Iris, Bean, Glitch, Terrain, Dust, Tunnel, the 2D fluid
  pieces. The owner thinks Terrain + Tunnel could become one page of their own, later.
- **Done 2026-12-09:** createPanel gets `chain: true, grid: true` (full effect chain); the Post tab's Feedback and Stripes groups and the
  Frame split rows (fsplit, fsplitrad, fsplitang) are gone, their code paths fixed at off. Kept: Split from motion (fsplitmo, needs the scene's
  camera and bursts) and the stripes a break event flashes (ek, at the old default width/bend). Panel checked in the sandbox (no errors,
  desktop and phone); the picture not seen yet on a real GPU.
- **Controls pass 2026-12-10** (the owner: overwhelming, unclear between modes). Each Emitter tab went from 30 groups to 15, in the order
  of the questions: Emitter (on, Mode, Where, count, placement) / Motion (sections per Mode: Emit, Flow, Rim current, Rolling, Smoke, Swarm,
  Walls, Home spring, Arrangement, Weight & air, On the beat) / Lines, Lines travel, Lines look (Mode Lines only; were "Currents") / Shape
  (+ Details, Cloud) / Deform / Relief / Look (particle look, Colour, Streaks, Glints, Iridescence, Sparkle, Depth motes) / Solids / Embers /
  Columns / Second kind (+ Clusters) / Birth & death / Feels. Layout = the EG table ('Name=piece' adds a section line; piecesOf). No key changed.
  Hiding: MOOT (the page's rules for "does nothing right now") now feeds the kit: every row has `when: () => !WHY.map[key]` and MOOT calls
  `panel.refresh()`, so the kit drops rows, section words and groups itself (before, the page toggled classes the quiet look didn't know:
  empty section words showed, and the Show all button sat in the hidden header). MOOT also runs 30 ms after any change (works paused).
  Show all = Quick › Panel › Show unused controls (saved as 'emitters3-showall'; the old 'confluence-showall' is shared with v1 on the
  same site and made everything show, which is probably how the owner saw Swarm under Flowing). Colours, notes and buttons hide with
  their section's and group's controls (all tabs). Where = Inside it with Mode Flowing or Lines is set to Smoke (the engine ran it as
  smoke anyway). Modes Smoke and Swarm hide Flow and Rim current (the kernel's FREE branch reads only vSmoke / vSwarm). Other tabs: the same hiding applies; their grouping is untouched (Events shows 74 rows by default: every event is always playable).
- **Audit 2026-12-11** (owner: find every control that shows but does nothing because of another choice). Five read-only passes traced
  each key into the kernel / shade code; the confirmed cases are a block of rules at the top of MOOT's R ("[audit 2026-12-11]", helpers
  cloud/emit/inside/shell/mode/free/unlit/allLines/solFlow/nullLights). Main ones: Emit reads only its own settings (no Flow, weight, air,
  heat, Lifetime); Lines have no weight/air but do use Home spring; Cloud drifts by Flow speed/Turbulence/Swirl whatever the Mode (Smoke and
  Swarm sections do nothing there; depth, Emit, Arrangement, Around-it form dead); relief and columns do nothing Inside or for smoke/swarm
  Around; lines that glow by themselves (Lit by the scene 0) skip the whole lit Look (shape, colour by, glints, iridescence, sparkle,
  embers, lifecycle); Fountain / Flow field read only part of the Lines settings; Feels switches hide when their target is off; colour rows
  hide with their feature. Un-hidden because they do act: gradient knobs outside Lines, Crust/Tendrils when they grow on Emitter 2/3,
  Link mode + Reach in every Join mode, lines between force-carried lights.
  Rules on shared keys (Forces, Events, Network, Light, Post) are still judged against Emitter 1 only (`put` records them on the e = 1 pass):
  key-light keys hide when Emitter 1 is unlit lines even if Emitter 2 is lit; wind's sub-keys hide when Emitter 1's Feels › Wind is off.
  Reported, not changed (engine, not panel): Emitter 1's Feels › Wind off stops the wind for all emitters (sWind is global); e2/e3 streak,
  pnear, ssize, fastat read Emitter 1's; Cloud + Mode Lines runs no kernel branch; Feels switches don't mask Vortex/Jet; airdust needs
  lgOn; threads under Flow field join bent lanes nobody rides; embwhere/swhere/npmorder still offer layer options from the one-shape model.
  Four of those fixed 2026-12-11 (frame loop, after the shared values are put back for Emitters 2-3): OWN = the parts of the shared
  uniforms each emitter keeps as its own (sWind/sWindP: its own Feels › Wind; motion x/y/w: streaks, motion split; tAtmoK y/z: close-up and
  sparkle size; vFastP.x: Fast means); VJ notes which force each vortex/jet slot is, and a slot is zeroed for an emitter whose Feels switch
  for that force is off; Cloud + Mode Lines becomes Flowing (change handler + emitterValues). The wind's own rows now hide only when no
  emitter feels it. Sandbox: panel checks pass, two frames ran without errors; the picture itself not seen (needs the Mac).
  Not yet ruled: Vortex with nothing that can feel it, fnvflare/fnvlift, force ignored by every emitter, keysoft, lgshadow, flspeed on
  beat darts, fleak without lines, nbrco/nbroo/nlabeln/focus exceptions, lndir on Disc with Traced flow, lnlag under a swaying Fountain.
- **Layout pass 2026-12-15** (owner's list): the Emitter group is built by `emitterRows`: Active (eon, was "Emitter") pinned above the
  section words (kit group `pin: true`), then Setup (shape as icons, size, morph, mode, where as icons with the Around / Inside rows right
  under it, count, depth), Shape details (+ Box, Disc, Funnel), Cloud, Parent, Placement (position + rotation + spin in one, with
  "Move on the picture": MOVE / `window.__emMove(e)`: drag moves the emitter across the view, Shift-drag nearer/farther, Alt-drag turns,
  a ring marks its centre, Esc ends; right button, wheel and middle button still work the camera). The Shape group is gone (inside
  Emitter); Embers is a section of Look (one word; its rows hide while Embers is 0); Size mix sits after Size variation in Look.
  Current width no longer hides with a negative Current speed. Second kind › Glow: popglow (it shines in its own colour) and popcast
  (a soft wash of that colour on the emitter's other particles, like the embers' light; uniform vPop2). Not seen on a GPU.
  Owner asked why the flow Styles look alike: they only change the large pattern of motion (base flow), and Turbulence's swirls ride
  on top at about the same strength; the owner then asked for stronger styles: in Bands/Spiral/Sources/Cells the flow is now base × 1.3 + swirls × 0.5 (was base + swirls × 1.3), in both the kernel and the lines' traced flow. Not seen on a GPU; looks saved with those styles move a little differently.
- **Cloud + Around-it light, 2026-12-15:** on a Cloud (shape 13, also when taken from a parent: `isCloudE`) the Mode row offers only
  Pinned / Drifting (`MODES_CLOUD`, swapped in MOOT with `panel.options`), Where is hidden, and `fixMode(e)` (on load and after a change)
  sets Where to On it and any other Mode to Flowing: every free particle there ran the same drift anyway. This also closes the one
  odd combination Cloud + Inside + Smoke/Swarm (it ran the inside smoke in a ball; never seen on a GPU): say so if the owner misses it.
  Around it was lit flat on purpose in the old layered model (shade: formK = 0 for the outer layer). Now formK is 1 (0.55 for smoke
  and swarms round the shape, shade flag `ofree`), and the kernel hands the shell's own facing as the shading normal (nS: sphere, box
  faces, ring and column radial; "Its own shape" keeps the surface's). Not seen on a GPU.
- **Network between emitters, 2026-12-15** (owner could not find it): it existed (Network › Join › Marks from = All emitters, the
  default: marks shared out by particle count into one node set) but in the old layer words, with between-emitter links at a quarter
  brightness and links inside Emitter 2/3 counted as "outer". Now: Join › Links run (`nacross` all/within/between, packed in `eNet.x`
  1/2/3; the link shader drops the others), and over several emitters a link is kind 0 inside any one emitter (brightness `nbrcc`
  "Inside an emitter") or kind 1 between two (`nbrco` "Between emitters", default 0.3, was 0.1; these always show under While close).
  `nbroo` "Around a shape" only for a single emitter living Around it. Kind's options renamed to emitter words. Not seen on a GPU.
- **Fewer particles, 2026-12-15:** `lcount` (an index into LC, 0 = 8k) now goes down to LCMIN = -6: each step below 0 halves again
  (4k … 128; `lcN`), so saved looks and the presets' `after` counts keep their meaning. Drawn as a slider bar (`stepper: false`,
  `neutral: LCMIN`; it was the kit's plus/minus stepper). Panel checked at 128 and 1k in the sandbox; the picture at tiny counts not seen.
- **Marks on Emitters 2-3 take their arrangement, 2026-12-15** (owner compared with "engine 72", the one-shape build: rays converging
  on a few dozen hubs of the outer layer; the new build drew a lattice of thousands of points with scattered rays). Cause: only
  Emitter 1 knew which of its particles are marks, so another emitter's marks sat anywhere on the fine all-particles pattern. Now, with
  marks from all emitters, the frame keeps each emitter's share (`ES[e].mk` {count, stride}, last frame's) and its kernel gets
  nNode.x / nBr.w / nLay.w = 2: its marks rank by their number (all one layer), take the arrangement exactly, hold their place and are
  drawn as marks. Force layout and hub rings stay Emitter 1's (guarded by nLay.w < 1.5). Old one-shape JSON still loads through
  `toEmitters` (outer layer → Emitter 3, Around it). Not seen on a GPU.
- **Second kind glow reads as a light, 2026-12-16** (owner: "doesn't truly feel emissive"): in shade a glowing second-kind particle loses up
  to 70% of its lit shading, adds its colour × glow × 2.4 plus a white core (glow² × 0.12), is up to 60% larger and nearly solid (popG).
  Light it casts is local (same day): the glow (popE) goes into the light grid with the bounce (× popcast × 0.8, whatever Bounce is) and
  comes back as `lgHere.rgb` on what is near, on every emitter; the even wash is gone. A glowing second kind sets glowAny (so
  `__IIglow` keeps the grid on, and Air › glow shows it in the haze) and the shade flag `bounce` (popCast). The grid is 48 cells
  across the scene, blurred over 3: that is how local it gets. Shader compiles in the sandbox; the look not seen on a GPU.
- **Published to main 2026-12-16** (owner's OK: "Publish everything now"): main = emitters-merge at 75d4f44 (kit work since 12-09, Time
  Blocks, Emitters III in the gallery as it is). Work goes on in `emitters-merge`; still ask before each further push to main.
  Unpublished branches left: threshold-orbit, charge, claude/focused-davinci-owowrt (Cross Nebula), claude/project-thread-a47n1o (shared
  FX panel on the seven migrated pages), word-sound, spectrogram-chain. Already in main or old trials (delete with the owner's OK): quiet,
  panel-layers, effect-chain, projects, claude/bold-maxwell-2vryml, control-surface, new-look, glitch-test, render-tab.
- **Site check and Emitters, 2026-12-16:** the first publish with Emitters failed the check twice over: no `experiments/emitters/thumb.jpg`
  (now a TEMPORARY one cropped from the owner's own screenshot of a red sphere; replace with `npm run thumbs -- --gpu` on the Mac), and
  "the panel did not appear" (Emitters builds nothing until it has a WebGPU adapter and shows a message instead). check-site.js now
  notes such a page (its on-screen text matches EXPECTED) instead of failing it. threshold-orbit was merged and published the same day.
- **Deploys since 2026-12-15:** pages.yml no longer queues publishes behind the slow site check (deploy: concurrency group `pages`;
  check: its own group `pages-check`, a newer one cancels an older). A publish takes about a minute; the check runs on its own after.
- **Silk motion, 2026-12-16** (owner's reference: a black-and-white particle film with real motion blur; measured from its frames:
  median speed 0.32 picture-widths/s, the currents at one spot unrelated after ~0.3 s, surges every ~0.5 s, streaks 2-4.5% of the width
  growing with speed). Motion › Flow: Flow change (`fchange`, default 1: multiplies how fast flowT runs, so the currents themselves move on;
  before, the pattern took tens of seconds to change) and Flow speed now goes to 8. Look › Motion smear: Longest streak (`streakmax` px,
  default 26 = the old fixed cap; uniform vPop2.z). Preset "Silk" (after Sphere · Flowing): those plus low Momentum, less Turbulence,
  Rolling and Depth shear, and its gusts are the kit's own S&H LFO on Flow speed (preset `lfos`), not a control of the page's.
  Owner's rule the same day: everything ends up in main together, so no page-level copy of anything the kit can do.
  Panel and shaders checked in the sandbox (no errors); the look and the feel NOT seen on a GPU, values are first guesses to tune on the Mac.
  Second pass the same day (owner: "particles seem to react to a force that drags them", and the shadow "truly reacting to the shape"):
  preset only. The drag = Force A as a Wake (ball, Size 1.4, Strength 2) that Darts at random (Speed 1.5: a dart every 0.2-0.9 s, Move time
  0.3 s), with Weight 0.6 + Size mix so particles lag by size, Momentum 0.25, Cling 0.35. Shadows: Form shading 0.15 (at 1 every particle is
  darkened by the facing of the SPHERE it started on, whatever the mass has become), Shadow 1, Shadow quality High, so the opacity map (the
  mass's real self-shadow) does the modelling. If that is still not enough, the next step is a shading normal from the mass's own density
  (the light grid's crowding), an engine change. The shadow map only reaches 1.78 x the shape's size: what is dragged further is unshadowed.
  Third pass 2026-12-17 (owner: untouched particles "come at a rest versus being pulled home", and the shadow "still seems fake"):
  Silk is now Mode Pinned with Pull home 0.12, Bounce 0.1, Max distance 1.5: a knocked particle glides to a stop (damping ~1.6/s) and only
  drifts home over ten seconds or more (a flowing particle is always sprung back to the surface and carried by the flow). So Silk no longer
  uses Flow change or the speed LFO; those controls stay. Engine: Light › Form from the mass (`formmass`, default 0, uniform vPop2.w, shade
  under F.lgrid): the shading normal turns toward minus the gradient of the light grid's crowding (6 taps, 1.5 cells apart), weighted by
  how steep it is against the crowding there; Silk has it at 1 with Form shading 0.9, Occlusion 1.2, Bounce 0.5. Needs the light grid on
  (Occlusion, Bounce or Cloud shadows above 0). The grid is 48 cells over 3.1 x the shape's size, so it models folds down to about a 15th of
  the shape, not single strands. The shade shader compiles in the sandbox (checked that a deliberate error there is caught); look not seen.
- **Light and shadow rebuild, 2026-12-17** (owner: "rethink the lighting/shadow engine… like realistic renders in Houdini"). Step 1-2 done:
  Light › Depth (`rdepth` blend | true) and Samples a frame (`rsamp` 1..32). True = `truePipe` (WGSL_DRAW `vsT`/`fsT`): each particle a solid
  dot that writes depth; the frame is the average of SN draws of the scene pass (T.scene added into T.acc by `accPipe` with a blend constant,
  then copied back, so everything after is unchanged). Per sample (group 1 uniform SMP: sample, count, frame seed; smpBGs): a moment of the
  streak (so streaks are real motion blur, the shade kernel's energy factor undone), a sub-pixel offset, and a stratified threshold against
  alpha (a 50% particle is in half the samples). Additive layers, links and sprites keep the old pipelines inside each sample.
  The shadow map of a Pinned emitter now reaches its Max distance. Silk uses it: True, 4 samples, Form shading 0 and Form from the mass 0
  (the form comes only from the mass's own shadow, as tiny grains render), Soft key 1, Opacity 1, Size 0.8, 2M particles.
  SEEN on the Mac Studio's GPU (Metal, through the Claude desktop app's browser pane): the mass reads as a solid lit body with cast shadows.
  2M x 4 samples about 35-60 fps at 1936x1536. Still wrong: close up, lit areas are salt-and-pepper (grains just under the surface are
  shadowed by their neighbours, each by a different amount), highlights clip, 8 shadow layers. Next: a bias / filtered depth for the
  surface, more shadow layers fitted to the mass (GPU bounds), light inside the mass, film response.
  Later the same day: the salt-and-pepper was mostly NOT shadow noise but (a) 4-level see-through at 4 samples and (b) real gaps between
  grains. So True depth at 1 sample (the default now) is a different, grain-free path: everything drawn as before, then `skinPipe`
  (vsP/fsP: depth only, pushed back by Light › Front skin `rskin` x size, via SMP.w = skin / near 0.05; z + (1-z)^2 k) marks the front,
  then the over-blended particles are drawn again and only those in that skin land. Streaks stay the drawn capsules. Samples > 1 keeps
  the averaged solid-dot path (final renders). Light › Shadow starts (`shgap`, in depth layers, uniform shZ.z): the shadow lookup is
  taken that much nearer the light, so grains just under the surface are not darkened by their neighbours. Silk: 1 sample, shgap 0.7,
  Size 1. Seen on the Studio: a smooth solid body, soft cast shadow, streaked spray; 2M at about 36 fps (1936x1536; not profiled).
  A preset's count is capped one step over the device default, so Silk loads with 1M there; 2M was set by hand for the stills.
  Evening (owner: "lets keep going"): Light › Light reaches in (`shthru` 0..1: the opacity map's darkness x 0.04^v, uniform sLook.z):
  the key fades over a depth instead of stopping at the first layer, so thick parts darken gradually and thin sheets glow through.
  Silk: shthru 0.35, Curve Filmic (whites roll off; it existed), Form shading 0.6 with Form from the mass 1 and Wrap 0.6 (with form
  shading 0 the lit side was one flat white), and `__over: 2` in its `after` entry lets it load 2M on a desktop (cap was default + 1).
  Seen on the Studio. Not done: shadow map fitted to the mass by a GPU bounds read, 16 depth layers (no banding seen so far).
  Night (owner: floating lights look different, is the haze affected?): the haze code and its inputs are the same as v1 and main (it never
  reads the shadow map); main and the branch side by side on the Studio look alike at default settings. What differed: True depth at 1 sample
  drew the skin's particles a second time, so a floating light behind the surface was covered twice (dull, no core). Now each particle is
  drawn once: skin depth first, then what is behind it (`drawPipe.behind`, depth 'greater'), then what is in it; additive layers go first.
  With solids in the scene (their depth is in the buffer) the old double draw stays. The wider shadow area of a Pinned emitter now applies
  only with True depth, so old Pinned looks keep their shadow sharpness. Seen on the Studio (same frame three ways). Also seen there, on
  main too, NOT fixed: in a window 820-1270 px wide with the panel open the picture is under 820 wide, the page takes it for a phone and
  frames the shape at the top.
  2026-12-17 morning (owner: lighting still flat, and the grabbing and turning "almost like a cloth" not there): two causes found on the
  Studio. (1) Silk's light was soft all round (Rim at its default 1, Wrap 0.6, Source size 1, Bounce 0.5): now one hard side light (light 90,
  elev 12, wrap 0.1, keysoft 0.3, rim 0, ambient 0, bounce 0, shthru 0.1, Form shading 1, long streaks 1.5 / 160 px). (2) New force kind
  Grab (NULL_KIND 24, Forces A-D only): what is inside relaxes toward the force's own velocity (fnH) plus a rigid turn round its axis
  (Spin speed x 2.5 rad/s), so a region moves as one body and the sheet folds at its edge. Silk: Grab wandering with a tumbling axis,
  home 0.2 with Variation 0, no weight / size mix (per-particle differences shred the sheet into a loose cloud within 20 s). Stills on the
  Studio look like folded cloth and swirled veils; the motion itself NOT seen. Also added (untuned, old soft light): preset Silk · Cloud.
  How to see a change without publishing: in the pane, open `…/experiments/emitters/thumb.jpg` on the preview site (same origin, no CSP),
  fetch the deployed index.html, splice the changed lines in (scripts in /tmp are gone; diff by line), put it in an iframe from a Blob with
  a <base href>, drive `Confluence.render.panel` in the iframe; screenshots of a moving WebGPU canvas tear, so copy a frame with
  canvas.toDataURL inside requestAnimationFrame into an <img> on top and screenshot that. The sandbox loses the WebGPU device after one frame.
  Motion measured, 2026-12-17 afternoon (owner: "do you have a way to look at the motion more precisely?"). Method: the film's frames and
  ours as 280 px grey squares at 60 fps through one block-matching flow (scratch, not in the repo); ours recorded on the Studio with
  `?render=drive&clean` (the pane was hidden, so real time ran at 1 fps): `Confluence.render.drive.step(1000/60)`, and a
  requestAnimationFrame callback registered just before each step copies `C.render.canvas()` (after the step returns it is black).
  Reference: speed 1.29 body-sizes/s (median of what moves), moving together 0.56 at 0.17 body-sizes apart, turning 32 deg/s,
  direction kept 0.32 after 0.2 s, picture changing 17% a frame. Old Silk (home 0.2, one wandering hand): 0.09, 0.21, 3, 0.85, 5%.
  A faster / stronger / rougher hand changed nothing: with so weak a pull home the sheet is pushed aside and stays, so there is nothing
  left to grab. Silk now: home 2, bounce 0.5, maxd 3, three Grab hands (copies 3, variety 0.5) that Dart (speed 3, move time 0.2),
  size 1.8, strength 3, spin 2.5: 0.43, 0.38, 27, 0.46, 6.5% over 9 s. Still a third of the film's speed (Speed is at its max of 3),
  and our smooth white body shows less of its motion than the film's grain. Short runs (3 s) vary a lot; measure 9 s or more.
  Preset "Sand", 2026-12-17 evening (owner's second reference: an offline render captioned "23 million particles, something between sand,
  dust…": a filled ball of grains kneaded into thick lobes, soft top light, grey backdrop, shallow focus, close-up cuts). Existing controls
  only: Pinned + Where Inside (filled all through, pinspread 0.25), home 3 / maxd 1 (lumps, not spray), two slow darting Grab hands, no
  streaks, psize 0.9, light 130 / elev 45 / keysoft 0.6, lgao 2, ambient 0.1, bgCol #3c3c3c + vignette 0.6, aberr / cafringe 0 (they
  coloured the grains), dof 0.25 on the subject, zoom 2. Stills seen on the Studio (drive mode; an <img> overlay of the grabbed frame,
  then a pane screenshot, works while the pane is hidden). Not done: finer shadow depth steps, camera cuts, grains that push each other
  (crowding pressure: the real gap to the reference's sliding slabs). Motion not seen.
  Crowding, 2026-12-18 (owner: "on the right track"): Motion › Home spring › Crowding (`crowd` 0..5, pinned particles only; feature
  `crowd`, uniform vCrowd). Pinned grains are counted into the sim's 32-cell grid (ACC channel 12, the second kind's slot: crowdSplat, or
  kindSplat when the two kinds already use it) and pushed down the slope of how much fuller than evenly filled a cell is (crowdAt /
  crowdPush, gridD x + y, capped). With it on, the grid reaches as far as Max distance (kb2). Sand has it at 3. Stills on the Studio:
  at 1.5 a compact rock-like lump, at 3 creases, pits and ridges; stable in both. Motion not seen. A changed feature recompiles the sim
  kernel, which needs real seconds: in drive mode the picture stays black ("sim compiling") until then, and setTimeout there is virtual.
  Two fields, 2026-12-18 (owner's reading of the Silk film: a turning force that moves, changes axis, speeds up and slows down, with an
  inner field that turns and an outer one slowly feeding particles into it). Grab now takes Draw in (`fnNdraw`, kernel case 24): outside
  the hold, out to 2.6 x its size, particles are pulled in (x 2.5) and turned the same way (x 1.5), scaled by Strength; Grab is a `far`
  kind for that, skipped past its size when Draw in is 0. Silk: Draw in 0.6, Spin 1.8 with the kit's S&H LFO on Spin speed (1.2 Hz,
  depth 0.2, glide 0.4: 0.6 to 3). Measured on the Studio (9 s, drive mode; apply the preset only after the page's first kernels are
  built, or it stays "compiling"): speed 0.47, together 0.36, turning 22 (p90 46), direction kept 0.46, busy 0.96. About the same as
  before within one run's noise; the film rests a third of the time (busy 0.68), ours never does. Motion not seen by eye.
  Same day, owner: "I dont think it's a grab force… rotation in the particles like a vortex, tornado or swirl". Swirl (case 3) got the
  same outer Draw in field, shaped as a vortex (toward the axis x 3, turning x 2.5 / distance), and is a `far` kind too. Silk = ONE Swirl
  (not Grab): size 1, strength 2, spin 1.8 + the LFO, draw 0.2, dart speed 1.5 / move time 0.5 / ease smooth, home 3. Measured (5 s):
  speed 0.45, turning 17, direction kept 0.28 (film 0.32), busy 0.67 (film 0.68). With draw 0.6, size 1.3, home 2 it was faster (0.94,
  turning 42) but the whole sphere was wound into a small lump off-centre. Grab keeps its Draw in. Motion not seen by eye.
  Light on a Cloud, 2026-12-18 (owner's JSON: Sand's light on a Cloud looked flat grey with dark blotches). Cause: on a Cloud formK is
  only 0.3-0.85 from the veils of the cloud's own noise at the particle's place, and N is flipped toward the eye, so the key gave no
  form from the front or the back; only shadow and occlusion showed. Now Form from the mass also raises formK toward 1 where the mass
  gives the facing (wM in shade, any shape). Seen on the Studio with his settings: folds take light and shade. His look was also dim
  because Key intensity was 0.34 and the camera sat on the far side from the key (orbit -175, light 45, world space).
  Floating lights' colours (fl1, fl2) moved under Palette (they hid with the group's Force section).
- **Engine clean-up, 2026-12-18** (owner asked whether the engine is built right, since things slowly break; plan he said yes to, in
  order): (1) a safety net of preset stills, (2) one lighting model (light and shadow always read the mass as it is, no per-shape
  special cases), (3) truly separate emitters (no OWN patching of shared uniforms), (4) split the 8,600-line file (simulation, light,
  drawing, panel). Steps 2-3 change saved looks: show before / after. He also asked for speed along the way.
  Safety net = `npm run preset-check -- emitters` (scripts/preset-check.js, real GPU, one visible window at a time): each built-in
  preset on a fresh page in drive mode (`?render=drive&clean&seed=1`, 960x600): waits (from Node) until the page has started,
  16 frames, the preset, 120 frames, then the canvas copied inside a requestAnimationFrame registered before the last step.
  Compared (240 px grey: mean difference over 1.5 or more than 2% of pixels over 24 apart = changed) with
  `experiments/<slug>/checks/<preset>.jpg`; `--approve` (with `--only "A,B"`) saves those; `--stat` prints the page's counters
  (`__IIstat`: frames, sim steps, clock). Report with approved beside now: check-shots/preset-check/<slug>/report.html.
  `--software` for WebGL pages in the sandbox. Any page works, not only Emitters.
  On the Studio (2026-12-18, Playwright 1.65.1, Chromium 159): all 26 Emitters presets repeat EXACTLY (difference 0.00) in two
  runs after approving; the stills are approved for that GPU and browser, another machine or a browser update may need a new
  --approve. What it took, each a real trap: (1) Playwright's waitForFunction never re-checks on a driven page (its polling runs
  on the stepped frames and timers): poll with page.evaluate from Node. (2) While a new shader compiles Emitters runs on with the
  old one, so the swap came at a real-time moment: `Confluence.render.busy = () => bool` (kit/render.js `settle`, after every
  stepped frame in drive mode and in MP4 renders) holds the clock; Emitters says busy until its own loop runs and while
  engine.pending > 0. (3) Three windows at once gave blank stills (hidden windows): one at a time. (4) The script's old "ready?"
  loop read Emitters' status line, which only refreshes every 500 ms, so a load sometimes ran 31 frames more: gone, every load
  takes the same steps. (5) Real pointer, key and focus events are blocked in the checked page. The same sequence in the app's
  browser pane gave the same picture hash on two loads.
  Speed, measured on the Studio (drive mode, 2048x1536, 2M particles, the Quality note's per-stage GPU times, which do work while the
  pane is hidden): drawing the particles is the whole cost. Blended 10.7 ms, True depth 27.7 ms (three passes over every particle:
  skin, behind, in the skin; size 2 costs the same, so it is the number of quads, not pixels). Streaks 1 added 11.6 ms Blended and
  30 ms True; Streaks 3 with Longest 160: 52 ms Blended. That part is pixels: a streak is a quad up to 320 px long, 2M of them.
  Done: from 400k particles a long (over 6 px) faint streak is drawn one in two at most, twice as strong (`vThin` x 2, y 0.08: kept
  share = opacity / 0.08, at least half; `globalThis.__IIthin = [1, 0]` turns it off for a comparison), and the skin pass (vsP) drops
  particles under 0.05 opacity (fsP could never pass them) and faint streaks. A first try at one in four was faster (Streaks 3
  Blended 52 to 21.6 ms) but the streaks at the rim turned visibly coarser, so it was halved.
  Measured after, same page, thinning off / on: True depth Streaks 1: 49.7 / 43.0 ms (57.8 before both changes); Blended Streaks 1:
  22.5 / 20.3; Blended Streaks 3, Longest 160: 46.8 / 29.4. Two stills two frames apart, off and on, look alike. So a gain of a
  tenth to a third, not a cure: True depth with streaks still costs 15 ms over True depth without.
  Not done, candidates: True depth's three passes (one triangle a particle instead of a quad; the behind / in-skin choice made in the
  vertex shader from a separate skin depth so each pass only bins its own half), streaks at half resolution.
  Step 2, first part, 2026-12-19 (owner: "lets go"). Speed, measured on the Studio through a test bench in the app's browser pane
  (below): a particle whose every corner is thrown off the picture costs next to nothing (2M: 1.4 ms), one that is drawn at all costs
  about 6 ns whatever its size, however few of its pixels pass the depth test, and whether its quad is one triangle or two. So True
  depth's cost was its three passes over every particle. Now (`half` in the frame): the skin goes first into its own half-size depth
  picture (T.skin, pipeline skinOnly, fsP0), and the two colour passes (backPipe / frontPipe, vsB / vsF, layout drawPL2 with the skin
  as group 2) each cull in the vertex shader what is not theirs: `inSkin` asks the nine skin spots round the particle's middle, most
  of them deciding (one spot alone let dark grains through the skin's pin holes). 2M particles, 2048x1536, old / new in the same
  page: True depth 31 / 20 ms, with Streaks 1: 47 / 31 (Blended: 13, with Streaks 1: 23). Silk lost a pepper speckle it had (the old
  per-pixel test split a particle between the passes); Sand shows its dark grains whole instead of dithered. With solids in the scene
  the old passes stay. `globalThis.__IIskin3 = 1` brings the three full passes back for a comparison.
  One rule for what a particle faces (shade, "[one light 2026-12-19]", `massK`): its own surface as far as it has one (formK: 1 on a
  shape, less on a Cloud's veils or round a shape, 0 emitted or in the open field), the rest from the mass round it (the light grid's
  crowding slope, as Form from the mass, which still raises the mass's share on shapes). So a Cloud, emitted spray and free
  particles are no longer lit the same from every side where they crowd. Needs the light grid (on by default). Not done in this
  part: the shadow map fitted to where the mass really is, own-surface confidence falling for a pinned particle dragged off its shape.
  Owner chose "Keep the new lighting" (card, 2026-12-19); stills for The Light, Cloud · Drifting, Smoke, Storm re-approved (565dd08).
  Second part, same day: a particle far off its shape is no longer a side of it (shade: formK x 1 - smoothstep(0.25, 0.7, |hgt| / Rs)
  for surface particles; hgt = GS.a.w = sdf(p), the distance off the surface; the mass takes over through massK). Safety net: only
  Plane · Flowing (2.7) and Galaxy (3.1) moved over the limit, slightly (Disc, Donut, Pearl under it). Still open: the shadow map
  fitted to where the mass is (`half` in the frame's uniforms is worked out from settings; a real fit needs the particles' bounds from
  the GPU, held by `Confluence.render.busy` in drive mode so the stills stay exact, and stepped sizes so the shadow does not shimmer).
  Shadow fit, 2026-12-19 (owner's card: "Approve and build the shadows"; all stills re-approved first, 119337d). Engine: `reachPipe`
  every sixth frame counts a quarter of each receiving emitter's particles (layer.G, distance from the emitter's middle) into 64 bins
  (0.05 to 12.8, 9% steps), read back into `layer.reach` = where 99.5% lie; `engine.reading` > 0 while a reading is on its way, and
  the page's `Confluence.render.busy` waits for it, so stepped runs stay exact (two safety-net runs byte-identical). update(env):
  the map's half width = the settings' size as before (shBase), grown in 15% steps to hold reach x 1.12, at most 4 x, back one step
  a frame once reach is under it / 1.35 (S.shFit). The Pinned + True depth special case (Max distance) is gone. Moved: Sphere · Emit
  (12: the spray counts, the map is wider, the core's shadow softer and lighter), Terrain 1.8, five under the limit. Seen: stills of
  Emit before / after and one of a loose Silk sheet; NOT compared on a sheet pulled far out, not seen moving (a step change of the
  map's size may show as a small jump in shadow softness). Not fitted yet: the light grid (48 cells over 3.1 x the shape) and the
  sim grids still take their size from settings. `window.__CONF_DEBUG = { noReach: true }` turns the measuring off.
  Owner's card the same day: "Spray should not widen shadows". The measure now skips Mode Emit's flying particles (class 0 when
  the sim feature emitM is on; `st.emitM`) and the sparks (index range `S.spark`), passed per reading in `L.reachQ` (drawn[].spray).
  Sphere · Emit is back to its approved still exactly (0.00); only Terrain moved (1.81, faint), re-approved with the faint ones.
  Step 3, first part, 2026-12-19 (truly separate emitters). No built-in preset uses Emitters 2-3, so the safety net got cases:
  `experiments/<slug>/checks/cases.json` [{ name, preset, set }] = settings on top of a preset, two frames after it (stills
  `case-<name>.jpg`); Emitters has three (two emitters; own wind / streaks / sizes; three emitters in Storm with forces switched off).
  The OWN patch is gone: sWind, sWindP, motion, tAtmoK, vFastP are simply not in GLOBALS (each emitter's update works them out from
  its own settings; same numbers as before). Vortices and jets carry which force they are (sVortD.y; vJetP.z, three bits a jet) and
  the kernels skip one an emitter's Feels switch turns off (eMask.x), like every other force; the frame no longer zeroes slots and
  `globalThis.__IIvj` is gone. (Before, a switched-off vortex still drew lines in; now it is skipped whole.) Still shared by
  design: camera, lights, forces, air, as worked out by Emitter 1's update and copied to the others (GSPANS). Not done: Emitters
  2-3 still compute those shared values and throw them away (leave that for the file split, step 4: update() needs cutting into a
  scene part and an emitter part). Hiding: a rule in MOOT's R on a shared key now needs every emitter that is on to agree (votes;
  Emitter 1 no longer decides alone, and does not vote while off if another is on); puts written straight in the loop are as before.
  Sandbox: no page errors, and the hidden sets were the same as before in the four states tried, so few rules were affected.
  Mac check after the first part: 26 presets + 3 cases identical (0.00).
  Step 4, first cut, 2026-12-19 (the file split). `experiments/emitters/index.html` is now 39 lines; the code is seven plain
  scripts in `experiments/emitters/src/`, loaded in order: base.js (helpers, uniform table), shaders.js (fixed WGSL), engine.js
  (createEngine), field.js (makeField: one emitter's sim kernel, shade kernel, update; still 3,860 lines in one closure),
  lines.js, network.js, app.js (panel, presets, MOOT, frame loop). Cut at the old section comments, nothing else moved: classic
  scripts share one global scope, so it runs exactly as before ('use strict' heads each file). `npm run save` (save.js `whole(dir)`)
  puts a page's own `src/*.js` back into one self-contained vN.html; thumbnails.js reads the page through `whole` too. A test
  bench patch now has to fetch and patch the src file it touches. Mac: 29 checks identical after this cut.
  Second cut the same day: the WGSL builders left makeField (they only read the flags F and globals): `src/sim.js` (shape, relief,
  columns, crust, buildSim; 1,850 lines) and `src/light.js` (solids, buildShade; 745), loaded before field.js (now 1,270 lines:
  state, the shape on the CPU, triggers, feature keys, update). Nine scripts. Sandbox: the first ten presets' kernels build to the
  same total length as before. Mac: 28 identical and Sand blank once (alone it then matched three times; the check now tries a
  blank still a second time). Left as it is on purpose: update() is not cut into a scene part and an emitter part. Measured on
  the Mac (normal mode, 1280x800, `CONFLUENCE.PERF`): an emitter's whole update is 0.23-0.36 ms of JavaScript, three emitters add
  0.24 ms to a 2.6 ms frame, so the shared values Emitters 2-3 work out and drop cost next to nothing. The four clean-up steps are done.
  Test bench (nothing in the repo): in the pane, on `…/experiments/emitters/thumb.jpg` of the preview site, fetch index.html and
  kit/confluence.js, replace `window.top.location.search` by `""` and then every `location.search` by `"?render=drive&clean&seed=1"`
  in the kit, inline it, add a <base href>, apply [find, replace] pairs to the page, load it in a Blob iframe: a patched copy of the
  page in drive mode without a deploy. Time old against new in ONE page by a runtime switch, alternating: readings taken minutes
  apart can differ three-fold when the Mac is busy with something else. A first reading after a count change is also off.
- **Preset "Sand · Iridescent", 2026-12-19:** the owner's own look, pasted as a panel export ("Add this as a preset"): Sand at size 3 with
  Iridescence 1.5, Force A an Orbit (two darting copies), no depth of field, seen from further back (view in `after`). The name is a
  placeholder (he gave none). Loads with his values in the sandbox; its still for the safety net is not approved yet.
- **Air and smoke from Particles 3D, started 2026-12-19** (owner's card: "Bring in air and smoke"). Its kernels are copied out in
  `/mnt/project-files/migration/particles3d-air-kernels.txt` (curl, velocity, divergence, Jacobi pressure, gradient, smoke carry +
  MacCormack, light walk, smoke ray march, defaults), so the 3,725-line artifact need not be read again; its JS frame loop (after its
  line 2625) was not read. Plan told to the owner, in stages, each checked against the approved stills (all off by default, behind
  feature flags, so kernels and stills stay byte-identical until a look uses it):
  A. Air: one shared box of air for the scene (3D velocity texture, 64 cells, engine-level like the light grid): curl, carry + forces,
     pressure solve; it feels the particles through a count grid and Forces A-D / wind; each emitter gets Feels › Air (how closely its
     particles follow it: Particles 3D's Follow the air). Controls: an Air group (Curl, Turbulence, Comes to rest, Pressure solve, size).
  B. Puffs: bursts that blast the air outward (and feed Mode Emit births): on their own / on events, through the kit's triggers.
  C. Smoke: a density volume carried by the air, fed where particles are born (the Particles to Smoke blend per emitter), ray-marched
     after the solid particles with their depth, lit by the key light's shadow walk and the light grid.
  D. Its looks as presets (the "Smoke: …" ones need C). Not brought: its own panel, glitch, export, post, camera cuts (later, separately).
  Stage A built 2026-12-19 (not yet seen on a GPU when written): `FN` = 64 cells over the light grid's box (`lgBox.x`). shaders.js
  WGSL_FLUID_SPLAT (each stirring emitter's flowing / pinned / inside particles add their scene velocity, in box widths a second, and a
  count to `FACC`) and WGSL_FLUID (curl, vel, div, jacobi, grad; textures FL.vA (always the current air), vB, curl, div, pA, pB),
  run once a frame after the light grid (engine frame, `o.fluid = { iters }`, layers flagged `stirs`). The air is moved ONLY by the
  particles (drag toward their mean velocity, x Particles stir it) plus Turbulence where they are; forces and wind reach it through
  them. Particles ride it through the page's existing `airAt` (Weight & air: every Mode already reads it, held by Air grip and
  weight): feature `airsim` adds the fluid sample (sim binding 11 `fluidT`), so with it off the kernels are as before. Uniforms flBox,
  flP, flQ (shared, in GLOBALS), eFl (per emitter). Panel: Forces › Simulated air (flair, flstir, flcurl, flrest, flturb, flturbscale,
  flturbspeed, flsolve), Emitter › Feels › Simulated air (efair). Safety-net case "Simulated air" (Storm + air). Sandbox: loads, no errors.
  Mac check of stage A: the air draws (Storm stirred into soft clumps; Sand torn looser), 2-4 ms a frame at 2M. Seven air-off stills
  moved (Sand, Silk, Storm...): NOT the engine. The kit draws a random id per panel group (bundle.js makeGroup), so one new group
  shifted every seeded draw after it. Fixed in kit/render.js: when the panel is made in a render / drive run, the seeded Math.random
  is set to a fixed place (418 draws in = where Emitters' panel left it when the stills were approved), so panel changes on any page
  no longer move seeded motion. Sandbox: the first draws after load are the old build's again.
  Mac re-check after that fix (7b0edf5): 30 approved checks at 0.00, "Simulated air" new (not approved until the owner says).
  Stage B built 2026-12-19: puffs. app.js PUFFS (six at most; puffNow(strength), puffStep on the sim's time; `globalThis.__IIpuffs`):
  a spot within Where they land x Emitter 1's size, a size, a random throw, a blast fading over Lasts. field.js writes them into
  uniforms flE0 / flE1 (box space; shared, in GLOBALS), flQ.z = Ragged; WGSL_FLUID `puff(k, p)`: in `vel` the air inside is set
  outward and along the throw, in `div` the blast makes it swell (Particles 3D's two terms). Controls: Forces › Simulated air › Puffs
  (flprate, flpblast, flpsize, flpspread, flpthrow, flprag, flplen, button Puff); random numbers are drawn only when a puff fires.
  The page now passes `reactions` to the kit (it had none, so Triggers could not fire anything here): Puff of air, Burst, Kick,
  Shockwave, Ripple, Pulse, Strike, Emit a burst. NOT brought: puffs giving birth to particles (Particles 3D's newborns); here a puff
  only moves the air. Safety-net case "Puffs" (Storm + air + 3 puffs a second). Sandbox: loads without errors, off and on.
  Mac check of stage B (088ccdc): 30 approved at 0.00, cases "Simulated air" and "Puffs" new; puffs cost 0.6-0.8 ms; on Sand they
  swell the ball from inside and blow it into arcs; nothing broken.
  Stage C built 2026-12-19: smoke. shaders.js WGSL_SMOKE (`adv`: a 96-cell density texture SMK.a/b (r how much, g how fresh) carried
  by the air + Rises, fading, fed by SMACC (a count of smoke-giving particles, written by the air's splat when eFl.y) and by puffs;
  `light`: 48 cells, the key light's share through 12 steps of smoke), WGSL_SMOKE_DRAW (48 steps through the box at half size into
  T.smk, stopping at the front skin's depth T.skin when True depth drew one, else over everything; premultiplied) and WGSL_SMOKE_UP
  (laid over T.scene before the haze). Smoke runs the air even when Simulated air is 0 (the particles then stir it but do not ride it).
  Uniforms scM (S.model, world from scene), smP, smQ, smL (shared), eFl.y / .z (this emitter gives smoke / stirs). Controls: Forces ›
  Smoke (smoke, smpuff, smthick, smfade, smrise, smkey, smshadow, smamb, smg, smcol), Feels › Makes smoke (efsmoke). Left out of
  Particles 3D's smoke for now: MacCormack sharpening, billow / grain, lifetime, soot / fresh colours, floating lights and the light
  grid lighting it, the smoke shadowing the particles. Safety-net case "Smoke". Sandbox: loads off and on, and a deliberate mistake in
  the smoke shader is caught there (the panel never appears).
  Mac check of stage C (9e5341a): 30 approved at 0.00; smoke draws, no errors, about 1.3 ms; soft, no box edges, in the right place.
  But every particle smoking wrapped a ball in an even grey veil (Sand lost its highlight; nearly all of it sat in its own shadow).
  So: Smoke › Only when moving (`smmove`, default 1, eFl.w: a particle gives smoke by its speed, 0.02 to 0.25 box widths a second),
  the feed halved, the self-shadow's depth a third of what it was. Whether the smoke hides behind the front skin with True depth is
  NOT confirmed yet (compare Blended against True on the Mac). The "Puffs" case still was not the same file two commits running:
  check whether the air repeats exactly before approving any air / smoke still.
  Mac, 789cdeb / 76a9e52: "Simulated air" repeats exactly and its still is approved (owner's card). "Puffs" repeats (127,102 bytes).
  "Smoke" gave 114,141 bytes in six runs and 114,100 once (the first run after a pull; cause not found, could not be made to happen
  again). Depth: with True depth the ball's grains stay crisp under the smoke, with Blended it lies over everything, so the cut works;
  the grey over the front is smoke that really is in front. A hard upright edge in the Smoke still was the box's wall (Storm's
  particles reach past it and fed smoke right up to it): the feed and the drawn smoke now fade to nothing over the last tenth of the
  box. Smoke costs nothing measurable at 2M; Silk is slow by itself (80 ms a stepped frame at 2M), not from the air.
  (That edge was NOT the wall: it is the flat side of Storm's own speck field, which the smoke rising off it keeps. It turns with
  the camera and mostly goes with Rises 0. The wall fade stays, harmless.)
  Puffs / Smoke stills had two outcomes run to run: the kit's stepped clock started at the real load time, so sums of 1/60 s steps
  rounded differently and a 0.3 s puff lived 18 or 19 frames (app.js puffStep). kit/render.js: the virtual clock starts at 1000 when
  rendering or driven, and an MP4 render's warm-up ends on a whole ms. Approved stills did not move with a fixed start (Mac, start 0).
  Stage D started 2026-12-19 (owner: "lets do it"). Particles 3D's 28 looks are all dust or smoke BORN INSIDE PUFFS and carried by
  the air (notes: `/mnt/project-files/migration/particles3d-presets-notes.txt`: where its panel, defaults and PRESETS sit, its key
  names). So Mode Emit got: Born in puffs (`fempuff` on, `fempuffrate`; sim feature emitPuff: a dead particle waits unseen with life 0
  and is born inside a puff that is blowing, sEmitM3.z) and is carried by the simulated air (feature emitAir, eFl.x x 4 /s); Lifetime
  to 30 s. Mac: builds, 33 checks 0.00, air carries Emit's particles (they stay one billowing mass). base.js `P3D`: the looks kept in
  Particles 3D's own names over its defaults (DEF: several are GUESSES, its light and colour defaults were not read), turned into
  this page's settings by one rule (`turn`), six so far: Dust · Ember / Backlit / Ash / Chalk, Smoke · Ember / Ink. Not seen yet.
  Second try the same day (Mac stills: the old sphere stayed at the start, one puff every 5 s with the first at 5 s, small puffs, light
  not readable): its real light and colour defaults read from its panel (DEF); light now maps exactly (View space, Direction = Comes from,
  Height = atan(Faces us)); Light › Height goes down to -89 (below 0 = behind the form); aniso → Backlit glow (scatter x2); speeds in box
  units x 3.1 (femspeed, flpthrow x 0.5); puffs x1.3 and blast x1.5; zoom x1.3. A Particles 3D look clears the puffs and fires the first
  on the next step (onPreset: puffAcc 0.999). When Born in puffs switches on (its kernel running), the layer restarts (st.bornPuff) so
  everything flying waits for a puff. Smoke · Ember showed a faint large circle: not looked into yet.
- **Cloud and drawing fixes, 2026-12-19 afternoon** (owner's Cloud JSON: a straight line, a black pocket, an arc). Straight line = the Cloud's
  Deep field: deep grains were spread evenly from 1.2 to 3.8 x Depth, so an empty sheet and two flat planes, seen side-on (Spin) as lines;
  now bell-shaped 0.5..3.8 (sim.js cloudHome). Also a Cloud no longer wraps at its box (reborn inside). Black pocket = True depth's half-size
  skin: grains under 1.5 px left holes (skin pass now draws each at least 1.5 px round, vsP0), and grains whose nine skin spots disagree are
  drawn in both passes and split per pixel by the skin (fsB / fsF, skinBGL visible to fragments). With that the one-pass drawing costs about
  the same as the old three passes on the Mac (Silk 2M ~57 ms both): its speed gain is gone, correctness first. The arc at upper left goes only
  with the owner's Force 1 (Grab) off: probably its reach, not looked into. Tried and undone: a lens-shaped cloud, flipping a grain's facing
  toward the mass (both moved many stills, fixed nothing). Speed glow made ~4x gentler (Storm was burning out to white).
- **Speed glow, 2026-12-19** (owner: glow on particles past a speed, iridescence the same way, and the glow a real light): Look › Speed
  glow, per emitter: spdglow (Glow when fast), spdcast (Light it casts), spdiri (Iridescent when fast, needs Iridescence), spdCol. Fast =
  Colour › Fast means (fastat, now shown for these too). Shade feature `spd`: spdK = smoothstep(0.6, 1.6, speed / fast); a fast one is
  lit like a glowing second kind (spdE added, own shading x 1 - 0.6g, a little larger), its glow goes into the light grid x spdcast
  (popCast and glowAny include it), iridescence x mix(1, spdK, spdiri). Uniforms: vFast.rgb = colour (w stays 0), vFastP.yzw. Safety-net
  case "Speed glow" (Storm). Sandbox: compiles (a deliberate mistake there is caught); not seen on a GPU.
- **The smoke's full detail, 2026-12-29** (owner: the smoke was not as detailed as in Particles 3D; branch `claude/project-thread-xjju9j`): shaders.js WGSL_SMOKE (adv = carried, adv2 = MacCormack + feed, thinning, lifetime, ageing;
  four channels: how much, fresh, grain, age x amount; sdens() opens the billows), WGSL_SMOKE_LIGHT (64 cells: key and point lights through smoke and particles; its second texture shades the particles, shade feature `smk`, binding 14), WGSL_SMOKE_DRAW (cubic lookup, 0.75 steps a cell).
  Grid = Fineness `smgrid` (160, a phone 96; engine.js smokeGrid makes the textures only while there is smoke, and anew when smoke switches on or a preset is picked). Controls Forces › Smoke: Detail, Life & colour, Light, Shadow, Material; Puffs › Lobes. All in Particles 3D's own terms; P3D `turn` takes them over, less light (`lit` per look), swell x 0.25, curl x 1.35.
  Swell is what makes a cloud a smooth ball: keep it low. The smoke is drawn at half size on large pictures, up to full size on small ones. Mac Studio, 3840 x 2400, Smoke · Ember, a stepped frame: 42.5 ms before, 46 now, 49 at 192. Live 60 a second in a window.
  Fifteen looks without smoke or puffs compared old against new on the Mac: identical; looks with puffs differ by rounding only (Storm + puffs 1.2, under the limit). The smoke looks' stills in checks/ are the OLD smoke: approve new ones with the owner's OK.
  Fine wisps (same day, owner: "a bit soft, like low res" up close: the grid was the limit, a cell is 20 to 40 px there). Smoke > Detail: `smwisp` (0 = as before), `smwispsize`, `smres` Drawn at (smokeSize in shaders.js: quick / fine / full).
  A repeating pattern (wispNoise, 64 cells) is looked up where the air has carried it from: WGSL_SMOKE_DRIFT keeps that way in two volumes, each laid out afresh every WISPT s while the other shows (uniform flR.z rounds, .w which restarts).
  opened() lets it eat into the density, `relief` lights each lump by what lies a cell toward the key light. Sizes finer than a pixel fade out (smI2.x), the finest comes in only up close. With wisps on the cubic lookup is skipped and steps are halved: a step that changes size inside bright smoke shows as a hatch.
  Mac Studio, 2048 x 1536, Smoke · Ember, a stepped frame read back: 32 ms without, 45 with, 52 filling the picture (55 and 90 before it was made cheaper).
  Behaves as the original since 2026-12-29 (owner: "it really behaves completely differently"): its puffs came out about 20 times too weak, thrown any way, from too wide a source, and the smoke was not stirred by Turbulence.
  Puffs › Blows (`flpkind` even = as before, the default | burst = Particles 3D's own: 3 (1-t)^2 / length x 5 x Blast, throw dying with it), `flpaim`, `flpvary` (1 = any way), `flptaper`, `flpirr`; smoke `smlift`. Per puff in uniform flE2; vel reads the smoke (binding 6).
  In P3D `turn` the smoke looks now carry the original's own numbers (curl, swell, blast, throw), no conversions but the box (3.1); only their light is set by eye (key x 0.5, inner light x 1.8, wisps 0.35). The Dust looks still blow evenly.
  To compare again: the original runs in the sandbox's Chromium (software WebGPU) when its canvas context is replaced by one that hands out an ordinary texture, read back with copyTextureToBuffer, and its clock is stepped; about 2 s a step. A real canvas loses the device.
  Seen once or twice: the first stepped run after a code change had its puffs elsewhere (other random draws); the next runs repeat. NOT checked: Safari, a real phone, an MP4, the studio's Emitters layer, `npm run preset-check`.
  Panel since 2026-12-29 (the owner: smoke does not belong under Forces): tab `smoke` "Smoke & air" (Smoke, with sections Cloud / Quality / Detail / Life & colour / Light / Shadow / Material; Puffs; Simulated air). "Forces › Simulated air / Smoke" in older notes = there. No key moved.
  Quality: `smq` draft 96 quick / good 128 fine / high 160 fine (default; a phone draft) / ultra 256 full / own (then `smgrid`, `smres` count). `smrender` on = Ultra for every frame of a video (MP4, project, studio: core/page.js sets C.render.final; a phone High). All four are kept by presets.
  Always go through smokeQ(P) (shaders.js), never P.smgrid. Stepped stills (`?render=drive&clean`) stay at the quality set, so preset-check does not change.
  The first puff comes at once now (puffAcc rests at 0.999; a short video of Ember used to be empty), so the still case-puffs needs approving anew. Checked on the Mac: the four levels give the same cloud, finer each step; two short MP4s (Ultra on / off). NOT: a studio or project video with it.
- **Next, in order:** (2) Move Particles 3D's air and smoke in. (3) Old looks
  as presets (7 in Spiral, Metamorphosis in Wave, 28 in Particles 3D, Wisps in Smoke); Spiral/Wave ones need testing, colour keys were renamed
  when they moved into each emitter. (4) Save v2, preset thumbnails (`npm run preset-thumbs`, real GPU).
- **Presets, learnt the hard way:**
  - Base presets (2026-12-15, after The Light, named "Shape · Mode": Sphere Flowing/Still/Lines/Emit/Swarm, Plane, Disc, Donut Flowing,
    Box Still, Cloud Drifting): only Mode, Where and Shape set, the rest defaults. Not seen on a GPU; no thumbnails yet.
    The Mode auto-switch (Inside/Cloud/Around) now waits a tick, since a preset sets Mode, Where and Shape one after another.
  - `keep` (createPanel) stops presets setting `lcount`, `e2_lcount`…, `pmode`, `pstr`, `prad`, `rscale`, `mspeed`. The looks depend on count
    (a swarm of strokes needs 32k, smoke 1M), so `onPreset` sets them afterwards from its `after` map, for built-in names only. Counts are
    written for a desktop (index 6 = 524k) and capped at one step over the device's default.
  - Loading a preset also sets the default `cposx/y/z`, whose onChange (`camFromPos`) rewrites orbit, height and zoom. `onPreset` sets the
    whole view again, last. Saved presets of the owner's own are not handled (untested).
  - Colour keys return null from `panel.spec(k)`; test `k in panel.snapshot()` instead.
  - Lines → Traced flow came out nearly black with voids; the presets use Bent lanes. The Fountain's root sits below the target: frame it
    with `cty` -0.55 and zoom, not `epy`.
  - Emitters II's "Smoke" is a way particles drift (best on Shape → Cloud), not the simulated smoke of Smoke 3D.
- **Seeing it:** this page is WebGPU. In the cloud sandbox SwiftShader builds the panel (flags `--enable-unsafe-webgpu --enable-features=Vulkan
  --use-vulkan=swiftshader --use-webgpu-adapter=swiftshader`), but screenshots and `C.render.grab` are black and a frame takes seconds at real
  counts. The presets were tuned on the Mac: open the preview with `?clean`, drive `Confluence.render.panel` (`applyPreset`, `set`, `snapshot`)
  and take screenshots. GitHub Pages serves a page for up to 10 minutes after a deploy (a new query string does not get past it).
- **Deploys:** `actions/deploy-pages` sometimes fails with "No artifacts named github-pages" seconds after a successful upload (three times on
  2026-12-09). Re-running the same run fails again; `gh workflow run pages.yml --ref main` works.

## Time Blocks: video with stopped blocks (`experiments/time-blocks/`, 2026-12-10, on branch `emitters-merge`)

The owner's idea: a video plays; random squares/rectangles of it stop while the rest goes on; after a hold a block either runs fast
for X frames until it has caught up (then it is gone) or plays on at normal speed and stays behind for good; a network joins the blocks.
Name and slug are placeholders. v1 = the first build; v2 (2026-12-10) = with everything below.

- **Video = the kit's Sound file.** audio.js takes `video: true` from createPanel (VID): its player is a `<video>` (not in the page),
  video files are accepted (drop, Load), `C.sound.el()` gives the element and `C.sound.pick()` opens the file picker. So the Sound tab's
  scrub bar, volume, hits and IndexedDB keeping all work on the video; the bar's Sound switch = the video playing. Videos over 400 MB get
  no waveform. Other pages are unchanged.
- **Engine (WebGL2):** each new frame (requestVideoFrameCallback, else currentTime changing; 30 a second at most) is drawn into a ring of
  the last N frames (array texture H; size from Video › Memory: Block sharpness 540/720/1080 short side, Remembers 2/4/8 s, capped at
  900 MB, 280 MB on small devices; the note there says what it got). The live picture is the video texture at full size. A block
  {x, y, w, h as shares of the video, state hold|catch|lag, f0, left, delay, step} draws a piece of one remembered frame; everything
  counts in remembered frames (stepBlocks), so Pause stops it all. A new block stops what is showing at its middle (under a late block it
  starts that late: delays pile up, up to the memory). A late block wholly covered by a new one is removed; over "At most", the oldest
  late block catches up.
- **Ease** (Timing › Resume, `ease`, 2026-12-10): on release a block ramps from still to normal speed over round(ease × 8) frames (its delay
  grows a little: b.ramp), and a catch-up follows a smoothstep (b.d0, b.k, b.cx) mixed with the straight line by `ease`. 0 = as v1.
- **When:** On their own (rate), On the beat (panel.beats()), Sound hits switches (read from `C.sound.hits()` counts, no Triggers rule
  needed), bar Freeze (F) / Catch up (C) / Clear (X); events freeze, resume; reactions freeze, catchup, clear.
- **Network + labels:** a 2D canvas (drawNet) uploaded as a texture and blended on top, so the kit's effect layers see it. K nearest
  within reach; Straight / Right angles / Curved; lines erased under blocks; a new line draws itself in.
- With no video a moving test card with a frame counter plays (also what the thumbnail shows).
- **Second pass (2026-12-10, working copy only; v1 is the first build; storageKey time-blocks-2):**
  - After the hold (Timing › Resume): weights wcatch / wlag / wrev / wloop / wstut (pickThen) replace resume + lagshare. rev: one frame
    back per frame (delay += 2) for revlen, then catch-up; loop: delay += L after every L frames, loopn times or until the memory ends,
    then catch-up; stut: each frame stays stutlen frames, stutn jerks, then catch-up.
  - Lands (lands any/motion/bright): each remembered frame is also drawn 32x18 and read back (A.lum, A.mot); hotSpot() picks a cell by
    weight cubed inside the visible part. Only read while Lands is not Anywhere.
  - Shapes: circle (shader discards outside, b.circ), band (full visible width), strip (full height), any. rectOf(b) = where a block is
    now: drift (b.dx/dy along b.ux/uy, bounces at the video's edge; carry = it shows the piece it started on) and grow (while held).
  - Late look in FS_BLOCK: uLook bw/tint/neg x uAmt (lamt, lby = scaled by lateness up to 2 s), lzoom, lmirror (through the UV rect).
  - Cascade: queue [{at, r, d, left}], runQueue(): the same rect shifted one size along d every casct, until off the picture.
  - Draw on the picture (draw): pointerdown makes a manual block (held while down, released on up); a click = spawn(at).
  - Network: nfade (by the two blocks' delay difference, gone at 2 s), pulses (b.pulse = clock on stop and resume; a dot runs along
    each of its lines over nptime; at(t) per line style).
  - **MP4 render with the video:** render.js `C.render.gate(fn)`: fn(t) before every frame (warm-up too), a returned promise is awaited.
    audio.js (RENDERING && VID): makes a muted `<video>` from the kept file (S.rel, given by C.sound.el()) and its gate seeks it to
    `C.render.soundAt().pos` (mod duration) and waits for `seeked`. `untaken: () => VID`: with no take the file plays from its start.
    The page uses currentTime changes (not requestVideoFrameCallback) while rendering. A replayed snd-hit now also counts in
    C.sound.hits(). Checked: a 2 s render of a made-up webm, frames advance, blocks and network in the MP4 (Chrome, software GL).
    Without a take there are no sound hits in a render (hits come from a take). Seeking every frame is slow on long GOP files (untested).
- **Third pass (2026-12-10):** on a grid blocks never overlap (makeRect: the free places for the size, nearest to the hot spot if any;
  else the size halves; else no block and the oldest late block catches up to make room; a cascade stops at a taken place). Drift can
  still slide grid blocks over each other. Mirrored is a share of the blocks (`lmir`, each block's b.mh). storageKey is time-blocks-1
  again with `migrate` (resume/lagshare -> the weights, lmirror -> lmir), so settings and own presets saved on the first build come back.
- Video › Behind the blocks (2026-12-10): `bgamt` (the live video's strength, 0 = only blocks) over the colour `bgcol`; preset Only blocks.
- A preset clears every block and cascade first (onPreset); the video keeps playing where it is.
- Video › Effects › Effects reach (`fxon` all/video, 2026-12-10): Only the video = blocks and network stay clean. The engine context is
  alpha: true; the frame draws the blocks + network first on nothing, copies them (drawImage) into the 2D canvas `#top` (fixed, z-index 1,
  after the glitch overlay in the page, so above it; under the Tracker's canvas), then draws the video alone into `#c`, which the kit's
  layers read. So Glow, Tracker targets and every other layer see only the video then. render.js takes `#top` as a layer (fixed size, MP4).
- Placement (2026-12-10): `place` free / grid / grow / split. Grow (on the grid's cells, never overlapping): the free cell touching a
  block nearest the middle (or the hot spot; `sprawl` adds chance) is the anchor, its distance scales the size (`gfall`: smaller or larger
  outward), and the block must hold that cell. Split: cutUp(vis) cuts the part on show in halves/thirds (`sodd`) down to Smallest..Largest,
  finer toward the middle (`sfocus`); a block takes a whole free piece; a new cut when the settings or window change or all blocks are gone.
  Presets Sprawl and Cut up.
- Outlines sit on the block's edge, half in and half out (quad widened by uPad = half the width), so touching blocks share one line.
- **v2 saved 2026-12-10** (everything above). Added just before it:
  - From the past (`past` share, `pastlen` s): such a block's f0 is a random earlier remembered frame (kept at least its hold above the oldest).
  - Shatter (`shat` cuts, `shatoff` s; not circles): addBlock builds b.stages (stage k = k cuts; leaves [x, y, w, h, off] in shares of the
    block, off = time offset in units of shatoff); while held b.shk grows with the hold; drawn as that stage's leaves, each its own frame;
    after release b.heal counts down (0.45 s) and the stage and offsets shrink back to one piece. The block stays one block for layout and network.
  - Echo (`echo` count, `echogap` frames, `echoop`): each block (each shattered piece) drawn again from k × gap frames earlier, blended, fainter.
    FS_BLOCK has uA (alpha); the draw goes through piece(sub, frame, outline, alpha, flash).
  - Presets Shatter, Collage, Echoes.
- **Not checked:** Safari, real footage with sound, long or 4K files, the feel of any of the motion (sandbox runs at ~20 fps).

## Testing

- Use Playwright (`require('playwright')`) against `npm run serve` or `scripts/lib/server.js`:
  click through the gallery, open experiments, check for page errors, take screenshots and look at them.
  Check a phone size (390×844) as well as desktop.
- Thumbnails launch Chromium with SwiftShader (software WebGL), so they work without a GPU.
  Frame rates measured that way mean nothing.
- `npm run safari-check` (on the Mac; scripts/safari-check.js) opens pages in the real Safari and gathers stills, errors, frame rates and 2 s videos in check-shots/safari/, without steering the browser. LIST in it says what is opened.
- WebGPU experiments (tunnel, gradient, dust, voids-ii) can't render in the cloud sandbox: SwiftShader's
  WebGPU loses the device, and screenshots come out blank. Their panels can still be tested there.
  Thumbnails and visual checks need a real GPU: `npm run thumbs -- --gpu` (a visible window, on the Mac Studio).
- Particle Field loads three.js 0.170.0 from cdn.jsdelivr.net.

## Open offers, not yet decided

- Splat Tide, scenes of 100 million points (2026-12-26; the owner likes the idea: "let's wait for now but keep this idea"; don't start unasked). His two wishes: draw only what
  the camera sees, and fewer, larger points far off. Today followPoints does both simply, but the whole file is read into memory and thinned to 6M splats (a phone 2.5M).
  Plan: prepare once into boxes inside boxes (an octree: coarse in the big ones, finer detail in the small ones); fetch the boxes in view by their size on screen, drop those left behind;
  a fixed budget of points a frame (guesses, not measured: 8M on the Mac, 1 to 2M on a phone); later skip what walls hide. Renders wait for full detail on every frame. Points first; Splats need sorting, so a
  smaller budget. First for files opened from his disk (read in pieces, nothing uploaded), tested with a made-up 100M scene. About 1 GB packed: too big for GitHub Pages, a public one needs other storage.
  Still to ask him: which real scan or scene, its file type and size.
- A GitHub Actions check that opens the live site after each deploy and screenshots it.
- Removing the personal email from the first commit (see above).

## Light Leaks, and the shared Smear and Rays layers (2026-12-19, branch `claude/project-thread-x1s9h0`)

- `experiments/light-leaks/` (placeholder name): a prototype after two reference reels the owner sent: pixel.flux "dive" (film light
  leaks: plain bright shapes dragged out, huge bloom, white cores falling off to orange and red, prism fringes, stars, dust, grain) and
  hassionking "From Paths to Light" (an After Effects breakdown: plain white circles and curves turned into a ring of light with blue
  god-rays). The page draws ONLY the sources, in one fragment shader (plain WebGL 1): Style leak (lk_shape bars / block / frame /
  streaks, lk_w, lk_h, lk_n, lk_gap, lk_t px, lk_edge, lk_lean) or paths (pa_n rings, pa_size, pa_scatter, pa_w px, pa_arc, pa_wob,
  pa_drift, pa_spin), a halo, a hot core, flicker, stars and dust (specks()), five colours (c_bg, c_light, c_deep, c_hot, c_alt).
  `seed` = the variation (bar Variation, key V; Motion › Cuts: cutevery beats, cutshape). Everything that makes it look like light is
  the shared stack. Since presets leave gx_ keys alone, the page sets them itself: STYLE_FX[style] {on, off, v} is applied (applyFx:
  panel.set on the gx_ keys, setLayers edits gx_pat's m / lv) when Style changes, on a built-in preset (plus its `fx` / `layers`), and
  once on the very first visit (localStorage 'light-leaks-fx'). v1 = the first prototype.
  Its thumbnail was taken by hand without `?clean` (bar hidden by CSS, the Paths preset), since `?clean` skips the effects overlay
  and would show bare lines; `npm run thumbs -- --all` would replace it with the bare version.
- Smear layer (glitch.template.js): 'lsmear' in LAYERS (LAYK smear, LAY.smear), just under Rays and Prism until moved; tab 'post-smear';
  no chain: gx_smon. The bright parts (gx_smthr) dragged along a line and laid back over the picture as light (1-(1-c)·exp(-a)), so the
  picture stays sharp underneath: gx_smamt (x level), gx_smlen px (x PR), gx_smdir deg (90 = up), gx_smway both / one, gx_smsoft
  (how fast it fades along its length), gx_smtint.
- Rays layer: 'lrays' (LAYK rays, LAY.rays), after Smear, under Prism; tab 'post-rays'; no chain: gx_ryon. God-rays: the bright parts
  streaked away from a point: gx_ryamt, gx_rylen (share of the way to the point), gx_ryway out / in / both, gx_rytwist deg (the rays
  curl round the point), gx_rycx / gx_rycy (-1..1), gx_rythr, gx_rytint.
  Both: smPass / ryPass with FS_SM / FS_RY (shared head FS_LK), two passes each through a texture of their own (eng.lkT): 32 even
  steps over the whole length, then that spread over one step with 12 jittered taps, so no steps or noise show. Off by default
  everywhere, kept by New recipe like Glow.
- Prism now takes 21 taps (was 7): on thin bright lines a wide spread showed the seven copies one by one.
- Checked in the sandbox (Chrome, software GL, desktop and 390x844): Light Leaks, Plasma Drift with both layers on (chain), its v2
  (no chain), Ribbon Light, the gallery. Not on a real GPU or phone, not Safari, the movement not judged (the sandbox runs at ~20 fps).
- Animation pass (2026-12-19, the owner after the first preview: the right idea, make it more animated; storageKey light-leaks-2, flag
  'light-leaks-fx2'; v1 is the still first prototype). Page: Motion › Restless `live` (bars slide and stretch, streaks grow, shrink and
  flicker one by one, block / frame stretch, rings swell), Sway stronger, Cuts › `cutevery` default 2 bars and Ignites `ignite` (uCut =
  seconds since the variation began, cutT: it starts small and far too bright, then settles); Leak › Travels `lk_travel` (the shape
  slides through the picture and wraps, uM.x); Paths › Dive `pa_dive` (rings fly outward: s = fract(c + phase) sets radius, scatter and
  a fade in / out; uM.y, uM.z) and Draws in `pa_draw` (arcs grow round after each variation). Presets Sweep, Falling in.
  Layers: Smear › Moves gx_smmove (direction sways, length breathes) and Rays › Moves gx_rymove (twist sways, length breathes, the point
  wanders), both on performance.now, default 0. Checked as timed frame sequences in the sandbox; the feel not judged (11-20 fps there).
- Beat pass (2026-12-20, the owner: faster, more beat driven, and the effects themselves should change: how far and wide the smear and
  prism go). Layers (template, helper bt(pre) + beatRows): Smear, Rays, Prism and Glow each got an "On the beat" section: <pre>kick
  (a kick each beat that falls away: smear length, prism spread, rays length, glow amount), <pre>jump (each beat its own random size
  and direction, held), <pre>every (½ beat / beat / 2 beats / bar), keys gx_smkick… gx_prkick… gx_rykick… gx_gwkick…; all default 0.
  Prism › Moves gx_prmove (spread and direction drift on their own); Smear / Rays Moves run 2.2x faster.
  Page (storageKey light-leaks-3, flag 'light-leaks-fx3'): tempo 120, Speed 2x, a cut every bar; Motion › Beats `beat` (the light
  pumps each beat, added to uPulse) and Jolts `jolt` (uJ: each beat a new random offset and size for the leak; the rings lurch forward).
  STYLE_FX switches the layers' kicks and jumps on. Checked as frame sequences in the sandbox only; the timing against music not judged.
- Circles pass (2026-12-20, the owner: the circles reel is more complex than what we built; storageKey light-leaks-4, flag
  'light-leaks-fx4'). Page, Paths: Laid out `pa_lay` nest (each ring inside the one before, touching it at one point, rolling round) /
  chain ("Touching": a row, each touching the next from outside) / scatter (the first build's, laid out in the shader). Nested and
  Touching are laid out in JS once a frame (layRings → uR[8] x, y, radius, show; uQ[8].x the bright side's angle); Dive there = the view
  sinks toward the innermost ring and back. `pa_solid` (share of rings that are dark discs hiding what was drawn before them, and the
  stars: vis), `pa_cres` (lit from one side: heavy there, thin opposite; the side is where two rings meet), `pa_glint` (a hot point and
  a thin flare there), `pa_wmix` (thin and heavy lines). Presets Paths, Two moons, Eclipse, Inside the rings, Smoke; the older ones
  carry SC (scatter, no discs). STYLE_FX.paths also switches on Self displacement ('ldisp') in its new Smoke mode.
  Self displacement › Mode Smoke (gx_sdmode 'smoke', FS_SD m = 3): last frame carried along slow swirls (a noise field on performance.now,
  swirl size = Scale x 24 px), a steady pull along Direction and round the picture's own bright edges (Twist), softened a little each
  frame, kept x Trail; the new frame is laid in where brighter (max). Other modes unchanged. Known: stars get dragged into short dashes.
  Checked in the sandbox only (stills at 10-20 fps; the smoke's speed depends on the frame rate, so it will run faster on a real GPU).
- Slow rings pass (2026-12-20, the owner: more control over the rings' motion, more slow motion; storageKey light-leaks-5, flag
  'light-leaks-fx5'). Paths › Movement: Pace `pa_pace` (the rings' own clock = Speed x Pace, default 0.3; drives roll, dive, turn,
  swell), Position `pa_pos` (by hand: adds to the roll and to the dive's phase; meant for an LFO, macro or sound), Roll (`pa_drift`,
  renamed), In step `pa_same`, Turn `pa_turn`, Swell `pa_swell`, Change takes `pa_morph` (s), Soft jolts `pa_glide`. Nested and
  Touching rings now keep state in JS (RS[i]: ang rolls on, at / off / rat / sol / w / br eased toward what the seed asks), so a new
  variation glides there instead of jumping; uQ carries (bright side, solid, line weight, brightness) and the shader's hashes for
  laid-out rings no longer follow the seed. With Change takes > 0 the rings don't redraw (Draws in) or shrink (Ignites) on a cut.
  Scattered is as before apart from Pace. Presets Slow machine, By hand; Paths cuts every 4 bars. Checked as frame sequences in the
  sandbox (a variation change glides, Position drives the rings with Pace 0); the feel not judged.

## Merge of 2026-12-20 (branch `claude/project-thread-bjnuqj`, published to main the same day with the owner's OK)

- main + `claude/project-thread-xxfn6z` (Threshold, shared FX panel on the seven migrated pages, Tracker's own targets) +
  `claude/project-thread-x3k732` (Emitters: air, puffs, smoke, Particles 3D looks, preset-check stills) + `claude/project-thread-x1s9h0`
  (Light Leaks, shared Smear and Rays layers). Only the built kit files conflicted: settled by `python3 scripts/glitch-port/port.py` then
  `npm run kit` (never by hand). Site check in the sandbox: all pages fine (Corridor, Threshold, Particle Field with three.js served locally).
- Not run after the merge: `npm run preset-check -- emitters` (needs the Mac's GPU). Known open: a faint arc on the Cloud in Emitters.
- Left out: `claude/project-thread-a47n1o` / PR 3 (the same change is in xxfn6z), `spectrogram-chain` (already in main another way),
  Cross Nebula (`claude/focused-davinci-owowrt`), `charge`: not judged finished. (`word-sound` and the Corridor pass below were merged into main on 2026-12-22, with the owner's OK.)

## Corridor pass and the Smear / Rays fix (2026-12-21, branch `claude/project-thread-0jvqxs`)

- Smear and Rays (glitch.template.js smPass / ryPass) kept ONE old frame on most pages: their first pass left the sampler uB pointing
  at the texture it was drawing into (still bound from the frame before), so the browser dropped the draw ("Feedback loop formed
  between Framebuffer and active Texture") and the second pass spread a stale picture. Light Leaks hid it because other two-texture
  layers rebound that unit. Now the first pass binds the picture to uB as well. Any new two-pass layer: never leave a sampler on the
  texture being written, even if the shader does not read it. Checked on Corridor, Light Leaks, Plasma Drift, Ribbon Light (no GL errors).
- `experiments/corridor/` working copy (the owner's list; v1 untouched, all of this saved as v2 on 2026-12-22; Word Field with Reacts to sound = v3 the same day):
  - The neon run is gone (keys neon… unused).
  - Motion: Travel Forward / Reverse (`dir`; REV(), nearZ() / farZ(): in reverse the hallway is built just behind the viewer, flows
    past and is kept out to z +290, the camera looks down +z; pulse and sweep z are mirrored; bar pad and reaction Turn round),
    Constant roll (`rollSpeed` deg/s, summed in S.spin). Width goes to 140, Blocks across to 16.
  - Ambient block movement: each block rests, glides to a new place with a soft start and stop (ease5), at its own pace (MOTION
    movedBy(wp, seed, axis); moved() = the attribute's). It was one sine per block.
  - Lens: Depth of field (`dof`, `dofFocus`, `dofBokeh`: Threshold's 64-tap gather, dofMat into rtDof) and Haze (`haze`, `hazeDepth`,
    `hazePatch`, `hazeCol`: air that lights up with distance, in the same pass). Both need the scene's depth texture (needDepth(), as
    Glow by depth), which costs multisampling. Depth comes from the solid faces only, so network lines in the open air take the
    depth of the wall behind them.
  - Dice: the walls draw from their own seeded streams (mulberry, `rand` swapped in fillWall / growLinks; SEED; dots have dice of
    their own from the block's seed). Each chunk keeps a checkpoint (ck: rng, rng0, lanes, span). A changed setting no longer deals a
    new hallway: NEEDS[k] = 'net' (regrowNet: the network only), 'soft' (regrow: same lanes and dice: grid size, corners, dots, block
    lengths, steps, the path), 'shape' (lanes stretched: width, height, balance, corner, movement range), 'cut' (lanes cut afresh
    with the same throw: blocks across…), 'full' (direction). Only Rebuild (R), Randomise and a new seed deal a new hallway.
    Checked by screenshots while paused: change and change back gives the same picture.
  - Network (was Links): a chosen corner joins its `netK` nearest corners between a third of `netReach` and `netReach` away
    (`netLoose` = any within reach), on the walls `linkPair` allows (Sides / Floor & ceiling / Opposite / Any / Along a wall); no
    link twice (LINKS.seen). Lines `netStyle` straight / right angles / hanging (`netSag`), aT 0..1 along the link; `netWay` flash /
    draws across / pulse; each flash group on its own clock unless On beat; nodes (`netNodes` px, nodeMat); `netCol`. Each end rides
    its own block (aSeed2 / aAxis2). linkSkew is unused.
  - Checked in the sandbox only (software GL, desktop and 390x844, stills): no errors. The feel of the easing, the reverse travel,
    the network's timing and the depth of field on a real GPU are NOT judged.
  - Later the same day (owner: a wet floor; and the haze should react to the flashes, "making lighting more realistic"):
    Haze is lit by the picture's own bright things: compMat adds (glow + halation + veil blurs) x (0.3 + 0.7 x how much air lies
    before the wall there, from the depth texture) x `haze` x `hazeLit`, so a flash colours the air round it; the veil blur runs
    whenever that is on. `hazeAmb` = the old even glow in `hazeCol` (dofMat), default low.
    Wet floor (Faces › Wet floor: `wet`, `wetRough` streaks, `wetRipple`, `wetPuddle`): the scene is drawn once more at half size
    into rtRefl with the camera's matrix mirrored in the floor's plane under the camera (leaning with the twist; the floor wall's
    chunks hidden for that draw, U.uRefl null so the picture being drawn is never bound), and fillMat adds it on the floor's
    up-facing faces by screen position, rippled (noise on the floor's own place, wp.z - uTravel), smeared along the screen's up
    (uUpS) and masked into puddles. Blocks that step up reflect as if at floor height (a small offset, hidden by the ripples).
    Preset After rain. Stills only in the sandbox (desktop, phone, inverted, reverse with twist): no errors.

- Light streaks and End wall (2026-12-30, branch `claude/project-thread-ihnwaz`, after a photo the owner sent: blue lines of light along a wall, a spectrogram at its end, a floor like a mirror; working copy only, no version saved): new tab Streaks, both Off by default
  (older presets are the same to the byte). src/streaks.js: GLSL streaks() (four layers of lines by height on the wall, each no thinner than a pixel; used by fillMat and by endMat, so the lines run on round the corner), heard() (a ring of 256 columns x 128 slices of the sound,
  40 a second), sound() (generated track / microphone, else the file's own spectrum where it plays, else made-up calls on the tempo), captions(). The end wall stays `endDist` ahead; "Sound runs along" = how long a sound takes to come from it along the walls.
  Each fill vertex now carries its place in the cross-section (aCross). With no edges, grid or edge flash drawn, polygonOffset is off (else the blocks' ends peep through the joints as black lines). Motion > Stand aside (`aside`). Presets Blue room, Light tunnel, Red shift (STREAK_ROOM = what they share).
  Checked in the sandbox: stills, phone size, Invert, Reverse, twist, a made-up beat file, a short MP4. NOT: a real GPU, Safari, a real phone, real music, a video with a file in it, the motion judged by eye. The studio's Corridor has it too since 2026-12-31 (below).
  Moving up (same day, the owner: bands that move up, by translation or growing, at different speeds): Streaks > Moving up, motion() in src/streaks.js. Rise `stRise` (m a second; each of the four layers of lines is split into three lanes with a speed of its own, PACE; counted in lines and
  wrapped at 4096, so it stays crisp), Swell `stSwell`, Growing bands `stGrow`… (eight, places and lengths from their number), Different speeds `stUneven`, Moves with the beat `stPush`. All at 0 = the picture of before, to the byte. On in the three presets. Checked as frame sequences in the sandbox; the motion not judged by eye.
  In the studio (2026-12-31): studio/layers/corridor.js loads the page's own src/streaks.js (a change there changes both); the end wall, shader pieces and geometry are copied, so a change to those goes in both files. There the push on the beat is summed exactly from the beat (pushed()), the sound's
  columns come from Signals' file or live input, and a jump starts motion() and the ring of columns afresh (reset()). Checked in the sandbox: jumping twice identical, playing in all but the same, six older presets unchanged to the byte, stopped edits, Reverse, Invert, See-through, a made-up beat file, a 1 s MP4, 390 wide. NOT: a real GPU, Safari, real music, live input.
  While GitHub's publishing was stuck, a private copy for the owner: https://claude.ai/artifact/UeoaKTmXsiKa1ydEXo1Cyr (the page with kit/ and src/ beside it, `../../kit/` made `kit/`).

## Black Cube (2026-12-28, branch `claude/project-thread-r5ln81`)

- `experiments/black-cube/` (idea 1 of the owner's four new scenes; his references: a black cube lit from below, a glowing square inside thin frames). Plain WebGL2, normal rendering, no points: flat faces and
  crisp edges. 1 unit = the cube's side, floor y = 0. src/shaders.js (how each part works is in its head), src/engine.js (drawing), src/controls.js (panel, 34 presets), index.html (actions, clocks, look() = panel values into one frame's numbers).
  Order: ATLAS (six faces' pattern, with mips) → LIGHTMAP (floor light, exact polygon shares; space squeezed so it is finest near the cube) → VOLUME (light in the air, 3D, same squeeze) → CUBE + FLOOR + frames + dust (4x MSAA, colours
  stored as c / (1 + max) so bright edges stay smooth; alpha = distance, 0 = nothing there) → HAZE (half size, steps gathered near the cube and the back light, its shadow) → JOIN (+ Light trails) → glow → LAST.
  Patterns: emit() in EMIT, used for both the sharp faces and the atlas: layouts whole / tiles / uneven / seams / squares / bars / maze, played by plays() from the piece's place on the cube, so waves run over the edges. A new pattern = a layout there.
  The underside's mirror image on rough ground is summed exactly (`level` in FLOOR) while the cube lies level; with the ray samples alone it was grainy. The other faces, and any face of a tilted cube, use the samples (uTaps).
  The underside gets 3.2 x the light for the same setting (it is only seen in the floor). It has its own glow and light trails because they need the light before it is squeezed to screen colours. Bar: Pulse (S), Next pattern (N), Deal again (V), Blackout (X).
  Checked in the sandbox (stills of every preset but Long exposure's feel, desktop, 390 wide) and on the Mac Studio (Chrome engine): about 10 ms a frame at 2560 x 1440. NOT: Safari, a real phone, an MP4, real music, the feel of the motion.

- Camera and video (2026-12-28, the owner's wishes; working copy only, v1 has neither):
  src/camera.js: View (panel, or dragging / scrolling right on the picture, without camera mode), Shots (SHOTS ready-made, or the kit's saved views; changes by beat number, cut or glide), Moves, On the beat, all added up in look(). Drag round = `hands` in index.html; taking hold ends Shots.
  Depth of field = SOFTEN / BOKEH / FOCUS, half size, from the distance in the scene's alpha. The frames now write their distance there too: before, the haze of the far floor swallowed them below the horizon.
  src/media.js: one video or picture, kept in IndexedDB 'black-cube'; it replaces the light's colour inside emit() (vidUv = how it is laid on, vidLod = one colour a piece), so floor, water and haze are lit by it. Its keys (VIDEO) are kept by presets; a preset made for a video says so with `video: {...}`.
  Hear its sound hands the file to the kit's Sound tab, and the picture then follows it. In an MP4 export each frame is looked up by time (render.gate). With no file, soft moving colours stand in. Key C = Next shot; reactions shot, punch, shake, vjump.
  Checked in the sandbox with a made-up test film: stills of every way of laying it on and every shot, dropping a file, reload, an MP4. NOT: Safari, a real phone, real or 4K footage, the feel of the camera.
- Opens, mirror, field (2026-12-28, the owner picked these three from my list; working copy only): Cube › Opens (`isopen`, `opens`, `openway`…; key O; the light inside `core`, `beams`), Cube › Mirror (`mirror`…), a new tab Room: Lights in the room
  (tubes, `rm`…) and Field of cubes (`mon`, `m…`; `mtravel` = a flight without end). Head of src/shaders.js says how each is worked out: they are OPEN, FIELD and ROOM, compiled in only while used (P(name) in engine.js), so a plain cube costs what it did.
  A ray asks meet() what it hits and shine() how bright that is; a new thing in the room belongs there. Opening: the block of pieces is a regular grid, so a ray walks it; its outer hull is six more pictures in the atlas (LAY), whose alpha = the gaps, thrown by beam().
  In a field all cubes share uM and one lift; cell() gives the rest from the cube's number, in the shaders only (fieldOf() just picks which to draw). In a field, open cubes are seen by rays as their closed hull, and the back light casts no shadow in the haze.
  Tubes are drawn with MAX blending: colours are squeezed (c / (1 + max)), so adding two bright ones gives white blobs. 12 presets, from It opens to Hall of mirrors.
- Broken ground (2026-12-28, the owner: "the same floor we did on neon field"; working copy only): Floor › Ground: Flat (as before, to the byte) or Broken (`land` off / on; `big` = how many metres the cube is, so how small the rubble looks). Reverse gravity (`grav`…, `float`, `leap`; key U) also works
  over the flat floor. src/ground.js came from the neon field's (branch `claude/project-thread-bgebqx`) but is this page's own now: the two are not kept the same. New ground = key G. Six presets (LAND in controls.js), Crater to Field over ruins; 40 in all.
  The land is worked out in metres: place in the land = place in the scene x uGk.x, less uGk.y along z (a field's travel). Water always stands at height 0, where the flat floor lies; a hollow is dug under every cube so its light finds water. Cube.LAND (shaders.js) and LANDS.at (ground.js) are the same sum: change both.
  Order: ground.js draws land, pieces and rocks (distance, normal, gloss), once more upside down for the pools, and a map from above for shadows; EARTH lights that with everything that shines; FLOOR (with LAND) lays it in; EDGES smooths it at the end. All of it is compiled in only while used.
  Checked in the sandbox (stills, desktop, 390 wide, an MP4, older presets unchanged) and on the Mac Studio at 2560 x 1440: 10 to 14 ms a frame, 7 on the flat floor. NOT: Safari, a real phone, the feel of the rocks' motion.
- How the field moves (2026-12-29, the owner: the field "feels linear"; live since the same day, as is everything above): Room › How the field moves (Wave, Light, Height and turn, Travel) and Motion › Goes, all in src/motion.js. go() bends an even clock (step by step with an ease and a rest, back and forth), used for the wave
  (S.mp), the face pattern (S.p) and the travel row by row (S.tb adds to S.mt, which stays the one travel value: the broken ground reads it). curves() bakes what one cube does over one wave (light, height, turn) into uCv, 65 values that cell() looks up; card() is the drawing with handles.
  With everything at its default cell() takes the old way, so older presets are the same to the byte. With a shape of its own a wave that runs backward still plays each cube forward (ahead()). Four presets, Spring field to Slow tide; 44 in all.
  Checked in the sandbox (frame sequences, desktop, 390 wide, dragging, an MP4). NOT: Safari, a real phone, real music, the motion judged by eye.
- Frames, room, roll, slow shutter, box (2026-12-29, the owner's wishes; 50 presets now). Frames: one set per cube of a field (FRAMED / placed() in the wire and dot shaders, attribute aCell). In a field nearly everything depends on nearCell(P) having been called before shade().
  Room lights in a field stand among the cubes (`rmat` field / round the middle, `rmgap` = one every so many rows; roomOf() in index.html) and travel along, numbered so their pattern stays with them. `uGone` = how far the field has come by: haze patches, floor grain, puddles and dust go along; anything new laid out in space needs it too.
  Travel › Direction `mtdir` fwd / rev (key R, reaction `round`; S.way eases through). Camera › View › Constant roll `rollsp`, back to level when 0. Camera › Slow shutter: src/shutter.js (Neon Field's sum of light, but each spot is drawn out along its own way from the distance and the last two cameras; the field's travel counts in).
  Cube › Size: `bw` `bh` `bd` (uBox; BOXES in controls.js = the ready ones). A side of 1 is the measure for everything: patterns get more pieces on a longer face (emit(), faceSize()), the floor's and air's light pictures are stretched (uWide, mapUv()), spacing() = the space between cubes stays. vP is always the place in the closed cube, -0.5 to 0.5.
  At 1 x 1 x 1 pictures are as before. When comparing old and new, run the same presets in the same order: clocks add up from one to the next.
  The studio: page.js now hands a page's own drawing in the panel (`build(d, api)`) values and set; without it the Black Cube layer failed to start.
  It also asks for a page's files afresh each time (cache: 'no-cache'): right after a publish the browser mixed old and new files, and the layer failed with an error. page.js itself can still be up to ten minutes old.
  Checked in the sandbox: stills, frame sequences, desktop, 390 wide, an MP4, the studio layer. NOT: Safari, a real phone, real music, the motion judged by eye.
- X-ray (2026-12-31, the owner: "the cubes in X-ray but not the rest of the environment"): Cube › X-ray (`xr` off / on, key Y, reactions `xray` and `xflash`; `xrt`, `xrway`, `xrlev` = it runs over the cube like a scan; in a field `xrshare`, `xrwave`). 54 presets.
  Variant XRAY (shaders.js): CUBE leaves out what the X-ray has reached (vX), so the room is drawn behind it as always; shader XRAY then measures each ray through the hollow box (walls, edges, what is inside: exact lengths, no steps) into a layer of its own (T.x: light adds up, alpha = what is left from behind), laid on in JOIN after the haze.
  The water's picture of it goes the way of the frames (T.wire). Rays that look (gX = 1 in meet(): floor, wet mud, a mirror cube) go on through what is X-rayed, so the solid cube is never mirrored
  there (it was until 2027-01-01); gThru = roughly what such a ray saw on its way, used where there is no T.wire. T.wz = distances of the cubes that stay solid, upside down, so they hide the X-rayed ones behind them in the water too. T.xd = distances with the X-ray cubes in them, for depth of field and slow shutter only; the haze uses those of what lies behind. Shadows and the light on the floor stay those of the solid cube, on purpose.
  Something new inside: a branch on uXb.x. S.xr is its clock, the studio's cube.js sets it on a jump.

## Splat Tide (2026-12-23, branch `claude/project-thread-l0gc5f`, made from main + `studio`)

- `experiments/splat-tide/` (the owner's file "Splat Tide (1).html" = v1, which has no scene inside and asks for one) and the studio layer
  `studio/layers/splat.js` run the SAME code, `experiments/splat-tide/src/`: engine.js (scene, view, WebGL2), files.js (.ply splats or
  points, .spz), jungle.js (the path + loader), controls.js (tabs, presets, the clock S: step / jump). A change there changes both.
- `jungle.bin` (21.5 MB) = the owner's `Jungle Path.ply` (2,350,000 splats), all of it, packed: turned back by the export's own shift (the
  file puts the walk's start at 0,0 facing -z; the page's path formulas are in the frame it was grown in; checked, the path fits), sorted by
  place, columns, steps, gzip. Format in jungle.js; the loader shuffles it (Density takes the first share); phones keep half.
- Effects of its own (2026-12-23, owner: "bring it back WITHIN the experiment setting, not in the effects tab"): an exception to the one-shared-FX-panel
  rule, for this page only. Tab Effects (id `effects`, in the Engine section): bloom, hal, streak / trail, echo / mosh, sort / chroma, grain, grade, tone.
  Order in postProcess: trails + echo, datamosh, pixel sort, bright parts + blur, final. Numbered by the clock (frameNo), so a moment repeats; alpha kept.
  The shared layers start all off; a browser that had them switched on ('splat-tide-fx1' = '1') gets those four switched off once.
  Tabs: Scene (Place, Tiles, Network, Background), Colour, Motion, Light, Camera (Walk, Focus: Focus distance always on show, Lens), Effects.
- Points (2026-12-23, owner: a higher maximum): Scene › Points `dens` is in shares of SplatTide.POINTS (4M, a phone 2M), up to 8 = 32M (a phone 2 = 4M). The first share is as
  before; each further one (scene.more) is the same number scattered anew with its own seed in a worker (weigh / scatter / morePoints), made when first asked for: scene.need(d) = a
  promise while some are on their way (awaited in renders). 20 bytes a point on the graphics card; if it runs out, it stays with what fits. Dots get finer with the count; the number of
  tiles stays (uMore). Splats have their own `sdens`. About 3 s a share in the sandbox; the speed at 32M on a real GPU NOT known. An opened file over 6M splats (a phone 2.5M) is thinned evenly to that (files.js).
- Files of your own (2026-12-24, owner's Neon Alley: dense only near the start): all of the above about stored points is the jungle's only (its path is known). Any other scene has
  scene.follow (engine.js followPoints): splats cut into chunks of neighbours of like size; each frame every chunk gets the points it needs to look equally dense from where the camera is, and the
  vertex shader (SH_PVS with #define FOLLOW) makes each point from its splat and numbers of its own, so nothing is stored per point, no waiting, the same place always the same picture. Points = the
  number spent all round the camera; what is off the picture is not drawn. When changing the cutting, count the points handed to the card against those wanted (about 1.5 to 1; it was 200 to 1 once).
  scene.unit (a person's size) comes from the file's `comment camera` height over the ground under it; scene.spread = the size of the whole (how far you may walk, walking pace, sky). Lights and scan travel with the camera.
- Holding the picture (2026-12-24, owner on a phone: a hold selected something unseen, and walked too fast): touchstart on the canvas is claimed (preventDefault) and the page has no
  selection or callout; any page with a hold gesture needs both on iOS. Camera › Walk › Speed when held (`holdspd`, x, gallery page only, kept by presets); 1x = about a third of the old top speed.
- Studio: layers showing one scene share its buffers (SCENES, borrow / give). `f.jumped` sets every clock from the time; a render that jumps
  runs 24 frames first for trails, echo and datamosh. S.ref (from f.ref) opens the lens on canvases narrower than 16:9 (lensOf). Ground See-through; Interact: pointer pushes, drag looks. A .ply / .spz dropped on the page opens here.
- The thumbnail was taken by hand (Loose tiles 30%, standing still); `npm run thumbs -- --all` would make a murkier one.
- Camera path (2026-12-24, gallery page only; src/plan.js): Camera › Camera path. Views {x, y, z, yaw, pitch, fov, focus, s (seconds to get there, 0 = a cut)} kept as text in the panel key `path`,
  one list per scene by file name; the thumbnails are in localStorage 'splat-tide-views'. engine.js pathAt() makes the curve, stand() puts the walker exactly at a view. `cam` walk / still / path; a hand on the
  picture stops the path there. S.camT is its clock. Export the path as a video = C.render.start()., which has keyframes of its own.
- Video export (2026-12-24, owner: it loaded the jungle, then stuck on his own file): the file reader waited on setTimeout, which stands still in a render until a frame is drawn. A page that loads something must
  wait by MessageChannel (`breathe`), never by timers. In a render the scene is opened at the first frame (begin), once the settings are there. New in kit/render.js: C.render.state = { get, set } (what a page keeps
  outside its panel; here where you have walked to and the clocks) goes into takes and renders; C.render.start().
- Motion (2026-12-24): a gust carries points off for good: they fade out and are born again in place (the old formula ran backward in time, hence the snap). Shimmer has a group of its own (where, width, share, upward, tremble,
  sparkle, swell, speed). Pointer: Push, Twist, Loosen, Colours, Torch, Ripple on click (depthUnder reads the depth at the click), Trails behind; all but Push off by default. While you hold, the camera turns to the pointer (`steer`).
  Datamosh: blocks are held for a time in seconds (mosh² × 1.6 s × how much), so it is alike at any frame rate; `moshwhen` move (× Sensitivity) / always / hit (button, reaction datamosh); Pull slides blocks without camera movement.
- Endless and wet floor (2026-12-24, src/ground.js + engine.js; both Off by default). Endless (`endless`, own files only; the jungle is a loop): findFloor marks the floor's splats (FLOOR = 65536 added to
  t0.w: mask the scale bytes with & 255), planOf / ways find the longest walkable way, cut short where it opens onto a wide place, gateAt puts a gate at each end, joined() gives the move that takes the start to the
  end, the smoothed line and nearest(). The scene is drawn as copies (uCopy…, SH_COPY; the sky apart, it goes with the camera); in Splats only the two nearest. The Neon Alley: 91 m a copy, turning right, so four close a block.
  There the walk and holding move along the street (S.user.al along, .sd aside, between the walls). Gates by hand: `gates` = {scene name: {a, b}}. Four or six copies cost points spread thinner, not more of them.
  Wet floor (`wet`…): the floor's splats are left out and painted from above into one texture (paintFloor), drawn as a surface (SH_FFS) with the scene mirrored in it: always drawn as points, half size, a third of them,
  so about a third more work a frame. In the jungle (uneven ground) it is water at cfg.water, Points only. Preset Wet street.
  A .ply can say it all itself: property uchar floor, comments floor / loop_start / loop_end / path / forward (head of ground.js; the brief for making such files in Blender: experiments/splat-tide/blender-brief.md).
- Neon alley in code (2026-12-25, branch `claude/project-thread-q6jtl1`; src/alley.js; a trial beside the owner's Blender alley): Scene › Neon alley, or the link `?scene=alley` (which also applies the preset Neon alley).
  makeAlley() builds a store in workers (one builds and finishes, all follow the light), nothing is loaded. alleyWorker() is self-contained: build() (rules: frames, flat / box / bar / ball, house(), room(), signs in a stroke
  font of its own, GLYPHS), prepare() (8 cm cells: bits for rays, patches that hold light, lamps gathered from whatever shines), direct(), two bounce()s, smooth(), finish(). The street is an S whose repeat is a shift (JOG 13.04, LEN 48:
  whole numbers of cells), and rays wrap from one repeat into the next. The store has floor tags, loop with path, `always: true` (loopOf: endless whatever the switch says; the Endless rows are hidden). The same seed every time.
  Grimier since the second pass (2026-12-25, the owner's wish, toward his Blender alley's mood): age() in build() weathers every splat that does not shine (dull colours, streaks, rust, damp, moss); torn paper, mended patches and
  sprayed names per house (spot() keeps them off the openings), rubbish along the walls, dead letters, tubes and lanterns, weak rooms.
  Haze: airSpots() / airOf() bake the light that arrives in the air (direct() with `air`) into store.air (44 x 34 x 122 cells of 40 cm, rgb + thickness: steam over kitchens and drains, 0 inside the houses, which stops the march
  in Splats, where there is no depth); engine.js airProg / hazeOver marches through it at half size, over the scene and over the floor's mirror picture. Controls Light › Air (air, airpatch, airdrift), shown only for a scene with air.
  Effects › Wide glow (glowwide, any scene, default 0): a second, wide bloom, and the glow takes the light's own colour. Preset Neon alley (the link uses it). paintFloor covers all floor of an `always` scene (it left a gap at the seam).
  5.1M splats (a phone 2.7M). Look at it quickly without a browser: call alleyWorker() in node. Checked in the sandbox (Points, phone size, Splats, stepped render) and as a still on the Mac Studio (built in 6.5 s); NOT its frame rate there, Safari, a real phone or a whole MP4.
- Scan, lasers, running water, tracker (2026-12-25). Scan: `scanway` up / down / right / left / away / near / out / in / round / own (own = Tilt + Turn, the old behaviour and the default), `scanmove`, `scanreach`; scanNow() in engine.js.
  Lasers (`laser`…, off by default): Threshold's flashes (the owner called them Spectrogram's; it has none). beamsNow() works each flash out from its number; where it stands is settled when first seen (S.beams) and kept.
  beamLight in the shaders lights the scene (up to 12, no shadows); beamPass adds the beams and the lit air by the exact glow along each line of sight up to the depth (T.scene.flat = the picture without its depth attached), also in
  the wet floor's mirror. In Splats there is no depth, so beams shine through what is in front. Wet floor: `wetmode` flow (waves, flowsp, flowdir), rings larger (`rainsize`), Darkens also takes the dull part of the mirror image.
  Tracker: view.spots(kind) = lasers / lights / scan / marks as places in the picture (hidden ones left out in Points), given to the gallery's Tracker by SplatTide.trackOf. The studio now has this too: a layer may give
  `track: [{ id, name, tip, points() }]` (Splat Tide; Threshold: lights, lasers, scan, peaks); the engine hands effects f.things(id), and a row with `things: true` gets those options (thingsIn in studio/main.js).
- Scan fade, thermal camera, splitter lens (2026-12-25, later). `scanfade`: the share of its way over which the scan fades out (scanNow's fade, uScanF; Darken the rest stays on through it).
  Effects › Thermal camera (`therm`…, off by default; in finalProg): heat from light / nearness (needs depth, so Points) / colour, softened over 25 taps in which sky and gaps count for little, then six colours (HEAT, or the waves' own).
  Camera › Splitter lens (`prism`…, off by default): ghostProg (1 to 6 shifted copies, their colours spread along the shift, half size), blurred, laid over by splitProg before the glow, so doubled lights glow and the thermal look sees them.
  Its Glass (`prismkind`; made after the owner's recording of a "lens filters" tool, refined 2026-12-25 when they found it too crude): double = the above, unchanged; zoom / line / again (repeats) / facets / swirl / ring (Soft
  rainbow) / bubble are lensProg (48 looks at the picture along a way of its own per spot, full size) and then lensSoft (what lies outside the clear middle goes out of focus, lights open into discs). Bending and smearing are
  separate: a picture that is bent but only shortly smeared looks like glass, one that is only smeared looks like a blur. The sliders (`prismbend`, `prismblur` Smear, `prismfocus`, `prismedge`) are multiples of each glass's own measure in GLASSES
  (engine.js): 100% = as it is meant to look, so tune GLASSES, not the defaults. `prismrib` = hairs in the streaks; `prismclear`, `prismshape`, `prismx`, `prismy` = the clear middle. Only repeats and facets are laid over the plain picture;
  the others bend it from the clear edge on (laying them over it showed everything twice). Presets Zoom / Streak / Repeat / Swirl / Bubble lens, Cut glass, Soft rainbow.
  To tune a lens, run it over one crisp still in place of the scene (patch `cur` before the `P.prism` block), and compare side by side: seconds instead of minutes.
- The sky of a file of your own (2026-12-25, the owner's Flower Hills: its sky lies 1,400 m away and the fog swallowed it): what lies beyond scene.farR is the sky. paintSky bakes it once at load into a picture
  all round (scene.skyPic, 2048 x 1024; dark under the horizon so gaps don't shine), drawn behind the points and the splats when Scene › Sky is The scene's (both ways of drawing now); its splats skip lamps, waves and
  nearly all fog (uSkyOwn), and the fog fades to the sky's low colour. Sky › Its colour is as before; the jungle has no farR and is unchanged (stills identical). A .ply carries no motion: nothing reads any.
- Gravity alley in code (2026-12-26, branch `claude/project-thread-4lg8l5`; src/gravity.js): Scene › Gravity alley, or `?scene=gravity` (preset Gravity alley, Splats; a phone Points). The owner's picks: the street stands still (folding is a later step),
  hard corners only, the view tips over late, as you pass the corner. Five streets (corners up, right, down, right, up; STREETS) are built and lit once, then drawn four times, each time turned; that closes into one loop of 20 streets, others hang upside down 24 m overhead.
  gravityPlan() is handed to alleyWorker(other) and brings its own streets, cut along the slant at each corner (place()), air and copies near the joins (for the light); everything else is the alley's. raise() is the shared worker team. The alley itself comes out byte for byte as before:
  check that after any change to alley.js. K = 16: seen only from far off, lit in patches three times as wide.
  engine.js: scene.bend = routeOf(store.bend). Everything is drawn in the frame of the level you are on (the streets that share one up), so floor, haze, lasers and scan keep y as up; the frame changes at the middle of an upward or downward corner, where beams and ripples are carried over (movedBeam).
  Copies carry a full turn (m.R, m.t; uTurn / uShift); axesOf(c) gives look, right and up: use it, not yaw and pitch. In Splats all four copies are sorted as one (sortBent, copy number in the top 4 bits). Near a corner the next level's wet floor gets a mirror of its own (`second`), so nothing pops.
  Camera › Walk › Tips over in (`tipping`, metres). Views of a camera path are kept there as metres along, height, metres aside.
  thin 10 (16 looked the same and was slower). Mac Studio, Splats: 63 to 80 frames a second walking in a window about 860 x 1150; stepped at 2048 x 1536 about 15 to 35 ms a frame, slowest looking along a whole street up or down. Building took up to half a minute there in a hidden pane.
  Checked: stills all round, holding, a camera path over both kinds of corner, phone size, glow, x-ray, lasers; jungle, alley and sakura unchanged to the byte. NOT: the feel of the tipping, Safari, a real phone, an MP4.
- Bending alley in code (2026-12-26, same branch; the other two ways of the owner's "Inception" card): Scene › Bending alley, `?scene=curl` (preset Curling alley: the street bends up and a whole district hangs overhead) or `?scene=twist`
  (preset Twisting alley: it rolls round you). One straight 48 m street (gravity.js STRAIGHT, end 'S', wider and lower than the others, with windows and neon on its roofs) is built and lit flat by gravityPlan(kit, streets); the corners' own street comes out byte for byte as before.
  Bent only when drawn, measured from where you stand, so the ground under you is flat: SH_WARP (bentTo / bentAt / unbent) in the shaders, warpOf in JavaScript; change both together. Controls Curl, Twist (-1..1, live: an LFO can fold the street), Rolls about (its axis' height).
  Curl 100% closes into a ring of 144 m (radius 23 m). Lamps, lasers, ripples are kept in the straight street and handed over bent; colours by height, scan and haze look a place up with unbent(). laid() = place in the street, placed() = where it is seen.
  The mirror picture is the street turned over before it is bent (uWarpTo.w), not a flipped view. In Splats the wet floor leaves depths here, and splats are tested against them (a twisted floor hides what is behind it).
  straightOf: 4 copies along the street and 4 of each street beside it (back to back, half a stretch on); beside ones only from 12 m off while you are lower than 6 m. sortWarped: one order over all 12.
  store.few = [least share kept however far, how much further than thin wires are all kept] (else 0.1 and always): with it and thin 6 about a third as many splats a frame, looking the same (compared at 1400 x 1200). sortWarped skips whole slices off the picture and asks the thinning first; it gives the same list as the plain way.
  In the mirror picture chunks of under 30 points are left out (they were two thirds of 7,000 draw calls). Mac Studio, Splats, walking at 1720 x 1440, a frame drawn and read back: Curl 29 ms, Twist 22; without the wet floor about 16.
  Checked: stills all round, both ends of both controls, mixed, a camera path, phone size, both links on the Mac. NOT: the feel of the motion, Safari, a real phone, an MP4.
- Flickering signs and X-ray cuts (2026-12-26, same branch). Neon (Motion › Neon, only in the three alleys made in code; Flickering 35% by default, 0 = the old picture to the byte): every sign, tube and lamp has a number (newSign / asOne / m.who in alley.js,
  1..255, 0 = steady); direct() also adds up whose light each patch gets and keeps the two largest, less the third (so no edges show). store.who = 4 bytes a splat (number, share, twice; a sign is all its own), store.air.who the same for the haze, paintFloor's `who`
  for the painted floor. engine.js: burns(i, P, S) = how high sign i burns now, from its number and the clock (loose contact, nearly dead, on and off, tired; S.zaps = Power dips); flicker() puts the 256 of them in a texture (unit 13; who 12, floor 11), SH_FLICK burning()
  dims the splats, airFlicker works out only the haze cells that changed. All repeats of a street flicker alike.
  X-ray cuts (Motion › X-ray cuts, `xcut` off by default, any scene, Points or Splats): xrayNow(P, S) says whether it shows, from the clock, beat or S.cuts; the whole frame is drawn as Points + X-ray, or a second picture (T.cut) and torn parts of it laid over (cutProg), so those moments
  cost more. Dimmer than the standing X-ray on purpose, and with 45% of the points. Mac Studio, Curl at 1720 x 1440, a frame: 25 ms with or without the flicker, about 21 in a whole X-ray cut, about 42 in a torn one. Pad and key X, reactions xray and dip. Preset Faulty alley has both. S must have cuts, zaps, neonT (createClock makes them).
- Bamboo forest in code (2026-12-25, branch `claude/project-thread-y6doma`; src/bamboo.js; after a photo the owner sent, no Blender scene): Scene › Bamboo, or the link `?scene=bamboo` (applies the preset Bamboo forest).
  makeBamboo() runs bambooWorker() in one worker, self-contained (call it in node to look at the numbers). One stretch of 40 m that wraps: put() brings every z back into it, noise and light repeat with it, so nothing is cut at the seam.
  Stems (the first 13 placed as in the photo, the rest thrown), joints, branches, leaf sprays, dwarf bamboo, soil. A leaf is one long splat (two when near). Light: thickness in 25 cm cells, through() sweeps it from the sun and
  five directions of sky, glow = the green light leaves give each other, shaded() = sharp stem shadows, patch() = sun patches on the ground (made up, not followed).
  Preset uses Splats: a thin leaf needs them; as Points it is coarse unless Points is turned up. store.sun in engine.js, for any scene: haze shines round the sun, sunOver() draws the sun as far as it peeps out (seeProg reads the depths; a fixed
  share in Splats), splats with opacity byte 255 are leaves (SH_LEAF: bright against the sun). In Splats every splat carries the haze before it (uMist in SH_VS). store.sight: a third copy is drawn when nearer than this. index.html: MADE = the scenes made in code.
  Speed: the cost is how many splats are handed over, seen or not. store.thin (metres): sortSeen then lists, copy by copy, only what is in view (15 degrees to spare) and ever fewer leaves beyond that distance (at most 2 more than the
  shader keeps, which draws the rest a little larger); shownParts = each copy's stretch of the list. Other scenes sort as before; the alley could ask for it too. On the Mac Studio at 2508 x 1500, standing still, stepped frames:
  53 ms before, 26 after. Checked: stills there and in the sandbox, the live page opens and walks. NOT: walking judged by eye, Safari, a real phone, an MP4.
- Sakura hill in code (2026-12-25, branch `claude/project-thread-q6jtl1`; src/sakura.js; after the owner's own Blender scene "Sakura Hill"): Scene › Sakura hill, or the link `?scene=sakura` (preset Sakura hill, Splats; a phone starts in Points).
  sakuraWorker() as the alley's (build, prepare, direct, gather, airSpots / airOf, finish). 56 m of street that drops 7.2 m each time round (the loop's shift has a y; store.slope makes the walk, sky and wind follow it). Low sun ahead on the right; blossom
  lets light through (`soft` cells). MADE in index.html = the table of scenes made in code (make, start, look, no: raise `no` to lay a changed look on once more). The bamboo forest was merged in here; both use store.thin.
  Store fields new for it: slope, skyAt (how far off the sky splats lie), copies (how many are drawn in Splats), dry (no wet floor), pitch, loose (one byte a splat: a falling petal), air.day (a veil of its own colour) and air.reach. t0.w: + 65536 floor, + 131072 loose.
  Petals fall in the shaders (fallen() / tumble() in SH_COPY, from the clock, so a moment repeats): Motion › Falling (fall, fallsway, fallwind), shown only for a scene with loose splats.
  Walking in Splats: the new order goes to the graphics card a PIECE a frame in 128 KB bits into buffers not being drawn (bringOrder), the sorter reuses its memory, and opacity byte 255 marks what may be thinned far off (all but wires and thin things).
  Blossom (2026-12-26, the owner: the magic had gone from the trees): puff() makes clouds of round heads, petals on their outside, pale toward the sky and deeper pink underneath, over a darker filling, with sky between the clouds.
  Opacity byte 254 = a petal: store.petals = how many times further than thin they are all kept (walls thin out first), store.crisp = petals near the camera have an edge (vEdge in SH_VS / SH_FS). thin 6 and petals 3.2 cost what thin 10 did.
  In the app's hidden pane requestAnimationFrame can run once a second whatever is drawn (Points too): time view.render + readPixels in a loop instead.
  thin 10, not 22: at 22 the card was at its limit and Chrome paused for a second now and then. requestAnimationFrame hides that: measure by drawing a frame and reading a pixel back. Mac Studio: 60 frames a second walking, also at 2560 x 1440.
  NOT checked: Safari, a real phone, a whole MP4.
- Sand dunes in code (2026-12-26, branch `claude/project-thread-9cz9gl`; src/dunes.js; after two photos the owner sent): Scene › Dunes, or the link `?scene=dunes` (preset Sand dunes, Splats; a phone starts in Points).
  dunesWorker() is self-contained as the others', but its work is shared out over a team of workers (jobs heavens, edges, rows 0..63, then finish). The land is height(x, z): crest lines as tables along z (it repeats every 320 m, 15 crests about 104 m
  apart), a long slope on the wind side, and on the other the slip face = the highest cone of slope REST (.63) coming down from the crest, which is what makes the hard edge; small dunes and ripples ride on it. Splats get finer toward the way and the crests;
  edges() lays rows on both sides of each crest (the edge is only as crisp as those), rows() also lays a coarse closed layer under them (opacity byte 252), faded out near the camera. 4.2M splats (a phone 1.7M). Sun 11 degrees up on the left: EL, AZ, SAND, SUNNY.
  Store fields new for it: land {x, cell, nx, nz, h} (the camera walks on it: landAt), width (how far aside you may walk), skyPic (a ready sky picture, in place of paintSky's), under (has that coarse layer), blow {far} (loose splats are sand carried off the
  crests: blown() in SH_COPY, from the clock; Motion › Blowing sand: blow, blowsp), air.open (the sky gets no haze over it), air.even (how much of the haze shows away from the sun; laid on plainly, as `day`: the usual way turned far sand green).
  Speed: with `under` set the sorter also leaves out what faces away from the camera (faceOf), the coarse layer where it is too near to show, and thins the wide splats too (from 8 x thin on, down to 3% far off). Mac Studio: about 11 ms a frame at 2560 x 1440, was 30 to 70; 60 a second on the live page.
  Solid in Points (2026-12-26): store.bed {pos, col, idx} = the land once more as one closed mesh just under the splats, its columns along the crests, coloured and lit; bedProg draws it before the points (only plain Points, so
  Glow and X-ray stay see-through; not in Splats). Any open land made in code can bring one. ripples(): real height (sand rises on them), a gentle and a steep side, shadows toward the sun, ends and forks (forks()), warm bounce in the
  troughs; TALL, UP and SIZE there set them; splats on them lie along the ridge and are narrower, or the tops blur. Black specks where ridges end = the slope there not held back (tight).
  Sun that moves (2026-12-26; Light › Sun: Height `sunh` 1..75, 11 = as built, Strength `sunpow`; dunes only, shown when store.lit is there): nothing of the sun is baked into the splats any more. store.lit {data, dull, sand, sunny,
  expo, most, el, az}: `dull` (goes up as uT2) = each splat's light without the sun, `data` (uT3, 4 x 16 bits, packed by keep() in dunes.js, read by relit() in SH_LIT: change both together) = how steep the sun has to stand to clear the
  dunes (from grids for 12 heights, STEEP) and the next ripple, tone, normal. t2 stays the finished colour at 11 degrees, for what the CPU reads. sunNow() in engine.js: the sun's colour by its way through the air, exposure, sky. The sky
  picture holds only clouds and far hills (skyPic.parts); skyOf() paints it anew when the sun or the haze colour changes. The direction (AZ) is fixed: the horizons are only worked out that way. The bounce light and the haze's own shading stay as at 11 degrees.
  Haze in Points (2026-12-26): worked out for one pixel in four and laid on by veilProg, which takes it only from neighbours about as far away (else rings round blown sand and a bright rim on every crest); the desert painted on the
  sky keeps how much of it there is in the sky picture's alpha, and airProg lays the haze over that too, in both ways of drawing. The bed takes the slope at a crest from one side of it only (dc), or sunlight smeared over the edge.
  Depth of field over a bed (plain Points): softLand() draws points and bed sharp and softOver() / softProg blurs the finished picture by its depths (72 looks), before the sun; elsewhere each point blurs itself as before.
  Follows the slope (Camera › Walk: `tip`, 0 = off, 1 = as steep as the ground): tipped(), from store.land or the jungle's walk; hidden in other scenes and on a camera path.
  Haze colour (Light › Air: `aircol` own / pick, `c_air`; every scene with air): airTint() in both ways of drawing haze; over the dunes the low sky and far hills take it too.
  Leans into turns (Camera › Walk: `bank`, degrees, 0 = off; all scenes and the camera path): banked() / bankOnPath() from the bend of the way at that place, so moments repeat; plus user.turn while you steer. Whatever builds its own
  right / up from the camera must use sides(f, c.roll).
  Lasers stand on the ground at their own spot: groundAt() = store.land, or a grid of the lowest splats made at the first flash (groundOf). Before, they took the height under the camera. Leaning ones start at their foot; only flat ones
  (90 degrees) hang. In Splats the bed's depth is drawn first, so lasers and the sun go behind dunes; other scenes still have no depth in Splats.
  Checked in the sandbox (stills in both modes, phone size, the seam, the camera's height all along the way; jungle, alley, sakura and bamboo identical to the byte). NOT: Safari, a real phone, an MP4, the motion of the sand judged by eye.
- Files that bring a line to fly along (2026-12-27, branch `claude/project-thread-jbkszu`; the owner's Neon Highway points.ply and Fog City Dusk points.ply; his brief: "Claude Code prompt - path height and distance fade.md" beside them):
  `comment path` with heights, or a level one where there is no floor: flight() in ground.js instead of joined(). The camera keeps to the line in 3D (Catmull-Rom, a table of true lengths, so the speed is even), looks at the mean of the line 25 to 40 m on, takes half its
  slope (tilt); lp.height, lp.pace (once round in a minute at 1x), no gates (the copies fit exactly), seven copies. Measured: eye 0.3 mm off at most, speed within 0.2%, three loops alike. Endless goes on by itself for a new such file (settle() in index.html). A flat line with a floor goes the old way.
  Files that also say `spacing` and have level and normals (flightOf in files.js): each point is a tile of spacing x 2^level lying in its surface (st.tiles), so walls and road close; up to 12M are kept; `comment unit` = a person's size; st.thin for Splats.
  Distance haze (Scene, Background: `away` amount, `c_away`, `awayfrom`, `awaylen`; any scene, 0 = byte for byte as before): awayAt() in SH_WAVE, mixed in last (in the fragment shader for points). While it is on it is also the background: no sky, no Fog. Groups 6, 7, 10 (lamps, opacity byte 253) fade
  by 0.6, but wholly at 100%. On a flight everything is gone before the last copy ends (3 x its length). hazy keeps bloom off the background. First values: FADES in files.js by title or file name, or header lines `comment background R G B`, `comment fade START LENGTH AMOUNT`; kept by presets, set anew for another scene.
  Its chunks are kept as a tree (followPoints: tree, only with st.tiles): a branch far enough away is drawn as one, from up to 1,024 of its splats. Without it a flight took 30,000 draw calls and 110 ms a frame on the Mac; the calls cost, not the points.
  Preset City flight. Older files (Neon Sakura Loop, Neon Alley points), jungle and skyline identical to the byte. Fog City Loop points.ply now flies and is closed too. Checked in the sandbox; the Mac numbers are in the thread. NOT: Safari, a real phone (keeps 2.5M points), an MP4.
- How points are drawn (2026-12-26; Scene › Points are, `ptlook` solid / glow / xray, only when Drawn as Points): Opacity (`ptop`, solid), Brightness and Shines through (`ptglow`, `ptthru`), x-ray Strength, Reaches, Edges, Colour, Negative (`xpower`,
  `xreach`, `xedge`, `xcol`, `xneg`). All but plain solid go through softPass in engine.js: the points twice, first their depth only (which the later passes read too), then added up unsorted in two half-float pictures (T.soft, SH_PFS_SOFT, the vertex shader
  with #define SOFT), then `sums` makes the picture. So about twice the work a frame. X-ray covers the sky and leaves out the wet floor and the haze; its brightness goes by the logarithm, as film. Presets X-ray, Made of light.
  Glow was redone the same day (the owner: not right; it was flat discs, and burnt out white with Tiles on, which is the opening look): each point is a small core with a halo that ends before the dot does (`pthalo`, 1..10; wider = more pixels, slower), bright
  things shine far more than dim ones, the sums rise slowly so no scene burns out, the grain is no longer swelled by Tiles, and Dark behind (`ptdark`) dims the sky and haze first.
  Network: up to 20,000 marks; buildNetwork finds neighbours by boxes (same links as before, 0.4 s at worst). Solid at 100% is unchanged to the byte. Stills only, jungle, alley, sakura and the studio (see-through too); NOT the speed on a real GPU.
- The scan's colour, reach, wake and focus (2026-12-26; every scene, Points and Splats). `c_scan`; `scanreach` up to 20 (one way still takes 6 s / `scansp`, so farther = faster). In its wake (`wake…`, all off by default):
  glow (`c_wake`), lift, comes apart, swell, tremble, wiped away, wave colours; Lasts `wakelen` in seconds. wakeAt() in SH_WAVE works out from the place alone how long ago the scan passed (scan.way from scanNow), also what the pass
  before left, so nothing pops at a restart and a moment repeats; wakeMove() moves points and splats. Depth of field: scanAt widens and dims the line by the lens's blur on the surface it runs over. Anything drawn as a closed surface that calls
  wave() should set gFace = vec4(normal, 1) first (the wet floor does; gBlur 0.7 for points and splats, which are blurred themselves). Presets Scan: afterglow, Scan: undone. Stills only; NOT the motion, a real GPU, Safari or a phone.
- Slow shutter (2026-12-28, branch `claude/project-thread-2hhexa` on top of jbkszu; the owner's wish; every scene, Points and Splats, studio too): Effects › Slow shutter (`shutter` seconds, 0 = off and byte for byte as before; `shutway` flow / shots / build, `shutlight`, `shutflash`,
  `shutgain`; the camera while it is open: `shuthand`, `shutzoom`, `shutturn`). exposed() in engine.js, after trails and datamosh, before the glow: frames are added up as light, screen white counting up to 400 x (SH_LIGHT lightOf / seenOf: a still picture comes out unchanged), so a passing lamp
  leaves its line. Between two frames each spot is drawn out over the way it moved (velAt: from its depth and the camera's last matrices; swiftProg / reachProg = the fastest movement round about; a guess where Splats leave no depths), or trails would be dotted. Whatever moves by itself is not
  in there: cars get a sheet drawn 1/30 s (or a whole slow frame) behind them (pass 3 of carProg), which must write depth or the wet road darkens it. Something new that moves fast needs the same. Sums are 32-bit floats (16-bit on a phone). Pause keeps the caught picture until you
  look round or change something. Pictures go by the clock's number, so they repeat; the studio runs the open time first on a jump in a render (at most 10 s). Presets Slow shutter drive (`?scene=shutter`), Light trails (`?scene=trails`), Zoom burst, Light painting. Mac Studio at 864 x 1152: under 1 ms a frame. NOT: Safari, a real phone, an MP4, the motion judged by eye.
- Everything in one place (2026-12-26, branch `claude/project-thread-l0gc5f`): dunes and skyline merged with the scan's wake, x-ray, glow and lenses, each look tried in all six built-in scenes. New shared looks go into the engine, never into one scene, and
  should be tried in all of them: the brightest (dunes, sakura), the foggy one (skyline) and the jungle with Tiles on are where they break. The gravity and bending alleys, their flickering signs and the X-ray cuts are merged in too (2026-12-26, branch `claude/project-thread-4lg8l5`, which now has everything).
  Glow and x-ray turn their exposure down where very much adds up round about (about() in the sums shader, from the small sizes of T.soft; nothing changes below 2 / 6). In fog glowing points only lose light, or each would add the fog again. The fog's 3D picture is on texture unit 10 (9 is uT3; 11 to 13 are the flicker's: floor, who, levels; scene.whoTex, not scene.tex[3]).
  In a scene that bends: axesOf(c) gives right and up with the lean in it; scanWay unbends the place itself, so scanAt / wakeAt / duskAt take it as it is seen; the wake lifts away from the floor of the street a thing stands in (turned());
  store.air.out = the colour of the air outside the streets (store.air.open is the dunes' open sky).
  Dark (`scandark` always / near, `scanahead`, `scanafter` in seconds): duskAt() in SH_WAVE, from the place alone like wakeAt, so a moment repeats. Preset Scan: dusk. Stills only.
  2026-12-27 (the owner: not as dark as Always): it is wholly as dark as Always from 40% of Darkens before until 30% of Recovers after (before, only right under the scan, where the line itself shines), also at the start and end of its way; in between by equal steps for the eye (pow).
- Skyline in code (2026-12-26, branch `claude/project-thread-m95kag`, = q6jtl1 + l0gc5f merged; src/skyline.js; after a picture the owner sent): Scene › Skyline, or the link `?scene=skyline` (preset Skyline, Splats; also on a phone:
  `soft: true` in MADE). skylineWorker() as the alley's, about 1 s to build. 1 unit = 10 m; 100 units that repeat; the street grid is turned 3:4 so it repeats exactly. The towers in view at the start are placed by hand (`first`), the rest
  thrown; heat() = where the streets glow. store.fly: holding flies level while you look the way it opens, down or up when you look farther down or up. The preset has Push off (ptr 0): it bites holes in towers.
  Fog (store.air.mist, only this scene): veilPass fills a 3D texture along the view with fog (fogProg: the baked glow and thickness x moving banks), fogSum adds it up front to back, veiled() in the splat and point shaders looks it up, so
  it works in Splats too, where hazeOver has no depth. Opacity byte 253 = a lamp, which shines farther through it. Light › Air's three sliders drive it. The brightest fog is rolled off toward pale in fogProg: without it it clips to flat cyan.
  Fine detail (2026-12-26, later): towers within 21 of the middle (T.near) get side() in bays that stand back or forward (st.bays), ledges, window bars, smaller windows and plant() on the roof; each tower has dice of its own, so detail added to
  one leaves the others as they are. store.crisp 2: every splat seen near is drawn as the straight-edged tile it stands for (SH_VS / SH_FS, vEdge < 0; big ones stay soft). Opacity byte 255 = ledges, bars, railings: fewer beyond store.thin.
  About 1.4M splats (a phone 0.9M). fogProg's last lines roll the brightest fog off to pale, in upright shafts.
  Checked in the sandbox: beside the picture, desktop, phone emulation, the seam (99.5 against 100.5 on), the other four scenes still draw. NOT: a real GPU, Safari, a real phone, a whole MP4, the feel of the movement, the studio's Splat Tide after the merge.
- Checked in the sandbox (software GL): the opening look beside v1 running the same jungle, own files, desktop and 390 wide, jumping twice identical,
  a half-second MP4 from the studio. NOT: a real GPU, Safari, a real phone, real music, the feel of the motion. No v2 saved yet.
- Fog City Dusk in code (2026-12-27, branch `claude/project-thread-5nvp15`; src/dusk.js; after the owner's own Blender city "Fog City Dusk points.ply", as a test of how close code gets): Scene › Fog City Dusk, or the link `?scene=dusk` (preset
  Fog City Dusk, Splats; also on a phone, with fewer tiles). Beside Skyline, which is another city and unchanged. 1 unit = 10 m, the avenue repeats every 120. duskWorker(fine, seed) replays the Blender script's own dice (Python's
  random numbers, Blender's white noise) with seed 22: 416 of 416 towers stand where they do there, with the same signs. Any other seed is another city. makeDusk() shares the work out over up to ten workers (light in the air
  three times round, then the tiles): 2.84M tiles (a phone about 60% as fine), about 14 s on the Mac Studio.
  Every tile is a flat, straight-edged piece of wall, window or letter: store.crisp 3 = wallProg (SH_VS / SH_FS with #define WALLS), exact quads with real depth, a soft rim pushed back so seams close. Opacity byte 252 wall, 253 lamp, 254 letter, 255 trim.
  Far off, pieces under about 1 to 3 px are drawn fewer and larger and none beyond wallsEnd(P); the same sum is done in the sorter (sortSeen, `pick.fine`) and in the shader: change both together.
  Fog is Skyline's (store.air.mist) with air.near / air.own (uLook in fogProg: its own colours, no roll-off). film() is a fit of Blender's AgX with the stills' grade; TINT, SHEEN and RED were set by eye beside two Blender stills from the same camera.
  Compared with the stills: towers, signs, haze and mood agree. Not the same: far lit façades are noisier, traffic at a distance is less dense, big signs have less of a halo, reflections are one colour a pane and don't move with you.
  Mac Studio at rest: 22 to 25 ms a frame at 1720 x 1440 and about the same at 2560 x 1440. Traffic stands still; signs flicker (store.who). The comparison pictures: project files, splat-tide/code-dusk.
  A preset or a change of drawing restarts the coming-together (S.asm): wait for 1 before taking a still. Checked: stills in both ways of drawing, scan, x-ray, glow, a lens, phone size; the other scenes against main. NOT: Safari, a real phone, an MP4, the flight judged by eye.
- Modern map in code (2026-12-30, branch `claude/project-thread-wx0nl5`; src/map.js, src/mapview.js; after two pictures the owner sent: a book cover of white lines and small square stations on black, and see-through blue towers): Scene › Modern map, or `?scene=map`
  (also `mapabove`, `maptowers`, `mapdive`, `mappoints`). His answers: an invented city, so it loops; the book cover's look leads, with the towers rising out of it; it opens flying over the city, not as a flat map (that is the preset Modern map, down and up).
  1 unit = 4 m; the map is 600 units square and repeats both ways; you fly along its thickest line. mapWorker() (self-contained, 0.6 s, runs in node) gives store.map: segs (12 numbers a piece of line; KIND trunk, link, fine, grid, ring, route, text, edge), dots (stations), boxes, index = 36 squares, each with its fine lines last.
  In Splats nothing of it is a splat: mapview.js draws ground, lines, stations, then the glass, all light on black, so there is no sorting. Each piece works out its own soft edge and its own blur (cocPx), so no softWalls here. Waves, scan, lasers, wake, pointer and fading are the engine's functions, so shared looks work.
  A `//` inside a shader line eats the rest of that line: use /* */ there. In Points the same city is drawn from ordinary splats made of the lines and boxes (t0..t2), without the map's own controls (mp…).
  Camera: mapPose(), From above 0 (between the towers) to 1 (straight down, flat), `mpover`; towers sink into the map from 0.45 on (`mprise`); Up and down by itself = clock S.diveT. Another map (mpseed, mplines, mptowers, mpblocks) draws it again; those keys are in HW_KEYS, which now means every scene that can be built again.
  Streets (2026-12-30, the owner: more control over their opacity and visibility): groups Streets (mplit all, mptrunk / mplink / mpfine each kind, mplinkn / mpfinen how many of them, mpnear / mpaway close by and far off, mphide), Stations (the white squares), Lights and drawings.
  The scan up each building works here too (preset Modern map scans, `?scene=mapscan`): store.plots = the towers, and as the map repeats both ways, plotAt wraps sideways as well (g.sides, uPlotA.w 2).
  mphide: the towers' faces first take light away from what lies on the ground (multiplying, so again no sorting), then the lines in the air are drawn. At opacity 0 the running lights go on.
  City grid (2026-12-30, the owner: "it feels more like a circuitry than a city with a grid"): `mpplan` grid (default) | free (the first drawing, unchanged). cityPlan() in map.js lays avenues, streets, blocks (some joined, some squares and parks), a river with bridges and a boulevard out on straight paper (u, v)
  and onLand() bends it all as one; the avenue you fly along is u = 0. Every block: kerb (FINE; ids from 2 on carry no running light), then cut into lots, each a house or, near `middles`, a tower. From above the houses lie flat but show (`mpflat`). White squares, survey grid: off by default now (they read as pads and traces);
  Hidden by towers 60%. In Points a house is only the edge of its roof, or the streets drown. Stills of all presets, another number, the old plan, phone size, the studio; no errors.
  Colours of the map (2026-12-31, the owner's wish; one group): towers, houses, main / side streets, kerbs, labels and rings, routes, running lights (`c_mp…`), in Points too: every splat says what it belongs to (`map.dyes`), and dye() in mapview.js writes the scene's colours anew when one is changed.
  Grown city (2026-12-31, the owner with a street map of Los Angeles: ours was "too predictable"): `mpplan` grown (default now) | grid | free, src/grown.js, handed to the map's worker as growCity. 900 units instead of 600. Order: regions (sea, hills, parks, airfield: off(x, z) = how far outside), long roads (keep / room = distance
  to the nearest), towns (nearest of 26 middles; about half share one grid, the rest have an angle of their own; put() = from a town's paper to the ground, inTown() = may something lie here), main streets, patch() (cut again and again, then strips / curls / sheds), blocks. A street is walked along and cut exactly where inTown / clear end, so seams are clean.
  A new kind of neighbourhood = a function like strips and a line in patch(). To judge a plan quickly: run mapWorker in node and plot map.segs as black lines on white beside a real street map. About 80,000 pieces of line and 33,000 houses, 1.2 s to draw. Stills of all presets, another number, the two older plans' switch, phone size, studio; NOT a real GPU's speed.
  Hills, events, flashing streets (2026-12-31, the owner's wishes). Relief `mprelief` (0 = flat; also `mpcont`, `mpshade`, `c_mpland`): the worker makes map.land, a grid of heights (raise(); flat at the sea, airfield, river), and every line, station and box carries the height under it; the shaders multiply by uHill. The land is drawn into the depths first, so hills hide what is behind.
  In Points the height is baked in, so `mprelief` and `mode` build the city again there. mapLand(map, x, z, relief) in src/events.js = the height at a spot: whatever is placed on the map needs it.
  events.js: cityEvents() = cars, planes, beacons, arcs (`mpev`…, key D), streetFlashes() = streets that flash (`mpfl`…, off by default, key N). Both go by their number and the clock; only the place is settled when first seen (S.events, S.flashes). A flash is handed to the lasers' own machinery (beams with street: true, 24 beams in all, each with its own reach, width, haze), so it really lights what is near, in both ways of drawing.
  Tracker: Lock onto › City events (S.heads, S.lit). A preset may carry `tracker: {tk_on…}`, which is switched off again by the next preset. Presets Modern map in the hills, tracked, streets flash (`?scene=maphills`, `maptracked`, `mapflash`). Stills in the sandbox; lasers in the alley identical to before; NOT a real GPU, Safari, a real phone, real music, the motion by eye.
  Names, mirror, schematic, glass tubes (2027-01-01, the owner's wishes, two pictures of his: a grey wireframe city over a black mirror, coloured glass columns). src/names.js: every place on the map has a name (namesOf), written on pins (`mpnlay` pin, his choice: a thin line up from the place, the name on a bar, turned to you; PINS says how large and
  from how far) or flat on the map. Who has room is worked out per picture, the first in the list stays (pinned()); labels fade by S.clock and settle at once on a jump. Ticks beside towers show real heights now (a unit = 4 m).
  src/mapglass.js: mirror `mpmir`… = the city drawn once more at half size, each thing turned over about its own foot (uUp.z), looked up in the ground shaders by mirrored(); schematic `mpsk`… (sketchOf, lines of kind 8); `mplook` tubes (tubesOf, TUBE_VS / FS; `mpeq` = heights by the music, else the beat). All off by default.
  Presets Blueprint and Glass spectrum (`?scene=mapblue`, `mapglass`, `mapnames`). The mirror roughly doubles to triples a frame in software drawing; NOT measured on a real GPU. Behind a hill a tower's mirror image may show through its near slope. Lines of changing width need values times w (vEven), or they tear along the middle.
  Stills only, in the sandbox, desktop, phone size, the three city plans, points, the studio; NOT: a real GPU, Safari, a real phone, an MP4, real music, the motion judged by eye.
  Points and solid in one picture (2027-01-02, the owner's wish): src/mappoints.js. Group Solid and points: Towers and houses `mptow`, Streets `mpstr`, Schematic `mpskas` = same (as Drawn as says) | solid | points | both; `mpptn` how many, `mppts`, `mpptb`, `mpptl` loose.
  Its points are found in the shader from their number on the very pieces mapview.js draws (texture per kind, a sum of lengths per square, picked by a binary search), so points and glass fit on each other and hang in the same mirror. partsOf() in mapview.js says what each part is made of.
  Drawn as Points: streets and glass boxes are still the scene's own splats (gusts, tiles, glow, x-ray work on them; their part is in t0.w: 1 lines, 2 towers); with glass tubes all of it comes from mappoints.js. draw(…, stage): 1 = ground and mirror under the points, 2 = what comes over them. So mirror, schematic and tubes work in Points too.
  Presets Spectrum in points, Glass and points (`?scene=mapbeads`, `mapboth`). Stills only, in the sandbox, desktop, phone size, the studio; NOT its speed on a real GPU, Safari, a real phone, the motion by eye.
  Spectrum on the buildings, motion for all points (2027-01-02, the owner: not the tube shape, the original buildings; and Motion should work on the points in Both). Replaces what is said about glass tubes above (tubesOf, TUBE_VS / FS are gone): `mplook` box | spectrum. glow() in BOX_FS = the panes of a tower,
  drawn by glowing() in mapview.js in three goes (depths, what shines through, the front); hueUp / dance / sprayOf in mapglass.js are shared with the points, so both stand at the same height and colour. Houses keep their glass and glitter in the colours.
  SH_MOVE in engine.js = how every point moves (carried: drift, shimmer, rise, wind; blown: gusts), used by SH_PVS and by moved() in mappoints.js: change it there once. Scan wake and Loosen work on the map's points too; Tiles and Dissolve at edges do not. controls.js MOV = there are points that can move (also in Splats with parts of the map in points).
  Comparing stills of two builds: run each build twice, a run of the jungle can differ from the next by about 1% of its pixels without any change. Stills only, in the sandbox; NOT the speed on a real GPU, Safari, a real phone, the motion by eye.
  Checked in the sandbox (stills: all five presets, scan, laser, thermal, zoom lens, slow shutter, phone size, a new map number, the studio). NOT: a real GPU's speed, X-ray as a picture, Safari, a real phone, an MP4, the flight judged by eye.
- A scan up each building (2026-12-30, branch `claude/project-thread-6mz8c2`, the owner's wish: "scan going bottom to top of the buildings but triggered at different times and speed"): Light › Scan › Direction › Up each building (`scanway` 'each', scan.kind 3), src/rise.js.
  It is one more way of the scan, so colour, width, Darken the rest, As it comes and everything In its wake work with it. They set out `risewhen` (own / beat / bar / kick / snare / hat / press), Buildings at a time `risemany`, Lines on each `riselines`, Speeds differ `risevar`. Pad Scan (L) sends them all.
  plotsOf(scene): a map from above, each square with the number of its building. A city made in code says where they stand (store.plots, nine numbers a box: number, middle x z, half sizes, cos sin, from, up to); in any other scene they are found in the splats. None in the gravity alley (there up is not one way): plain Up instead.
  riseNow writes per building how long ago its line set out, the time before and the next (texture uClimbs, unit 17; the map uPlot, 16), all from its number and the clock, so a moment repeats; only hits and Scan pressed are remembered (S.sweeps, S.risen). In Splats the line is worked out per pixel (climbing() in SH_LINE), as tiles are larger than it.
  Its width goes by the usual height of the buildings (wideOf). Towers drawn as Lines have no wall to shine on, so linesOver draws the line itself as a ring round each (ringsOf). Presets Skyline scans, Fog City scans, Highway scans (`?scene=skyscan`, `cityscan`, `roadscan`).
  Checked in the sandbox (stills): the three cities, both ways of drawing, glow, x-ray, wake, depth of field, phone size, a studio layer; the timing rules as numbers; the owner's Fog City file (280 buildings found); other scenes as before (Fog City and the highway are built a little differently each time, before this too: compare old with old first). NOT: a real GPU, Safari, a real phone, real music, an MP4, the motion judged by eye.
- Constant roll (2026-12-26, the owner's wish; every scene, Points and Splats, camera path and studio too): Camera › Walk › Constant roll (`roll`, -90..90 degrees a second, 0 = off). Its clock is S.rollT in degrees, one of RATES, so a moment repeats; at 0 it
  eases back to level the short way. view.render adds it to c.roll, on top of Leans into turns; view.roll = the lean now. tilted() in index.html turns drags and steering by it, so the picture follows the hand upside down as well. Stills only; the feel not judged.
- Fog City curves, and its blocks are uneven (2026-12-27, the owner's wish). Scene › Place: Curve up, Curve sideways, Twist (`cityup`, `cityside`, `citytwist`, -1..1, all 0 = flat, drawn by the same code as before). Keys of their own, since the bending
  alley's `curl` is 1 by default. store.warps = {reach, turn} in dusk.js switches them on; any endless street along z that is a city of walls (crisp 3) could have it. It is the bending alley's SH_WARP / warpOf with uWarpTurn = the way it curls in (up, or to a side), measured from
  where you fly, twisting about your own height; 100% = a ring of 4 repeats (radius 760 m, just over the tallest towers). Fog is looked up unbent (fogProg). sortWound = the walls' sorter for it, a list per copy (all within reach, farthest first); its thinning is the sum in SH_VS: change both together.
  City blocks (`blocks` varied | even, a change builds the city again): even = the Blender city, dice for dice (duskWorker's third argument; checked: the plan is identical). Varied = blocks() lays CROSS and SIDES anew, joins some blocks across a street (OVER_, closed()), leaves some squares open, cuts the rest into lots;
  town() puts towers on them, up to 1.75 x as wide (`big`), and bridges. Presets Fog City ring, Fog City wrung. After a jump of the camera wait 4 frames or so before a still: the order of the tiles comes a moment later.
- Neon Highway in code (2026-12-27, branch `claude/project-thread-jbkszu`; src/highway.js; after the owner's Blender road "Neon Highway points.ply", "so we have more control"): Scene › Neon Highway, or `?scene=highway` (preset Neon Highway, Splats; also on a phone).
  1 unit = 1 m, repeats every 960. It uses Fog City's towers, signs, light, film and fog: duskWorker(fine, seed, even, OTHER) takes another place (OTHER: head of dusk.js), raiseCity() shares the work out; Fog City itself is built exactly as before (its hash in node). highwayPlan(how) replays Blender's
  dice with seed 31: 126 towers and 954 signs stand where they do there. Its own controls (Scene › Road and city, keys hw…, HIGHWAY in index.html → HOW in highway.js; kept by presets) build everything again 0.7 s after a change, and you stay as far along. A new control = a field of HOW + a knob there.
  Look: `lift` opens the dark, `mist` / `veil` / `dye` the haze, `glass` the video walls, GLOW the lines of light (above about 0.5 the film burns them white). The asphalt lies over a second, coarser layer that hides the joints.
  Wet road and lit haze (2026-12-27, the owner: reflections more realistic, neon should light the air), both worked out as it is drawn, in engine.js (neonProgs, made only when a scene asks): store.road (middle line, sideways, up, a metre apart) → roadOver: every pixel on the road follows its mirrored
  line of sight through the finished picture and its depths (so what is off the picture is not mirrored), sharp in puddles, spread by the asphalt elsewhere. It uses the Wet floor controls (wet, puddles, wetshine, wetstreak, wetdark, rain); the build knob Wet road is gone. Only the road you drive on; the others keep a baked mirror (mirror(), eye 12 m behind).
  store.glows (more() in highway.js: 2,970 signs, tubes, strips, lamps, tail lights, sixteen numbers each) → neonOver: the 130 that matter most from here (a phone 60) light the haze round them, at a quarter size, no farther than what stands there, each flickering as its sign does; no shadows in it. Light › Air: Neon in the haze (airneon), Its reach (airglow).
  Any scene made in code whose walls leave depths can bring either. Mac Studio at 864 x 1152: about 5 ms a frame for both, 12 to 13 → 17 to 18.
  Traffic drives (2026-12-27; Motion › Traffic: carsp, carglow, c_car, cartrail, cardust, carsize, carwind): store.traffic {ways: every road's middle line, sideways, up, a metre apart; cars: road, start, lane, m/s, number}, so cars are no tiles any more. trafficOver in engine.js, before neonOver and roadOver, so the
  bars light the haze and the wet road mirrors them. Where a car is goes by S.carT alone; a trail's points belong to spots of the road (numbered by the distance driven), so they stay behind and a moment repeats. One speed a lane. Not in X-ray. Any scene with roads can bring one (Fog City's cars still stand).
  Minimal looks (2026-12-27; Scene › Buildings and signs, live; presets Minimal highway, Signs only = `?scene=minimal`, `?scene=signs`): Buildings full / outlines / none (`bare`), Boards (`boards`: off = only a sign's glowing letters), Floating signs (`floaty`), Bob; Motion › Traffic › Density (`cardens`, 0..4).
  Every tile has a kind in t0.w (262144 x kind: 0 always, 1 tower, 2 tubes on towers, 3 signs only shown once the towers are gone, 4 / 5 the boards of 0 / 3, 8 and up a floating sign by its rank); left() in the shaders, showsKind() in the sorter and followPoints: change them together. The four bits above the flags mean t0.w is no longer small: test bits, never add 0.5.
  Outlines = store.towers {lines, pos, idx}: linesOver draws the edges as light (screen blend, or they turn dark before bright haze), scene.hull = the closed towers in the depths only, so near ones hide far ones (See through lets them show). Floating signs: floats() in highway.js, dice of their own, so the city stays as it is. A build is not the same to the last tile twice (about 100 of 1.6M).
  Outlines as points (2026-12-27; `bare` 'dots', preset Highway of points = `?scene=points`): bitsOf cuts store.towers.lines into 8 m pieces in a texture, drawDots (engine.js) draws them with SH_PVS under #define DOTS: every point is found from its number, denser the nearer, in both ways of drawing, so
  waves, scan, wake, gusts, pointer and depth of field work on them as on all points; also in the glow / x-ray sums (softProgs(follow, dots)). dotwide, dots, dotpx. For lines and points: linenear, linefar / linefrom / lineover (their own fade with distance), linehaze (how much the air hides them); lines also linew to 30, linesoft (glow).
  Depth of field in Splats for scenes of walls (crisp 3 and up, so Fog City too): softWalls: tiles stay sharp and softOver blurs the finished picture (uEven), then outlines are laid over it with a blur of their own; a point's disc shows if its middle does (uLens). Blurring tile by tile tore the road apart. Mac Studio at 864 x 1152: points 17, with depth of field 19, at 8 x density 18, lines 18 ms a frame.
  Mac Studio at 864 x 1152: outlines 15.6 ms a frame, none 14.9, full 15.6, traffic at 4 x 18.3, outlines as Points 38. The alley, dunes, sakura identical to before (stills).
  store.crisp 3.5 = as 3, but a tile stays the exact piece it is until thinner than a pixel. store.wallsEnd = how far tiles are drawn in the fog. It is a flight (hilly path), so Fog City's curve and twist are not there. A flickering sign may be off in a still: compare with neon 0.
  1.6M tiles. Checked: beside the file from the same places, another city with every knob turned, desktop, phone size. NOT: Safari, a real phone, an MP4, the drive judged by eye.
- Published on 2026-12-28 with the owner's OK ("lets publish it all"): Fog City Dusk, the subway, the grid, Neon Field, Black Cube and Cloud Flight, merged on branch `claude/project-thread-qgh93w`. SplatTide.HELD (end of controls.js) is empty now; a scene put on that list is left out on the live address only, with its presets. trafficOver (highway, subway) and streamsOver (Fog City) are two different traffics, both called in the same place; gridOver comes after neonOver and before roadOver.
- Subway in code (2026-12-28, branch `claude/project-thread-b609rx`; src/subway.js; the owner's idea "as the highway but a subway run, more minimal", after a black station photo and a picture of nested glowing squares): Scene › Subway, `?scene=subway` (you ride), `?scene=platform`
  (you stand on the platform), `?scene=redline` (slow shutter: every ring draws a red tube). 1 unit = 1 m, a loop of 960: station, round tunnel with light rings, station, square tunnel with light frames. One worker, about half a second, 200k tiles; it is a flight like the highway.
  store.whole = so light that every tile is always drawn (Density does nothing). A tile's turn is kept without its w: where w would be small the tile must be turned half round on its own face first, or it lands crooked.
  The trains are the highway's traffic with `ring` {r, up, floor} in store.traffic: ringProgs() in engine.js draws the ring, its light on walls and haze, its tube in a slow shutter; the trail is dustProg's points set round the ring. All of Motion › Traffic works on them.
  Polished floor: store.road.smooth 1 (roadProg uWetB.w: no asphalt, fewer looks, each followed more closely), road.low / edge = a second mirror a step lower (the track bed). The highway's branch of that shader is unchanged (stills identical to main).
  Camera › Walk › Aside (`aside`, metres; every flight).
  Checked in the sandbox: stills in both ways of drawing, all parts of the line, desktop and phone size. NOT: Safari, a real phone, an MP4, the ride judged by eye.
- Corridor in code (2026-12-30, branch `claude/project-thread-qfv503`; src/corridor.js; the owner's wish: Corridor as a point cloud, with his picture of blue streaks along a dark room): Scene › Corridor, `?scene=corridor` (preset Point corridor, points), `?scene=bluecorridor` (Blue corridor, points), `?scene=corridorturn` (Turning corridor, Splats).
  A new scene, not the Corridor page's code: a straight 240 m that repeats, 163,000 tiles, built in about a second. Nothing that moves or shines is built in: store.hall (blocks, balls) + store.who (block number and wall, a number of its own, how bright) and the part in t0.w (HALLPART: face, edge, grid, streak, ball, flat floor).
  engine.js: hallNow() works out where each block and ball is from the clock or beat number alone (so a moment repeats) into a small texture on unit 13 (where the alleys keep their flicker: a scene has one or the other); SH_HALL hallAt() moves, hallLight() lights, in both ways of drawing. Lines get more points than their surface would (HEFT in followPoints).
  Lines need opacity byte 254 or the wall behind swallows them in Splats. findFloor is skipped for it (it wipes the parts in t0.w). Floor › Flat mirror = store.road with slab, clear (mirrors also when looked down on); the mirror now also works in a street bent by Curve / Twist (roadProg).
  Controls hl… (hallGroups in scenes.js; HL = those that build it again); placeGroups = the highway's and these, used by the page and the studio. Checked in the sandbox: stills both ways of drawing, x-ray, glow, scan, twist, phone size, a change of shape, the studio; subway and jungle identical to before. NOT: a real GPU's speed, Safari, a real phone, an MP4, the motion judged by eye.

## Neon Field (2026-12-28, branch `claude/project-thread-bgebqx`)

- `experiments/neon-field/` (the owner's idea with a reference picture: teal tubes in fog over a wet floor, camera moving into the depth, bars that animate in patterns, change colour, "rotating in clone fashion"). Plain WebGL2,
  no meshes, no point cloud, no Splat Tide: `src/shaders.js` (passes), `src/bars.js` (the field), `src/render.js`, `src/app.js` (controls, presets, clocks). Metres, y up, the camera looks along +z.
- 2026-12-28, second pass (the owner): the building and the figure are gone (v1 still has them), so there is only the floor. New tab Links (keys net…): lines from tube to tube, in bars.js (chosen: by where bars stand at rest, so links never
  change while things move or the camera travels; linksAt: 20 numbers a line, at most 5,000, a phone 1,500) and LINK in shaders.js. Signals run along them and the tube they reach flares up (flareUp; Tubes wait in the dark). Strings = many lines between two tubes.
  Links are drawn, not worked out exactly: as seen, upside down for the floor, and small and blurred for their glow; they do not light the ground. Actions Signal (L), Rewire (R), also reactions. Links are on in the opening look, off in the older presets (HARD).
- Light is exact per bar: air() = haze along a line of sight (asinh along the bar x atan along the ray, plus a forward-scatter peak by eye), onto() = light on a surface, the wet floor finds the spot of each bar the mirrored ray passes
  nearest and how far the ground must tilt to show it (streaks come from that and the ground texture). Haze is drawn small (direct and mirrored in one pass) and brought up by depth. uAir falls as the field gets fuller, or it washes out.
- The field never ends or repeats: row k is at k x Rows apart, everything of a bar comes from hash(row, number, seed) and the clocks in S, so a moment repeats. At most R.MOST bars (160, a phone 90), nearest rows first; the distance shortens to fit.
- Layouts Scattered / Rows / Rings (3 or 4 in a ring = gates). Turning tab = the cloner: Each row further, Each copy further, Ring twist, Later row by row (lagrow, in turns of the clock), on and on / in steps / to and fro. Patterns: lit() in bars.js.
- 2026-12-28, third pass (the owner: "lets do it" to five ideas, then slow shutter and Splat Tide's splitter lens):
  Changing formation (`fmon`, key F, reaction `form`): place() in bars.js gives a tube's place in any layout (two new: Spiral, Overhead), S.base + S.forms = where it is and where it is going, each eased per tube (`fmt`, `fmlag`, `fmrnd`); picking
  another Layout glides too, a preset snaps. Links stay chosen by `layout`, so they stretch. Rows that belong to a layout use inLay() (reads Confluence.neon = the panel's values).
  The music (Light › Pattern › The music; src/music.js): the file's own spectrum, 32 slices, worked out when asked and kept, scaled by looks all through the file, so a moment repeats; `mspeed` = tubes further off play what was heard before.
  No file: a made-up tune on the tempo. In a video it uses C.render.soundAt, and with this pattern a video without a take carries the file from its start.
  Water tab: water overhead (`roof`) = a second floor turned over (floor flag 2 in LIGHT); images mirrored more than once are drawn as copies (uMir, uOrder) into linkB; two waters mirror far more strongly on purpose (glint()). Rain: streaks found from
  their number, lit by the tubes (RAIN), rings in the floor's slope (rings()). Pointer (its own icon in the rail, the kit moves a group of that name): touched() keeps a warmth and a lean per tube.
  Lens tab: Slow shutter = the mean of the light while it is open (NL_OPEN / NL_SHUT in src/lens.js; `shutlight` weighs bright light more), flow / shots / build; tubes are drawn at six moments between frames, each with the camera as it
  stood then (F.moments), links, haze and reflections only once a frame. Splitter lens = Splat Tide's shaders copied, on the finished picture: change a glass in both.
- Light trails (`trails`): the brightest of now and what is left of before; the tubes are drawn at six moments between two frames so the trail has no gaps.
- A preset sets all clocks back to 0 (bars start upright). Actions Wave (W), Quarter turn (Q), Strike (X), New field (N), also as reactions.
- Third pass on the Mac Studio, ms a frame at 1080p / 4K: Neon field 3.8 / 8.5, Shape shifter 7.5 / 17.5, Neon organ 7.1 / 17.3, Between two waters 6.5 / 17.7, Neon rain 4.4 / 10.4, Slow shutter 5.3 / 11.1, Cut glass 6.4 / 17.7.
- Mac Studio, a frame drawn and read back: the opening look 5 ms at 1080p, 9 at 4K; full fields (150 bars) 9 to 10 at 1080p, 17 at 2560 x 1440, 23 at 4K. Live drawing is held at 3.1 million pixels, a video is always full size.
  Checked: stills of all presets, panel, phone size, a made-up beat file, a 2 s MP4 of Neon organ (sandbox). NOT: Safari, a real phone, real music, the motion judged by eye.
- 2026-12-28, fourth pass (the owner: "the floor is more rugged, chaotic", with a picture of a battlefield; no clouds, trees or figure; the bodies in it were left out too): Ground tab (`land` '' = the flat floor, unchanged | on), src/ground.js.
  This part IS meshes: land rings (twice as coarse each time, their points slide onto the next ring's) + thrown pieces (slabs, chunks, timber, sandbags, sheet iron, rods, wire; throwPieces, from numbers, 3 m cells). Its height is worked out in land() (shaders) and NG.at (camera, pieces): change both.
  Water always lies at height 0; Standing water moves the land (landOf in app.js), and tubes and camera go up with it (S.lift, NG.road). Passes before FLOOR: LAND (distance, normal, stuff), the same upside down for the pools, EARTH (light on it, in a picture of its own: LIGHT has no texture slots to spare).
  Shadows: now and then the land with its pieces is drawn from above, and HORIZON turns that into how high it stands all round (five numbers a spot), so each tube lights only with the part that looks over it. Pale sky (`sky`…) also works over the flat floor. Edges are smoothed (NG_EDGES) only with broken ground.
  Links are hidden by the land, tubes too; depth of field still blurs only tubes. Presets No man's land, Red trench, Flooded ruins, Signals over the field (LAND = what they share). Switching it on takes a second once (the land is thrown).
- 2026-12-28, fifth pass (the owner: "add the dust like you did on cube", and reversed gravity as an option):
  Dust (Haze & floor › Dust, on by default): DUST in shaders.js, points found from their number and S.dust in a box that goes along with the camera (a third of them close by), lit by the tubes and the pale sky, out of focus with
  Depth of field; drawn into the tubes' picture, so trails and slow shutter take them along. Not mirrored in the floor.
  Reverse gravity (Ground › Reverse gravity, off by default, also over the flat floor): NG_FLY_V in ground.js. Each rock comes from its number and the clock S.fly alone (out of the ground, lies, trembles, lifts off, gone, then
  another somewhere else), so nothing is stored; Speed 0 holds them in the air, below 0 they sink back. Rubble hovers (`float`) lifts a share of the thrown pieces in NG_BIT_V; those are left out of the shadow map, and the rocks throw no shadow.
  Leap (key U, reaction `leap`, beat or hit) pushes S.fly on. Over the flat floor F.land = GRAV (flat: true): only the rocks are drawn, uRug is .25 (below .5 = the floor stays the wet floor). Presets Reverse gravity, Weightless ruins.
  Mac Studio at 2033 x 1525, ms a frame: Neon field 4.5 (4.2 without dust), with rocks 5.2, Reverse gravity 6.6, Weightless ruins 9.4. NOT: Safari, a real phone, an MP4, the motion judged by eye.
- 2026-12-28, sixth pass (the owner: a scanner as on the point clouds, with weightlessness in its trail): Scanner tab, src/scan.js (off by default; presets Scanner, Radar, Shockwave).
  A pass is planted where the camera stood (S.scans, twelve at most, oldest first; radar goes along with you). scRun() in the shaders and NC.run() in JS say how far along its way a place lies: change both together.
  Everything follows from how long ago a pass came by: the line (EARTH, LIGHT), the sheet in the haze (HAZE, scHaze), dust, tubes (NC.tube: flare, Darken the rest), glow, rocks.
  Lifted rocks are a second batch in NG_FLY_V (uByScan, lifted()), beside those of Reverse gravity; they lie still until a pass comes. Reworked the same day (the owner: they shrank, and popped up in the air):
  their size goes only by the place they lie at; Fall back = the arcs of all passes added up, each starting and ending at rest, so forgetting a pass changes nothing; Fly off = an even speed until 20 m up or 14 s, drawn once per pass
  (uFlight) beside the new rocks on the ground. The 85% smallest are the plainest shape (uLarge), as every pass is a batch. Up to twelve passes are kept (NC.MOST and the array sizes in NF_SCAN: change both). Rubble the same way.
  Rubble: NG_BIT_V, uWake.w. Its shadows stay as they were. Action Scan (key C), reaction `scan`. Mac Studio at 2033 x 1525, ms a frame: Neon field 4.9, with the scanner 8.2, Scanner 10.6 (6.7 without), Radar 6.6, Shockwave 10.4. NOT: Safari, a real phone, an MP4, the motion judged by eye.

## Cloud Flight (2026-12-28, branch `claude/project-thread-qomfdz`)

- `experiments/cloud-flight/`: a flight through volumetric clouds that never ends, with neon hung in them. The owner asked for it after sending https://github.com/lovisdotio/cloud-lab
  (Lovis Odin, MIT: LICENSE-cloud-lab.txt stays beside the page, the credit in Quality and the description too); no points wanted on this one. "Cloud Flight" and the looks of the neon are our choice.
- src/clouds.js (kinds, moods, blobs; `towers` is ours), src/shaders.js, src/engine.js (createView: shape, light, draw), src/flight.js (the way, neon items, lightning), cells.dat (their noise, 3.5 MB). 1 unit = 1 km. Plain WebGL 2.
- Changed in their shader, marked [ours]: the sky repeats for ever (REPEAT, not mirrored: mirrored copies were lit from the wrong side), decks are blended at the edge when baked, turning about one middle became many eddies,
  lean is bounded, empty air is crossed in strides of 360 m. Every span divides 1000 km and every noise and sine used while flying fits into 1000 km: at 1500 km everything moves back by 1000 (WRAP). Keep that when adding noise.
- Neon: up to 8 shapes as exact distances to a line (lineOf). TRACE lights the cloud with them (neonOn) and stores how much of each comes through the cloud in front (seen0 / seen1, one channel a shape); FINISH draws the tubes
  sharply at full size and dims them by that. A new shape = a branch in lineOf, KINDS in flight.js, an option in index.html. Neon costs next to nothing beside the clouds.
- Drawn at Sharpness (half size, at most 2.5M pixels' worth of canvas), SETTLE lays each frame over the ones before, moved to the new camera by the mean distance of the cloud. Keep it smooth lowers it under 42 fps.
- The way: points 3 km apart, each picked from 40 by depthAt (the baked cloud read back coarsely). Through the clouds = the share of time in cloud (0.4 is about a tenth; 1 about 30 to 60%). A new kind or number starts at a clear spot (begin).
- Mac Studio (M1 Ultra) at 1920 x 1200: 9 to 16 ms a frame in every preset. Checked: stills of all presets there and in the sandbox, phone size, wrap, a 1 s MP4. NOT: Safari, a real phone, real music, the flight judged by eye.
- The clouds change shape (2026-12-28, the owner: "can you animate the cloud themselves?"; v1 is without it). Clouds › Movement: Change shape `morph` (1x = the noise wanders 100 m a second), Come and go `grow`, More or less cloud `cover`, Swell on the beat `breathe`,
  pad and reaction Swell (W); the old Billows is now Sways `wind`. shaders.js wander() / swelling() move every scale of the noise on its own way (by kind); page clock `age` in km, so a moment repeats. engine.js shape(): the cloud is worked out for moments STEP apart in three
  R8 volumes (two in use, the third made a few slices a frame), blended into `field` every frame (BLEND_FIELD, where cover and swell are added too); its light follows in quarters over four frames; depthAt gets the new shape through askBack() without waiting. Preset Time lapse.
- Drawn as points was tried on 2026-12-28 and taken out again the same day at the owner's wish ("forget about the point cloud … keep the regular rendering"); it is in git (10c9e86, 9ab771c). Don't bring it back unasked.
- One cloud (2026-12-28, the owner: "a scene with just one cloud, illuminated by random neon lights around it, the sky is dark"): Clouds › Sky › Endless / One cloud (`solo`; P.alone, shader `alone` = no copies, finer steps, no end-of-sky fog). Only kinds with `one: [middle height, how large]` in clouds.js
  (they end before the edge of their copy); the Kind list changes with it. flight.js stepAlone / lamp / view: the camera circles (`circle`, `dist`, `above`; drag turns, wheel = distance, hold = closer), each light comes on at a free spot round the cloud (`stand` off its surface), stays about `nstay` s,
  fades over `nfade` and goes; pad, key E and reaction Lights elsewhere. Tubes seen or only their light (`nshow`), any sky. Presets One cloud, One cloud glowing, One cloud on the beat, One thunderhead; they set their own `seed` although presets keep it. `?look=<preset name>` opens a preset.
- A grid instead of the buildings (2026-12-28, branch `claude/project-thread-uu2szz`): Neon Highway, Scene › Buildings and signs › Buildings › Grid (`bare` 'grid'), or `?scene=grid` (preset Highway on a grid). The owner's brief: keep the highway as it is, only the buildings make room
  for a grid, as an option. (A whole scene of its own with sky, tower and terraces came first and was "way too far": don't bring it back unasked.) grid.js: under() = an endless floor worked out for every pixel, which leaves its depths, so haze, scan, lasers, shutter and focus work on it;
  mirror() = what it mirrors of the finished picture. For the towers 'grid' counts as 'none' (bareOf), so their signs stay. Live controls gf… (colour, brightness, squares, lines, height under the road, reflections, running lights), clock S.gridT. The road dips 9 m at most, hence 10.5 m below.
  Not in X-ray. Stills only, in the sandbox. NOT: a real GPU's speed, Safari, a real phone, an MP4, the drive judged by eye.
- Fog City's traffic and the slow shutter (2026-12-28, the owner's wish: "the same traffic with light bars", the flying cars gone). No car is a tile any more: traffic() in dusk.js lays straight lanes in the streets, on the raised roads and in the air (over the avenue at four heights, over every
  other cross street; clear() keeps them off the bridges) → store.traffic {lanes: 12 numbers each, streams: lane, start, number, rank 0..4, long, metre}; both plans' dice still fall as they did. engine.js streamsOver draws them (streamProg: bar, glow, light on the road, the sheet for a slow shutter;
  wakeProg: the band behind a car; sparkProg: points behind the 160 nearest), after trafficOver, which is still the highway's (a few hundred cars on curved roads). All in metres, bent with the city (bent()). Where a car is goes by S.carT alone. Colour (c_car) shows on what drives away from you, c_car2 on what comes
  toward you; In the air (`carair`). Controls in Motion › Traffic (o.skies). About 0.5 ms a frame on the Mac Studio (5,300 cars, four repeats).
  Slow shutter in a street that is bent (city, bending alley): velAt undoes the bend and bends again as it was a frame ago (uWarpWas, bentBy), else the smear went the wrong way. Presets Fog City slow shutter / light trails (`?scene=cityshutter`, `?scene=citytrails`), Slow shutter (any scene).
  Looked at with the shutter open: every scene made in code and the jungle, as stills. NOT: Safari, a real phone, an MP4, the motion by eye.

## All six new pieces in the studio, and Splat Tide's scene picker (2026-12-29, branch `claude/project-thread-qgh93w`)

- `experiments/splat-tide/src/scenes.js`, shared by the page and `studio/layers/splat.js`: MADE (the scenes made in code), SCENES (the cards of the picker: id, name, a line, heading, picture in presets/), LINKS, FITS (the presets made for one
  place: choosing one goes there, in both; all others stay where you are), the scene rows and the highway's controls. A new scene = a line in MADE, SCENES and FITS, its script in index.html and its import in splat.js. All scenes are in the studio now.
  `source` 'grid' = the highway with `bare` grid. "Opens with" (`scenelook`): Its own look lays the scene's preset on, Your settings changes only the place.
- Kit: a chips row with `gallery: true` (bundle.js makeGallery, `.ctl-gal*` in bundle.css; options [value, name, line, heading], pics(value), change, onPick by hand only): the current picture in the panel, a window of tiles to choose from. NOT in the design system yet.
- WebGL pages in the studio: core/page.js with `gl: true` (layers/cube.js, neon.js, clouds.js), so the gallery page is the one copy, as for the WebGPU pages. One run for the layer's life; a jump = __page.reset() + __page.walk(dt) from 0 to the moment, the last of it drawn as
  far as the picture remembers (memory()): all in each layer's `tail`. A page that gets a new clock or remembers something new needs it there. Black Cube's video on the faces is the one file the gallery page keeps in the browser; its "Hear its sound" hands it to Signals.
  Cloud Flight: P.exact (engine.js) = nothing of the moment before is left; "Keep it smooth" is off there. Repeats: Black Cube and Neon Field to the byte, Cloud Flight but for its fine grain.
  Checked in the sandbox (stills, playing in = jumping, short MP4s) and as full HD stills on the Mac Studio. NOT: Safari, a real phone, real music, Black Cube's own video in the studio, frame rates (the Mac was busy).
- `claude/project-thread-2npwbx` = a second version of the same work, made by mistake at the same time: don't merge it.
- Preset pictures in the studio (2026-12-29): the inspector takes them from the gallery page (`experiments/<slug>/presets/`, presetPic in studio/library.js), for every layer made from an experiment. Before, no layer had any. Particles' own preset Ripples has none.
- Video export in Safari (2026-12-29): Safari's encoder never gives a frame back in latencyMode 'quality', so exports stopped at frame 10. encoderMode() / encoderRoom() in kit/gallery.js (used by kit/render.js and project/project.js; a copy in studio/core/render.js): 'realtime' there, and a wait that ends with an error instead of hanging.

## Captions, a studio effect (2026-12-29, branch `claude/project-thread-4uqyih`)

- `studio/effects/captions.js` (after a reel the owner sent; studio only): tiny captions, hairlines, crosses, a frame round a detail, very large words. Six layouts (layouts(): each only says what lies where, in px at 1080, and when it comes) + Take turns;
  "Start from" has them ready, also On paper (Paper covers the picture; it stays small in a window, or away for the title and the big words). Words are kept when choosing one. {time} {bpm} {bar} {no} work in all texts.
  Drawn on a 2D canvas, only while something moves; the pieces of the picture (windows) and the paper in its shader. Timed (Plays: a step or hit = a change); all from the change's number and age, so a moment repeats. While stopped it is shown finished.
  Blend › Adapts = black or white by what lies under each letter. A new layout = a function there, its id in ORDER and a line in the Layout row. The Mac uses the real Helvetica, the sandbox shows Inter.
  Checked in the sandbox (stills in 16:9, 9:16, 1:1, typing, reload, a 4 s MP4, panel at 390 wide). NOT: the Mac's GPU, Safari, a real phone, the timing judged by eye.
- 2026-12-29, second pass (the owner: faster changes, more animation inside): Changes goes down to a quarter beat (the drawing in is hurried to fit: `need` / `fast` in paint()). Movement (`shuf`, `much`, `glide`, `uneven`, `fills`, `run`, `runsp`, `pan`; on by default): between two changes the layout is shuffled inside.
  In a layout go(n, fn) = a number that glides from step to step, mv(n) = the same for a thrown number, deal() = which piece lies in which cell after so many steps; use these for anything new, never a memory of the frame before. Reduced motion: no glides, no running marks.
- Effects as layers (same day, the owner: "didnt we decide that effects could be their own layers?"): a click on an effect in the gallery (or dropping it on the picture where there is no layer) makes an Effects layer named after it (main.js addFx); dropped on a layer it goes on that layer. Effects on the whole picture come only from the Composition's Add effect now.
  Checked in the sandbox (stills, the same moment twice identical, panel at 1440 and 390 wide, both drops, undo, a 4 s MP4). NOT: the Mac's GPU, Safari, a real phone, the feel of the motion.
- The inspector stays on the look being worked on (2026-12-29, the owner: X-ray switched on in look 2 also changed look 1; the piece had played on, the inspector had gone along to look 1 and the change landed there).
  main.js: lookNow = the look the inspector shows and changes, held while the piece plays; lookHere = the one under the playhead (they are the same while it stands still, and always in Live). A click on the timeline or Home lets go of it (T.sought).
  Timeline: that look has a white outline; under the title "not on screen now". A drag on the picture moves the look that is on screen. New code that changes a layer must write to lookNow(L), never to "the look at clock.beats".
- An effect on the captions alone (2026-12-29, the owner: Smear on the Captions layer changed the whole picture, also on empty steps): beside Captions in the same list every other effect has "Works on" Whole picture / Captions only
  (value `_only` 'all' | 'ink'; onlyRow in main.js). Added to an Effects layer that holds Captions it starts as Captions only (not Tracker, Grid lines); older ones stay on the whole picture.
  engine.js runFx: a kind with `apart: true` has inst.split(src, base, ink, f, v) → is anything drawn; the ink-only effects run on `ink` (type, lines, marks; not the paper or the pieces of the picture), wherever they stand in the list, then it is laid on.
  f.ink tells an effect; kinds with `marks: true` (they draw something of their own) rest while nothing is drawn. A new effect that fills see-through parts must mind f.ink, as Glitch cut does.
  Checked in the sandbox (every effect: picture untouched on empty steps, split = drawn in one go for all blends, repeats, order, 390 wide, a 4 s MP4). NOT: the Mac's GPU, Safari, a real phone.
- Splat Tide presets as looks (2026-12-31): one made for a place (FITS) goes to that place on the timeline, in Live and in the inspector while a look is under the playhead: a layer may give also(name) = what else belongs to a preset besides its values (lookPart in studio/main.js).
  ready() and soon(values) (core/looks.js): the scene that comes next is built ahead, and until it is through the old one stays on screen. Looks placed before this keep the scene they had: put the preset in its place once more. Saved looks of your own don't carry the scene.
- 2026-12-29, later (the owner: Smear on Captions only could not be seen): "the bright parts" of the ink are nothing when it is black (also Adapts over a light picture), and little when small. With f.ink Smear, Rays and Glow now spread the ink itself in its own
  colour (INK / layInk in common.js, MORE = how much stronger than on a picture; Tint other than white = that colour), Pixel sort sorts by how covered a spot is, Rainbow runs across the picture, Datamosh finds motion from the letters. A new effect that looks for bright parts needs the same.
  On whole pictures nothing changed (identical sums before / after). Check a new effect with white AND black ink.
- 2026-12-29, third pass (the owner picked from a list: instruments, packaging graphics, more layouts, own fonts; "captions that follow things", lyrics in time and designed ways out were offered and not picked). captions-more.js: five more layouts (credits, spec, sheet, ticker, round; Turns through › All eleven, old ones keep the first six),
  instruments() and packaging(). A new small thing = L.block(number, w, h, d, draw): it finds an empty place by itself. Where it goes is worked out against `plan`: the layout run once dry with all glides finished, so blocks stand still while the rest moves. hear.js = levels, hit lights, wave and tones at a moment of the file
  (repeats), else live input, else a made-up beat. Contact sheet: one of twelve stills every `stillgap` beats in one texture (take()); after a jump all twelve are the present picture. uS.w below 0 in the shader = a still, below -99 = the colour strip.
  core/files.js: own typefaces ('studio-fonts' + IndexedDB 'font:<id>', value `font` = 'own:<id>'; also dropped on the page) and the logo ('logo:<id>'), only in this browser. A row { own: (d, api) => … } in an effect's rows is one it builds itself (main.js fxTab); add classes with classList.add, never className = (it wipes the kit's hiding).
  E.prepare now waits for effects with prepare(f, values) too. Checked in the sandbox: the first six layouts identical to before, stills 16:9 and 9:16, repeats, a made-up beat file, fonts, logo, undo, reload, 390 wide, a 4-bar MP4. NOT: the Mac's GPU, Safari, a real phone, real music, live input, the motion judged by eye.

## Light curtain in Neon Field and Black Cube (2027-01-01, branch `claude/project-thread-uvd7ah`)

- After a picture the owner sent (a wall of thin upright lines of light on a wet plain). He wanted it in both pieces instead of a new scene, and without the person in the picture: don't add a figure. Tab Curtain (keys cur…, c_cur…), off by default; older presets are the same to the byte.
- `src/curtain.js` is the same file in both pages: change both (head comment says how it works). Each line, foot point and spark comes from its number and the clock. It is drawn twice: flat on a CARD (what reflections, haze, mist and light on things look up: CU_ASK), and as ribbons in the room, never thinner than a pixel.
  `#define CURTAIN` (Neon, hung() in render.js) / variant CURT (Cube, engine.js) put it into the shaders only while on. In the cube the lines are a picture of their own (T.cu, sharing the scene's depth), laid on in JOIN. black-cube/src/music.js is a copy of Neon Field's: change both.
- Bends round 360 = a ring round you / the cube. Drops fall or rise, Plays the music (slices of the file, or a made-up tune), Flare by beat or hit (key J, reaction `flare`; E belongs to the kit). Neon: You pass through = one curtain after another. Nine presets, which have no pictures yet (`npm run preset-thumbs` on the Mac).
- Mac Studio at about 2040 x 1530, ms a frame: Neon Field 3.1 to 6.6 with the curtain (4.5 its opening look), Black Cube 8.8 to 15.3 (9.5 its opening look).
- Checked in the sandbox: stills beside the picture, phone size, over broken ground, in a field of cubes, the same moment twice in the studio. NOT: Safari, a real phone, real music, an MP4, the motion judged by eye.
- On the horizon (2027-01-01, the owner: "make it feel like it sits infinitely far away … when we travel in Z"): Curtain › As you travel / It stands › On the horizon (`curgo` 'far'), the default in Neon Field and in every curtain preset but Through the curtains. It is the same curtain K times as large and as far (pack's `far`, `end`; uCuFarK, uCuEnd in curtain.js),
  going along with the eye, so nothing you travel changes it; `curd` does nothing there and is hidden. Its foot lies where the floor ends (400 away in both pages). Its image in the far floor must not be swallowed by the haze (`clear` in Neon's LIGHT, the exp(uHaze.x …) in the cube's FLOOR), or a dark stripe shows under the horizon.
  Black Cube: it stands in one direction of the room (`curturn`), and the floor can stream by under a single cube (`curpass`, clock S.gone; gone() = how far the room has come by, field or not). New presets Toward the horizon (Neon), Flight to the horizon (Cube). Checked as stills in the sandbox, phone size, no errors in the studio; the motion not judged by eye.
