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
# ---- [gallery] Frame (2026-12-06): shapes (rectangle split into bars, circle, pills, a turning cross), what the inside shows,
#      torn slices of a set width (and a mode where only the slices show), and where the colour split lands
fsg = d['fs_glitch']
import textwrap
def rep2(s0, a0, b0):   # the shader as written in Spectrogram: 2 spaces less than in kit/glitch.js
    un = lambda t: '\n'.join(l[2:] if l.startswith('  ') else l for l in t.split('\n'))
    return rep(s0, un(a0), un(b0))
fsg = rep2(fsg, "vec3 tap(vec2 p){ float s=Q[16].y/W();", """float gCs=1.;   // [gallery] the colour split here: Q[28].w inside the frame, Q[30].x outside
  float sdB(vec2 p, vec2 b){ vec2 q=abs(p)-b; return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.); }
  // [gallery] the frame's shape, as a distance in pixels (< 0 inside). Q[27]: shape (0 rectangle, 1 circle, 2 pill across, 3 pill upright, 4 cross), turn, cross arm width, only the slices
  // Q[28]: rectangle split into bars, gap, bars lying flat, -
  float frameSd(vec2 iuv, vec2 ctr, vec2 hs){
    vec2 PX=vec2(W(),H()), p=(iuv-ctr)*PX, b=hs*PX; float sh=Q[27].x;
    if(sh<0.5){
      float n=max(floor(Q[28].x+0.5),1.); if(n<1.5) return sdB(p,b);
      bool up=Q[28].z<0.5; float L=up?b.x:b.y, f=((up?p.x:p.y)+L)/(2.*L);
      float w=1./(n+(n-1.)*Q[28].y), per=w*(1.+Q[28].y), i=clamp(floor(f/per),0.,n-1.), d=1e9;
      for(int k=0;k<2;k++){ float j=min(i+float(k),n-1.), cc=(-1.+(j*per+w*0.5)*2.)*L; d=min(d,up?sdB(p-vec2(cc,0.),vec2(w*L,b.y)):sdB(p-vec2(0.,cc),vec2(b.x,w*L))); }
      return d;
    }
    if(sh<1.5) return length(p)-min(b.x,b.y);
    if(sh<2.5){ float r=min(b.x,b.y); return sdB(p,vec2(max(b.x,b.y)-r,0.))-r; }
    if(sh<3.5){ float r=min(b.x,b.y); return sdB(p,vec2(0.,max(b.x,b.y)-r))-r; }
    float a=Q[27].y, cs=cos(a), sn=sin(a); vec2 q=vec2(cs*p.x+sn*p.y,-sn*p.x+cs*p.y); float t=Q[27].z*min(b.x,b.y);
    return min(sdB(q,vec2(b.x,t)),sdB(q,vec2(t,b.y)));
  }
  // [gallery] what the inside shows. Q[29]: mode (0 as it is, 1 zoomed, 2 whole picture, 3 mirrored, 4 upside down, 5 tiled, 6 from elsewhere), zoom, offset; Q[30].y tiles
  vec2 inUV(vec2 uv, vec2 ctr, vec2 hs){
    float m=Q[29].x; vec2 L=uv-ctr; float k=2.*max(max(hs.x,hs.y),1e-3);
    if(m<0.5) return uv;
    if(m<1.5) return ctr+L/max(Q[29].y,0.05);
    if(m<2.5) return 0.5+L/k;
    if(m<3.5) return ctr+vec2(-L.x,L.y);
    if(m<4.5) return ctr+vec2(L.x,-L.y);
    if(m<5.5) return fract(0.5+L/k*max(Q[30].y,1.));
    return uv+Q[29].zw;
  }
  vec3 tap(vec2 p){ float s=Q[16].y*gCs/W();""")
fsg = rep2(fsg, """    vec2 dd=abs(iuv-ctr);
    bool inside=dd.x<hs.x&&dd.y<hs.y;
    vec2 uvI=uv-Q[7].xy;
    int n=int(Q[7].z);
    if(inside){""", """    vec2 dd=abs(iuv-ctr);
    float fsd=frameSd(iuv,ctr,hs);                       // [gallery] the frame's shape
    bool inside=fsd<0.;
    vec2 uvI=inUV(uv,ctr,hs)-Q[7].xy;
    int n=int(Q[7].z);
    bool only=Q[27].w>0.5&&n>0, hit=false;              // [gallery] only the slices: the frame itself is gone
    if(inside){""")
fsg = rep2(fsg, """        if(q>s.x&&q<s.y){
          gm=1.;
          if(m<0.5) inside=false;""", """        if(q>s.x&&q<s.y){
          gm=1.; hit=true;
          if(m<0.5&&!only) inside=false;""")
fsg = rep2(fsg, """    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,uv);""", """    if(only) inside=inside&&hit;
    gCs=inside?Q[28].w:Q[30].x;
    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,uv);""")
fsg = rep2(fsg, """    if(Q[1].z>0.001){
      vec2 p=(iuv-ctr)*vec2(W(),H()), b=hs*vec2(W(),H());
      vec2 q=abs(p)-b; float sd=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.);""", """    if(Q[1].z>0.001&&!only){
      float sd=fsd;                                        // [gallery] the edge follows the shape""")
d['fs_glitch'] = fsg
# torn slices: a set width, as alike as Width variety says (the same random draws as before, so older cuts keep their place)
eng = rep(eng, "const wSame = 0.015 + 0.06 * R(), crop = R() * (1 - wSame);", "const sw = Math.max(0.002, +P.gx_glslicew || 0.047), sv = P.gx_glslicevar == null ? 0.75 : +P.gx_glslicevar, sw1 = (r) => sw * (1 + (r - 0.5) * 2 * sv);   // [gallery] Slice width, Width variety\n        const wSame = sw1(R()), crop = R() * (1 - wSame);")
eng = rep(eng, "const w = c.smode === 1 ? wSame : 0.012 + 0.07 * R(), r = R();", "const w = c.smode === 1 ? wSame : sw1(R()), r = R();")
eng = rep(eng, "const asp = Math.max(0.3, Math.min(3, (W.innerWidth || 1) / (W.innerHeight || 1)))", "const asp = Math.max(0.3, Math.min(3, (globalThis.innerWidth || 1) / (globalThis.innerHeight || 1)))")
eng = rep2(eng, "      c.seed = R() * 97; c.grab = c.in === 6 || c.out === 6;\n", """      c.seed = R() * 97; c.grab = c.in === 6 || c.out === 6;
      // [gallery] Frame: its shape, what the inside shows, where the colour split lands (drawn last, so the draws above stay as they were)
      const SH = { rect: 0, circle: 1, pillx: 2, pilly: 3, cross: 4 };
      c.shape = P.gx_glshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]) : (SH[P.gx_glshape] || 0);
      c.turn = ((+P.gx_glturn || 0) + (R() - 0.5) * 90 * (+P.gx_glturnrnd || 0)) * Math.PI / 180;
      const IN = { as: 0, zoom: 1, whole: 2, mirror: 3, flip: 4, tile: 5, away: 6 };
      c.inside = P.gx_glinside === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]]) : (IN[P.gx_glinside] || 0);
      c.away = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      const cw = P.gx_glcsplitwhere || 'both';
      c.cs = cw === 'inside' ? [1, 0] : cw === 'outside' ? [0, 1] : cw === 'swap' ? (altN % 2 ? [1, 0] : [0, 1]) : cw === 'alt' ? (R() < 0.5 ? [1, 0] : [0, 1]) : [1, 1];
""")
eng = rep2(eng, "      c.slices.forEach((sl, i) => u.set(sl, (19 + i) * 4));", """      c.slices.forEach((sl, i) => u.set(sl, (19 + i) * 4));
      const cs = c.cs || [1, 1];                                        // [gallery] Frame: shape, bars, inside, colour split
      u.set([c.shape || 0, c.turn || 0, P.gx_glcrossw == null ? 0.34 : +P.gx_glcrossw, P.gx_glsliceonly === 'only' ? 1 : 0,
        (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, +P.gx_glbarsgap || 0, P.gx_glbarsdir === 'flat' ? 1 : 0, cs[0],
        c.inside || 0, +P.gx_glzoom || 2, ...(c.inside === 6 ? c.away : [0, 0]),
        cs[1], Math.round(+P.gx_gltiles || 3), c.wh || 0, 0], 27 * 4);""")
