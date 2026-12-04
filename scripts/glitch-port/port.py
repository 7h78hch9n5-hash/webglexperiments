#!/usr/bin/env python3
"""
Rebuilds kit/glitch.js from Confluence Spectrogram's own glitch (experiments/spectrogram/v3.html, frozen: the page itself now uses this kit glitch):
its shader, cut engine, controls, Effects switches and Datamosh controls are copied unchanged, every
control key gets a gx_ prefix, and they are joined into glitch.template.js (pads, takes, the layer).

    python3 scripts/glitch-port/port.py && npm run kit

Run it after changing Spectrogram's glitch, to bring the change to every experiment.
"""
import re, sys
import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
L = open(os.path.join(ROOT, 'experiments/spectrogram/v3.html')).read().split('\n')
def lines(a, b): return '\n'.join(L[a-1:b])          # 1-based, inclusive
def find(pat, start=1):
    for i in range(start-1, len(L)):
        if re.search(pat, L[i]): return i+1
    raise SystemExit('not found: ' + pat)

# ---- pieces, found by their first lines
fs_g0 = find(r'^const FS_GLITCH = `'); fs_g1 = find(r'`;\s*$', fs_g0 + 1)
fs_glitch = lines(fs_g0, fs_g1)
fx0 = find(r'^const FS_LUMB = `'); fx1 = find(r'^const FS_MIXT = `'); fx2 = find(r'`;\s*$', fx1)
mosh_shaders = lines(fx0, fx2)
gfx0 = find(r'^const GFX = \['); gfx1 = find(r'^\];', gfx0)
gfx_entries = [l for l in L[gfx0:gfx1-1]]
gfx_glitch = [l for l in gfx_entries if re.findall(r"\['(\w+)'", l) and all(k.startswith(('gl', 'mz')) for k in re.findall(r"'(\w+)'", l.split(']]')[0].split('}, [')[-1]) if k)]
eng0 = find(r'^const Glitch = \(\(\) => \{'); eng1 = find(r'^\}\)\(\);', eng0)
engine = lines(eng0, eng1)
tab0 = find(r'^const GLITCH_TAB = '); tab1 = find(r'^\] \};', tab0)
tab = lines(tab0, tab1)
dm0 = find(r'^const DM_GROUP = '); dm1 = find(r'^\] \};', dm0)
dm_group = lines(dm0, dm1)
dmp0 = find(r'^function dmPass\('); dmp1 = find(r'^\}', dmp0 + 1)
dm_pass = lines(dmp0, dmp1)
helpers = '\n'.join([L[find(r'^function hexRGB\(')-1], L[find(r'^const pct = ')-1], L[find(r'^const sub = ')-1], L[find(r'^const sl = ')-1],
                     L[find(r'^const ch = ')-1], L[find(r'^const f2 = ')-1], L[find(r'^const offOr = ')-1]])
gfxmask = lines(find(r'^function gfxMask\('), find(r'^function gfxMask\(') + 4)
gfxset = L[find(r'^function gfxSetAll\(')-1]
gfxgroup = lines(find(r'^const GFX_GROUP = '), find(r'^\] \};', find(r'^const GFX_GROUP = ')))
# the Grid repeater (pages that ask for it with createPanel({ grid: true }))
gr0 = find(r'^const FS_GRID = `'); gr1 = find(r'`;\s*$', gr0 + 1)
fs_grid = lines(gr0, gr1)
gt0 = find(r'^const GRID_TAB = '); gt1 = find(r'^\] \};', gt0)
grid_tab = lines(gt0, gt1)
gs0 = find(r'^const GR = \{'); gp0 = find(r'^function gridPass\('); gp1 = find(r'^\}', gp0 + 1)
grid_logic = lines(gs0, gp0 - 1)
grid_pass = lines(gp0, gp1)

# mosaic, negative panels and their network (a pass before the cut)
mzs0 = find(r'^const FS_MZ = `'); mzs1 = find(r'`;\s*$', mzs0 + 1)
fs_mz = lines(mzs0, mzs1)
mz0 = find(r'^const MZ = \{'); mzp0 = find(r'^function mzPass\('); mzp1 = find(r'^\}', mzp0 + 1)
mz_code = lines(mz0, mzp1)

