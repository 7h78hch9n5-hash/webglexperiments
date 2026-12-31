/* Typefaces and marks of your own, for type in the studio (Captions). A typeface file is kept in this browser and offered in every composition;
   a logo (an SVG or a picture) is kept the same way and named by whatever uses it. Both only live in this browser: elsewhere the usual typeface shows. */
import { keep, fetchKept } from './sound.js';

const LIST = 'studio-fonts', faces = new Map(), logos = new Map(), heard = new Set();
const read = () => { try { return JSON.parse(localStorage.getItem(LIST)) || []; } catch (e) { return []; } };
const write = (l) => { try { localStorage.setItem(LIST, JSON.stringify(l)); } catch (e) {} };
const tell = () => heard.forEach((fn) => fn());
const newId = () => Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
/* fn is called when a typeface or a logo has arrived, or the list changed; gives back a way to stop */
export const onFiles = (fn) => { heard.add(fn); return () => heard.delete(fn); };
export const isFont = (f) => /\.(ttf|otf|woff2?)$/i.test(f.name || '') || /^font\//.test(f.type || '');
export const fonts = read;

async function openFont(id, blob) {
  // one file stands for every weight, so the browser never fakes a bold
  const face = new FontFace('own-' + id, await blob.arrayBuffer(), { weight: '100 900' });
  await face.load(); document.fonts.add(face); return 'own-' + id;
}
export async function addFont(file) {
  const id = newId(), name = file.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim() || 'My typeface';
  const family = await openFont(id, file);                        // throws when it is not a typeface
  faces.set(id, { family }); await keep('font:' + id, file); write(read().concat({ id, name })); tell(); return id;
}
/* the family's name once it is there, else '' (and it is fetched) */
export function family(id) {
  if (!id) return ''; let q = faces.get(id);
  if (!q) { faces.set(id, q = { family: '' }); q.wait = fetchKept('font:' + id).then((b) => b && openFont(id, b)).then((n) => { q.family = n || ''; q.none = !n; tell(); }).catch(() => { q.none = true; tell(); }); }
  return q.family;
}

export async function addLogo(file) { const id = newId(); await openLogo(id, file); await keep('logo:' + id, file); tell(); return id; }
async function openLogo(id, blob) {
  const u = URL.createObjectURL(blob), im = new Image();
  try { await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('not a picture')); im.src = u; }); } catch (e) { URL.revokeObjectURL(u); throw e; }
  // drawn once, large, so that it stays crisp and only what is drawn counts (a wide empty edge is cut off)
  const w = im.naturalWidth || 512, h = im.naturalHeight || 512, k = 1400 / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('empty');
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, -x0, -y0);
  logos.set(id, { pic: o, ink: null, col: '' });
}
/* the logo as a canvas, in one colour (col) or its own (''), or null while there is none */
export function logo(id, col) {
  if (!id) return null; let q = logos.get(id);
  if (!q) { logos.set(id, q = { pic: null }); q.wait = fetchKept('logo:' + id).then((b) => { if (!b) throw 0; return openLogo(id, b); }).then(tell).catch(() => { q.none = true; tell(); }); }
  if (!q.pic || !col) return q.pic;
  if (q.col !== col) { const c = q.ink || document.createElement('canvas'); c.width = q.pic.width; c.height = q.pic.height; const g = c.getContext('2d'); g.drawImage(q.pic, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); q.ink = c; q.col = col; }
  return q.ink;
}
/* what is still on its way, for a render to wait for */
export const arriving = (ids, logoId) => Promise.all(ids.filter(Boolean).map((id) => { family(id); return faces.get(id).wait; }).concat(logoId ? [(logo(logoId), logos.get(logoId).wait)] : []));
export const missing = (id, kind) => { const q = (kind === 'logo' ? logos : faces).get(id); return !!(q && q.none); };