tab = rep(tab, "sl('gx_gly', 'Up', 0, 1, 0.01, 0.49, pct),", """sl('gx_gly', 'Up', 0, 1, 0.01, 0.49, pct),
        /* [gallery] the frame's shape */
        ch('gx_glshape', 'Shape', 'rect', [['rect', 'Rectangle'], ['circle', 'Circle'], ['pillx', 'Pill across'], ['pilly', 'Pill upright'], ['cross', 'Cross shape'], ['mix', 'Mixed']], 'The frame\\'s shape, sized by Width and Height. Circle: as wide as the smaller of them. Pills: round ends. Cross: two bars with square corners. Mixed: each cut picks one.'),
        Object.assign(sl('gx_glbarsn', 'Split into', 1, 6, 1, 1, (v) => (v < 1.5 ? 'Whole' : Math.round(v) + ' bars'), 'The rectangle cut into bars, evenly spaced.'), { when: (v) => v.gx_glshape === 'rect' || v.gx_glshape === 'mix' }),
        Object.assign(ch('gx_glbarsdir', 'Bars run', 'up', [['up', 'Upright'], ['flat', 'Lying flat']]), { when: (v) => (v.gx_glshape === 'rect' || v.gx_glshape === 'mix') && v.gx_glbarsn > 1.5 }),
        Object.assign(sl('gx_glbarsgap', 'Gap', 0, 2, 0.01, 0.5, pct, 'The space between bars, against a bar\\'s width.'), { when: (v) => (v.gx_glshape === 'rect' || v.gx_glshape === 'mix') && v.gx_glbarsn > 1.5 }),
        Object.assign(sl('gx_glcrossw', 'Arm width', 0.05, 1, 0.01, 0.34, pct, 'How thick the cross\\'s arms are, against the frame\\'s smaller side.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
        Object.assign(sl('gx_glturn', 'Turn', 0, 90, 1, 0, (v) => Math.round(v) + '°', 'The cross turned.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
        Object.assign(sl('gx_glturnrnd', 'Random turn', 0, 1, 0.01, 0, offOr(pct), 'Each cut turns the cross a little more or less, up to 45° either way.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),
        /* [gallery] what the inside shows */
        ch('gx_glinside', 'Inside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['whole', 'The whole picture'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']], 'What the picture inside the frame is, before its treatment. The whole picture: shrunk to fill the frame. Tiled: the whole picture repeated. From elsewhere: another part of the picture, a new one each cut. Mixed: each cut picks one.'),
        Object.assign(sl('gx_glzoom', 'Zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×'), { when: (v) => v.gx_glinside === 'zoom' || v.gx_glinside === 'mix' }),
        Object.assign(sl('gx_gltiles', 'Tiles across', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_glinside === 'tile' || v.gx_glinside === 'mix' }),""")
tab = rep(tab, "      ch('gx_glslicedir', 'Slices run', 'up', [['up', 'Upright'], ['flat', 'Lying flat'], ['mix', 'Mixed']], 'Upright: tall strips spread across the frame. Lying flat: wide strips spread up and down it. Mixed: some of each, in the same cut.'),   /* [gallery] */\n",
 """      ch('gx_glslicedir', 'Slices run', 'up', [['up', 'Upright'], ['flat', 'Lying flat'], ['mix', 'Mixed']], 'Upright: tall strips spread across the frame. Lying flat: wide strips spread up and down it. Mixed: some of each, in the same cut.'),   /* [gallery] */
      sl('gx_glslicew', 'Slice width', 0.003, 0.2, 0.001, 0.047, (v) => (v * 100).toFixed(1) + '%', 'How wide a slice is, against the picture\\'s width.'),   /* [gallery] */
      sl('gx_glslicevar', 'Width variety', 0, 1, 0.01, 0.75, (v) => (v < 0.005 ? 'All the same' : pct(v)), 'All the same: every slice exactly Slice width. Up: some narrower, some wider.'),   /* [gallery] */
      ch('gx_glsliceonly', 'Frame with slices', 'stays', [['stays', 'Stays'], ['only', 'Only the slices']], 'Only the slices: when a cut tears slices, the frame itself disappears and just the slices show, with the inside\\'s look.'),   /* [gallery] */
""")
tab = rep(tab, "sl('gx_glcsplitpx', 'Split distance', 0, 30, 0.5, 8, (v) => v.toFixed(1) + ' px'),", """sl('gx_glcsplitpx', 'Split distance', 0, 30, 0.5, 8, (v) => v.toFixed(1) + ' px'),
        ch('gx_glcsplitwhere', 'Split where', 'both', [['both', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']], 'Where the colour split shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.'),   /* [gallery] */""")
tab = rep(tab, "sl('gx_glslices', 'Up to', 1, 8, 1, 5, (v) => v.toFixed(0) + (v > 1 ? ' slices' : ' slice'),", "sl('gx_glslices', 'Slices, up to', 1, 8, 1, 5, (v) => v.toFixed(0),")   # [gallery] the number fits
d['gfx'] = [l.replace("'gx_glslicedir']]", "'gx_glslicedir', 'gx_glslicew', 'gx_glslicevar', 'gx_glsliceonly']]").replace("['gx_glcsplit', 'gx_glcsplitpx']]", "['gx_glcsplit', 'gx_glcsplitpx', 'gx_glcsplitwhere']]") for l in d['gfx']]
# ---- [gallery] Where (2026-12-06): as Bars has, each effect that can goes in the frame, outside it, everywhere, or each cut picks.
#      Per cut, one digit each (0 everywhere, 1 in the frame, 2 outside), base 3 in Q[30].z: strips, warp, blocks, stipple, grain, smear, rainbow
fsg = d['fs_glitch']
fsg = rep2(fsg, "  vec3 tap(vec2 p){ float s=Q[16].y*gCs/W();", """  bool gIn=false;   // [gallery] this pixel is inside the frame's shape
  float whr(int k){ const float P3[8]=float[8](1.,3.,9.,27.,81.,243.,729.,2187.); float d=mod(floor(Q[30].z/P3[k]+0.001),3.); return d<0.5?1.:(((d<1.5)==gIn)?1.:0.); }
  vec3 tap(vec2 p){ float s=Q[16].y*gCs/W();""")
fsg = rep2(fsg, "    vec2 uv=iuv; vec3 orig=S0(uv);", "    vec2 uv=iuv; vec3 orig=S0(uv);\n    gIn=frameSd(iuv,Q[0].xy,Q[0].zw)<0.;                // [gallery] for each effect's Where")
fsg = rep2(fsg, "    if(hs4.z>0.001){", "    if(hs4.z>0.001&&whr(0)>0.5){")
fsg = rep2(fsg, "    vec4 wp=Q[14], wq=Q[15];", "    vec4 wp=Q[14], wq=Q[15]; wp.x*=whr(1);")
fsg = rep2(fsg, "    if(Q[2].z>0.001){", "    if(Q[2].z>0.001&&whr(2)>0.5){")
fsg = rep2(fsg, "    if(Q[2].y<0.001) return c;", "    float sa=Q[2].y*whr(3); if(sa<0.001) return c;")
fsg = rep2(fsg, "    return mix(c,c/max(l,0.02)*d*min(l*1.6+0.25,1.),Q[2].y);", "    return mix(c,c/max(l,0.02)*d*min(l*1.6+0.25,1.),sa);")
fsg = rep2(fsg, "    if(Q[2].w>0.001) c+=(hh(gPx+fract(now()*7.3)*311.)-0.5)*Q[2].w*0.25;", "    if(Q[2].w>0.001) c+=(hh(gPx+fract(now()*7.3)*311.)-0.5)*Q[2].w*0.25*whr(4);")
fsg = rep2(fsg, "    float sm=Q[15].z; vec3 c;", "    float sm=Q[15].z*whr(5); vec3 c;")
fsg = rep2(fsg, "    if(Q[15].w>0.001) c=mix(c,max(c,tap(p-vec2(Q[16].x/W(),0.))),Q[15].w*0.6);", "    if(Q[15].w*whr(5)>0.001) c=mix(c,max(c,tap(p-vec2(Q[16].x/W(),0.))),Q[15].w*0.6);")
fsg = rep2(fsg, "    vec4 rb=Q[17];", "    vec4 rb=Q[17]; rb.y*=whr(6);")
d['fs_glitch'] = fsg
eng = rep2(eng, "      c.cs = cw === 'inside' ? [1, 0] : cw === 'outside' ? [0, 1] : cw === 'swap' ? (altN % 2 ? [1, 0] : [0, 1]) : cw === 'alt' ? (R() < 0.5 ? [1, 0] : [0, 1]) : [1, 1];\n",
"""      c.cs = cw === 'inside' ? [1, 0] : cw === 'outside' ? [0, 1] : cw === 'swap' ? (altN % 2 ? [1, 0] : [0, 1]) : cw === 'alt' ? (R() < 0.5 ? [1, 0] : [0, 1]) : [1, 1];
      const WH = (k) => { const v = P[k] || 'all'; return v === 'inside' ? 1 : v === 'outside' ? 2 : v === 'swap' ? 2 - (altN % 2) : v === 'alt' ? (R() < 0.5 ? 1 : 2) : 0; };   // [gallery] Where
      c.wh = ['gx_glhslwhere', 'gx_glwarpwhere', 'gx_glblockswhere', 'gx_glstipwhere', 'gx_glgrainwhere', 'gx_glsmearwhere', 'gx_glrbwhere'].reduce((n, k, i) => n + WH(k) * Math.pow(3, i), 0);
""")
WHERE = "[['all', 'Everywhere'], ['inside', 'In the frame'], ['outside', 'Outside the frame'], ['swap', 'Alternate'], ['alt', 'Each cut picks']]"
def wrow(k, label, what): return "ch('" + k + "', '" + label + "', 'all', " + WHERE + ", 'Where " + what + " shows. Alternate: the frame on one cut, the outside on the next. Each cut picks: the frame or the outside at random.')"
tab = rep(tab, "sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),", "sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),\n        " + wrow('gx_glwarpwhere', 'Warp where', 'the warp') + ",   /* [gallery] */")
tab = rep(tab, "sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),", "sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),\n        " + wrow('gx_glsmearwhere', 'Smear where', 'the smear and its ghost') + ",   /* [gallery] */")
tab = rep(tab, "sl('gx_glhslpx', 'Strip shift', 0, 300, 1, 90, (v) => v.toFixed(0) + ' px')]", "sl('gx_glhslpx', 'Strip shift', 0, 300, 1, 90, (v) => v.toFixed(0) + ' px'),\n        " + wrow('gx_glhslwhere', 'Strips where', 'the sideways strips') + "]")
tab = rep(tab, "ch('gx_glrbon', 'Rainbow on',", wrow('gx_glrbwhere', 'Rainbow where', 'the rainbow') + ",   /* [gallery] */\n        ch('gx_glrbon', 'Rainbow on',")
tab = rep(tab, "sl('gx_glgrain', 'Grain', 0, 1, 0.01, 0.15, offOr(pct))]", "sl('gx_glgrain', 'Grain', 0, 1, 0.01, 0.15, offOr(pct)),\n        " + wrow('gx_glstipwhere', 'Stipple where', 'the stipple') + ",\n        " + wrow('gx_glblockswhere', 'Blocks where', 'the blocks') + ",\n        " + wrow('gx_glgrainwhere', 'Grain where', 'the grain') + "]")
def gfxk(l):
    for a, k in [("'gx_glwarpbuild']]", 'gx_glwarpwhere'), ("'gx_glghostd']]", 'gx_glsmearwhere'), ("'gx_glhslpx']]", 'gx_glhslwhere'), ("'gx_glrbon']]", 'gx_glrbwhere'), ("['gx_glblocks']]", 'gx_glblockswhere'), ("['gx_glstip']]", 'gx_glstipwhere'), ("['gx_glgrain']]", 'gx_glgrainwhere')]:
        if a in l: l = l.replace(a, a[:-2] + ", '" + k + "']]")
    return l
