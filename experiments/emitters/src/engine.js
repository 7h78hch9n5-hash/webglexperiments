/* Emitters · engine.js: createEngine: the GPU device, buffers, pipelines and the frame.
   One of nine plain scripts loaded in order by index.html (base, shaders, engine, sim, light, field, lines, network, app); they share one
   global scope, exactly as when they were one script. `npm run save` puts them back into one file for a saved version. */
'use strict';
/* ==================================================================== the engine =========== */
async function createEngine(canvas) {
  if (!navigator.gpu) throw new Error("This page needs WebGPU, which this browser doesn't offer. Use a recent Safari, Chrome or Edge.");
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error("WebGPU is here, but no graphics adapter was offered to this page.");
  const DBG = window.__CONF_DEBUG || {};                       // test knobs: { noTiming, warm, noShadow }
  const canTime = !DBG.noTiming && adapter.features.has('timestamp-query');
  const device = await adapter.requestDevice({
    requiredFeatures: canTime ? ['timestamp-query'] : [],
    requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize },
  });
  // DBG.offscreen renders the final pass to a texture that can be read back (for headless tests)
  const ctx = DBG.offscreen ? null : canvas.getContext('webgpu');
  const canvasFormat = DBG.offscreen ? 'rgba8unorm' : navigator.gpu.getPreferredCanvasFormat();
  if (ctx) ctx.configure({ device, format: canvasFormat, alphaMode: 'opaque' });
  const HDR = 'rgba16float';
  const E = { device, canvasFormat, errors: [], lost: false, DBG, pending: 0, frames: 0 };
  device.lost.then((i) => { E.lost = true; fail('The graphics device was lost (' + (i.message || i.reason) + '). Reload the page.'); });
  device.addEventListener('uncapturederror', (e) => { diag('GPU: ' + e.error.message); if (E.errors.length < 5) { E.errors.push(e.error.message); console.error(e.error.message); } });
  try { const ai = adapter.info || {}; DIAG.info = [ai.vendor, ai.architecture, ai.device, ai.description].filter(Boolean).join(' / ') + ' · ' + navigator.userAgent.replace(/^.*\) /, '').slice(0, 80); } catch (e) {}

  /* ---- fixed layouts: every kernel variant binds the same things, so variants can be swapped freely ---- */
  const C = GPUShaderStage.COMPUTE, VX = GPUShaderStage.VERTEX, FR = GPUShaderStage.FRAGMENT;
  const simBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: C, buffer: { type: 'uniform' } },
    { binding: 1, visibility: C, buffer: { type: 'storage' } },
    { binding: 2, visibility: C, buffer: { type: 'storage' } },
    { binding: 3, visibility: C, buffer: { type: 'storage' } },
    { binding: 4, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 5, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 6, visibility: C, sampler: { type: 'filtering' } },
    { binding: 7, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 11, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 8, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 9, visibility: C, buffer: { type: 'storage' } },
    { binding: 10, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } }] });
  const gridBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: C, buffer: { type: 'uniform' } },
    { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    { binding: 3, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    { binding: 4, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 5, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } },
    { binding: 6, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }] });
  const shadeBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: C, buffer: { type: 'uniform' } },
    { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 3, visibility: C, buffer: { type: 'storage' } },
    { binding: 4, visibility: C, texture: { sampleType: 'float' } },
    { binding: 5, visibility: C, sampler: { type: 'filtering' } },
    { binding: 6, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 7, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 8, visibility: C, buffer: { type: 'storage' } },
    { binding: 9, visibility: C, buffer: { type: 'storage' } },
    { binding: 10, visibility: C, buffer: { type: 'storage' } },
    { binding: 11, visibility: C, texture: { sampleType: 'float' } }, { binding: 12, visibility: C, texture: { sampleType: 'depth' } }, { binding: 13, visibility: C, sampler: { type: 'comparison' } }, { binding: 14, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } }] });
  const smpBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VX | FR, buffer: { type: 'uniform' } }] });   // [true depth] which sample of the frame is being drawn
  const skinBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VX | GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } }] });   // [speed 2026-12-19] the front skin's depth, read by each particle
  const drawBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VX | FR, buffer: { type: 'uniform' } },
    { binding: 1, visibility: VX, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: VX, buffer: { type: 'read-only-storage' } }] });
  const solBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VX | FR, buffer: { type: 'uniform' } }, { binding: 1, visibility: VX, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: FR, texture: { sampleType: 'float' } }, { binding: 3, visibility: FR, sampler: { type: 'filtering' } }, { binding: 4, visibility: FR, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 5, visibility: FR, texture: { sampleType: 'float' } }, { binding: 6, visibility: FR, texture: { sampleType: 'depth' } }, { binding: 7, visibility: FR, sampler: { type: 'comparison' } }] });
  const solDepthBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VX, buffer: { type: 'uniform' } }, { binding: 1, visibility: VX, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: VX, buffer: { type: 'uniform' } }] });
  const cmpSmp = device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const solLtBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } }, { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }] });
  const solShBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VX | FR, buffer: { type: 'uniform' } }, { binding: 1, visibility: VX, buffer: { type: 'read-only-storage' } }] });
  const SOL_MAX = 16384, SOL_REC = 80;                 // solids per emitter, and the bytes each takes
  const dummyDZ = device.createBuffer({ label: 'no depths', size: 16, usage: GPUBufferUsage.STORAGE });
  const shadowBGL = device.createBindGroupLayout({ entries: [
    { binding: 3, visibility: VX | FR, buffer: { type: 'uniform' } },
    { binding: 0, visibility: VX | FR, buffer: { type: 'uniform' } },
    { binding: 1, visibility: VX, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: VX, buffer: { type: 'read-only-storage' } }] });
  const postBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: FR, buffer: { type: 'uniform' } },
    { binding: 1, visibility: FR, sampler: { type: 'filtering' } },
    { binding: 2, visibility: FR, texture: { sampleType: 'float' } },
    { binding: 3, visibility: FR, texture: { sampleType: 'float' } }] });
  const filmBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: FR, buffer: { type: 'uniform' } }, { binding: 1, visibility: FR, sampler: { type: 'filtering' } },
    { binding: 2, visibility: FR, texture: { sampleType: 'float' } }, { binding: 3, visibility: FR, texture: { sampleType: 'float' } }, { binding: 4, visibility: FR, texture: { sampleType: 'float' } }] });
  const layoutOf = (bgl) => device.createPipelineLayout({ bindGroupLayouts: [bgl] });
  const simPL = layoutOf(simBGL), shadePL = layoutOf(shadeBGL), drawPL = device.createPipelineLayout({ bindGroupLayouts: [drawBGL, smpBGL] }), drawPL2 = device.createPipelineLayout({ bindGroupLayouts: [drawBGL, smpBGL, skinBGL] }), shadowPL = layoutOf(shadowBGL), postPL = layoutOf(postBGL);

  const laneBuf = device.createBuffer({ label: 'traced lines', size: TABLE_END * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const mkUni = () => device.createBuffer({ size: UNI.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });

  async function module(code, label) {
    const m = device.createShaderModule({ code, label });
    const info = await m.getCompilationInfo();
    const errs = info.messages.filter((x) => x.type === 'error');
    if (errs.length) {
      const msg = label + ': ' + errs.slice(0, 3).map((x) => `${x.lineNum}:${x.linePos} ${x.message}`).join(' | ');
      console.error(msg + '\n' + code.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
      throw new Error(msg);
    }
    return m;
  }

  /* ---- kernels: compiled per feature key, in the background, and swapped in when ready ---- */
  const kernels = new Map();
  function kernel(kind, key, build) {
    const id = kind + '|' + key;
    let k = kernels.get(id);
    if (!k) {
      k = { pipeline: null, failed: null };
      kernels.set(id, k); E.pending++;
      (async () => {
        try {
          const m = await module(build(), id);
          k.pipeline = await device.createComputePipelineAsync({ label: id, layout: kind === 'shade' ? shadePL : simPL, compute: { module: m, entryPoint: kind === 'solid' ? 'solidMain' : 'main' } });
        } catch (e) { k.failed = e; diag('shader ' + id.slice(0, 40) + ': ' + e.message); fail('A shader failed to build: ' + e.message); }
        E.pending--;
      })();
    }
    return k;
  }

  /* ---- render pipelines ---- */
  const blendOver = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
  const blendAdd = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const drawMod = await module(WGSL_DRAW, 'draw');
  const DEPTH = 'depth24plus';
  const mkDraw = (blend, cmp) => device.createRenderPipeline({ layout: drawPL, vertex: { module: drawMod, entryPoint: 'vs' },
    fragment: { module: drawMod, entryPoint: 'fs', targets: [{ format: HDR, blend }] }, primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: cmp || 'less-equal' } });
  /* the solids: one pipeline, a mesh per kind */
  const solMod = await module(WGSL_SOLID, 'solids');
  const solidPipe = device.createRenderPipeline({ layout: layoutOf(solBGL),
    vertex: { module: solMod, entryPoint: 'vs', buffers: [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }] }] },
    fragment: { module: solMod, entryPoint: 'fs', targets: [{ format: HDR }] }, primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' } });
  const solDMod = await module(WGSL_SOLID_DEPTH, 'solid depth');
  const solidDepthPipe = device.createRenderPipeline({ layout: layoutOf(solDepthBGL),
    vertex: { module: solDMod, entryPoint: 'vs', buffers: [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }] }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2.5 } });
  const solShMod = await module(WGSL_SOLID_SHADOW, 'solid shadows');
  const solidShadowPipe = device.createRenderPipeline({ layout: layoutOf(solShBGL), vertex: { module: solShMod, entryPoint: 'vs' },
    fragment: { module: solShMod, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] }, primitive: { topology: 'triangle-strip' } });
  const solLightPipe = await device.createComputePipelineAsync({ layout: layoutOf(solLtBGL), compute: { module: await module(WGSL_SOLID_LIGHT, 'solid glow'), entryPoint: 'main' } });
  const solMesh = solidMeshes().map((a) => { const b = device.createBuffer({ label: 'solid mesh', size: a.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, a); return { buf: b, n: a.length / 8 }; });
  const drawPipe = { over: mkDraw(blendOver), add: mkDraw(blendAdd), behind: mkDraw(blendOver, 'greater') };
  /* [true depth 2026-12-17] solid dots that write depth; the frame is the average of several samples (see vsT) */
  const truePipe = device.createRenderPipeline({ layout: drawPL, vertex: { module: drawMod, entryPoint: 'vsT' },
    fragment: { module: drawMod, entryPoint: 'fsT', targets: [{ format: HDR }] }, primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' } });
  const skinPipe = device.createRenderPipeline({ layout: drawPL, vertex: { module: drawMod, entryPoint: 'vsP' },
    fragment: { module: drawMod, entryPoint: 'fsP', targets: [{ format: HDR, writeMask: 0 }] }, primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' } });
  const SKIN_DIV = 2, SKINF = 'depth32float';
  const skinOnly = device.createRenderPipeline({ layout: drawPL, vertex: { module: drawMod, entryPoint: 'vsP0' }, fragment: { module: drawMod, entryPoint: 'fsP0', targets: [] },
    primitive: { topology: 'triangle-strip' }, depthStencil: { format: SKINF, depthWriteEnabled: true, depthCompare: 'less' } });
  const mkHalf = (entry) => device.createRenderPipeline({ layout: drawPL2, vertex: { module: drawMod, entryPoint: entry },
    fragment: { module: drawMod, entryPoint: entry === 'vsB' ? 'fsB' : 'fsF', targets: [{ format: HDR, blend: blendOver }] }, primitive: { topology: 'triangle-strip' },
    depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'less-equal' } });
  const backPipe = mkHalf('vsB'), frontPipe = mkHalf('vsF');
  const SMP_MAX = 64, smpBufs = [], smpBGs = [];
  for (let k = 0; k < SMP_MAX; k++) { const b = device.createBuffer({ label: 'sample', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); smpBufs.push(b);
    smpBGs.push(device.createBindGroup({ layout: smpBGL, entries: [{ binding: 0, resource: { buffer: b } }] })); }
  let smpSeed = 0;
  const gridPipe = await device.createComputePipelineAsync({ layout: layoutOf(gridBGL), compute: { module: await module(WGSL_GRID, 'grid'), entryPoint: 'main' } });
  const shadowMod = await module(WGSL_SHADOW, 'shadow');
  const shadowPipe = device.createRenderPipeline({ layout: shadowPL, vertex: { module: shadowMod, entryPoint: 'vs' },
    fragment: { module: shadowMod, entryPoint: 'fs', targets: [{ format: HDR, blend: blendAdd }, { format: HDR, blend: blendAdd }] }, primitive: { topology: 'triangle-strip' } });
  const mkPost = async (code, label, format) => { const m = await module(code, label);
    return device.createRenderPipeline({ layout: postPL, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } }); };
  const post = {
    feedback: await mkPost(WGSL_FEEDBACK, 'feedback', HDR), shafts: await mkPost(WGSL_SHAFTS, 'shafts', HDR), bright: await mkPost(WGSL_BRIGHT, 'bright', HDR),
    down: await mkPost(WGSL_DOWN, 'down', HDR), up: await mkPost(WGSL_UP, 'up', HDR),
    airUp: await (async () => { const m = await module(WGSL_AIRUP, 'air up'); return device.createRenderPipeline({ layout: postPL, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: blendAdd }] }, primitive: { topology: 'triangle-list' } }); })(), final: await mkPost(WGSL_FINAL, 'final', canvasFormat),
  };
  const filmPL = layoutOf(filmBGL);
  const mkFilm = async (code, label, format, blend) => { const m = await module(code, label);
    return device.createRenderPipeline({ layout: filmPL, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format, blend }] }, primitive: { topology: 'triangle-list' } }); };
  const film = { down: await mkFilm(WGSL_FILM_DOWN, 'film down', HDR), up: await mkFilm(WGSL_FILM_DOWN, 'film up', HDR, blendAdd),
    streak: await mkFilm(WGSL_FILM_STREAK, 'film streak', HDR), final: await mkFilm(WGSL_FILM_FINAL, 'film final', canvasFormat) };
  const filmU = {};
  function filmPass(enc, pipe, name, target, a, b, c, vals, load) {
    const u = filmU[name] || (filmU[name] = { buf: device.createBuffer({ size: 448, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), data: new Float32Array(112) });
    u.data.fill(0); u.data.set(vals); device.queue.writeBuffer(u.buf, 0, u.data);
    const bg = device.createBindGroup({ layout: filmBGL, entries: [{ binding: 0, resource: { buffer: u.buf } }, { binding: 1, resource: linear }, { binding: 2, resource: a }, { binding: 3, resource: b }, { binding: 4, resource: c }] });
    const p = enc.beginRenderPass({ colorAttachments: [{ view: target, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    p.setPipeline(pipe); p.setBindGroup(0, bg); p.draw(3); p.end();
  }
  const postU = {};                                   // one small uniform buffer per pass instance
  const postBuf = (name) => postU[name] || (postU[name] = { buf: device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), data: new Float32Array(32) });

  /* ---- targets ---- */
  const SH = 256, BLOOM_LEVELS = 5;
  const tex = (w, h, label) => { const t = device.createTexture({ label, size: [Math.max(1, w), Math.max(1, h)], format: HDR,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); return { tex: t, view: t.createView(), w: Math.max(1, w), h: Math.max(1, h) }; };
  const shadowRT = tex(SH, SH, 'shadow');
  /* the light grid: every particle counted into it each frame (how crowded each place is), and the colours shaded last
     frame gathered into it, so light can be blocked by the cloud and bounce off it */
  const LACC = device.createBuffer({ label: 'light grid gather', size: LG * LG * LG * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const LGt = device.createTexture({ label: 'light grid', size: [LG, LG, LG], dimension: '3d', format: HDR, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
  const LGv = LGt.createView();
  const lgBGL = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: C, buffer: { type: 'storage' } }, { binding: 3, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }] });
  const lgMod = await module(WGSL_LGRID, 'light grid'), lgPL = layoutOf(lgBGL);
  /* the simulated air [2026-12-19]: its velocity (vA is always the current one), its swirl, what piles up, the pressure */
  const FACC = device.createBuffer({ label: 'air: particles counted in', size: FN * FN * FN * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const FL = {}; ['vA', 'vB', 'curl', 'div', 'pA', 'pB'].forEach((k) => { FL[k] = device.createTexture({ label: 'air ' + k, size: [FN, FN, FN], dimension: '3d', format: HDR, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }).createView(); });
  const flSplatBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 3, visibility: C, buffer: { type: 'storage' } }, { binding: 4, visibility: C, buffer: { type: 'storage' } }] });
  const flBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } }, { binding: 2, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } },
    { binding: 3, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }, { binding: 4, visibility: C, sampler: { type: 'filtering' } }, { binding: 5, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 6, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } }] });
  const noSmoke = device.createTexture({ label: 'no smoke', size: [1, 1, 1], dimension: '3d', format: HDR, usage: GPUTextureUsage.TEXTURE_BINDING }).createView();   // (stays empty: what the air sees where there is no smoke)
  const flMod = await module(WGSL_FLUID, 'air'), flPL = layoutOf(flBGL), flPipe = {};
  for (const k of ['curl', 'vel', 'div', 'jacobi', 'grad']) flPipe[k] = await device.createComputePipelineAsync({ layout: flPL, compute: { module: flMod, entryPoint: k } });
  const flSplat = await device.createComputePipelineAsync({ layout: layoutOf(flSplatBGL), compute: { module: await module(WGSL_FLUID_SPLAT, 'air: particles'), entryPoint: 'splat' } });
  /* the smoke [2026-12-19]: two copies it is carried between, the key light through it, and the count of particles that give it off */
  const SMACC = device.createBuffer({ label: 'smoke: particles counted in', size: FN * FN * FN * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  /* a, b: the smoke, carried from one into the other in turn; c: the plainly carried smoke between the two steps; l, k: the light in it
     (WGSL_SMOKE_LIGHT). a, b and c exist only while there is smoke, as fine as asked (no: their number, so bind groups know they are new) */
  const SMK = { flip: 0, n: 0, no: 0, tex: [] }, tex3 = (label, n) => device.createTexture({ label, size: [n, n, n], dimension: '3d', format: HDR, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
  SMK.l = tex3('smoke light', SLN).createView(); SMK.k = tex3('smoke shade', SLN).createView();
  E.smokeFresh = false;                               // set: the next frame starts with clear air
  /* the fine wisps [2026-12-29]: their pattern, and how far the air has carried it, twice over, each pair written in turn (WGSL_SMOKE_DRIFT) */
  const WTX = device.createTexture({ label: 'smoke wisps', size: [WISPN, WISPN, WISPN], dimension: '3d', format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }), WTV = WTX.createView(); let wispsMade = false;
  const wispSmp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  function smokeGrid(n) {
    if (SMK.n === n && !E.smokeFresh) return;
    SMK.tex.forEach((t) => t.destroy()); SMK.tex = ['a', 'b', 'c'].map((k) => { const t = tex3('smoke ' + k, n); SMK[k] = t.createView(); return t; });
    ['da', 'db', 'ea', 'eb'].forEach((k) => { const t = tex3('smoke ' + k, FN); SMK[k] = t.createView(); SMK.tex.push(t); });
    if (!wispsMade) { wispsMade = true; device.queue.writeTexture({ texture: WTX }, wispNoise(), { bytesPerRow: WISPN * 4, rowsPerImage: WISPN }, [WISPN, WISPN, WISPN]); }   // (a new texture is empty)
    SMK.n = n; SMK.no++; SMK.flip = 0; E.smokeFresh = false;
  }
  const T3 = { sampleType: 'float', viewDimension: '3d' }, O3 = { access: 'write-only', format: 'rgba16float', viewDimension: '3d' };
  const smBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, texture: T3 }, { binding: 2, visibility: C, texture: T3 },
    { binding: 3, visibility: C, storageTexture: O3 }, { binding: 4, visibility: C, sampler: { type: 'filtering' } }, { binding: 5, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 6, visibility: C, texture: T3 }] });
  const smLtBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, texture: T3 }, { binding: 2, visibility: C, texture: T3 },
    { binding: 3, visibility: C, storageTexture: O3 }, { binding: 4, visibility: C, sampler: { type: 'filtering' } }, { binding: 5, visibility: C, storageTexture: O3 }] });
  const smDrBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, texture: T3 }, { binding: 2, visibility: C, texture: T3 },
    { binding: 3, visibility: C, storageTexture: O3 }, { binding: 4, visibility: C, sampler: { type: 'filtering' } }, { binding: 5, visibility: C, storageTexture: O3 }, { binding: 6, visibility: C, texture: T3 }] });
  const smDrift = await device.createComputePipelineAsync({ layout: layoutOf(smDrBGL), compute: { module: await module(WGSL_SMOKE_DRIFT, 'smoke wisps'), entryPoint: 'drift' } });
  const smMod = await module(WGSL_SMOKE, 'smoke'), smPL = layoutOf(smBGL), smLtMod = await module(WGSL_SMOKE_LIGHT, 'smoke light');
  const smAdv = await device.createComputePipelineAsync({ layout: smPL, compute: { module: smMod, entryPoint: 'adv' } }), smAdv2 = await device.createComputePipelineAsync({ layout: smPL, compute: { module: smMod, entryPoint: 'adv2' } });
  const smLight = await device.createComputePipelineAsync({ layout: layoutOf(smLtBGL), compute: { module: smLtMod, entryPoint: 'light' } });
  const smGroups = (uniBuf) => { const mk = (a, c, out) => device.createBindGroup({ layout: smBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: SMK[a] }, { binding: 2, resource: FL.vA }, { binding: 3, resource: SMK[out] }, { binding: 4, resource: linear }, { binding: 5, resource: { buffer: SMACC } }, { binding: 6, resource: SMK[c] }] });
    const lt = (a) => device.createBindGroup({ layout: smLtBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: SMK[a] }, { binding: 2, resource: LGv }, { binding: 3, resource: SMK.l }, { binding: 4, resource: linear }, { binding: 5, resource: SMK.k }] });
    const dv = (a) => device.createBindGroup({ layout: flBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: FL.vB }, { binding: 2, resource: SMK[a] }, { binding: 3, resource: FL.div }, { binding: 4, resource: linear }, { binding: 5, resource: { buffer: FACC } }, { binding: 6, resource: noSmoke }] });
    const ve = (a) => device.createBindGroup({ layout: flBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: FL.vA }, { binding: 2, resource: FL.curl }, { binding: 3, resource: FL.vB }, { binding: 4, resource: linear }, { binding: 5, resource: { buffer: FACC } }, { binding: 6, resource: SMK[a] }] });
    const dr = (a, b, c, d) => device.createBindGroup({ layout: smDrBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: SMK[a] }, { binding: 2, resource: SMK[b] }, { binding: 3, resource: SMK[c] }, { binding: 4, resource: linear }, { binding: 5, resource: SMK[d] }, { binding: 6, resource: FL.vA }] });
    return { no: SMK.no, drift: [dr('da', 'ea', 'db', 'eb'), dr('db', 'eb', 'da', 'ea')], adv: [mk('a', 'b', 'c'), mk('b', 'a', 'c')], adv2: [mk('c', 'a', 'b'), mk('c', 'b', 'a')], light: [lt('b'), lt('a')], div: [dv('a'), dv('b')], vel: [ve('a'), ve('b')] }; };   // (flip 0: a is carried into b, then b is lit)
  const smDrawBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, buffer: { type: 'uniform' } }, { binding: 1, visibility: FR, texture: T3 }, { binding: 2, visibility: FR, texture: T3 },
    { binding: 3, visibility: FR, texture: { sampleType: 'depth' } }, { binding: 4, visibility: FR, sampler: { type: 'filtering' } }, { binding: 5, visibility: FR, texture: T3 }, { binding: 6, visibility: FR, texture: T3 }, { binding: 7, visibility: FR, texture: T3 }, { binding: 8, visibility: FR, sampler: { type: 'filtering' } }] });
  const smDrawMod = await module(WGSL_SMOKE_DRAW, 'smoke drawn'), smUpMod = await module(WGSL_SMOKE_UP, 'smoke up');
  const smDraw = device.createRenderPipeline({ layout: layoutOf(smDrawBGL), vertex: { module: smDrawMod, entryPoint: 'vs' }, fragment: { module: smDrawMod, entryPoint: 'fs', targets: [{ format: HDR }] }, primitive: { topology: 'triangle-list' } });
  const smUp = device.createRenderPipeline({ layout: postPL, vertex: { module: smUpMod, entryPoint: 'vs' }, fragment: { module: smUpMod, entryPoint: 'fs', targets: [{ format: HDR, blend: blendOver }] }, primitive: { topology: 'triangle-list' } });
  /* one bind group a pass (which textures it reads and writes), on a layer's own uniforms */
  const flGroups = (uniBuf) => { const mk = (a, b, out) => device.createBindGroup({ layout: flBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: FL[a] }, { binding: 2, resource: FL[b] }, { binding: 3, resource: FL[out] }, { binding: 4, resource: linear }, { binding: 5, resource: { buffer: FACC } }, { binding: 6, resource: noSmoke }] });
    return { curl: mk('vA', 'div', 'curl'), vel: mk('vA', 'curl', 'vB'), div: mk('vB', 'curl', 'div'), jacA: mk('pA', 'div', 'pB'), jacB: mk('pB', 'div', 'pA'), grad: mk('pA', 'vB', 'vA') }; };
  const airBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, buffer: { type: 'uniform' } }, { binding: 1, visibility: FR, texture: { sampleType: 'float', viewDimension: '3d' } }, { binding: 2, visibility: FR, sampler: { type: 'filtering' } }, { binding: 3, visibility: FR, buffer: { type: 'read-only-storage' } }] });
  const hazeBuf = device.createBuffer({ label: 'flashing links in the haze', size: 16 + 96 * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const airMod = await module(WGSL_AIR, 'lit air');
  const airPipe = device.createRenderPipeline({ layout: layoutOf(airBGL), vertex: { module: airMod, entryPoint: 'vs' }, fragment: { module: airMod, entryPoint: 'fs', targets: [{ format: HDR, blend: blendAdd }] }, primitive: { topology: 'triangle-list' } });
  /* eye adaptation: the lit part of the frame averaged into one pixel, read back now and then, eased into the exposure */
  const adaptRT = device.createTexture({ size: [1, 1], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const adaptBuf = device.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const accPipe = await (async () => { const m = await module(WGSL_POST_HEAD + '@fragment fn fs(in: VO) -> @location(0) vec4f { return vec4f(S0(in.uv), 1.0); }', 'samples');   // adds one sample to the frame's average
    return device.createRenderPipeline({ layout: postPL, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'constant', dstFactor: 'one' }, alpha: { srcFactor: 'constant', dstFactor: 'one' } } }] }, primitive: { topology: 'triangle-list' } }); })();
  const adaptPipe = await mkPost(WGSL_ADAPT, 'adapt', HDR); const adapt = { busy: false, lum: -1, at: 0 };
  const lgSplat = await device.createComputePipelineAsync({ layout: lgPL, compute: { module: lgMod, entryPoint: 'splat' } });
  const lgResolve = await device.createComputePipelineAsync({ layout: lgPL, compute: { module: lgMod, entryPoint: 'resolve' } });
  const blackRT = tex(1, 1, 'black');
  /* [shadow fit 2026-12-19] how far from its emitter's middle the mass really reaches: every sixth frame a quarter of each emitter's
     particles are counted into 64 distance bins (0.05 to 12.8, each 9% further than the last), read back, and the page fits that
     emitter's shadow map to it (update: S.shFit). While a reading is on its way E.reading > 0: a stepped render waits for it, so
     the stills of the safety net stay exact. */
  const reachBGL = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }, { binding: 2, visibility: C, buffer: { type: 'uniform' } }] });
  const reachPipe = await device.createComputePipelineAsync({ layout: layoutOf(reachBGL), compute: { module: await module(`
struct GRec { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(0) @binding(0) var<storage, read> G: array<GRec>;
@group(0) @binding(1) var<storage, read_write> H: array<atomic<u32>, 64>;
@group(0) @binding(2) var<uniform> Q: vec4f;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x * 4u; if (i >= u32(Q.x)) { return; }
  if (Q.y > 0.5 && G[i].d.z < 0.5) { return; }                      // flying spray (Mode Emit) is not the body: it does not widen the shadow map
  if (f32(i) >= Q.z && f32(i) < Q.w) { return; }                     // nor are the sparks thrown from it
  let d = length(G[i].a.xyz);
  if (!(d > 0.0)) { return; }
  atomicAdd(&H[u32(clamp(floor(8.0 * log2(d / 0.05)) , 0.0, 63.0))], 1u);
}`, 'reach'), entryPoint: 'main' } });
  E.reading = 0;
  let T = null;                                       // size-dependent targets
  function resize(w, h) {
    if (T && T.w === w && T.h === h) return;
    if (T) { [T.acc, T.scene, T.aux, T.shaft, T.air, T.smk, T.fb[0], T.fb[1], ...T.down, ...T.up, ...T.fl].forEach((t) => t.tex.destroy()); T.depth.destroy(); T.skin.destroy(); }
    canvas.width = w; canvas.height = h;
    T = { w, h, acc: tex(w, h, 'samples'), scene: tex(w, h, 'scene'), aux: tex(w, h, 'aux'), shaft: tex(w >> 1, h >> 1, 'shaft'), air: tex(Math.max(2, w >> 1), Math.max(2, h >> 1), 'air'), smk: tex(2, 2, 'smoke'), fb: [tex(w, h, 'fbA'), tex(w, h, 'fbB')], down: [], up: [], fbIdx: 0, fbLive: false };
    T.depth = device.createTexture({ label: 'depth', size: [w, h], format: DEPTH, usage: GPUTextureUsage.RENDER_ATTACHMENT }); T.depthV = T.depth.createView();
    T.skin = device.createTexture({ label: 'skin', size: [Math.max(2, Math.ceil(w / SKIN_DIV)), Math.max(2, Math.ceil(h / SKIN_DIV))], format: SKINF, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    T.skinV = T.skin.createView(); T.skinBG = device.createBindGroup({ layout: skinBGL, entries: [{ binding: 0, resource: T.skinV }] });
    const lv = (k, n) => tex(Math.max(2, w >> k), Math.max(2, h >> k), n);
    T.fl = [lv(1, 'l1'), lv(2, 'l2'), lv(3, 'l3'), lv(4, 'l4'), lv(2, 'sa'), lv(2, 'sb')];      // the film glow chain and the streak pair
    let bw = w, bh = h;
    if (DBG.offscreen) T.final = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    for (let i = 0; i < BLOOM_LEVELS; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); T.down.push(tex(bw, bh, 'down' + i)); if (i < BLOOM_LEVELS - 1) T.up.push(tex(bw, bh, 'up' + i)); }
  }

  /* ---- particle layers: a population with its own uniforms, state, geometry and draw buffers.
          Several layers can share a frame (an inner and an outer population, say): each is simulated and
          shaded with its own kernels and uniforms, and all are drawn into the same scene. ---- */
  /* each emitter's shadow maps: the opacity map's two halves (8 depth layers) and the solids' depth map, at the size asked */
  function ensureShadow(L, size) {
    if (L.shS === size) return;
    [L.shA, L.shB, L.shD].forEach((t) => t && t.destroy());
    const mkT = (format, label) => device.createTexture({ label, size: [size, size], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    L.shA = mkT(HDR, 'shadow 1-4'); L.shB = mkT(HDR, 'shadow 5-8'); L.shD = mkT('depth32float', 'solid shadow');
    L.shAv = L.shA.createView(); L.shBv = L.shB.createView(); L.shDv = L.shD.createView(); L.shS = size;
    if (L.rebuildSh) { L.rebuildSh(); L.rebuildSol(); }
  }
  const shBG = (c, t) => { let g = c.shTo.get(t); if (!g) { g = device.createBindGroup({ layout: shadowBGL, entries: [{ binding: 0, resource: { buffer: c.U } }, { binding: 1, resource: { buffer: c.G } }, { binding: 2, resource: { buffer: c.P } }, { binding: 3, resource: { buffer: t.U } }] }); c.shTo.set(t, g); } return g; };
  const sdBG = (c, t) => { let g = c.sdTo.get(t); if (!g) { g = device.createBindGroup({ layout: solDepthBGL, entries: [{ binding: 0, resource: { buffer: c.U } }, { binding: 1, resource: { buffer: c.SOL } }, { binding: 2, resource: { buffer: t.U } }] }); c.sdTo.set(t, g); } return g; };
  function createLayer(n) {
    const mk = (bytes, label) => device.createBuffer({ label, size: n * bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const uniBuf = mkUni();
    const L = { n, U: uniBuf, P: mk(32, 'P'), G: mk(64, 'G'), D: mk(48, 'D'), SPK: mk(4, 'sparkle'), DZ: mk(4, 'depths'), solN: 0, solK: null, solR: [] };
    L.reach = 0; L.reachBusy = false;
    L.reachH = device.createBuffer({ label: 'reach bins', size: 256, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    L.reachR = device.createBuffer({ label: 'reach read', size: 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    L.reachQ = device.createBuffer({ label: 'reach count', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(L.reachQ, 0, new Float32Array([n, 0, 0, 0]));
    L.SOL = device.createBuffer({ label: 'solids', size: SOL_MAX * SOL_REC, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const cells = GRID_N * GRID_N * GRID_N;
    L.acc = device.createBuffer({ label: 'grid counters', size: cells * 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    L.mask = device.createBuffer({ label: 'grid mask', size: cells * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const g3 = (label) => device.createTexture({ label, size: [GRID_N, GRID_N, GRID_N], dimension: '3d', format: HDR, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    L.gridA = g3('gridA'); L.gridB = g3('gridB'); L.gridC = g3('gridC'); L.gridD = g3('gridD');
    const vA = L.gridA.createView(), vB = L.gridB.createView(), vC = L.gridC.createView(), vD = L.gridD.createView();
    L.simBG = device.createBindGroup({ layout: simBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.P } }, { binding: 2, resource: { buffer: L.G } },
      { binding: 3, resource: { buffer: L.acc } }, { binding: 4, resource: vA }, { binding: 5, resource: vB }, { binding: 6, resource: linear }, { binding: 7, resource: { buffer: laneBuf } }, { binding: 8, resource: vC }, { binding: 9, resource: { buffer: L.SOL } }, { binding: 10, resource: vD }, { binding: 11, resource: FL.vA }] });
    L.fl = flGroups(uniBuf); L.flSplatBG = device.createBindGroup({ layout: flSplatBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.G } }, { binding: 2, resource: { buffer: L.P } }, { binding: 3, resource: { buffer: FACC } }, { binding: 4, resource: { buffer: SMACC } }] });
    L.gridBG = device.createBindGroup({ layout: gridBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.acc } }, { binding: 2, resource: vA }, { binding: 3, resource: vB }, { binding: 4, resource: { buffer: L.mask } }, { binding: 5, resource: vC }, { binding: 6, resource: vD }] });
    L.rebuildSh = () => { L.shadeBG = device.createBindGroup({ layout: shadeBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.P } }, { binding: 2, resource: { buffer: L.G } },
      { binding: 11, resource: L.shBv }, { binding: 12, resource: L.shDv }, { binding: 13, resource: cmpSmp },
      { binding: 3, resource: { buffer: L.D } }, { binding: 4, resource: L.shAv }, { binding: 5, resource: linear }, { binding: 6, resource: { buffer: laneBuf } }, { binding: 7, resource: LGv }, { binding: 8, resource: { buffer: LACC } }, { binding: 9, resource: { buffer: L.SPK } }, { binding: 10, resource: { buffer: L.DZ } }, { binding: 14, resource: SMK.k }] }); };
    L.airBG = device.createBindGroup({ layout: airBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: LGv }, { binding: 2, resource: linear }, { binding: 3, resource: { buffer: hazeBuf } }] });
    L.lgBG = device.createBindGroup({ layout: lgBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.G } }, { binding: 2, resource: { buffer: LACC } }, { binding: 3, resource: LGv }] });
    L.drawBG = device.createBindGroup({ layout: drawBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.D } }, { binding: 2, resource: { buffer: dummyDZ } }] });
    L.shadowBG = device.createBindGroup({ layout: shadowBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.G } }, { binding: 2, resource: { buffer: L.P } }, { binding: 3, resource: { buffer: uniBuf } }] });
    L.drawBG = device.createBindGroup({ layout: drawBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.D } }, { binding: 2, resource: { buffer: L.DZ } }] });
    L.rebuildSol = () => { L.solBG = device.createBindGroup({ layout: solBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.SOL } }, { binding: 2, resource: L.shAv }, { binding: 3, resource: linear }, { binding: 4, resource: LGv },
      { binding: 5, resource: L.shBv }, { binding: 6, resource: L.shDv }, { binding: 7, resource: cmpSmp }] }); };
    L.shTo = new Map(); L.sdTo = new Map();          // bind groups for casting into another emitter's map
    ensureShadow(L, 512);
    L.solLtBG = device.createBindGroup({ layout: solLtBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.SOL } }, { binding: 2, resource: { buffer: LACC } }] });
    L.solShBG = device.createBindGroup({ layout: solShBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.SOL } }] });
    L.destroy = () => { L.dead = true; L.reachH.destroy(); L.reachQ.destroy(); if (!L.reachBusy) L.reachR.destroy(); [L.shA, L.shB, L.shD].forEach((t) => t && t.destroy()); L.SOL.destroy(); L.DZ.destroy(); L.SPK.destroy(); L.U.destroy(); L.P.destroy(); L.G.destroy(); L.D.destroy(); L.acc.destroy(); L.mask.destroy(); L.gridA.destroy(); L.gridB.destroy(); L.gridC.destroy(); L.gridD.destroy(); };
    return L;
  }
  /* the network's links. Each link is cut into pieces; a piece is one draw record, placed by the link kernel,
     which reads the node particles' places straight from a particle layer's geometry buffer. */
  let nodeSet = null;
  function getNodeSet(maxNodes) {
    if (nodeSet) return nodeSet;
    const mk2 = (bytes, label) => device.createBuffer({ label, size: maxNodes * bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const NS = { n: maxNodes, G: mk2(64, 'nodes G'), P: mk2(32, 'nodes P'), D: mk2(48, 'nodes D'), SPK: mk2(4, 'nodes sparkle'), pipe: null, slots: [] };
    const st = { type: 'read-only-storage' }, rw = { type: 'storage' };
    const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, ...[1, 2, 3, 4].map((b) => ({ binding: b, visibility: C, buffer: st })), ...[5, 6, 7, 8].map((b) => ({ binding: b, visibility: C, buffer: rw }))] });
    (async () => { try { const m = await module(WGSL_GATHER, 'gather'); NS.pipe = await device.createComputePipelineAsync({ layout: layoutOf(bgl), compute: { module: m, entryPoint: 'main' } }); } catch (e) { fail('A shader failed to build: ' + e.message); } })();
    NS.slot = (i, layer) => {                         // one per emitter: its own little uniform and the bind group to its particles
      let sl = NS.slots[i]; if (!sl) sl = NS.slots[i] = { U: device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), layer: null, bg: null };
      if (sl.layer !== layer) { sl.layer = layer; sl.bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: sl.U } }, { binding: 1, resource: { buffer: layer.G } }, { binding: 2, resource: { buffer: layer.P } }, { binding: 3, resource: { buffer: layer.D } }, { binding: 4, resource: { buffer: layer.SPK } },
        { binding: 5, resource: { buffer: NS.G } }, { binding: 6, resource: { buffer: NS.P } }, { binding: 7, resource: { buffer: NS.D } }, { binding: 8, resource: { buffer: NS.SPK } }] }); }
      return sl;
    };
    nodeSet = NS; return NS;
  }
  function createLinkLayer(n, maxNodes, maxEdges) {
    const uniBuf = mkUni();
    const L = { n, U: uniBuf, pipe: null, bg: null, boundTo: null,
      D: device.createBuffer({ label: 'link pieces', size: n * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
      depth: device.createBuffer({ size: maxNodes * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
      edges: device.createBuffer({ size: maxEdges * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC }),
      read: { buf: device.createBuffer({ size: 512 * 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false, data: null, n: 0 } };
    const ro = { type: 'read-only-storage' };
    const bgl = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: ro },
      { binding: 2, visibility: C, buffer: ro }, { binding: 3, visibility: C, buffer: ro }, { binding: 4, visibility: C, buffer: { type: 'storage' } }, { binding: 5, visibility: C, buffer: ro }, { binding: 6, visibility: C, buffer: ro }, { binding: 7, visibility: C, buffer: { type: 'storage' } }, { binding: 8, visibility: C, buffer: ro }] });
    const nbgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: ro }, { binding: 2, visibility: C, buffer: { type: 'storage' } },
      { binding: 3, visibility: C, buffer: { type: 'storage' } }, { binding: 4, visibility: C, buffer: { type: 'storage' } }, { binding: 5, visibility: C, buffer: { type: 'storage' } }] });
    L.nearMem = device.createBuffer({ label: 'nearest memory', size: NEAR_MAX * 8 * 4, usage: GPUBufferUsage.STORAGE });   // each mark's partners from the frame before
    L.gridC = device.createBuffer({ label: 'nearest grid counts', size: NEAR_G * NEAR_G * NEAR_G * 4, usage: GPUBufferUsage.STORAGE });
    L.gridS = device.createBuffer({ label: 'nearest grid slots', size: NEAR_G * NEAR_G * NEAR_G * NEAR_CAP * 4, usage: GPUBufferUsage.STORAGE });
    L.nearPipe = null;
    (async () => { try { const m = await module(WGSL_NEAR, 'nearest'), lay = layoutOf(nbgl);
      L.nearClear = await device.createComputePipelineAsync({ layout: lay, compute: { module: m, entryPoint: 'clear' } });
      L.nearInsert = await device.createComputePipelineAsync({ layout: lay, compute: { module: m, entryPoint: 'insert' } });
      L.nearPipe = await device.createComputePipelineAsync({ layout: lay, compute: { module: m, entryPoint: 'main' } }); } catch (e) { fail('A shader failed to build: ' + e.message); } })();
    L.bind = (layer) => { if (L.boundTo === layer) return; L.boundTo = layer;
      L.bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: layer.G } }, { binding: 2, resource: { buffer: L.edges } }, { binding: 3, resource: { buffer: L.depth } }, { binding: 4, resource: { buffer: L.D } }, { binding: 5, resource: { buffer: layer.D } }, { binding: 6, resource: { buffer: layer.P } }, { binding: 7, resource: { buffer: hazeBuf } }, { binding: 8, resource: { buffer: layer.SPK } }] });
      L.nearBG = device.createBindGroup({ layout: nbgl, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: layer.G } }, { binding: 2, resource: { buffer: L.edges } }, { binding: 3, resource: { buffer: L.gridC } }, { binding: 4, resource: { buffer: L.gridS } }, { binding: 5, resource: { buffer: L.nearMem } }] }); };
    L.drawBG = device.createBindGroup({ layout: drawBGL, entries: [{ binding: 0, resource: { buffer: uniBuf } }, { binding: 1, resource: { buffer: L.D } }, { binding: 2, resource: { buffer: dummyDZ } }] });
    /* the link kernel includes the shape, so there is one per shape variant; the last good one keeps running while another builds */
    const pipes = new Map(), pl = layoutOf(bgl);
    L.use = (key, build) => {
      let k = pipes.get(key);
      if (!k) { k = { pipe: null }; pipes.set(key, k); E.pending++;
        (async () => { try { const m = await module(build(), 'links|' + key); k.pipe = await device.createComputePipelineAsync({ layout: pl, compute: { module: m, entryPoint: 'main' } }); } catch (e) { fail('A shader failed to build: ' + e.message); } E.pending--; })(); }
      if (k.pipe) L.pipe = k.pipe;
    };
    L.write = (edges, depth) => { if (edges) device.queue.writeBuffer(L.edges, 0, edges); if (depth) device.queue.writeBuffer(L.depth, 0, depth); device.queue.writeBuffer(uniBuf, 0, UNI.data); };
    /* where the first few nodes are, for the labels and the tracker: read back from the GPU, a frame or two late */
    L.readNodes = (layer, count, stride, tag) => {
      const R = L.read, k = Math.min(count, 512, Math.floor(layer.n / stride));
      if (R.busy || k < 1) return;
      R.busy = true;
      const enc = device.createCommandEncoder();
      for (let j = 0; j < k; j++) enc.copyBufferToBuffer(layer.G, j * stride * 64, R.buf, j * 64, 64);
      device.queue.submit([enc.finish()]);
      R.buf.mapAsync(GPUMapMode.READ, 0, k * 64).then(() => { R.data = new Float32Array(R.buf.getMappedRange(0, k * 64).slice(0)); R.n = k; R.tag = tag; R.buf.unmap(); R.busy = false; }).catch(() => { R.busy = false; });
    };
    return L;
  }
  /* a handful of sprites placed by the CPU (light discs and halos); drawn by the same draw pipeline */
  const SPR_MAX = 64;
  const sprites = { n: 0, data: new Float32Array(SPR_MAX * 12), U: mkUni(), buf: device.createBuffer({ size: SPR_MAX * 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }) };
  sprites.bg = device.createBindGroup({ layout: drawBGL, entries: [{ binding: 0, resource: { buffer: sprites.U } }, { binding: 1, resource: { buffer: sprites.buf } }, { binding: 2, resource: { buffer: dummyDZ } }] });

  /* ---- per-stage GPU timing, where the browser offers it ---- */
  const STAGES = ['sim', 'shadow', 'shade', 'draw', 'post', 'air', 'smoke'];
  const timing = canTime ? {
    qs: device.createQuerySet({ type: 'timestamp', count: STAGES.length * 2 }),
    resolve: device.createBuffer({ size: STAGES.length * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
    read: device.createBuffer({ size: STAGES.length * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    busy: false, ms: {}, used: new Set(),
  } : null;
  const stamp = (stage, begin, end) => {
    if (!timing || timing.busy) return undefined;
    const i = STAGES.indexOf(stage) * 2, w = { querySet: timing.qs };
    if (!begin && !end) return undefined;
    if (begin) w.beginningOfPassWriteIndex = i;
    if (end) w.endOfPassWriteIndex = i + 1;
    timing.used.add(stage);
    return w;
  };

  const WG = 128;
  /* The uniforms as they stand right now become this layer's */
  const upload = (layer) => device.queue.writeBuffer(layer.U, 0, UNI.data);
  /* One sim step: its own submit, so each step can carry its own uniforms */
  function simStep(layer, k, timed, grid) {
    if (DBG.noSim) return;
    upload(layer);
    const enc = device.createCommandEncoder();
    if (grid) enc.clearBuffer(layer.acc);
    const p = enc.beginComputePass(timed ? { timestampWrites: stamp('sim', true, true) } : {});
    p.setPipeline(k.pipeline); p.setBindGroup(0, layer.simBG); p.dispatchWorkgroups(Math.ceil(layer.n / WG));
    if (layer.solN > 0 && layer.solK && layer.solK.pipeline) { p.setPipeline(layer.solK.pipeline); p.dispatchWorkgroups(Math.ceil(layer.solN / 64)); }   // its solids
    p.end();
    if (grid) {                                       // the counters this step filled become the grid the next step reads
      const g = enc.beginComputePass();
      g.setPipeline(gridPipe); g.setBindGroup(0, layer.gridBG); g.dispatchWorkgroups(GRID_N / 4, GRID_N / 4, GRID_N / 4); g.end();
    }
    device.queue.submit([enc.finish()]);
  }

  function postPass(enc, pipe, name, target, a, b, vals, ts) {
    const u = postBuf(name);
    u.data.fill(0); u.data.set(vals);
    device.queue.writeBuffer(u.buf, 0, u.data);
    const bg = device.createBindGroup({ layout: postBGL, entries: [{ binding: 0, resource: { buffer: u.buf } }, { binding: 1, resource: linear }, { binding: 2, resource: a }, { binding: 3, resource: b }] });
    const p = enc.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }], timestampWrites: ts });
    p.setPipeline(pipe); p.setBindGroup(0, bg); p.draw(3); p.end();
  }

  /* Everything after the sim: shadow -> shade -> draw -> feedback -> bloom -> final.
     `o` is plain data: { layers: [{ layer, shade, shadow, blend }], bg, fb, fb2, bloom, fin }.
     Each layer's uniforms must already be uploaded. The shadow map belongs to the first layer that asks for one. */
  function render(o) {
    if (sprites.n) { device.queue.writeBuffer(sprites.U, 0, UNI.data); device.queue.writeBuffer(sprites.buf, 0, sprites.data, 0, sprites.n * 12); }
    const enc = device.createCommandEncoder();
    const casters = o.layers.filter((x) => x.shadow);
    { let first = true;                               // every receiving emitter has its own map, fitted to it; every caster draws into each, so they still shade each other
      for (const t of o.layers) {
        if (!t.recv) continue;
        ensureShadow(t.layer, o.shadowSize || 1024);
        const p = enc.beginRenderPass(Object.assign({ colorAttachments: [{ view: t.layer.shAv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }, { view: t.layer.shBv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }, first ? { timestampWrites: stamp('shadow', true, true) } : {}));
        first = false;
        p.setPipeline(shadowPipe);
        for (const c of casters) { p.setBindGroup(0, shBG(c.layer, t.layer)); p.draw(4, Math.min(c.shadowN || c.layer.n, 1048576)); }   // (one budget shared by all)
        p.end();
        if (o.solidShadows) {                          // and the solids, as real shapes
          const d = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: t.layer.shDv, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
          d.setPipeline(solidDepthPipe);
          for (const c of casters) { const L = c.layer; if (!(L.solN > 0) || !L.solR.length) continue; d.setBindGroup(0, sdBG(L, t.layer));
            for (const [kind, start, cnt] of L.solR) if (cnt > 0) { d.setVertexBuffer(0, solMesh[kind].buf); d.draw(solMesh[kind].n, cnt, 0, start); } }
          d.end();
        }
      }
    }
    if (o.lgrid && o.layers[0]) {                       // the light grid: every emitter counts its particles in, then it is smoothed (with last frame's light) and cleared for the next
      const g = enc.beginComputePass();
      g.setPipeline(lgSplat);
      for (const x of o.layers) { g.setBindGroup(0, x.layer.lgBG); g.dispatchWorkgroups(Math.ceil(x.layer.n / WG)); }
      g.setPipeline(solLightPipe);                       // glowing solids pour their light in
      for (const x of o.layers) if (x.layer.solN > 0 && x.layer.solGlow) { g.setBindGroup(0, x.layer.solLtBG); g.dispatchWorkgroups(Math.ceil(x.layer.solN / 64)); }
      g.setBindGroup(0, o.layers[0].layer.lgBG); g.setPipeline(lgResolve); g.dispatchWorkgroups(LG / 4, LG / 4, LG / 4); g.end();
      enc.clearBuffer(LACC);
    }
    if (o.fluid && o.layers[0] && !DBG.noSim) {         // the simulated air: particles counted in, then one step of the air (see WGSL_FLUID)
      enc.clearBuffer(FACC); enc.clearBuffer(SMACC);
      const L0 = o.layers[0].layer;
      if (o.smoke) { if (!SMK.on) E.smokeFresh = true; smokeGrid(o.smoke.n); if (!L0.sm || L0.sm.no !== SMK.no) L0.sm = smGroups(L0.U); }   // (switched on: it starts from clear air)
      SMK.on = !!o.smoke;
      const g = enc.beginComputePass({ timestampWrites: stamp('air', true, true) }), B = L0.fl, n = FN / 4;
      g.setPipeline(flSplat);
      for (const x of o.layers) if (x.stirs || x.smokes) { g.setBindGroup(0, x.layer.flSplatBG); g.dispatchWorkgroups(Math.ceil(x.layer.n / WG)); }
      const run = (pipe, bg) => { g.setPipeline(flPipe[pipe]); g.setBindGroup(0, bg); g.dispatchWorkgroups(n, n, n); };
      run('curl', B.curl); run('vel', o.smoke ? L0.sm.vel[SMK.flip] : B.vel); run('div', o.smoke ? L0.sm.div[SMK.flip] : B.div);
      for (let k = 0; k < o.fluid.iters; k++) run('jacobi', k % 2 ? B.jacB : B.jacA);
      run('grad', B.grad);
      if (o.smoke) {                                    // the smoke: carried by the air just made, then the key light through it
        const S2 = L0.sm, m = SMK.n / 4;
        g.setPipeline(smAdv); g.setBindGroup(0, S2.adv[SMK.flip]); g.dispatchWorkgroups(m, m, m);
        g.setPipeline(smAdv2); g.setBindGroup(0, S2.adv2[SMK.flip]); g.dispatchWorkgroups(m, m, m);
        g.setPipeline(smDrift); g.setBindGroup(0, S2.drift[SMK.flip]); g.dispatchWorkgroups(n, n, n);
        g.setPipeline(smLight); g.setBindGroup(0, S2.light[SMK.flip]); g.dispatchWorkgroups(SLN / 4, SLN / 4, SLN / 4);
        SMK.flip = 1 - SMK.flip;
      }
      g.end();
    }
    enc.clearBuffer(hazeBuf, 0, 16);                    // this frame's flashing links start from none
    if (!DBG.noShade) {
      const p = enc.beginComputePass({ timestampWrites: stamp('shade', true, true) });
      for (const x of o.layers) { p.setPipeline(x.shade.pipeline); p.setBindGroup(0, x.layer.shadeBG); p.dispatchWorkgroups(Math.ceil(x.layer.n / WG)); }
      if (o.nodes && nodeSet && nodeSet.pipe) {      // the network's nodes, gathered from every emitter now that each is shaded
        p.setPipeline(nodeSet.pipe);
        o.nodes.forEach((x, i) => { const sl = nodeSet.slot(i, x.layer); device.queue.writeBuffer(sl.U, 0, new Float32Array([x.start, x.count, x.stride, x.group, x.off[0], x.off[1], x.off[2], x.prime, x.total, 0, 0, 0]));
          p.setBindGroup(0, sl.bg); p.dispatchWorkgroups(Math.ceil(x.count / 64)); }); }
      if (o.links && o.links.near && o.links.layer.nearPipe && o.links.layer.nearBG) {   // nearest: sort the marks into a grid, then each looks through the cells round it
        const NL = o.links.layer; p.setBindGroup(0, NL.nearBG);
        p.setPipeline(NL.nearClear); p.dispatchWorkgroups(Math.ceil(NEAR_G * NEAR_G * NEAR_G / 64));
        p.setPipeline(NL.nearInsert); p.dispatchWorkgroups(Math.ceil(o.links.near / 64));
        p.setPipeline(NL.nearPipe); p.dispatchWorkgroups(Math.ceil(o.links.near / 64)); }
      if (o.links && o.links.layer.pipe && o.links.layer.bg) { p.setPipeline(o.links.layer.pipe); p.setBindGroup(0, o.links.layer.bg); p.dispatchWorkgroups(Math.ceil(o.links.layer.n / WG)); }
      p.end();
    }
    const SN = Math.max(1, Math.min(SMP_MAX, o.trueDepth ? Math.round(o.samples || 1) : 1)); smpSeed = (smpSeed + 1) % 4096;
    for (let k = 0; k < SN; k++) device.queue.writeBuffer(smpBufs[k], 0, new Float32Array([k, SN, o.still ? 0 : smpSeed, (o.skin == null ? 0.04 : o.skin) / 0.05]));
    const skin1 = !DBG.noDraw && o.trueDepth && SN === 1, once = skin1 && !o.layers.some((x) => x.layer.solN > 0), ov = o.layers.filter((x) => x.blend === 'over');
    const half = once && !globalThis.__IIskin3;         // (__IIskin3 = the way before, every particle in all three passes: for a comparison)
    if (half) {                                         // [speed 2026-12-19] the front skin first, into its own depth picture
      const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: T.skinV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' }, timestampWrites: stamp('draw', true, false) });
      p.setBindGroup(1, smpBGs[0]); p.setPipeline(skinOnly);
      for (const x of ov) { p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
      p.end();
    }
    for (let sk = 0; sk < SN; sk++) {
      const p = enc.beginRenderPass({ colorAttachments: [{ view: T.scene.view, loadOp: 'clear', storeOp: 'store', clearValue: [o.bg[0], o.bg[1], o.bg[2], 1] }],
        depthStencilAttachment: { view: T.depthV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' }, timestampWrites: sk === 0 ? stamp('draw', !half, true) : undefined });
      p.setBindGroup(1, smpBGs[sk]);
      const nb = Math.min(sprites.nBack || 0, sprites.n);
      if (nb) { p.setPipeline(drawPipe.add); p.setBindGroup(0, sprites.bg); p.draw(4, nb); }
      if (!DBG.noDraw) for (const x of o.layers) {           // the solids first: they write the depth every particle is tested against
        const L = x.layer; if (!(L.solN > 0) || !L.solR.length) continue;
        p.setPipeline(solidPipe); p.setBindGroup(0, L.solBG);
        for (const [kind, start, cnt] of L.solR) if (cnt > 0) { p.setVertexBuffer(0, solMesh[kind].buf); p.draw(solMesh[kind].n, cnt, 0, start); }
      }
      /* [true depth, one sample] each particle is still drawn once (so lights and glows behind show through exactly as when Blended):
         the front skin is marked first, then what lies behind it is drawn, then what lies in it, on top. With solids in the scene the
         depth already holds them, so there the particles are all drawn and the skin's are drawn once more over them. */
      if (!DBG.noDraw) for (const x of o.layers) { if (once && x.blend === 'over') continue;
        p.setPipeline(o.trueDepth && SN > 1 && x.blend === 'over' ? truePipe : drawPipe[x.blend]); p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
      if (half) {                                       // what lies behind the skin, then what lies in it: each particle in one of the two
        p.setBindGroup(2, T.skinBG);
        for (const x of ov) { p.setPipeline(backPipe); p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
        for (const x of ov) { p.setPipeline(frontPipe); p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
      } else if (skin1) {
        for (const x of ov) { p.setPipeline(skinPipe); p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
        if (once) for (const x of ov) { p.setPipeline(drawPipe.behind); p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
        for (const x of ov) { p.setPipeline(drawPipe.over); p.setBindGroup(0, x.layer.drawBG); p.draw(4, x.layer.n); }
      }
      if (o.links && o.links.layer.pipe && o.links.layer.bg) { p.setPipeline(drawPipe[o.links.blend]); p.setBindGroup(0, o.links.layer.drawBG); p.draw(4, o.links.layer.n); }
      if (sprites.n > nb) { p.setPipeline(drawPipe.add); p.setBindGroup(0, sprites.bg); p.draw(4, sprites.n - nb, 0, nb); }
      p.end();
      if (SN > 1) {                                     // this sample into the frame's average; after the last, the average becomes the scene
        const u = postBuf('acc'); u.data.fill(0); device.queue.writeBuffer(u.buf, 0, u.data);
        const mk = (src) => device.createBindGroup({ layout: postBGL, entries: [{ binding: 0, resource: { buffer: u.buf } }, { binding: 1, resource: linear }, { binding: 2, resource: src }, { binding: 3, resource: blackRT.view }] });
        const pa = enc.beginRenderPass({ colorAttachments: [{ view: T.acc.view, loadOp: sk === 0 ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
        pa.setPipeline(accPipe); pa.setBlendConstant([1 / SN, 1 / SN, 1 / SN, 1 / SN]); pa.setBindGroup(0, mk(T.scene.view)); pa.draw(3); pa.end();
        if (sk === SN - 1) { const pb = enc.beginRenderPass({ colorAttachments: [{ view: T.scene.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
          pb.setPipeline(accPipe); pb.setBlendConstant([1, 1, 1, 1]); pb.setBindGroup(0, mk(T.acc.view)); pb.draw(3); pb.end(); }
      }
    }
    if (o.smoke && o.fluid && o.layers[0] && !DBG.noSim) {   // the smoke, over the particles: at half size, then laid over the picture
      if (!half) { const pz = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: T.skinV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }); pz.end(); }   // (no front skin this frame: the smoke lies over everything)
      const now = SMK.flip ? 'b' : 'a';                 // (the copy this frame's step wrote)
      const bgS = device.createBindGroup({ layout: smDrawBGL, entries: [{ binding: 0, resource: { buffer: o.layers[0].layer.U } }, { binding: 1, resource: SMK[now] }, { binding: 2, resource: SMK.l }, { binding: 3, resource: T.skinV }, { binding: 4, resource: linear }, { binding: 5, resource: SMK.flip ? SMK.db : SMK.da }, { binding: 6, resource: SMK.flip ? SMK.eb : SMK.ea }, { binding: 7, resource: WTV }, { binding: 8, resource: wispSmp }] });
      const [sw, sh] = smokeSize(T.w, T.h, o.smoke.res); if (T.smk.w !== sw || T.smk.h !== sh) { T.smk.tex.destroy(); T.smk = tex(sw, sh, 'smoke'); }
      const pa = enc.beginRenderPass({ colorAttachments: [{ view: T.smk.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], timestampWrites: stamp('smoke', true, true) });
      pa.setPipeline(smDraw); pa.setBindGroup(0, bgS); pa.draw(3); pa.end();
      const u = postBuf('smUp'); u.data.fill(0); u.data.set([0.75, 0, 1 / T.smk.w, 1 / T.smk.h]); device.queue.writeBuffer(u.buf, 0, u.data);
      const bg = device.createBindGroup({ layout: postBGL, entries: [{ binding: 0, resource: { buffer: u.buf } }, { binding: 1, resource: linear }, { binding: 2, resource: T.smk.view }, { binding: 3, resource: blackRT.view }] });
      const pb = enc.beginRenderPass({ colorAttachments: [{ view: T.scene.view, loadOp: 'load', storeOp: 'store' }] });
      pb.setPipeline(smUp); pb.setBindGroup(0, bg); pb.draw(3); pb.end();
    }
    if (o.air && o.layers[0]) {                         // light in the air: worked out at half size (it is soft), then added over everything
      const pa = enc.beginRenderPass({ colorAttachments: [{ view: T.air.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      pa.setPipeline(airPipe); pa.setBindGroup(0, o.layers[0].layer.airBG); pa.draw(3); pa.end();
      const u = postBuf('airUp'); u.data.fill(0); u.data.set([0, 0, 1 / T.air.w, 1 / T.air.h]); device.queue.writeBuffer(u.buf, 0, u.data);
      const bg = device.createBindGroup({ layout: postBGL, entries: [{ binding: 0, resource: { buffer: u.buf } }, { binding: 1, resource: linear }, { binding: 2, resource: T.air.view }, { binding: 3, resource: blackRT.view }] });
      const pb = enc.beginRenderPass({ colorAttachments: [{ view: T.scene.view, loadOp: 'load', storeOp: 'store' }] });
      pb.setPipeline(post.airUp); pb.setBindGroup(0, bg); pb.draw(3); pb.end();
    }
    if (o.adapt && !adapt.busy && performance.now() - adapt.at > 120) {   // measure the frame for eye adaptation, a few times a second
      postPass(enc, adaptPipe, 'adapt', adaptRT.createView(), T.scene.view, blackRT.view, [0, 0, 0, 0]);
      enc.copyTextureToBuffer({ texture: adaptRT }, { buffer: adaptBuf, bytesPerRow: 256 }, [1, 1]); adapt.go = true;
    }
    let src = T.scene, first = true;
    const ts = () => undefined;   // (the post chain is not timed: its last pass is the finish, which carries no timestamps)
    if (o.shafts) {
      postPass(enc, post.shafts, 'shafts', T.shaft.view, T.scene.view, blackRT.view, o.shafts, ts(false));
      postPass(enc, post.up, 'shaftsUp', T.aux.view, T.scene.view, T.shaft.view, [0, 0, 1 / T.shaft.w, 1 / T.shaft.h, 1, 0, 0, 0], ts(false));
      src = T.aux;
    }
    if (o.fb) {
      const dst = T.fb[1 - T.fbIdx], prev = T.fbLive ? T.fb[T.fbIdx] : (o.fb[3] > 2.5 ? src : blackRT);
      postPass(enc, post.feedback, 'fb', dst.view, src.view, prev.view, [...o.fb, ...o.fb2, T.w / T.h, 0, 0, 0, o.bg[0], o.bg[1], o.bg[2], 0], ts(false));
      T.fbIdx = 1 - T.fbIdx; T.fbLive = true; src = dst;
    } else T.fbLive = false;
    {
      // ONE FINISH. The glow is made either Slipstream's way (four halvings, no threshold) or this engine's (a threshold and a
      // chain of halvings), then streaks, then the one final pass.
      const F = o.film, [l1, l2, l3, l4, sa, sb] = T.fl, B = blackRT.view, isFilm = o.tone === 'film';
      const dn = (name, s, d, gain, spread, pipe, load) => filmPass(enc, pipe, name, d.view, s.view, B, B, [spread / s.w, spread / s.h, gain, 0], load);
      let glow = B, streakSrc = src;
      const filmGlow = isFilm || (o.natural && o.bloom);   // the glow of the whole frame, Slipstream's way, also for digital when asked
      if (filmGlow) {
        dn('d1', src, l1, 1, 0.5, film.down); dn('d2', l1, l2, 1, 0.5, film.down); dn('d3', l2, l3, 1, 0.5, film.down); dn('d4', l3, l4, 1, 0.5, film.down);
        streakSrc = l2;
      } else if (o.bloom) {
        postPass(enc, post.bright, 'bright', T.down[0].view, src.view, blackRT.view, [o.bloom.thresh, o.bloom.clamp, 0, 0], ts(false));
        for (let i = 1; i < BLOOM_LEVELS; i++)
          postPass(enc, post.down, 'down' + i, T.down[i].view, T.down[i - 1].view, blackRT.view, [0, 0, 1 / T.down[i - 1].w, 1 / T.down[i - 1].h], ts(false));
        let low = T.down[BLOOM_LEVELS - 1];
        for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
          postPass(enc, post.up, 'up' + i, T.up[i].view, T.down[i].view, low.view, [0, 0, 1 / low.w, 1 / low.h, o.bloom.spread, 0, 0, 0], ts(false));
          low = T.up[i];
        }
        glow = low.view;
      }
      if (F.streak > 0) {
        const st = (name, s, d, step, thr) => filmPass(enc, film.streak, name, d.view, s.view, B, B, [F.sdir[0] * step / d.w, F.sdir[1] * step / d.h, thr, 0]);
        st('s1', streakSrc, sa, 1.2 * F.slen, F.sthr * 0.5); st('s2', sa, sb, 3.6 * F.slen, 0); st('s3', sb, sa, 10 * F.slen, 0);
      }
      if (filmGlow) { dn('u3', l4, l3, F.w2, 0.75, film.up, true); dn('u2', l3, l2, F.w1, 0.75, film.up, true); glow = l2.view; }   // (streaks are taken before the glow is added back)
      const all = new Float32Array(112); all.set(F.fin, 0); all.set(o.fin.slice(0, 28), 76); all[104] = isFilm ? 1 : 0; if (F.refr) all.set(F.refr, 105); all[108] = o.curve === 'filmic' ? 1 : 0;
      filmPass(enc, film.final, 'final', (ctx ? ctx.getCurrentTexture() : T.final).createView(), src.view, glow, F.streak > 0 ? sa.view : B, all);
    }
    if (timing && !timing.busy && timing.used.size) {
      enc.resolveQuerySet(timing.qs, 0, STAGES.length * 2, timing.resolve, 0);
      enc.copyBufferToBuffer(timing.resolve, 0, timing.read, 0, STAGES.length * 16);
    }
    const reads = [];
    if (E.frames % 6 === 0 && !DBG.noReach) for (const x of o.layers) { const L = x.layer;
      if (L.reachBusy || !x.recv) continue;
      if (!L.reachBG) L.reachBG = device.createBindGroup({ layout: reachBGL, entries: [{ binding: 0, resource: { buffer: L.G } }, { binding: 1, resource: { buffer: L.reachH } }, { binding: 2, resource: { buffer: L.reachQ } }] });
      enc.clearBuffer(L.reachH); device.queue.writeBuffer(L.reachQ, 0, new Float32Array([L.n, x.spray ? x.spray[0] : 0, x.spray ? x.spray[1] : 0, x.spray ? x.spray[2] : 0]));
      const p = enc.beginComputePass(); p.setPipeline(reachPipe); p.setBindGroup(0, L.reachBG); p.dispatchWorkgroups(Math.ceil(L.n / 256)); p.end();
      enc.copyBufferToBuffer(L.reachH, 0, L.reachR, 0, 256); reads.push(L); }
    device.queue.submit([enc.finish()]); E.frames++;
    for (const L of reads) { L.reachBusy = true; E.reading++;
      L.reachR.mapAsync(GPUMapMode.READ).then(() => {
        const h = new Uint32Array(L.reachR.getMappedRange().slice(0)); L.reachR.unmap();
        let tot = 0; for (let k = 0; k < 64; k++) tot += h[k];
        let acc = 0, b = 0; for (; b < 63; b++) { acc += h[b]; if (acc >= tot * 0.995) break; }
        L.reach = tot ? 0.05 * Math.pow(2, (b + 1) / 8) : 0;
      }).catch(() => {}).then(() => { L.reachBusy = false; E.reading--; if (L.dead) L.reachR.destroy(); }); }
    if (adapt.go) { adapt.go = false; adapt.busy = true; adapt.at = performance.now();
      adaptBuf.mapAsync(GPUMapMode.READ, 0, 8).then(() => { const h = new Uint16Array(adaptBuf.getMappedRange(0, 8).slice(0)); adaptBuf.unmap(); adapt.lum = f16(h[0]); adapt.busy = false; }).catch(() => { adapt.busy = false; }); }
    if (DBG.offscreen) { E.busy = true; device.queue.onSubmittedWorkDone().then(() => { E.busy = false; }); }   // no swap chain to pace a headless test
    if (timing && !timing.busy && timing.used.size) {
      timing.busy = true;
      const used = new Set(timing.used); timing.used.clear();
      timing.read.mapAsync(GPUMapMode.READ).then(() => {
        const q = new BigInt64Array(timing.read.getMappedRange());
        STAGES.forEach((s, i) => { if (used.has(s)) { const ms = Number(q[i * 2 + 1] - q[i * 2]) / 1e6; if (ms >= 0 && ms < 1000) timing.ms[s] = (timing.ms[s] || ms) * 0.9 + ms * 0.1; } else timing.ms[s] = 0; });
        timing.read.unmap(); timing.busy = false;
      }).catch(() => { timing.busy = false; });
    }
  }

  const maxCount = Math.floor(Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize) / 64);
  async function capture() {                          // test only: the final picture as RGBA bytes
    const bpr = Math.ceil(T.w * 4 / 256) * 256, buf = device.createBuffer({ size: bpr * T.h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder(); enc.copyTextureToBuffer({ texture: T.final }, { buffer: buf, bytesPerRow: bpr }, [T.w, T.h]); device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange()), out = new Uint8ClampedArray(T.w * T.h * 4);
    for (let y = 0; y < T.h; y++) out.set(src.subarray(y * bpr, y * bpr + T.w * 4), y * T.w * 4);
    buf.unmap(); buf.destroy();
    return { w: T.w, h: T.h, data: out };
  }
  function clearState(layer) { const enc = device.createCommandEncoder(); enc.clearBuffer(layer.P); device.queue.submit([enc.finish()]); }
  E.adapt = adapt;
  return Object.assign(E, { kernel, createLayer, createLinkLayer, getNodeSet, writeLanes: (at, data) => device.queue.writeBuffer(laneBuf, at * 16, data), upload, writeMask: (layer, data) => device.queue.writeBuffer(layer.mask, 0, data), simStep, render, resize, clearState, capture, sprites, SPR_MAX, timing, maxCount, resetFeedback() { if (T) T.fbLive = false; }, size: () => T });
}