# ---- rename every glitch control key: gx_ in front (keeps clear of the experiments' own names)
keys = set(re.findall(r"(?:sl|ch)\('((?:gl|dm|mz)\w+)'", tab + dm_group))
keys |= set(re.findall(r"k: '((?:gl|dm|mz)\w+)'", tab + dm_group))
keys |= set(re.findall(r"\b((?:gl|mz)\w+): 0", '\n'.join(gfx_glitch)))
keys.discard('glReset')
def ren(s):
    for k in sorted(keys, key=len, reverse=True):
        s = re.sub(r"(?<![\w.])'" + k + r"'", "'gx_" + k + "'", s)          # 'glon'
        s = re.sub(r"(?<=[PQ]\.)" + k + r"\b", 'gx_' + k, s)                 # P.glon, Q.glwneg
        s = re.sub(r"(?<![\w.'])" + k + r"(?=: )", 'gx_' + k, s)            # { gledge: 0 }
    return s
engine, tab, dm_group, dm_pass, mz_code, gfxgroup = ren(engine), ren(tab), ren(dm_group), ren(dm_pass), ren(mz_code), ren(gfxgroup)
grkeys = set(re.findall(r"(?:sl|ch)\('(gr\w+)'", grid_tab)) | set(re.findall(r"k: '(gr\w+)'", grid_tab))
def gren(s):
    s = ren(s)                                                              # P.glon in the grid's own code
    for k in sorted(grkeys, key=len, reverse=True):
        s = re.sub(r"(?<![\w.])'" + k + r"'", "'gx_" + k + "'", s)
        s = re.sub(r"(?<=P\.)" + k + r"\b", 'gx_' + k, s)
        s = re.sub(r"(?<![\w.'])" + k + r"(?=: )", 'gx_' + k, s)
    return s.replace('S.gr', 'GS.gr')
grid_tab, grid_logic, grid_pass = gren(grid_tab), gren(grid_logic), gren(grid_pass)
gfx_glitch = [ren(l) for l in gfx_glitch]
d = {'fs_glitch': fs_glitch, 'gfx': gfx_glitch, 'engine': engine, 'tab': tab, 'dm_group': dm_group, 'helpers': helpers, 'gfxmask': gfxmask, 'gfxset': gfxset, 'gfxgroup': gfxgroup}
print('copied: shader', fs_g1 - fs_g0 + 1, 'lines; engine', eng1 - eng0 + 1, '; tab', tab.count('\n'), '; dm', dm_group.count('\n'), '; keys', len(keys), '; gfx entries', len(gfx_glitch))

# ---- join the pieces to the template: the only edits to Spectrogram's code are marked [gallery]
t = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'glitch.template.js')).read()
eng = d['engine']
def rep(s, a, b):
    assert s.count(a) == 1, ('Spectrogram changed here, update port.py:', a[:80]); return s.replace(a, b)
eng = rep(eng, "  const R = Math.random;", "  const R = () => rng();                                          // [gallery] each cut's own seeded randomness")
eng = rep(eng, "    if (P.gx_glon !== 'on') { S.idx = null; return null; }", "    if (P.gx_glon !== 'on' && !G.active()) { S.idx = null; return null; }   // [gallery] or while a pad, key or burst plays")
eng = rep(eng, """    if (P.gx_glfreeze !== 'on' && (S.force || !S.cut || (step && R() >= P.gx_glhold))) {
      let c = make(PI);""", """    // [gallery] rendering a take: its cuts come from the take, seeds and all; otherwise each new cut is seeded (and recorded)
    const want = G.replaying() ? G.takeCut() : (P.gx_glfreeze !== 'on' && (S.force || !S.cut || (step && Math.random() >= P.gx_glhold)));
    if (want) {
      G.seedCut(want);
      let c = G.after(make(G.feature(PI)));""")