d['gfx'] = [gfxk(l) for l in d['gfx']]
# ---- [gallery] 2026-12-06: Alternate (a count of cuts), Outside shows, Edge width down to 0 (no edge), Slices up to 0 (none)
eng = rep2(eng, "    function make(P) {", "    let altN = 0;                                                  // [gallery] cuts so far: Alternate goes frame, outside, frame...\n    function make(P) {\n      altN++;")
eng = rep(eng, "P.gx_gledge * c.edge, Math.max(0.5, P.gx_gledgew * PR)", "(P.gx_gledgew < 0.05 ? 0 : P.gx_gledge * c.edge), Math.max(0.5, P.gx_gledgew * PR)")   # [gallery] width 0: no edge
eng = rep(eng, "const n = 1 + Math.floor(R() * Math.max(1, P.gx_glslices));", "const n0 = 1 + Math.floor(R() * Math.max(1, P.gx_glslices)), n = P.gx_glslices < 0.5 ? 0 : n0;   // [gallery] up to 0: none")
tab = rep(tab, "sl('gx_gledgew', 'Edge width', 0.5, 6, 0.1, 1.2, (v) => v.toFixed(1) + ' px')", "sl('gx_gledgew', 'Edge width', 0, 6, 0.1, 1.2, (v) => (v < 0.05 ? 'off' : v.toFixed(1) + ' px'))")
tab = rep(tab, "sl('gx_glslices', 'Slices, up to', 1, 8, 1, 5, (v) => v.toFixed(0),", "sl('gx_glslices', 'Slices, up to', 0, 8, 1, 5, (v) => (v < 0.5 ? 'None' : v.toFixed(0)),")
fsg = d['fs_glitch']
fsg = rep2(fsg, "  vec3 tap(vec2 p){ float s=Q[16].y*gCs/W();", """  // [gallery] what the outside shows. Q[31]: mode (0 as it is, 1 zoomed, 2 mirrored, 3 upside down, 4 tiled, 5 from elsewhere), zoom, offset; Q[30].w tiles
  vec2 outUV(vec2 uv, vec2 ctr){
    float m=Q[31].x; vec2 L=uv-ctr;
    if(m<0.5) return uv;
    if(m<1.5) return ctr+L/max(Q[31].y,0.05);
    if(m<2.5) return ctr+vec2(-L.x,L.y);
    if(m<3.5) return ctr+vec2(L.x,-L.y);
    if(m<4.5) return fract(0.5+(uv-0.5)*max(Q[30].w,1.));
    return uv+Q[31].zw;
  }
  vec3 tap(vec2 p){ float s=Q[16].y*gCs/W();""")
fsg = rep2(fsg, "    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,uv);", "    vec3 c=inside?look(Q[1].x,uvI):look(Q[1].y,outUV(uv,ctr));   // [gallery] Outside shows")
d['fs_glitch'] = fsg
eng = rep2(eng, "      c.away = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];\n", """      c.away = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      const OUT = { as: 0, zoom: 1, mirror: 2, flip: 3, tile: 4, away: 5 };   // [gallery] Outside shows
      c.outside = P.gx_gloutside === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]) : (OUT[P.gx_gloutside] || 0);
      c.oaway = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
""")
TILES = "Object.assign(sl('gx_gltiles', 'Tiles across', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_glinside === 'tile' || v.gx_glinside === 'mix' }),"
tab = rep(tab, TILES, TILES + """
        ch('gx_gloutside', 'Outside shows', 'as', [['as', 'As it is'], ['zoom', 'Zoomed in'], ['mirror', 'Mirrored'], ['flip', 'Upside down'], ['tile', 'Tiled'], ['away', 'From elsewhere'], ['mix', 'Mixed']], 'What the picture outside the frame is, before its treatment. Zoomed in: around the frame. Tiled: the whole picture repeated. From elsewhere: shifted, a new way each cut. Mixed: each cut picks one.'),   /* [gallery] */
        Object.assign(sl('gx_gloutzoom', 'Outside zoom', 1.2, 8, 0.1, 2, (v) => v.toFixed(1) + '×'), { when: (v) => v.gx_gloutside === 'zoom' || v.gx_gloutside === 'mix' }),
        Object.assign(sl('gx_glouttiles', 'Outside tiles', 2, 8, 1, 3, (v) => String(Math.round(v))), { when: (v) => v.gx_gloutside === 'tile' || v.gx_gloutside === 'mix' }),""")
eng = rep2(eng, "        cs[1], Math.round(+P.gx_gltiles || 3), c.wh || 0, 0], 27 * 4);", "        cs[1], Math.round(+P.gx_gltiles || 3), c.wh || 0, Math.round(+P.gx_glouttiles || 3),\n        c.outside || 0, +P.gx_gloutzoom || 2, ...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);")
# ---- [gallery] No frame: the chance a cut has no frame (the whole picture is the outside; no edge, no slices)
eng = rep2(eng, "      c.oaway = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];\n", """      c.oaway = [(R() - 0.5) * 0.7, (R() - 0.5) * 0.5];
      if (R() < (+P.gx_glnoframe || 0)) { c.hw = 0; c.hh = 0; c.edge = 0; c.slices = []; c.noframe = true; }   // [gallery] No frame
""")
tab = rep(tab, "        /* [gallery] what the inside shows */", """        sl('gx_glnoframe', 'No frame', 0, 1, 0.01, 0, offOr(pct), 'The chance a cut has no frame at all: the whole picture is the outside, with the outside\\'s look and what is set to Outside the frame. No edge, no torn slices.'),   /* [gallery] */
        /* [gallery] what the inside shows */""")
