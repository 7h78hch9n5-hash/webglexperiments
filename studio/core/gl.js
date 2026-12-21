/* One WebGL2 context for the whole studio, and the few helpers everything draws with.
   Every texture holds premultiplied colour (rgb already times alpha), so layers stack and blend correctly. */

export const FULL_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: true, stencil: false, premultipliedAlpha: true,
    preserveDrawingBuffer: false, powerPreference: 'high-performance',
  });
  if (!gl) return null;
  gl.ext = {
    float: !!gl.getExtension('EXT_color_buffer_float'),
    floatLinear: !!gl.getExtension('OES_texture_float_linear'),
  };
  gl.emptyVAO = gl.createVertexArray();
  return gl;
}

function compile(gl, type, src, name) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Shader ' + (name || '') + ' did not compile:\n' + log);
  }
  return s;
}

/* A program with a uniform setter that guesses the type from the value:
   number → float, [x,y] → vec2 … , {i: n} → int, {iv: [x, y]} → ivec2, {v4: Float32Array} → vec4[], {v3: Float32Array} → vec3[], {f1: Float32Array} → float[], {tex, unit?} → sampler, Float32Array(9) → mat3, Float32Array(16) → mat4 */
export function program(gl, fs, name, vs = FULL_VS) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs, name));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program ' + (name || '') + ' did not link:\n' + gl.getProgramInfoLog(p));
  const locs = new Map();
  const loc = (n) => { if (!locs.has(n)) locs.set(n, gl.getUniformLocation(p, n)); return locs.get(n); };
  return {
    gl, p, name,
    use() { gl.useProgram(p); this.unit = 0; return this; },
    set(n, v) {
      const l = loc(n); if (l == null) return this;
      if (typeof v === 'number' || typeof v === 'boolean') gl.uniform1f(l, +v);
      else if (v && v.tex !== undefined) { const u = this.unit++; gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, u); }
      else if (v && v.i !== undefined) gl.uniform1i(l, v.i);
      else if (v && v.iv) gl.uniform2i(l, v.iv[0], v.iv[1]);            // {iv: [x, y]}: ivec2
      else if (v && v.v4) gl.uniform4fv(l, v.v4);           // {v4: Float32Array}: an array of vec4s
      else if (v && v.v3) gl.uniform3fv(l, v.v3);           // {v3: Float32Array}: an array of vec3s
      else if (v && v.f1) gl.uniform1fv(l, v.f1);           // {f1: Float32Array}: an array of floats
      else if (v instanceof Float32Array && v.length === 9) gl.uniformMatrix3fv(l, false, v);
      else if (v instanceof Float32Array && v.length === 16) gl.uniformMatrix4fv(l, false, v);
      else if (v && v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else if (v && v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
      else if (v && v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      return this;
    },
    setAll(o) { for (const k in o) this.set(k, o[k]); return this; },
  };
}

/* A picture to draw into: a framebuffer with one colour texture. float: half-float where the browser can draw into it
   (so light can go past white and glow keeps its range). */
export function target(gl, w, h, opt = {}) {
  const t = { gl, w: 0, h: 0, fb: gl.createFramebuffer(), tex: gl.createTexture(), float: !!(opt.float && gl.ext.float), depth: null };
  t.resize = (W, H) => {
    W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H));
    if (W === t.w && H === t.h) return t;
    t.w = W; t.h = H;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    if (t.float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && t.float) {
      t.float = false; t.w = 0; return t.resize(W, H);
    }
    return t;
  };
  t.dispose = () => { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); };
  return t.resize(w, h);
}

/* Everything the studio draws starts from a known state, because three.js (Threshold) shares the context and leaves its own. */
export function bindTarget(gl, t, clear) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
  const w = t ? t.w : gl.drawingBufferWidth, h = t ? t.h : gl.drawingBufferHeight;
  gl.viewport(0, 0, w, h);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.BLEND); gl.colorMask(true, true, true, true); gl.depthMask(true);
  if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
}

/* Draw a program over the whole of a target (or the screen when t is null). */
export function draw(gl, prog, t, uniforms, opt = {}) {
  bindTarget(gl, t, opt.clear);
  if (opt.viewport) gl.viewport(...opt.viewport);
  if (opt.blend) { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  prog.use();
  if (uniforms) prog.setAll(uniforms);
  gl.bindVertexArray(gl.emptyVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindVertexArray(null);
  if (opt.blend) gl.disable(gl.BLEND);
}

/* Upload a 2D canvas (text) as a premultiplied texture */
export function uploadCanvas(gl, tex, canvas) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

export const hexRGB = (h) => {
  const s = String(h || '#ffffff').replace('#', ''), f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s.padEnd(6, '0');
  const n = parseInt(f.slice(0, 6), 16);
  // layers are stacked in screen colour (as After Effects does by default), so a colour is used as picked
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
