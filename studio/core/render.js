/* The MP4 render: the composition stepped frame by frame on the studio's own clock, at its full size, with the sound file
   (the stretch that is rendered) in the same file. Nothing is recorded in real time, so a slow frame never drops: a
   render takes as long as it takes. Live MIDI and live sound input are not in a render; the .mid file and the sound file are.

   Frames: the finished picture is drawn once more into an 8-bit picture (flipped, so rows come out top first), read back
   and handed to the browser's video encoder (H.264, else HEVC), then packed with kit/lib/mp4-muxer.js. */
import { program, target, draw } from './gl.js';

const FS_OUT = `#version 300 es
precision highp float;
uniform sampler2D uTex;
in vec2 vUv;
out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() { vec3 c = texture(uTex, vec2(vUv.x, 1.0 - vUv.y)).rgb; c += (h(gl_FragCoord.xy) - 0.5) / 255.0; o = vec4(clamp(c, 0.0, 1.0), 1.0); }`;

/* a yield that a hidden tab does not slow down to once a second (setTimeout would) */
const ch = new MessageChannel(), waiting = [];
ch.port1.onmessage = () => { const f = waiting.shift(); if (f) f(); };
const yieldNow = () => new Promise((r) => { waiting.push(r); ch.port2.postMessage(0); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* the encoder's way of working: 'quality' where it works. Safari 27 takes frames in that mode and never gives one back, not even when
   told to finish (measured on the Mac, 2026-12-29); in 'realtime' all come, in order. Every browser on an iPhone is Safari inside. */
const encoderMode = () => (/AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent) ? 'realtime' : 'quality');
/* wait until the browser's encoder has room for another frame (most = how many may wait). Safari's holds on to some frames until
   more come, so a count that has to fall first never does: when it has not moved for half a second, more frames are let in (as far
   as memory goes, about 1 GB), then it is told to finish what it has. nap(ms) = a wait in real time, failed() = its error, if any,
   px = pixels a frame. A copy of kit/gallery.js's: change both. */
async function encoderRoom(enc, most, nap, failed, px) {
  const top = Math.max(most * 2, Math.min(60, Math.floor(1e9 / ((px || 1) * 4))));
  let q = enc.encodeQueueSize, still = 0, flushed = 0;
  while (enc.encodeQueueSize > (enc.__room || most)) {
    const e = failed(); if (e) throw e;
    if (enc.state === 'closed') return;
    await nap(5);
    if (enc.encodeQueueSize !== q) { q = enc.encodeQueueSize; still = 0; continue; }
    if (++still < 100) continue;
    still = 0;
    if ((enc.__room || most) < top) enc.__room = Math.min(top, (enc.__room || most) * 2);
    else if (!flushed) { flushed = 1; enc.flush().catch(() => {}); }
    else if (++flushed > 60) throw new Error('the browser\'s video encoder stopped answering');
  }
}

function loadMuxer(base) {
  if (window.Mp4Muxer) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + 'lib/mp4-muxer.js'; s.onload = res; s.onerror = () => rej(new Error('the video packer could not load')); document.head.appendChild(s); });
}

export const canRender = () => !!(window.VideoEncoder && window.VideoFrame);

async function videoConfig(W, H, fps, quality) {
  const bpp = { small: 0.08, good: 0.18, high: 0.35 }[quality] || 0.18;
  const bitrate = Math.round(Math.min(W * H * fps * bpp, 240e6));
  const mbps = Math.ceil(W / 16) * Math.ceil(H / 16) * fps;
  const levels = [[0x28, 245760], [0x2a, 522240], [0x32, 589824], [0x33, 983040], [0x34, 2073600], [0x3c, 4177920], [0x3d, 8355840], [0x3e, 16711680]];
  const tries = [];
  levels.forEach((l) => { if (l[1] >= mbps) tries.push({ codec: 'avc1.6400' + l[0].toString(16).padStart(2, '0'), mux: 'avc' }); });
  tries.push({ codec: 'hvc1.1.6.L153.B0', mux: 'hevc' }, { codec: 'hvc1.1.6.L186.B0', mux: 'hevc' });
  tries.push({ codec: 'vp09.00.51.08', mux: 'vp9' }, { codec: 'av01.0.12M.08', mux: 'av1' });     // browsers without H.264 / HEVC
  for (const t of tries) {
    const probe = { codec: t.codec, width: W, height: H, bitrate, framerate: fps, latencyMode: encoderMode() };
    if (t.mux === 'avc') probe.avc = { format: 'avc' };
    try { const s = await VideoEncoder.isConfigSupported(probe); if (s.supported) return { enc: probe, mux: t.mux }; } catch (e) {}
  }
  return null;
}
async function soundConfig(sr, chs) {
  if (!window.AudioEncoder) return null;
  for (const t of [{ codec: 'mp4a.40.2', mux: 'aac', bitrate: 256000 }, { codec: 'opus', mux: 'opus', bitrate: 192000 }]) {
    const c = { codec: t.codec, sampleRate: sr, numberOfChannels: chs, bitrate: t.bitrate };
    try { const r = await AudioEncoder.isConfigSupported(c); if (r.supported) return { enc: c, mux: t.mux }; } catch (e) {}
  }
  return null;
}
/* the stretch t0..t1 (seconds) of a decoded file, silence past its end, a few ms of fade at the edges */
function slicePcm(buf, t0, t1) {
  const sr = buf.sampleRate, chs = Math.min(2, buf.numberOfChannels), n = Math.max(1, Math.round((t1 - t0) * sr)), a = Math.round(t0 * sr);
  const data = [], F = Math.round(sr * 0.004);
  for (let c = 0; c < chs; c++) {
    const s = buf.getChannelData(c), o = new Float32Array(n);
    for (let j = 0; j < n; j++) { const k = a + j; if (k >= 0 && k < s.length) o[j] = s[k] * Math.min(1, (j + 1) / F, (n - j) / F); }
    data.push(o);
  }
  return { sr, chs, n, data };
}