# ---- [gallery] 2026-12-06: the frame moves into place (Slide / Land / Fly in), Mosaic and Negative panels get a Where, panels move in too
eng = rep2(eng, "      c.wh = ['gx_glhslwhere', 'gx_glwarpwhere', 'gx_glblockswhere', 'gx_glstipwhere', 'gx_glgrainwhere', 'gx_glsmearwhere', 'gx_glrbwhere'].reduce((n, k, i) => n + WH(k) * Math.pow(3, i), 0);\n",
"""      c.wh = ['gx_glhslwhere', 'gx_glwarpwhere', 'gx_glblockswhere', 'gx_glstipwhere', 'gx_glgrainwhere', 'gx_glsmearwhere', 'gx_glrbwhere'].reduce((n, k, i) => n + WH(k) * Math.pow(3, i), 0);
      const MVF = { cut: 0, slide: 1, land: 2, fly: 3 };                // [gallery] how the frame gets to its place (drawn last: older cuts keep their draws)
      c.mvk = P.gx_glmove === 'mix' ? 1 + Math.floor(R() * 3) : (MVF[P.gx_glmove] || 0);
      c.mvs = Math.floor(R() * 4);
""")
eng = rep2(eng, "    function frame(P, rawDt, beats, w, h, PR, paused) {\n      P = gfxMask(P);\n", """    // [gallery] the frame on its way: from the last frame shown (Slide), from bigger (Land) or from off the picture (Fly in), eased over Move time
    function frEase(k, ov) { if (ov <= 0) return 1 - Math.pow(1 - k, 3); const s = ov * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; }
    function frameAt(c, P) {
      const to = [c.cx, c.cy, c.hw, c.hh, c.turn || 0];
      const T = Math.max(0.02, +P.gx_glmovet || 0.3), k = (S.clock - (c.t0 || 0)) / T;
      if (!c.mvk || c.noframe || k >= 1) return to;
      const e = frEase(Math.max(0, k), +P.gx_glmoveover || 0);
      let f;
      if (c.mvk === 1) f = c.from && c.from[2] > 0 ? c.from : [c.cx, c.cy, 0, 0, to[4]];
      else if (c.mvk === 2) f = [c.cx, c.cy, c.hw * 1.9, c.hh * 1.9, to[4] + 0.35];
      else { const sd = c.mvs || 0; f = [sd === 0 ? -c.hw - 0.02 : sd === 1 ? 1 + c.hw + 0.02 : c.cx, sd === 2 ? -c.hh - 0.02 : sd === 3 ? 1 + c.hh + 0.02 : c.cy, c.hw, c.hh, to[4]]; }
      return to.map((v, i) => f[i] + (v - f[i]) * e);
    }
    function frame(P, rawDt, beats, w, h, PR, paused) {
      P = gfxMask(P);
      S.fr = null;                                                      // [gallery] the frame as drawn this frame (Mosaic's Where reads it)
""")
eng = rep2(eng, "S.cut = c; grab = c.grab; S.force = false; G.cutMade();", "S.cut = c; grab = c.grab; S.force = false; G.cutMade();\n        c.t0 = S.clock; c.from = S.last ? S.last.slice(0, 5) : null;   // [gallery] where its move starts")
eng = rep2(eng, "      const safe = P.gx_glsafe === 'on' || reduceMotion;\n      u.fill(0);\n", "      const safe = P.gx_glsafe === 'on' || reduceMotion;\n      const FR = frameAt(c, P);                                         // [gallery] the frame where it is now\n      u.fill(0);\n")
eng = rep(eng, "u.set([c.cx, c.cy, c.hw, c.hh, c.in,", "u.set([FR[0], FR[1], FR[2], FR[3], c.in,")
eng = rep2(eng, "      c.slices.forEach((sl, i) => u.set(sl, (19 + i) * 4));", "      const dX = FR[0] - c.cx, dY = FR[1] - c.cy;                       // [gallery] torn slices travel with the frame\n      c.slices.forEach((sl, i) => u.set(dX || dY ? [sl[0] + (sl[2] >= 4 ? dY : dX), sl[1] + (sl[2] >= 4 ? dY : dX), sl[2], sl[3]] : sl, (19 + i) * 4));")
eng = rep(eng, "u.set([c.shape || 0, c.turn || 0,", "u.set([c.shape || 0, FR[4],")
eng = rep2(eng, "        c.outside || 0, +P.gx_gloutzoom || 2, ...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);\n", """        c.outside || 0, +P.gx_gloutzoom || 2, ...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);
      S.fr = S.last = [...FR, c.shape || 0, P.gx_glcrossw == null ? 0.34 : +P.gx_glcrossw, (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, +P.gx_glbarsgap || 0, P.gx_glbarsdir === 'flat' ? 1 : 0];
""")
JIT = "sl('gx_gljit', 'Jitter', 0, 1, 0.01, 0.3, offOr(pct), 'Each cut nudges the frame a little sideways and changes its size.'),"
tab = rep(tab, JIT, JIT + """
        ch('gx_glmove', 'Moves', 'cut', [['cut', 'Jumps'], ['slide', 'Slides'], ['land', 'Lands'], ['fly', 'Flies in'], ['mix', 'Mixed']], 'How a new frame gets to its place. Jumps: it is just there, as before. Slides: from where the last frame was. Lands: drops in from bigger. Flies in: from off the picture, a side each cut. Mixed: each cut picks.'),   /* [gallery] */
        Object.assign(sl('gx_glmovet', 'Move time', 0.05, 1.5, 0.01, 0.3, (v) => v.toFixed(2) + ' s', 'How long the move takes. When cuts come faster than this, each one starts from where the frame is.'), { when: (v) => v.gx_glmove !== 'cut' }),
        Object.assign(sl('gx_glmoveover', 'Overshoot', 0, 1, 0.01, 0.3, offOr(pct), 'Goes a little past its place and settles back. Off: eases in smoothly.'), { when: (v) => v.gx_glmove !== 'cut' }),""")

# Mosaic: Where (its blocks, and the negative panels on their own), and panels that move in
fs_mz = rep2(fs_mz, "  uniform vec3 uTc; uniform vec3 uIce;\n", "  uniform vec3 uTc; uniform vec3 uIce;\n  uniform vec4 uF[3];   // [gallery] the glitch frame as drawn: centre, half size; shape, turn, arm width; bars, gap, flat\n  uniform vec4 uW;      // [gallery] where: mosaic, panels (0 everywhere, 1 in the frame, 2 outside)\n")
i0 = d['fs_glitch'].index('float sdB('); i1 = d['fs_glitch'].index('// [gallery] what the inside shows.')
sdf = d['fs_glitch'][i0:i1].replace('Q[27]', 'uF[1]').replace('Q[28]', 'uF[2]').replace('W()', 'uRes.x').replace('H()', 'uRes.y')
fs_mz = rep2(fs_mz, "  void main(){\n", "  " + sdf.rstrip() + "\n  bool inFrame(vec2 uv){ return uF[0].z>0.&&uF[0].w>0.&&frameSd(uv,uF[0].xy,uF[0].zw)<0.; }\n  float whereOk(float m, bool fin){ return m<0.5?1.:((m<1.5)==fin?1.:0.); }\n  void main(){\n")
fs_mz = rep2(fs_mz, "    if(uM.x>0.5){\n", "    bool fin=inFrame(uv);\n    if(uM.x>0.5&&whereOk(uW.x,fin)>0.5){\n")
fs_mz = rep2(fs_mz, "    if(np>0){\n", "    if(np>0&&whereOk(uW.y,fin)>0.5){\n")
mz = rep2(mz, "  function mzMake(Q, w, h, px) {", """  let mzN = 0;                                                  // [gallery] mosaic cuts so far, for Alternate
  function mvEase(k, ov) { if (ov <= 0) return 1 - Math.pow(1 - k, 3); const s = ov * 2.5, q = k - 1; return 1 + (s + 1) * q * q * q + s * q * q; }
  /* [gallery] a negative panel on its way in: m = [how (1 wipes open, 2 lands, 3 flies in), which end, its turn 0-1]; k = 0..1 of its move */
  function panAt(r, m, k, ov, cw, chh) {
    if (!m || !m[0] || k >= 1) return r;
    if (k <= 0) return [0, 0, 0, 0];
    const e = mvEase(k, ov), [x0, y0, x1, y1] = r, up = (y1 - y0) * chh >= (x1 - x0) * cw;
    if (m[0] === 1) {
      if (up) return m[1] > 0 ? [x0, y0, x1, y0 + (y1 - y0) * e] : [x0, y1 - (y1 - y0) * e, x1, y1];
      return m[1] > 0 ? [x0, y0, x0 + (x1 - x0) * e, y1] : [x1 - (x1 - x0) * e, y0, x1, y1];
    }
    if (m[0] === 2) { const s = 1 + (1 - e) * 0.9, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 * s, hy = (y1 - y0) / 2 * s; return [cx - hx, cy - hy, cx + hx, cy + hy]; }
    const d = (1 - e) * (up ? (m[1] > 0 ? 1.02 - y0 : -y1 - 0.02) : (m[1] > 0 ? 1.02 - x0 : -x1 - 0.02));
    return up ? [x0, y0 + d, x1, y1 + d] : [x0 + d, y0, x1 + d, y1];
  }
  function mzMake(Q, w, h, px) {""")
mz = rep2(mz, "    return c;\n  }\n  function mzPass(", """    mzN++;                                                       // [gallery] Where and moves (drawn last: the draws above stay as they were)
    const WHm = (k) => { const v = Q[k] || 'all'; return v === 'inside' ? 1 : v === 'outside' ? 2 : v === 'swap' ? 2 - (mzN % 2) : v === 'alt' ? (R() < 0.5 ? 1 : 2) : 0; };
    c.wm = WHm('gx_mzwhere'); c.wp = WHm('gx_mzpanwhere');
    const MVP = { cut: 0, wipe: 1, land: 2, fly: 3 };
    c.mv = c.pan.map(() => [Q.gx_mzmove === 'mix' ? 1 + Math.floor(R() * 3) : (MVP[Q.gx_mzmove] || 0), R() < 0.5 ? -1 : 1, R()]);
    return c;
  }
  function mzPass(""")
mz = rep2(mz, "      MZ.c = mzMake(Q, cw, chh, px);\n", "      MZ.c = mzMake(Q, cw, chh, px); MZ.c.t0 = performance.now() / 1000;\n")
mz = rep2(mz, "    MZ.pan.fill(0); c.pan.forEach((r, i) => MZ.pan.set(r, i * 4)); gl.uniform4fv(pr.u.uPan, MZ.pan);", """    MZ.pan.fill(0);                                              // [gallery] panels move in, one after another with Stagger
    const mT = Math.max(0.02, +Q.gx_mzmovet || 0.35), mAge = performance.now() / 1000 - (c.t0 || 0), mSt = +Q.gx_mzstagger || 0;
    const cur = c.pan.map((r, i) => {                            // [gallery] its move in, then its drift (round and round the picture)
      const k = (mAge - mSt * mT * 2 * (c.mv && c.mv[i] ? c.mv[i][2] : 0)) / mT, q = panAt(r, c.mv && c.mv[i], k, +Q.gx_mzmoveover || 0, cw, chh).slice(), d = c.dr && c.dr[i];
      if (d && d[0] && q[2] > q[0]) { const a = d[1] ? 1 : 0; let o = d[0] * mAge; q[a] += o; q[a + 2] += o; if (k >= 1) { o = Math.floor(q[a]); q[a] -= o; q[a + 2] -= o; } }
      return q;
    });
    cur.forEach((q, i) => MZ.pan.set(q, i * 4)); gl.uniform4fv(pr.u.uPan, MZ.pan);
    const net = mzNet(c, cur, cw, chh);
    const F = Glitch.state.fr;                                   // [gallery] Where: the glitch frame as drawn
    gl.uniform4fv(pr.u.uF, F ? [F[0], F[1], F[2], F[3], F[5], F[4], F[6], 0, F[7], F[8], F[9], 0] : new Float32Array(12));
    gl.uniform4f(pr.u.uW, c.wm || 0, c.wp || 0, c.dr && c.dr.some((d) => d[0]) ? 1 : 0, 0);""")
