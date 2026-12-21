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
  flashes, portals and hit counters. Left out: the Tracker's own targets (the studio has no Tracker). Also fixed: a [studio]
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
  Later (owner asked to keep this for later, 2026-12-21): pick audio and MIDI sources by Ableton track name. A browser can't see
  Live's tracks by itself: it needs a Max for Live device or AbletonOSC plus a small local bridge (WebSocket) that hands over the
  track list, each track's notes, controls and levels; audio per track through a virtual device such as BlackHole, picking channels.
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

- A GitHub Actions check that opens the live site after each deploy and screenshots it.
- Removing the personal email from the first commit (see above).