/* job = { from, to (beats), fps, quality, name } ; S = the studio's parts ; onProgress(text, share) ; stop() → true cancels */
export async function renderVideo(job, S, onProgress, stop) {
  const { gl, engine, clock, sound } = S, comp = S.comp;
  const W = comp.w, H = comp.h, fps = job.fps || 30;
  const tempo = comp.tempo || clock.tempo || 120;
  const t0 = job.from * 60 / tempo, t1 = job.to * 60 / tempo, total = Math.max(1, Math.round((t1 - t0) * fps));
  if (!canRender()) throw new Error('this browser cannot make videos. Use a recent Chrome');
  await loadMuxer(S.kitBase);
  const cfg = await videoConfig(W, H, fps, job.quality);
  if (!cfg) throw new Error('this browser cannot encode a ' + W + ' × ' + H + ' video. Try a smaller size');

  let pcm = null, acfg = null, noSound = '';
  if (sound.buffer && comp.io && comp.io.snd === 'file') {
    pcm = slicePcm(sound.buffer, t0, t1);
    acfg = await soundConfig(pcm.sr, pcm.chs);
    if (!acfg) { pcm = null; noSound = 'this browser cannot encode sound'; }
  }
  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: cfg.mux, width: W, height: H, frameRate: fps },
    audio: pcm ? { codec: acfg.mux, numberOfChannels: pcm.chs, sampleRate: pcm.sr } : undefined, fastStart: 'in-memory', firstTimestampBehavior: 'offset',
  });
  if (pcm) {
    onProgress('Encoding the sound…', 0);
    let err = null;
    const enc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { err = e; } });
    enc.configure(acfg.enc);
    for (let a = 0; a < pcm.n; a += 4096) {
      const n = Math.min(4096, pcm.n - a), planar = new Float32Array(n * pcm.chs);
      for (let c = 0; c < pcm.chs; c++) planar.set(pcm.data[c].subarray(a, a + n), c * n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: pcm.sr, numberOfFrames: n, numberOfChannels: pcm.chs, timestamp: Math.round(a * 1e6 / pcm.sr), data: planar });
      enc.encode(ad); ad.close();
      if (err) throw err;
      await encoderRoom(enc, 20, sleep, () => err);
    }
    await enc.flush(); enc.close();
    if (err) throw err;
  }

  let encErr = null;
  const enc = new VideoEncoder({ output: (c, m) => { try { muxer.addVideoChunk(c, m); } catch (e) { encErr = encErr || e; } }, error: (e) => { encErr = e; } });
  enc.configure(cfg.enc);
  const out = target(gl, W, H), prog = program(gl, FS_OUT, 'render-out'), px = new Uint8Array(W * H * 4);

  // the clock is the render's now: stepped exactly, no MIDI clock, no sound file leading
  const was = { beats: clock.beats, playing: clock.playing, sync: clock.sync, follow: clock.follow };
  // a layer may change its own settings as it plays (Threshold's light keeps a shape a glitch jumped to): put them back after,
  // so the piece is the same before and after, and the next render starts from the same place
  const owners = comp.layers.concat([comp.master], ...comp.layers.map((l) => l.fx), comp.master.fx);
  const kept = owners.map((o) => o.values ? JSON.stringify(o.values) : null);
  clock.sync = null; clock.follow = null; clock.rendering = true; clock.playing = true; clock.tempo = tempo;
  const started = performance.now();
  try {
    engine.resize(W, H);
    clock.seekBeats(job.from);
    for (let f = 0; f < total; f++) {
      if (stop()) return null;
      if (encErr) throw encErr;
      if (f === 0) { clock.dt = 0; clock.jumped = true; clock.frame++; } else { clock.jumped = false; clock.advance(1 / fps); }
      await engine.prepare(comp, clock);
      S.step();
      draw(gl, prog, out, { uTex: { tex: engine.result.tex } });
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const vf = new VideoFrame(px, { format: 'RGBA', codedWidth: W, codedHeight: H, timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: f % (fps * 2) === 0 }); vf.close();
      await encoderRoom(enc, 4, sleep, () => encErr, W * H);
      if (f % 2 === 0 || f === total - 1) {
        const el = (performance.now() - started) / 1000, left = el / (f + 1) * (total - f - 1);
        onProgress('Frame ' + (f + 1) + ' of ' + total + (f > 5 ? ' · about ' + fmtT(left) + ' left' : ''), (f + 1) / total);
        await yieldNow();
      }
    }
    onProgress('Finishing the file…', 1);
    await enc.flush();
    if (encErr) throw encErr;
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    return { blob, frames: total, seconds: total / fps, took: (performance.now() - started) / 1000, sound: !!pcm, noSound, codec: cfg.mux };
  } finally {
    try { enc.close(); } catch (e) {}
    out.dispose();
    gl.deleteProgram(prog.p);
    owners.forEach((o, i) => { if (kept[i] == null) return; const v = JSON.parse(kept[i]); for (const k in o.values) if (!(k in v)) delete o.values[k]; Object.assign(o.values, v); });
    if (S.restored) S.restored();
    clock.rendering = false; clock.sync = was.sync; clock.follow = was.follow;
    clock.seekBeats(was.beats); clock.playing = false;
  }
}
export function fmtT(s) { s = Math.max(0, Math.round(s)); return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s'; }