LIFT = "sl('gx_mzlift', 'Brightness', 0.5, 5, 0.01, 1.8, times, 'An average of mostly dark picture is dark. This lifts the blocks.'),"
tab = rep(tab, LIFT, LIFT + "\n        " + wrow('gx_mzwhere', 'Mosaic where', 'the mosaic') + ",   /* [gallery] */")
DIM = "sl('gx_mzdim', 'Dim the rest', 0, 1, 0.01, 0.35, offOr(pct), 'How much the picture outside the panels is darkened.'),"
tab = rep(tab, DIM, DIM + "\n        " + wrow('gx_mzpanwhere', 'Panels where', 'the negative panels (and the dimming)') + """,   /* [gallery] */
        ch('gx_mzmove', 'Panels move', 'cut', [['cut', 'Jump'], ['wipe', 'Wipe open'], ['land', 'Land'], ['fly', 'Fly in'], ['mix', 'Mixed']], 'How each panel arrives. Jump: just there, as before. Wipe open: grows along its length. Land: drops in from bigger. Fly in: from off the picture, along its length. Mixed: each panel picks.'),
        Object.assign(sl('gx_mzmovet', 'Panel move time', 0.05, 1.5, 0.01, 0.35, (v) => v.toFixed(2) + ' s'), { when: (v) => v.gx_mzmove !== 'cut' }),
        Object.assign(sl('gx_mzstagger', 'Stagger', 0, 1, 0.01, 0.5, offOr(pct), 'Panels arrive one after another instead of all together.'), { when: (v) => v.gx_mzmove !== 'cut' }),
        Object.assign(sl('gx_mzmoveover', 'Panel overshoot', 0, 1, 0.01, 0.3, offOr(pct)), { when: (v) => v.gx_mzmove !== 'cut' }),""")
d['gfx'] = [l.replace("'gx_mzout', 'gx_mzlift']]", "'gx_mzout', 'gx_mzlift', 'gx_mzwhere']]").replace("'gx_mzneg', 'gx_mzdim']]", "'gx_mzneg', 'gx_mzdim', 'gx_mzpanwhere', 'gx_mzmove', 'gx_mzmovet', 'gx_mzstagger', 'gx_mzmoveover']]") for l in d['gfx']]
# ---- [gallery] 2026-12-06: negative panels drift along their length, round the picture; the network follows them
mz = rep(mz, "const R = Math.random, c = { seed: R() * 97, pan: [], seg: [], nd: [] };", "const R = Math.random, c = { seed: R() * 97, pan: [], seg: [], nd: [], link: [] };")
mz = rep(mz, "const nodes = c.pan.map((r) => [(r[0] + (r[2] - r[0]) * (0.2 + 0.6 * R())) * w, (r[1] + (r[3] - r[1]) * (0.2 + 0.6 * R())) * h]);",
  "const nf = c.nf = c.pan.map(() => [0.2 + 0.6 * R(), 0.2 + 0.6 * R()]), nodes = c.pan.map((r, i) => [(r[0] + (r[2] - r[0]) * nf[i][0]) * w, (r[1] + (r[3] - r[1]) * nf[i][1]) * h]);   // [gallery] where on its panel each node sits")
mz = rep(mz, "seen.add(key); c.seg.push([a[0], a[1], nodes[bi][0], nodes[bi][1]]);", "seen.add(key); c.seg.push([a[0], a[1], nodes[bi][0], nodes[bi][1]]); c.link.push([ai, bi]);")
mz = rep(mz, "nodes.forEach((a) => { if (R() < Q.gx_mzoff && c.seg.length < 40) c.seg.push([a[0], a[1], a[0] + (R() - 0.5) * w * 0.35, R() < 0.7 ? -20 : h + 20]); });",
  "nodes.forEach((a, ai) => { if (R() < Q.gx_mzoff && c.seg.length < 40) { const dx = (R() - 0.5) * w * 0.35, ey = R() < 0.7 ? -20 : h + 20; c.seg.push([a[0], a[1], a[0] + dx, ey]); c.link.push([ai, -1, dx, ey]); } });")
mz = rep(mz, "c.nd = nodes.map((a) => [a[0], a[1], 2.2 * px, 0]);", "c.nd = nodes.map((a) => [a[0], a[1], 2.2 * px, 0]); c.ndz = 2.2 * px;")
mz = rep(mz, "c.mv = c.pan.map(() => [", """const dSign = R() < 0.5 ? -1 : 1, dv = +Q.gx_mzdriftvar || 0;   // [gallery] Panels drift: along its length, picture sizes a second
    c.dr = c.pan.map((r) => { const up = (r[3] - r[1]) * h >= (r[2] - r[0]) * w, sp = (+Q.gx_mzdrift || 0) * 0.15 * (1 - dv * R()), sg = Q.gx_mzdriftway === 'same' ? dSign : (R() < 0.5 ? -1 : 1); return [sp * sg, up ? 1 : 0]; });
    c.mv = c.pan.map(() => [""")
mz = rep(mz, "function mzMake(Q, w, h, px) {", """/* [gallery] the network drawn between the panels where they are now (nodes ride their panels; a panel not in yet has none) */
  function mzNet(c, cur, w, h) {
    if (!c.nf || !c.link) return { seg: c.seg, nd: c.nd };
    const on = cur.map((r) => r[2] - r[0] > 1e-5 && r[3] - r[1] > 1e-5), fr = (v) => v - Math.floor(v);
    const nodes = cur.map((r, i) => [fr(r[0] + (r[2] - r[0]) * c.nf[i][0]) * w, fr(r[1] + (r[3] - r[1]) * c.nf[i][1]) * h]);
    const seg = [], nd = [];
    c.link.forEach((l) => { if (!on[l[0]]) return; const a = nodes[l[0]]; if (l[1] < 0) seg.push([a[0], a[1], a[0] + l[2], l[3]]); else if (on[l[1]]) seg.push([a[0], a[1], nodes[l[1]][0], nodes[l[1]][1]]); });
    if (c.nd.length) nodes.forEach((a, i) => { if (on[i]) nd.push([a[0], a[1], c.ndz, 0]); });
    return { seg, nd };
  }
function mzMake(Q, w, h, px) {""")
mz = rep(mz, "c.seg.forEach((r, i) => MZ.seg.set(r, i * 4));", "net.seg.forEach((r, i) => MZ.seg.set(r, i * 4));")
mz = rep(mz, "c.nd.forEach((r, i) => MZ.nd.set(r, i * 4));", "net.nd.forEach((r, i) => MZ.nd.set(r, i * 4));")
mz = rep(mz, "pr.u.uN, c.seg.length,", "pr.u.uN, net.seg.length,")
mz = rep(mz, "pr.u.uN2, c.nd.length,", "pr.u.uN2, net.nd.length,")
fs_mz = rep(fs_mz, "vec4 r=uPan[k]; if(uv.x>=r.x&&uv.y>=r.y&&uv.x<r.z&&uv.y<r.w) inP=1.;", "vec4 r=uPan[k]; if(inR(uv,r)||(uW.z>0.5&&(inR(uv+vec2(1.,0.),r)||inR(uv+vec2(0.,1.),r)))) inP=1.;")   # [gallery] drifting panels come round the other side
fs_mz = rep(fs_mz, "float whereOk(float m, bool fin)", "bool inR(vec2 p, vec4 r){ return p.x>=r.x&&p.y>=r.y&&p.x<r.z&&p.y<r.w; }\n  float whereOk(float m, bool fin)")
MOVO = "Object.assign(sl('gx_mzmoveover', 'Panel overshoot', 0, 1, 0.01, 0.3, offOr(pct)), { when: (v) => v.gx_mzmove !== 'cut' }),"
tab = rep(tab, MOVO, MOVO + """
        sl('gx_mzdrift', 'Panels drift', 0, 2, 0.01, 0, offOr(times), 'Panels keep moving along their length, upright ones up or down, flat ones sideways, and come round the other side. The network moves with them.'),   /* [gallery] */
        Object.assign(sl('gx_mzdriftvar', 'Drift variety', 0, 1, 0.01, 0.6, offOr(pct), 'How different their speeds are. Off: all the same speed.'), { when: (v) => v.gx_mzdrift > 0 }),
        Object.assign(ch('gx_mzdriftway', 'Drift way', 'own', [['own', 'Each its own'], ['same', 'All one way']], 'Each its own: up or down (left or right) per panel. All one way: the same way for all, a new way each cut.'), { when: (v) => v.gx_mzdrift > 0 }),""")