eng = rep(eng, "          for (let k = 0; k < 6 && bright(c); k++) c = make(PI);", "          for (let k = 0; k < 6 && bright(c); k++) c = G.after(make(G.feature(PI)));")
eng = rep(eng, "      S.cut = c; grab = c.grab; S.force = false; panel.trigger('glitch');", "      S.cut = c; grab = c.grab; S.force = false; G.cutMade();")
eng = rep(eng, "    const c = S.cut, u = S.u,", "    if (!S.cut) return null;                                         // [gallery] nothing cut yet\n    const c = S.cut, u = S.u,")
eng = rep(eng, "    kick(P) { if (P.gx_glon !== 'on' || P.gx_glsync !== 'kick') return;", "    kick(P) { if (P.gx_glsync !== 'kick') return;")
indent = lambda s: '\n'.join(('  ' + l if l.strip() else l) for l in s.split('\n'))
tab = rep(d['tab'], "const GLITCH_TAB = { id: 'glitch', name: 'Glitch', groups: [", "const glReset = (p) => GLITCH_TAB.groups.forEach((g) => g.rows.forEach((r) => { if (r.k && r.k !== 'gx_tap') p.set(r.k, r.value); if (r.colors) r.colors.forEach((c) => p.set(c.k, c.value)); }));\nconst GLITCH_TAB = { id: 'cfx-glitch', name: 'Glitch', groups: [")
tab = rep(tab, "document.body.appendChild(inp); return inp;", "(document.body || document.documentElement).appendChild(inp); return inp;   /* [gallery] the kit may load in <head>, before the body */")
# ---- the grid: Spectrogram's landscape clocks don't exist here (dropped); it draws on this layer's textures
gtab = re.sub(r"\n    ch\('gx_gr\w*clock', 'Clock', 'steady', CLOCKS, CLOCKTIP\),", '', grid_tab)
assert "CLOCKS" not in gtab, [l for l in gtab.split("\n") if "CLOCK" in l]
gtab = rep(gtab, "const GRID_TAB = { id: 'grid', name: 'Grid', groups: [", "const GRID_TAB = { id: 'cfx-grid', name: 'Grid', groups: [")
glog = rep(grid_logic, "if (c && c !== GR.lastCut && P.gx_glon === 'on')", "if (c && c !== GR.lastCut && (P.gx_glon === 'on' || G.active()))   /* [gallery] or while pads play */")
gpass = rep(grid_pass, """function gridPass(src) {
  const w = src.w, h = src.h;
  if (!GR.tg || GR.tg.w !== w || GR.tg.h !== h) { drop(GR.tg); GR.tg = target(w, h); }""", """function gridPass(eg, src, out) {                        // [gallery] this layer's textures
  const gl = eg.gl, w = eg.w, h = eg.h;""")
