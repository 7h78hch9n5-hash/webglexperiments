/* The picture: builds the cloud, works out the light in it, and draws a frame. The order of work and the uniform names are Cloud Lab's by Lovis Odin (MIT, see
   LICENSE-cloud-lab.txt); neon, the calm picture in flight (SETTLE) and reading the cloud back for the flight (field) are ours. */
'use strict';
CloudFlight.rad = Math.PI / 180;
CloudFlight.direction = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
CloudFlight.createView = async function (gl, cellsUrl) {
  const {GLSL, clouds, lighting, buildForm, formGrid, direction, rad} = CloudFlight, HEAD = '#version 300 es\n';
  const VERT = HEAD + 'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}';
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This browser can\'t draw in the fine steps of light the clouds need.');
  gl.getExtension('OES_texture_float_linear');
  const res = await fetch(cellsUrl); if (!res.ok) throw new Error('The clouds couldn\'t be loaded.');
  const cells = new Uint8Array(await res.arrayBuffer());

  function program(frag, name) {
    const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, HEAD + frag]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + sh.map(s => gl.getShaderInfoLog(s) || '').join('') + gl.getProgramInfoLog(p));
    const U = [];
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); U.push([a.name.replace('[0]', ''), gl.getUniformLocation(p, a.name), a.type]); }
    return v => {
      gl.useProgram(p);
      for (const [k, loc, type] of U) {
        const x = v[k]; if (x === undefined) throw new Error(name + ' misses ' + k);
        if (type === gl.FLOAT) gl.uniform1f(loc, x); else if (type === gl.FLOAT_VEC2) gl.uniform2fv(loc, x); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(loc, x); else if (type === gl.FLOAT_VEC4) gl.uniform4fv(loc, x); else gl.uniform1i(loc, x);
      }
    };
  }
  const build = program('#define BUILD_FIELD\n' + GLSL.VOLUME + GLSL.BAKE, 'Cloud shape'), shine = program(GLSL.VOLUME + GLSL.BAKE, 'Cloud light');
  const trace = program(GLSL.VOLUME + GLSL.TRACE, 'Clouds'), settle = program(GLSL.SETTLE, 'Settle'), finish = program(GLSL.FINISH, 'Finish');

  // texture units: 0 noise, 1 rough form, 2 the cloud, 3 the light in it, 4.. pictures
  const V = gl.TEXTURE_3D, T = gl.TEXTURE_2D, F = gl.FRAMEBUFFER, vao = gl.createVertexArray();
  const bind = (unit, target, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); };
  function texture(unit, target, mips, wrap) {
    const t = gl.createTexture(); bind(unit, target, t);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap === 'all' ? gl.REPEAT : gl.CLAMP_TO_EDGE); if (target === V) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return t;
  }
  const levels = s => 1 + Math.floor(Math.log2(Math.max(...s)));
  const FIELD = [192, 112, 192], LIGHT = [96, 72, 96], MIP = 2;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const noiseTex = texture(0, V, false, 'all'); gl.texImage3D(V, 0, gl.RGBA8, 96, 96, 96, 0, gl.RGBA, gl.UNSIGNED_BYTE, cells);
  const formTex = texture(1, V, false, false); gl.texStorage3D(V, 1, gl.R8, ...formGrid);
  const volume = (unit, size, format) => { const tex = texture(unit, V, true, true); gl.texStorage3D(V, levels(size), format, ...size); return {tex, size, unit}; };
  const field = volume(2, FIELD, gl.RG8), light = volume(3, LIGHT, gl.RGBA8), layers = gl.createFramebuffer(), ATT = [0, 1, 2, 3].map(i => gl.COLOR_ATTACHMENT0 + i);
  const tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  // (drawn into while it is bound nowhere)
  function bake({tex, size}, use, params) {
    gl.bindFramebuffer(F, layers); gl.viewport(0, 0, size[0], size[1]); const v = {...params, texel: size.map(x => 1 / x)};
    for (let z = 0; z < size[2]; z += 4) { for (let a = 0; a < 4; a++) gl.framebufferTextureLayer(F, ATT[a], tex, 0, z + a); gl.drawBuffers(ATT); v.slice = z; use(v); tri(); }
    for (let a = 0; a < 4; a++) gl.framebufferTextureLayer(F, ATT[a], null, 0, 0); gl.bindFramebuffer(F, null);
  }

  /* the cloud as numbers, coarsely: how deep inside it a place lies (below 0: in clear air). The flight finds its way by it */
  const around = {size: FIELD.map(n => n >> MIP), data: null, span: null, center: 0};
  function readBack(c) {
    const [w, h, d] = around.size, px = new Uint8Array(w * h * 4), out = new Float32Array(w * h * d), fb = layers;
    gl.bindFramebuffer(F, fb); for (let a = 1; a < 4; a++) gl.framebufferTextureLayer(F, ATT[a], null, 0, 0);
    gl.drawBuffers([ATT[0]]); gl.readBuffer(ATT[0]);
    for (let z = 0; z < d; z++) { gl.framebufferTextureLayer(F, ATT[0], field.tex, MIP, z); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let i = 0; i < w * h; i++) out[z * w * h + i] = px[i * 4] / 255 - .5; }
    gl.framebufferTextureLayer(F, ATT[0], null, 0, 0); gl.bindFramebuffer(F, null);
    around.data = out; around.span = c.span; around.center = c.center;
  }
  function depthAt(x, y, z) {
    const {size: [w, h, d], data, span, center} = around; if (!data) return -.5;
    const wrap = (v, n) => ((v % n) + n) % n, a = (x / span[0] + .5) * w - .5, b = Math.max(0, Math.min(h - 1.001, ((y - center) / span[1] + .5) * h - .5)), c = (z / span[2] + .5) * d - .5;
    const i = Math.floor(a), j = Math.floor(b), k = Math.floor(c), u = a - i, v = b - j, q = c - k; let s = 0;
    for (let n = 0; n < 8; n++) { const X = n & 1, Y = n >> 1 & 1, Z = n >> 2; s += data[(wrap(k + Z, d) * h + Math.min(h - 1, j + Y)) * w + wrap(i + X, w)] * (X ? u : 1 - u) * (Y ? v : 1 - v) * (Z ? q : 1 - q); }
    return s;
  }

  // pictures: the traced one (small), and the settled ones (full size, taking turns)
  let small = null, full = null;
  const target = (w, h, formats) => { const fb = gl.createFramebuffer(), tex = formats.map(([f, unit, mips], i) => { const t = texture(unit, T, mips); gl.texStorage2D(T, mips ? levels([w, h]) : 1, f, w, h); gl.bindFramebuffer(F, fb); gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0 + i, T, t, 0); return t; });
    gl.drawBuffers(formats.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); const ok = gl.checkFramebufferStatus(F) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(F, null); if (!ok) throw new Error('This graphics card can\'t draw the clouds.'); return {fb, tex, w, h}; };
  const drop = t => { if (t) { gl.deleteFramebuffer(t.fb); t.tex.forEach(x => gl.deleteTexture(x)); } };
  const HALF = gl.RGBA16F, sizes = (w, h, sw, sh) => {
    if (!small || small.w !== sw || small.h !== sh) { drop(small); small = target(sw, sh, [[HALF, 4, false], [HALF, 5, false], [gl.RGBA8, 6, false], [gl.RGBA8, 7, false]]); }
    if (!full || full[0].w !== w || full[0].h !== h) { if (full) full.forEach(drop); full = [0, 1].map(() => target(w, h, [[HALF, 8, true]])); fresh = true; }
  };

  let formKey = '', fieldKey = '', lightKey = '', offset = null, seq = 0, fresh = true, was = null;
  const N8 = () => new Float32Array(32), nA = N8(), nB = N8(), nQ = N8(), nC = N8(), nD = N8(), bolt = new Float32Array(8);

  // the cloud itself: built anew when its kind, number, raggedness or thickness changes, its light when the sun moves. True if the shape changed
  function shape(P) {
    const c = clouds[P.cloud] || clouds.towers; let changed = false;
    const fid = P.cloud + ',' + P.seed; gl.bindVertexArray(vao); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.DITHER); gl.colorMask(true, true, true, true); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    bind(0, V, noiseTex); bind(1, V, formTex); bind(2, V, field.tex); bind(3, V, light.tex);
    if (fid !== formKey) { const f = buildForm(P.cloud, P.seed >>> 0); offset = f.offset; gl.activeTexture(gl.TEXTURE1); gl.texSubImage3D(V, 0, 0, 0, 0, ...formGrid, gl.RED, gl.UNSIGNED_BYTE, f.data); formKey = fid; }
    const sun = direction(P.bearing * rad, P.elevation * rad);
    const base = {span: c.span, kind: c.kind, origin: [0, c.center, 0], offset, sun, extinction: c.extinction * P.density, erosion: P.erosion, cells: 0, form: 1, field: 2, lighting: 3};
    const sid = fid + ',' + P.erosion.toFixed(2);
    if (sid !== fieldKey) {
      bind(2, V, null); bind(3, V, null); bake(field, build, base); bind(2, V, field.tex); gl.generateMipmap(V);
      readBack(c); fieldKey = sid; changed = true;
    }
    const lid = [fieldKey, P.elevation.toFixed(1), P.bearing.toFixed(1), P.density.toFixed(2)].join();
    if (lid !== lightKey) { bind(3, V, null); bake(light, shine, base); bind(3, V, light.tex); gl.generateMipmap(V); lightKey = lid; }
    return {base, changed};
  }
  /* one frame. cam {x, y, z, yaw, pitch, roll, fov}; neon: up to eight {x, y, z, size, color, tube, q, kind, row, gap, bound, reach, glow}; bolts: two {x, y, z, w} */
  function draw(P, cam, neon, bolts, w, h) {
    const {base} = shape(P), lamp = lighting[P.mood] || lighting.moon, sc = Math.max(.2, Math.min(1, P.scale)), sw = Math.max(2, Math.round(w * sc)), sh = Math.max(2, Math.round(h * sc));
    sizes(w, h, sw, sh);
    const n = Math.min(8, neon.length), up = (v, k) => v.map(x => x * k), eye = [cam.x, cam.y, cam.z], angles = [cam.yaw, cam.pitch], fov = cam.fov * rad;
    neon.slice(0, 8).forEach((l, i) => { nA.set([l.x, l.y, l.z, l.size], i * 4); nB.set([...l.color, l.tube], i * 4); nQ.set(l.q, i * 4); nC.set([l.kind, l.row, l.gap, l.bound], i * 4); nD.set([l.reach, l.glow, 0, 0], i * 4); });
    [0, 1].forEach(i => { const b = bolts[i]; bolt.set(b ? [b.x, b.y, b.z, b.w] : [0, 0, 0, 0], i * 4); });
    const lights = {count: n, nA, nB, nQ, nC, nD}, sub = [(seq * .754877666 + .5) % 1 - .5, (seq * .56984029 + .5) % 1 - .5], haze = P.haze * lamp.mist;
    gl.bindFramebuffer(F, small.fb); gl.viewport(0, 0, sw, sh); for (let u = 4; u < 9; u++) bind(u, T, null);
    const direct = up(lamp.direct, P.sun), a = P.air;
    trace({...base, ...lights, resolution: [sw, sh], angles, subpixel: sub, eye, zenith: up(lamp.zenith, a), horizon: up(lamp.horizon, a), below: up(lamp.below, a), direct, sky: up(lamp.sky, a), bounce: up(lamp.bounce, a), halo: lamp.halo,
      fov, roll: cam.roll, seconds: P.time, scattering: P.scatter, rays: P.rays, haze, sequence: seq * .61803398875 % 1, quality: P.quality, flow: [P.shear, P.lift, P.swirl], gleam: P.gleam, bolt, boltColor: P.boltColor, boltReach: P.boltReach});
    tri();
    const out = full[seq % 2], old = full[1 - seq % 2];
    gl.bindFramebuffer(F, out.fb); gl.viewport(0, 0, w, h); bind(4, T, small.tex[0]); bind(5, T, small.tex[1]); bind(8, T, old.tex[0]);
    const p = was || {eye, angles, fov, roll: cam.roll};
    settle({now: 4, deepNow: 5, old: 8, resolution: [w, h], small: [sw, sh], subpixel: sub, angles, oldAngles: p.angles, step3: eye.map((v, i) => v - p.eye[i]), fov, roll: cam.roll, oldFov: p.fov, oldRoll: p.roll, keep: fresh || !was ? 0 : P.keep});
    tri();
    gl.bindFramebuffer(F, null); bind(8, T, out.tex[0]); gl.generateMipmap(T); bind(6, T, small.tex[2]); bind(7, T, small.tex[3]);
    // the fine rays round the sun
    const s = base.sun, [yaw, pitch] = angles, plane = 2 * Math.tan(fov * .5), hz = s[0] * Math.sin(yaw) + s[2] * Math.cos(yaw), dz = hz * Math.cos(pitch) + s[1] * Math.sin(pitch), x = s[0] * Math.cos(yaw) - s[2] * Math.sin(yaw), y = s[1] * Math.cos(pitch) - hz * Math.sin(pitch), q = Math.max(.01, dz) * plane, cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    const emitter = [.5 + (x * cr + y * sr) * h / (q * w), .5 + (y * cr - x * sr) / q], edge = Math.min(emitter[0], emitter[1], 1 - emitter[0], 1 - emitter[1]), energy = dz > 0 ? Math.min(1, Math.max(0, edge * 8)) * P.rays * P.haze * lamp.halo : 0;
    gl.viewport(0, 0, w, h);
    finish({...lights, imageTex: 8, seenA: 6, seenB: 7, resolution: [w, h], small: [sw, sh], emitter, shaft: direct.map(c => Math.sqrt(c) * energy * 1.54), eye, angles, fov, roll: cam.roll, exposure: P.exposure, glow: P.bloom, sharpen: .3, haze, white: P.white});
    tri(); gl.bindVertexArray(null);
    was = {eye, angles, fov, roll: cam.roll}; fresh = false; seq++;
  }
  return {draw, shape, depthAt, cut() { fresh = true; }, shifted(dz) { if (was) was.eye = [was.eye[0], was.eye[1], was.eye[2] - dz]; }};
};