d['gfx'] = [l.replace("'gx_mzstagger', 'gx_mzmoveover']]", "'gx_mzstagger', 'gx_mzmoveover', 'gx_mzdrift', 'gx_mzdriftvar', 'gx_mzdriftway']]") for l in d['gfx']]
# ---- [gallery] 2026-12-06: the frame sized in pixels, a size per shape; bars = bar width + gap (the gap spreads them); bars can blink
d['fs_glitch'] = rep(d['fs_glitch'], "uniform vec4 Q[32];", "uniform vec4 Q[33];")
d['fs_glitch'] = rep(d['fs_glitch'], "cc=(-1.+(j*per+w*0.5)*2.)*L; ", "cc=(-1.+(j*per+w*0.5)*2.)*L; if(mod(floor(Q[32].x/exp2(j)),2.)>0.5) continue; ")   # Q[32].x: the bars that are off now, one bit each
fs_mz = rep(fs_mz, "cc=(-1.+(j*per+w*0.5)*2.)*L; ", "cc=(-1.+(j*per+w*0.5)*2.)*L; if(mod(floor(uF[2].w/exp2(j)),2.)>0.5) continue; ")
eng = rep(eng, "u: new Float32Array(128)", "u: new Float32Array(132)")
eng = rep(eng, "let altN = 0;", "let altN = 0, FSZ = [1920, 1080, 1];   // [gallery] the picture in device pixels and its pixel ratio, for sizes in px")
eng = rep(eng, "function frame(P, rawDt, beats, w, h, PR, paused) {", "function frame(P, rawDt, beats, w, h, PR, paused) {\n      FSZ = [w || 1920, h || 1080, PR || 1];")
eng = rep(eng, "c.shape = P.gx_glshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]) : (SH[P.gx_glshape] || 0);", """c.shape = P.gx_glshape === 'mix' ? pick([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]) : (SH[P.gx_glshape] || 0);
      {                                                               // [gallery] each shape its own size, in pixels (Jitter's spread kept)
        const sz = (k, v) => (P[k] == null || isNaN(+P[k]) ? v : +P[k]), X = (v) => v * FSZ[2] / FSZ[0] / 2, Y = (v) => v * FSZ[2] / FSZ[1] / 2;
        const jx = c.hw / Math.max(1e-4, (P.gx_glw == null ? 0.7 : P.gx_glw) / 2), jy = c.hh / Math.max(1e-4, (P.gx_glh == null ? 0.67 : P.gx_glh) / 2);
        const n = Math.round(+P.gx_glbarsn || 1), bw = Math.max(1, sz('gx_glbarw', 80)), g = Math.max(0, sz('gx_glbargap', 60)), tot = n * bw + (n - 1) * g;
        let a = sz('gx_glrw', 960), b = sz('gx_glrh', 600); c.gapr = g / bw; c.armr = 0.34;
        if (c.shape === 0 && n > 1) { if (P.gx_glbarsdir === 'flat') b = tot; else a = tot; }
        else if (c.shape === 1) a = b = sz('gx_glcd', 560);
        else if (c.shape === 2) { a = sz('gx_glpl', 900); b = sz('gx_glpt', 240); }
        else if (c.shape === 3) { b = sz('gx_glpl', 900); a = sz('gx_glpt', 240); }
        else if (c.shape === 4) { a = b = sz('gx_glxs', 640); c.armr = Math.min(1, sz('gx_glxa', 200) / Math.max(1, a)); }
        c.hw = X(a) * jx; c.hh = Y(b) * jy;
      }""")
eng = rep(eng, "u.set([c.shape || 0, FR[4], P.gx_glcrossw == null ? 0.34 : +P.gx_glcrossw, P.gx_glsliceonly", "u.set([c.shape || 0, FR[4], c.armr == null ? 0.34 : c.armr, P.gx_glsliceonly")
eng = rep(eng, "(c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, +P.gx_glbarsgap || 0, P.gx_glbarsdir === 'flat' ? 1 : 0, cs[0],", "(c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, c.gapr == null ? +P.gx_glbarsgap || 0 : c.gapr, P.gx_glbarsdir === 'flat' ? 1 : 0, cs[0],")
eng = rep(eng, "c.inside || 0, +P.gx_glzoom || 2,", """c.inside || 0, +P.gx_glzoom || 2,""")
eng = rep(eng, "...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);", """...(c.outside === 5 ? c.oaway : [0, 0])], 27 * 4);
      {                                                               // [gallery] bars blinking: which are off this step (one bit each)
        const bn = (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, amt = +P.gx_glbarblink || 0; let bm = 0;
        if (bn > 1 && amt > 0) {
          const st = Math.floor(beats / Math.max(0.0625, +P.gx_glbarblinkr || 1)), way = P.gx_glbarblinkway || 'rnd', sd = (c.seed || 1) % 997;
          for (let j = 0; j < bn; j++) {
            let off;
            if (way === 'chase') { const on = Math.max(1, Math.round((1 - amt) * bn)); off = ((j - st) % bn + bn) % bn >= on; }
            else if (way === 'alt') off = (j + st) % 2 === 1;
            else { const x = Math.sin(sd * 12.9898 + j * 78.233 + st * 37.719) * 43758.5453; off = x - Math.floor(x) < amt; }
            if (off) bm += 1 << j;
          }
          if (bm === (1 << bn) - 1) bm -= 1 << (((st % bn) + bn) % bn);   // never all of them off
        }
        c.bm = bm; u[128] = bm;
      }""")
eng = rep(eng, "S.fr = S.last = [...FR, c.shape || 0, P.gx_glcrossw == null ? 0.34 : +P.gx_glcrossw, (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, +P.gx_glbarsgap || 0, P.gx_glbarsdir === 'flat' ? 1 : 0];",
  "S.fr = S.last = [...FR, c.shape || 0, c.armr == null ? 0.34 : c.armr, (c.shape || 0) === 0 ? Math.round(+P.gx_glbarsn || 1) : 1, c.gapr == null ? +P.gx_glbarsgap || 0 : c.gapr, P.gx_glbarsdir === 'flat' ? 1 : 0, c.bm || 0];")
mz = rep(mz, "F[7], F[8], F[9], 0, F[10] === undefined", "F[7], F[8], F[9], 0, F[10] === undefined") if "F[7], F[8], F[9], 0, F[10] === undefined" in mz else mz
mz = rep(mz, "F[5], F[4], F[6], 0, F[7], F[8], F[9], 0]", "F[5], F[4], F[6], 0, F[7], F[8], F[9], F[10] || 0]")
# rows: the old fractions stay (hidden) as Jitter's reference; the sizes per shape in px
tab = rep(tab, "sl('gx_glw', 'Width', 0.1, 1, 0.01, 0.7, pct), sl('gx_glh', 'Height', 0.1, 1, 0.01, 0.67, pct),",
  "Object.assign(sl('gx_glw', 'Width', 0.1, 1, 0.01, 0.7, pct), { when: () => false }), Object.assign(sl('gx_glh', 'Height', 0.1, 1, 0.01, 0.67, pct), { when: () => false }),")
tab = rep(tab, "'The frame\\'s shape, sized by Width and Height. Circle: as wide as the smaller of them. Pills: round ends. Cross: two bars with square corners. Mixed: each cut picks one.'),",
  """'The frame\\'s shape. Each shape keeps its own size. Pills: round ends. Cross: two bars with square corners. Mixed: each cut picks one, at its own size.'),
        Object.assign(sl('gx_glrw', 'Width', 20, 2400, 1, 960, pxf, 'The rectangle\\'s width.'), { when: (v) => isSh(v, 'rect') && !(v.gx_glbarsn > 1.5 && v.gx_glbarsdir !== 'flat') }),
        Object.assign(sl('gx_glrh', 'Height', 20, 1600, 1, 600, pxf, 'The rectangle\\'s height.'), { when: (v) => isSh(v, 'rect') && !(v.gx_glbarsn > 1.5 && v.gx_glbarsdir === 'flat') }),
        Object.assign(sl('gx_glcd', 'Diameter', 20, 1600, 1, 560, pxf, 'The circle\\'s size.'), { when: (v) => isSh(v, 'circle') }),
        Object.assign(sl('gx_glpl', 'Pill length', 40, 2400, 1, 900, pxf, 'Both pills, end to end.'), { when: (v) => isSh(v, 'pillx') || isSh(v, 'pilly') }),
        Object.assign(sl('gx_glpt', 'Pill thickness', 10, 800, 1, 240, pxf), { when: (v) => isSh(v, 'pillx') || isSh(v, 'pilly') }),
        Object.assign(sl('gx_glxs', 'Cross size', 40, 1600, 1, 640, pxf, 'The cross, arm tip to arm tip.'), { when: (v) => isSh(v, 'cross') }),
        Object.assign(sl('gx_glxa', 'Arm width', 10, 800, 1, 200, pxf, 'How thick the cross\\'s arms are.'), { when: (v) => isSh(v, 'cross') }),""")
tab = rep(tab, "sl('gx_glbarsn', 'Split into', 1, 6, 1, 1,", "sl('gx_glbarsn', 'Split into', 1, 12, 1, 1,")
tab = rep(tab, "'The rectangle cut into bars, evenly spaced.'", "'The rectangle as a row of bars: each Bar width wide, Gap apart. Their length is the rectangle\\'s Height (Width when lying flat).'")
tab = rep(tab, "Object.assign(sl('gx_glbarsgap', 'Gap', 0, 2, 0.01, 0.5, pct, 'The space between bars, against a bar\\'s width.'), { when: (v) => (v.gx_glshape === 'rect' || v.gx_glshape === 'mix') && v.gx_glbarsn > 1.5 }),",
  """Object.assign(sl('gx_glbarsgap', 'Gap', 0, 2, 0.01, 0.5, pct), { when: () => false }),
        Object.assign(sl('gx_glbarw', 'Bar width', 4, 600, 1, 80, pxf), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
        Object.assign(sl('gx_glbargap', 'Gap', 0, 600, 1, 60, pxf, 'The space between bars. The bars keep their width: the gap spreads them apart.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
        Object.assign(sl('gx_glbarblink', 'Bars blink', 0, 0.9, 0.01, 0, offOr(pct), 'Bars switch off and on by themselves, on the beat. How many are off at a time.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 }),
        Object.assign(ch('gx_glbarblinkr', 'Blink every', '0.5', [['0.25', '¼ beat'], ['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar']]), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 && v.gx_glbarblink > 0 }),
        Object.assign(ch('gx_glbarblinkway', 'Blink way', 'rnd', [['rnd', 'Each its own'], ['chase', 'Chase'], ['alt', 'Odd and even']], 'Each its own: every bar on its own random rhythm. Chase: the lit bars walk along the row. Odd and even: they take turns.'), { when: (v) => isSh(v, 'rect') && v.gx_glbarsn > 1.5 && v.gx_glbarblink > 0 }),""")