gpass = rep(gpass, """  const pr2 = PR.grid; gl.useProgram(pr2.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, GR.tg.f); gl.viewport(0, 0, w, h);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(pr2.u.t0, 0);""", """  const pr2 = { p: eg.P.grid, u: eg.P.grid.u }; gl.useProgram(pr2.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(eg.vao);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(pr2.u.t0, 0);""")
gpass = rep(gpass, "  return GR.tg;", "  return out;")
# [gallery] Squeeze spread: none in the middle, growing toward the sides (0 = Spectrogram's even squeeze)
fs_grid = rep(fs_grid, "uniform vec4 G9;", "uniform vec4 G10;  // [gallery] squeeze spread (0 even, 1 from the middle out)\nuniform vec4 G9;")
fs_grid = rep(fs_grid, "  l*=vec2(exp2((G1.x+wv*G6.z)*2.),", "  float sqk=mix(1.,2.*clamp(abs(ct.x-0.5)*2.,0.,1.),G10.x);   // [gallery] the squeeze grows from the middle to the sides\n  l*=vec2(exp2((G1.x*sqk+wv*G6.z)*2.),")
gpass = rep(gpass, "  gl.uniform4f(pr2.u.G1,", "  gl.uniform4f(pr2.u.G10, P.gx_grsqspread, 0, 0, 0);   // [gallery]\n  gl.uniform4f(pr2.u.G1,")
gtab = rep(gtab, "Below 0: it zooms in.'),\n", "Below 0: it zooms in.'),\n    sl('gx_grsqspread', 'Squeeze spread', 0, 1, 0.01, 1, (v) => v < 0.005 ? 'Even' : pct(v), 'Even: every cell is squeezed the same. From the middle: no squeeze in the middle column, growing toward the sides, twice as strong at the edges.'),   /* [gallery] */\n")
mz = mz_code.replace('src.t', 'src')
mz = rep(mz, "function mzPass(src) {", "function mzPass(eg, src, out) {                         // [gallery] this layer's textures\n  const gl = eg.gl;")
mz = rep(mz, "  const cw = canvas.width, chh = canvas.height, px = cw / innerWidth;", "  const cw = eg.w, chh = eg.h, px = cw / Math.max(1, eg.src.clientWidth || W.innerWidth);")
mz = rep(mz, """  if (!MZ.tg || MZ.tg.w !== cw || MZ.tg.h !== chh) { drop(MZ.tg); MZ.tg = target(cw, chh); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, MZ.tg.f); gl.viewport(0, 0, cw, chh);
  const pr = PR.mz; gl.useProgram(pr.p);""", """  gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); gl.viewport(0, 0, cw, chh); gl.bindVertexArray(eg.vao);
  const pr = { p: eg.P.mz, u: eg.P.mz.u }; gl.useProgram(pr.p);""")
mz = rep(mz, "  gl.uniform4f(pr.u.uN, c.seg.length, Math.max(1, P.tlinkw * px), P.tlinkop, P.tdash === 'dashed' ? 1 : P.tdash === 'dotted' ? 2 : 0);",
         "  gl.uniform4f(pr.u.uN, c.seg.length, Math.max(1, (P.tk_linkw == null ? 1 : P.tk_linkw) * px), P.tk_linkop == null ? 0.75 : P.tk_linkop, P.tk_dash === 'dashed' ? 1 : P.tk_dash === 'dotted' ? 2 : 0);   // [gallery] the Tracker tab's lines")
mz = rep(mz, "gl.uniform3fv(pr.u.uTc, hexRGB(P.tcolor));", "gl.uniform3fv(pr.u.uTc, hexRGB(P.tk_col || '#ffffff'));")
mz = rep(mz, "  return MZ.tg;", "  return out;")
mz = rep(mz, "  const pr = PR.over; gl.useProgram(pr.p);", "  const pr = { p: eng.P.copy, u: eng.P.copy.u }; gl.useProgram(pr.p); gl.bindVertexArray(eng.vao);   // [gallery]")
mz = rep(mz, "function mzLum(src) {", "function mzLum(src) {\n  const gl = eng.gl;                                       // [gallery]")
mz = mz.replace("S.real", "(performance.now() / 1000)")
assert "MZ.tg" not in mz and "PR." not in mz and "canvas." not in mz, [l for l in mz.split("\n") if "MZ.tg" in l or "PR." in l or "canvas." in l]
tab = rep(tab, "Colour, width, opacity and line style come from Tracking → Network, so it matches the network there.", "Colour, width, opacity and line style come from the Tracker tab\\'s lines, so they match.")
gfxg = rep(gfxgroup, "ch(gfxKey(id), label, 'on',", "ch(gfxKey(id), label, /^(mosaic|panels|pnet)$/.test(id) ? 'off' : 'on',   /* [gallery] these three came later: off, so older pages look as before */")
dm = rep(d['dm_group'], "[['kick', 'On kicks'], ['cut', 'On camera cuts'], ['always', 'Always'], ['hand', 'By hand (M)']]", "[['kick', 'On kicks'], ['cut', 'On glitch cuts'], ['always', 'Always'], ['hand', 'By hand (8)']]")
dm = re.sub(r"(\{ type: 'note', text: 'The picture behaves like a video file with its keyframes torn out: the old picture sticks and gets dragged along by the new motion, melting into the next shot\.)[^']*'",
            r"\1 Best with motion. Kicks come from a trigger whose reaction is Glitch kick; the Datamosh pad (8) moshes by hand.'", dm)
