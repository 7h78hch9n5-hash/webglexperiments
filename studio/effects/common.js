/* What the effects share: the head of a one-pass shader, the spectrum, and the way light is laid over a picture that may have
   see-through parts. Every picture holds premultiplied colour (rgb already times alpha). */
export const HEAD = '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uRes;\nout vec4 o;\n';
// the colours of light, t 0 (red) .. 1 (violet), the gallery's one spectrum (kit/gallery.js Confluence.glsl.spectrum)
export const SPECTRUM = 'vec3 spectrum(float t){ return clamp(vec3(1.5-abs(t*4.-1.), 1.5-abs(t*4.-2.), 1.5-abs(t*4.-3.)),0.,1.); }\n';
// light a (already times strength) laid over c as a soft screen; where the picture was see-through it becomes as opaque as it is bright
export const LAY = 'vec4 layLight(vec4 c, vec3 a){ vec3 l=1.-exp(-max(a,0.)); return vec4(c.rgb+l*(1.-clamp(c.rgb,0.,1.)), clamp(c.a+max(l.r,max(l.g,l.b)),0.,1.)); }\n';
/* On type and lines alone (f.ink, core/engine.js runFx) "the bright parts" is the wrong question: black ink has none, and thin letters are little light.
   There the ink itself is spread, as the colour it has: a = that, premultiplied, times strength; laid under the ink. t = Tint (white: its own colour) */
export const INK = 'uniform float uInk;\nvec4 layInk(vec4 c, vec4 a, vec3 t){ float k=1.-exp(-max(a.a,0.)); vec3 q=a.a>1e-5?clamp(a.rgb/a.a,0.,1.):vec3(0.); if(min(t.r,min(t.g,t.b))<0.995) q=t; return c+vec4(q,1.)*k*(1.-clamp(c.a,0.,1.)); }\n';
// a number 0..1 from a cell, the same every time
export const HASH = 'float hh(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }\nfloat h1(float n){ return fract(sin(n*127.1+311.7)*43758.5453); }\n';
export const pct = (v) => Math.round(v * 100) + '%';
export const offOr = (f) => (v) => (v ? f(v) : 'off');
export const px = (v) => (+v).toFixed(1) + ' px';
export const deg = (v) => Math.round(v) + '°';
export const f2 = (v) => (+v).toFixed(2);
/* a slow, even sway for "Moves" (on the clock, so it repeats) */
export const sway = (t, a, b) => Math.sin(t * a + b);
/* short forms for rows */
export const sl = (k, label, min, max, step, value, format, tip, when) => { const r = { k, label, min, max, step, value, format }; if (tip) r.tip = tip; if (when) r.when = when; return r; };
export const ch = (k, label, value, options, tip, when) => { const r = { k, type: 'chips', label, value, options }; if (tip) r.tip = tip; if (when) r.when = when; return r; };
export const seg = (...a) => Object.assign(ch(...a), { seg: true });
export const sub = (text) => ({ type: 'sub', text });
export const secs = (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
export const times = (v) => (+v).toFixed(2) + '×';
export const px0 = (v) => Math.round(v) + ' px';