tab = rep(tab, "Object.assign(sl('gx_glcrossw', 'Arm width', 0.05, 1, 0.01, 0.34, pct, 'How thick the cross\\'s arms are, against the frame\\'s smaller side.'), { when: (v) => v.gx_glshape === 'cross' || v.gx_glshape === 'mix' }),",
  "Object.assign(sl('gx_glcrossw', 'Arm width', 0.05, 1, 0.01, 0.34, pct), { when: () => false }),")
tab = rep(tab, "const GLITCH_TAB = {", "const pxf = (v) => Math.round(v) + ' px', isSh = (v, s) => v.gx_glshape === s || v.gx_glshape === 'mix';   // [gallery] frame sizes\nconst GLITCH_TAB = {")
# ---- [gallery] 2026-12-06: Amount split in two: Break (how hard every effect hits) and Show (how much shows, coming through in blocks, not a fade)
eng = rep(eng, "let altN = 0, FSZ", """const BREAK = [['gx_glwarpamt', 1.5], ['gx_glwarpwob', 2], ['gx_glwarpbend', 1.5], ['gx_glsmearpx', 200], ['gx_glghostd', 320], ['gx_glcsplitpx', 60],
      ['gx_glhslpx', 600], ['gx_glrbamt', 1.5], ['gx_gljit', 2], ['gx_gledge', 6], ['gx_glslices', 8], ['gx_glstip', 1.5], ['gx_glgrain', 2], ['gx_glbandw', 1], ['gx_glcolmax', 80]];   // [gallery] what Break turns up or down, and how far it may go
    let altN = 0, FSZ""")
eng = rep(eng, "FSZ = [w || 1920, h || 1080, PR || 1];", """FSZ = [w || 1920, h || 1080, PR || 1];
      { const bk = P.gx_glbreak == null ? 1 : +P.gx_glbreak; if (bk !== 1) { const Q = Object.create(P); BREAK.forEach(([k, mx]) => { if (P[k] != null) Q[k] = Math.min(Math.max(mx, +P[k]), +P[k] * bk); }); P = Q; } }   // [gallery] Break""")
eng = rep(eng, "c.bm = bm; u[128] = bm;", "c.bm = bm; u[128] = bm;\n        u[129] = P.gx_glshowhow === 'fade' ? 0 : Math.max(1, (+P.gx_gldisspx || 6) * PR); u[130] = ((c.seed || 1) * 0.137 + Math.floor(beats * 4) * 0.611) % 97;   // [gallery] Show: blocks, a new scatter each sixteenth")
d['fs_glitch'] = rep(d['fs_glitch'], "o=vec4(mix(orig,clamp(c,0.,1.),Q[2].x),1.);", "float shw=Q[2].x; if(Q[32].y>0.5&&shw<0.999){ vec2 bc=floor(gl_FragCoord.xy/Q[32].y); shw=step(hh(bc+vec2(Q[32].z*7.13,Q[32].z*3.17)),shw); }   // [gallery] Show: whole blocks of glitch, not a fade\n    o=vec4(mix(orig,clamp(c,0.,1.),shw),1.);")
tab = rep(tab, "sl('gx_glamt', 'Amount', 0, 1, 0.01, 1, pct, 'How much of the glitch is laid over the picture.'),", """sl('gx_glbreak', 'Break', 0, 2, 0.01, 1, (v) => '×' + v.toFixed(2), 'How hard every effect hits: warp depth, smear and split distances, strip shifts, how many slices, jitter, edge glow. ×1: as each is set. Nothing fades.'),
        sl('gx_glamt', 'Show', 0, 1, 0.01, 1, pct, 'How much of the glitch shows. Below full it breaks through in blocks, sharp, a new scatter every sixteenth.'),
        Object.assign(ch('gx_glshowhow', 'Shows as', 'blocks', [['blocks', 'Blocks'], ['fade', 'Fade']], 'Blocks: pieces of glitch, the rest of the picture clean. Fade: the glitch see-through, as before.'), { when: (v) => v.gx_glamt < 1 }),
        Object.assign(sl('gx_gldisspx', 'Block size', 1, 64, 1, 6, (v) => Math.round(v) + ' px'), { when: (v) => v.gx_glamt < 1 && v.gx_glshowhow !== 'fade' }),""")
# ---- [gallery] 2026-12-08: Mosaic › Looks like Outlines: only the cells' edges, a subdivided grid over the picture, each cell's outline
#      drawing itself round from a corner (staggered), then erased, held or faded. It lives on between cuts until it is done (mzLinesLive).
fs_mz = rep(fs_mz, "uniform vec4 uW;      // [gallery] where: mosaic, panels (0 everywhere, 1 in the frame, 2 outside)",
  "uniform vec4 uW;      // [gallery] where: mosaic, panels (0 everywhere, 1 in the frame, 2 outside)\n  uniform vec4 uO, uO2, uO3;   // [gallery] outlines: on, age, draw, stagger (beats); after (0 erase, 1 hold, 2 fade), hold, out, width px; opacity")
fs_mz = rep(fs_mz, "vec3 mc=avg(ca,cb)*uM2.w;", """if(uO.x>0.5){                                                  // [gallery] Outlines: the cell's edge, drawn round from a corner
          vec2 q=(uv-ca)*uRes, S=max((cb-ca)*uRes,vec2(1.)); float dl=q.x, dr=S.x-q.x, db=q.y, dt=S.y-q.y, e=min(min(dl,dr),min(db,dt));
          float aa=1.-smoothstep(uO2.w*0.5,uO2.w*0.5+1.,e);
          if(aa>0.){
            float Pm=2.*(S.x+S.y), sp=e==db?q.x:e==dr?S.x+q.y:e==dt?S.x+S.y+(S.x-q.x):2.*S.x+S.y+(S.y-q.y);
            float u=fract(sp/Pm+h1(vec3(id,5.,uA.z))); if(h1(vec3(id,6.,uA.z))<0.5) u=1.-u;
            float t0=uO.y-uO.w*h1(vec3(id,8.,uA.z)), k=clamp(t0/max(uO.z,1e-3),0.,1.), g=clamp((t0-uO.z-uO2.y)/max(uO2.z,1e-3),0.,1.);
            aa*=step(u,k)*(uO2.x<0.5?step(g,u)*step(g,0.999):uO2.x>1.5?1.-g:1.);
            col=mix(col,uTc,aa*uO3.x);
          }
        } else {
        vec3 mc=avg(ca,cb)*uM2.w;""")
import re as _re
fs_mz, _n = _re.subn(r"(mc\+=\(0\.07\+0\.8\*mc\)\*ol\*show\*uM2\.z\*1\.6;\s*col=mc;)", r"\1 }", fs_mz); assert _n == 1
mz = rep(mz, "mzN++;                                                       // [gallery] Where and moves", """if (Q.gx_mzlook === 'lines') {                                 // [gallery] Outlines: how it draws and goes, kept with the grid (it outlives its cut)
      const n = (k, d0) => { const v = +Q[k]; return isFinite(v) && Q[k] !== '' && Q[k] != null ? v : d0; };
      const L = c.ln = { after: Q.gx_mzlafter || 'erase', draw: n('gx_mzldraw', 1), stag: n('gx_mzlstag', 0.5), hold: n('gx_mzlhold', 1), out: n('gx_mzlout', 1), b0: mzBeats() };
      L.life = L.stag + L.draw + L.hold + (L.after === 'hold' ? 0 : L.out);
      c.q = {}; for (const k in Q) if (k.startsWith('gx_mz')) c.q[k] = Q[k];
    }
    mzN++;                                                       // [gallery] Where and moves""")
mz = rep2(mz, """    let Q = gfxMask(P);
    if (!(Q.gx_mzmos > 0 || Q.gx_mzpan > 0)) { MZ.c = null; MZ.cut = null; return src; }""", """    let Q = gfxMask(P);
    const LL = mzLinesLive(), between = !Glitch.state.cut || !LIVE.glitch;   // [gallery] an outline grid still drawing, holding or going; no cut showing now
    if (LL && (between || !(Q.gx_mzmos > 0 || Q.gx_mzpan > 0) || mzBeats() - MZ.c.ln.b0 < MZ.c.ln.life - (MZ.c.ln.after === 'hold' ? 0 : MZ.c.ln.out))) Q = Object.assign(Object.create(Q), MZ.c.q, { keep: 1 });   // it goes on as it was made
    else if (!(Q.gx_mzmos > 0 || Q.gx_mzpan > 0)) { MZ.c = null; MZ.cut = null; return src; }""")
mz = rep(mz, "if (cut !== MZ.cut || !MZ.c) {", "if ((cut !== MZ.cut && !Q.keep) || !MZ.c) {")
mz = rep(mz, "gl.uniform4f(pr.u.uA, c.C, c.R, c.seed, Q.gx_mzfollow);", """gl.uniform4f(pr.u.uA, c.C, c.R, c.seed, c.ln ? 0 : Q.gx_mzfollow);   // [gallery] outlines keep their layout: not read from the moving picture
    const ln = c.ln, lw = Math.max(1, (+Q.gx_mzlw || 1) * px);
    gl.uniform4f(pr.u.uO, ln ? 1 : 0, ln ? mzBeats() - ln.b0 : 0, ln ? Math.max(0.01, ln.draw) : 1, ln ? ln.stag : 0);
    gl.uniform4f(pr.u.uO2, ln ? { erase: 0, hold: 1, fade: 2 }[ln.after] || 0 : 0, ln ? ln.hold : 0, ln ? Math.max(0.01, ln.out) : 1, lw);
    gl.uniform4f(pr.u.uO3, Q.gx_mzlop == null ? 0.9 : +Q.gx_mzlop, 0, 0, 0);""")