# [gallery] Frame › Slices run: torn slices upright (Spectrogram's), lying flat, or mixed. A flat slice is stored with mode + 4.
d['fs_glitch'] = rep(d['fs_glitch'], """      if(iuv.x>s.x&&iuv.x<s.y){
        gm=1.;
        if(s.z<0.5) inside=false;
        else if(s.z<1.5) uvI.x=s.w+(iuv.x-s.x);
        else uvI.x=uvI.x+s.w;
        break;
      }""", """      bool fl=s.z>3.5; float m=fl?s.z-4.:s.z, q=fl?iuv.y:iuv.x;   // [gallery] flat slices run across, spread up and down
      if(q>s.x&&q<s.y){
        gm=1.;
        if(m<0.5) inside=false;
        else if(m<1.5){ if(fl) uvI.y=s.w+(q-s.x); else uvI.x=s.w+(q-s.x); }
        else { if(fl) uvI.y+=s.w*0.5; else uvI.x+=s.w; }
        break;
      }""")
eng = rep(eng, """        const w = c.smode === 1 ? wSame : 0.012 + 0.07 * R(), a = c.cx - c.hw + R() * Math.max(0, 2 * c.hw - w);
        c.slices.push([a, a + w, c.smode, c.smode === 1 ? crop : (R() - 0.5) * 0.5]);""", """        const w = c.smode === 1 ? wSame : 0.012 + 0.07 * R(), r = R();
        // [gallery] Slices run: upright (as Spectrogram), lying flat (as thick in pixels, spread over the frame's height) or mixed
        const flat = P.gx_glslicedir === 'flat' || (P.gx_glslicedir === 'mix' && rng() < 0.5);
        if (!flat) { const a = c.cx - c.hw + r * Math.max(0, 2 * c.hw - w); c.slices.push([a, a + w, c.smode, c.smode === 1 ? crop : (R() - 0.5) * 0.5]); }
        else {
          const asp = Math.max(0.3, Math.min(3, (W.innerWidth || 1) / (W.innerHeight || 1))), wf = Math.min(w * asp, 2 * c.hh), a = c.cy - c.hh + r * Math.max(0, 2 * c.hh - wf);
          c.slices.push([a, a + wf, c.smode + 4, c.smode === 1 ? Math.min(crop, 1 - wf) : (R() - 0.5) * 0.5]);
        }""")
tab = rep(tab, "One crop, repeated: every slice is a copy of the same strip of the picture.'),\n", "One crop, repeated: every slice is a copy of the same strip of the picture.'),\n      ch('gx_glslicedir', 'Slices run', 'up', [['up', 'Upright'], ['flat', 'Lying flat'], ['mix', 'Mixed']], 'Upright: tall strips spread across the frame. Lying flat: wide strips spread up and down it. Mixed: some of each, in the same cut.'),   /* [gallery] */\n")
d['gfx'] = [l.replace("'gx_glslicemode']]", "'gx_glslicemode', 'gx_glslicedir']]") for l in d['gfx']]
for k, v in [('HELPERS', indent(d['helpers'])), ('GFX', '\n'.join('    ' + l.strip() for l in d['gfx'])), ('GFXMASK', indent(d['gfxmask'])), ('GFXSET', indent(d['gfxset'])),
             ('GFXGROUP', indent(gfxg)), ('FS_MZ', indent(fs_mz)), ('MZ', indent(mz)), ('FS_GLITCH', indent(d['fs_glitch'])), ('ENGINE', indent(eng)), ('DMGROUP', indent(dm)), ('TAB', indent(tab)),
             ('FS_GRID', indent(fs_grid)), ('GRIDTAB', indent(gtab)), ('GRIDLOGIC', indent(glog)), ('GRIDPASS', indent(gpass))]:
    t = t.replace('/*@@' + k + '@@*/', v)
assert '@@' not in t
open(os.path.join(ROOT, 'kit', 'glitch.js'), 'w').write(t)
print('kit/glitch.js written. Now: npm run kit')