mz = rep(mz, "gl.uniform4f(pr.u.uP, c.pan.length, Q.gx_mzneg, Q.gx_mzdim, Q.gx_mzgrid);", "gl.uniform4f(pr.u.uP, between ? 0 : c.pan.length, Q.gx_mzneg, Q.gx_mzdim, Q.gx_mzgrid);   // [gallery] between cuts only the outlines stay")
mz = rep(mz, "gl.uniform4f(pr.u.uN, net.seg.length,", "if (between) { net.seg = []; net.nd = []; }\n    gl.uniform4f(pr.u.uN, net.seg.length,")
mz = rep(mz, "gl.uniform4f(pr.u.uW, c.wm || 0, c.wp || 0,", "gl.uniform4f(pr.u.uW, between && !F ? 0 : c.wm || 0, c.wp || 0,")
MOS = "sl('gx_mzmos', 'Mosaic', 0, 1, 0.01, 0.35, offOr(pct), 'The chance a cut turns the picture into blocks, each filled with the average colour of the picture under it.'),"
tab = rep(tab, MOS, MOS + """
        Object.assign(ch('gx_mzlook', 'Looks like', 'blocks', [['blocks', 'Blocks'], ['lines', 'Outlines']], 'Blocks: each cell filled with the colour under it. Outlines: only the cells\\' edges, a fine grid over the picture that draws itself in.'), { seg: true }),   /* [gallery] */""")
tab = rep(tab, "sl('gx_mzout', 'Outlines', 0, 1, 0.01, 0.4, offOr(pct), 'A thin light edge on the subdivided cells and on some of the big ones.'),",
  "Object.assign(sl('gx_mzout', 'Outlines', 0, 1, 0.01, 0.4, offOr(pct), 'A thin light edge on the subdivided cells and on some of the big ones.'), { when: (v) => v.gx_mzlook !== 'lines' }),")
tab = rep(tab, LIFT, "Object.assign(" + LIFT[:-1] + ", { when: (v) => v.gx_mzlook !== 'lines' }),")
WH = wrow('gx_mzwhere', 'Mosaic where', 'the mosaic') + ",   /* [gallery] */"
LW = lambda r: r if r.startswith('Object.assign') else "Object.assign(" + r + ", { when: (v) => v.gx_mzlook === 'lines' })"
tab = rep(tab, WH, WH + "\n        " + ",\n        ".join(LW(r) for r in [
  "sl('gx_mzldraw', 'Draw time', 0.05, 8, 0.01, 1, beatsF, 'How long each outline takes to draw itself round.')",
  "sl('gx_mzlstag', 'Stagger', 0, 8, 0.01, 0.5, (v) => (v < 0.005 ? 'all at once' : beatsF(v)), 'The cells start one after another over this long, not all together.')",
  "ch('gx_mzlafter', 'After drawing', 'erase', [['erase', 'Erase'], ['hold', 'Hold'], ['fade', 'Fade']], 'Erase: the lines run off the way they came. Hold: they stay until the next grid. Fade: they fade away.')",
  "sl('gx_mzlhold', 'Hold', 0, 16, 0.01, 1, beatsF, 'How long the drawn grid stays before it goes (Hold: before a new one may replace it).')",
  "Object.assign(sl('gx_mzlout', 'Out time', 0.05, 8, 0.01, 1, beatsF, 'How long it takes to erase or fade.'), { when: (v) => v.gx_mzlook === 'lines' && v.gx_mzlafter !== 'hold' })",
  "sl('gx_mzlw', 'Line width', 0.5, 6, 0.1, 1, (v) => v.toFixed(1) + ' px', 'In screen pixels. The colour is the Tracker tab\\'s.')",
  "sl('gx_mzlop', 'Line opacity', 0.05, 1, 0.01, 0.9, pct)"]) + ",")
tab = rep(tab, "const GLITCH_TAB = {", "const beatsF = (v) => (v < 0.995 ? v.toFixed(2) : v.toFixed(v % 1 ? 2 : 0)) + (Math.abs(v - 1) < 0.005 ? ' beat' : ' beats');   // [gallery] outline times\nconst GLITCH_TAB = {")
d['gfx'] = [l.replace("'gx_mzlift', 'gx_mzwhere']]", "'gx_mzlift', 'gx_mzwhere', 'gx_mzlook', 'gx_mzldraw', 'gx_mzlstag', 'gx_mzlafter', 'gx_mzlhold', 'gx_mzlout', 'gx_mzlw', 'gx_mzlop']]") for l in d['gfx']]
# ---- [gallery] 2026-12-10: Warp, Smear & ghost and Rainbow move instead of only cutting in. Each cut starts them at nothing and they
#      grow to their size over "grows in" seconds (ease out: fast at first, then settling); "keeps moving" then sways the warp (its
#      depth, line and centre), swells the smear and lets the ghost go on drifting away. All in the numbers handed to the shader (AN);
#      0 = as before.
eng = rep(eng, "u.set([FR[0], FR[1],", """const AN = (() => {
        const a = Math.max(0, S.clock - (c.t0 || 0)), ph = (c.seed || 0) * 6.2832, wm = +P.gx_glwarpmove || 0, sm = +P.gx_glsmearmove || 0;
        const g = (k) => { const T = +P[k] || 0; if (!(T > 0) || reduceMotion) return 1; const q = Math.min(1, a / T); return 1 - Math.pow(1 - q, 3); };
        const gw = g('gx_glwarpin'), gs = g('gx_glsmearin');
        return { w: gw * (1 + 0.35 * wm * Math.sin(a * 5.1 + ph)), wy: wm * 0.12 * Math.sin(a * 2.3 + ph), wx: wm * 0.1 * Math.sin(a * 1.7 + ph * 1.7),
          s: gs * (1 + 0.5 * sm * Math.sin(a * 6.3 + ph)), g: gs, gd: gs * (1 + sm * a * 1.5), r: g('gx_glrbin') };
      })();
      u.set([FR[0], FR[1],""")
eng = rep(eng, "c.warp[0], c.warp[1], c.warp[2], c.warp[3], c.warp[4], c.warp[5], c.smear[0] * PR, c.smear[1],", "c.warp[0] * AN.w, c.warp[1] + AN.wy, c.warp[2] + AN.wx, c.warp[3], c.warp[4], c.warp[5], c.smear[0] * PR * AN.s, c.smear[1] * AN.g,")
eng = rep(eng, "c.smear[2] * PR, c.csplit * PR, c.hsl[0], c.hsl[2] * PR, c.hsl[1] * PR, c.rb,", "c.smear[2] * PR * AN.gd, c.csplit * PR, c.hsl[0], c.hsl[2] * PR, c.hsl[1] * PR, c.rb * AN.r,")
GROW = "(v) => (v > 0 ? (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s') : 'off')"
tab = rep(tab, "sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),", "sl('gx_glwarpin', 'Warp grows in', 0, 2, 0.01, 0, " + GROW + ", 'Each cut starts with no warp and you see it stretch to its depth over this time: quickly at first, then settling. Off: it is there at once, as before.'),   /* [gallery] */\n        sl('gx_glwarpmove', 'Warp keeps moving', 0, 1, 0.01, 0, offOr(pct), 'After it has grown the warp goes on swaying: its depth breathes and its line and centre wander.'),\n        sl('gx_glwarpbend', 'Warp bend', 0, 1, 0.01, 0.5, offOr(pct)),")
tab = rep(tab, "sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),", "sl('gx_glghostd', 'Ghost distance', 0, 160, 1, 40, (v) => v.toFixed(0) + ' px'),\n        sl('gx_glsmearin', 'Smear grows in', 0, 2, 0.01, 0, " + GROW + ", 'Each cut starts sharp: the smear stretches out and the ghost slides away from the picture over this time. Off: they are there at once, as before.'),   /* [gallery] */\n        sl('gx_glsmearmove', 'Smear keeps moving', 0, 1, 0.01, 0, offOr(pct), 'After that the smear goes on swelling and shrinking, and the ghost keeps drifting further away.'),")
tab = rep(tab, "ch('gx_glrbon', 'Rainbow on',", "sl('gx_glrbin', 'Rainbow grows in', 0, 2, 0.01, 0, " + GROW + ", 'Each cut starts without the rainbow and it floods in over this time. Off: it is there at once, as before.'),   /* [gallery] */\n        ch('gx_glrbon', 'Rainbow on',")
d['gfx'] = [l.replace("'gx_glwarpwhere']]", "'gx_glwarpwhere', 'gx_glwarpin', 'gx_glwarpmove']]").replace("'gx_glsmearwhere']]", "'gx_glsmearwhere', 'gx_glsmearin', 'gx_glsmearmove']]").replace("'gx_glrbwhere']]", "'gx_glrbwhere', 'gx_glrbin']]") for l in d['gfx']]
for k, v in [('HELPERS', indent(d['helpers'])), ('GFX', '\n'.join('    ' + l.strip() for l in d['gfx'])), ('GFXMASK', indent(d['gfxmask'])), ('GFXSET', indent(d['gfxset'])),
             ('GFXGROUP', indent(gfxg)), ('FS_MZ', indent(fs_mz)), ('MZ', indent(mz)), ('FS_GLITCH', indent(d['fs_glitch'])), ('ENGINE', indent(eng)), ('DMGROUP', indent(dm)), ('TAB', indent(tab)),
             ('FS_GRID', indent(fs_grid)), ('GRIDTAB', indent(gtab)), ('GRIDLOGIC', indent(glog)), ('GRIDPASS', indent(gpass))]:
    t = t.replace('/*@@' + k + '@@*/', v)
assert '@@' not in t
open(os.path.join(ROOT, 'kit', 'glitch.js'), 'w').write(t)
print('kit/glitch.js written. Now: npm run kit')
