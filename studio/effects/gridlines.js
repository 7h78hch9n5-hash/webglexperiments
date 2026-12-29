/* Grid lines: a graphic grid over the picture, like a drawing's guides: lines, dotted lines, dots or crosses, a frame, ticks and
   numbers along the edges. On the beat its cells can jump to another size and its look can switch. From the gallery's layer
   (kit/glitch.js ggDraw). Drawn with the 2D canvas, only when something about it changed. */
import { program, draw, uploadCanvas } from '../core/gl.js';
import { HEAD, pct, sl, ch, seg, px, px0, deg } from './common.js';
import { phase } from '../layers/util.js';
import { hash } from './when.js';

// uM: 0 over, 1 invert (the difference with the picture under it)
export const FS_OVER = HEAD + 'uniform sampler2D uB;\nuniform float uM, uO;\n' +
  'void main(){ vec2 p=gl_FragCoord.xy/uRes; vec4 a=texture(uTex,p), b=texture(uB,p)*uO; vec3 c=b.a>0.?b.rgb/b.a:vec3(0.);\n' +
  '  o=vec4(uM<0.5?a.rgb*(1.-b.a)+b.rgb:mix(a.rgb,abs(a.rgb-c),b.a),a.a+b.a*(1.-a.a)); }';
const STYLES = ['lines', 'dotted', 'dots', 'crosses'];
const changes = (v) => v.jump > 0 || v.sw !== 'off';

export default {
  kind: 'gridlines', name: 'Grid lines', marks: true, group: 'Graphics',
  level: (v, x) => ({ op: v.op * x }),
  rows: [
    seg('style', 'Drawn as', 'lines', [['lines', 'Lines'], ['dotted', 'Dotted'], ['dots', 'Dots'], ['crosses', 'Crosses']]),
    sl('size', 'Cell size', 8, 400, 1, 80, px0, 'The distance between lines.'),
    seg('fit', 'Cells', 'square', [['square', 'Square'], ['fit', 'Fill evenly']], 'Fill evenly: whole cells, stretched a little so lines run along the edges.'),
    sl('lw', 'Line width', 0.5, 8, 0.1, 1.5, px, '', (v) => v.style !== 'dots' || v.sw === 'style' || v.sw === 'both'),
    sl('gap', 'Dot spacing', 1, 40, 1, 6, px0, 'The gap between the dots of a dotted line.', (v) => v.style === 'dotted'),
    sl('dot', 'Mark size', 0.5, 20, 0.1, 2.5, px, 'Dots: their radius. Crosses: their arms are 2.5× this.', (v) => v.style === 'dots' || v.style === 'crosses'),
    { type: 'color', colors: [{ k: 'col', label: 'Colour', value: '#ffffff' }] },
    sl('op', 'Opacity', 0, 1, 0.01, 0.6, pct),
    seg('blend', 'Blend', 'over', [['over', 'Over'], ['invert', 'Invert']], 'Invert: the lines turn the picture under them to its opposite, so they show on light and dark alike.'),
    seg('area', 'Area', 'full', [['full', 'Full'], ['inset', 'Inset']]),
    sl('inset', 'Margin', 0, 400, 1, 48, px0, '', (v) => v.area === 'inset' || v.sw === 'area' || v.sw === 'both'),
    seg('frame', 'Frame', 'off', [['off', 'Off'], ['on', 'On']], 'A line round the grid’s area.'),
    seg('ticks', 'Edges', 'none', [['none', 'Plain'], ['ticks', 'Ticks'], ['numbers', 'Numbers'], ['both', 'Both']], 'At each line, along the edges: outside an inset grid, inside a full one.'),
    sl('num', 'Number size', 6, 40, 1, 14, px0, '', (v) => v.ticks === 'numbers' || v.ticks === 'both'),
    sl('drift', 'Drift', 0, 300, 1, 0, (v) => (v ? Math.round(v) + ' px/s' : 'still'), 'The grid slides along by itself.'),
    sl('dir', 'Direction', 0, 360, 1, 0, deg, '0°: to the right, 90°: down.', (v) => v.drift > 0),
    sl('jump', 'Size jumps', 0, 1, 0.01, 0, (v) => (v ? pct(v) : 'off'), 'On a change the cell size jumps (from half as big to twice as big at 100%) and holds until the next.'),
    seg('sw', 'On a change', 'off', [['off', 'Stays'], ['style', 'Style'], ['area', 'Inset and full'], ['both', 'Both']], 'Style: switches to another of Lines, Dotted, Dots, Crosses.'),
    ch('every', 'Changes every', '4', [['0.5', '½ beat'], ['1', 'Beat'], ['2', '2 beats'], ['4', 'Bar'], ['8', '2 bars'], ['16', '4 bars']], '', changes),
    sl('chance', 'Chance', 0, 1, 0.01, 1, pct, 'Of those, the share that really change.', changes),
  ],
  create(host) {
    const gl = host.gl, prog = program(gl, FS_OVER, 'gridlines'), tex = gl.createTexture(), cv = document.createElement('canvas'), g = cv.getContext('2d'), X = phase(), Y = phase();
    let was = '';
    function paint(w, h, u, v, style, area, mult, ox, oy) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
      const ins = area === 'inset' ? v.inset * u : 0, aw = w - 2 * ins, ah = h - 2 * ins;
      if (aw < 4 || ah < 4) return;
      const cs = Math.max(4, v.size * u * mult); let cx = cs, cy = cs;
      if (v.fit === 'fit') { cx = aw / Math.max(1, Math.round(aw / cs)); cy = ah / Math.max(1, Math.round(ah / cs)); }
      const md = (a, n) => ((a % n) + n) % n, bx = ins + md(aw, cx) / 2, by = ins + md(ah, cy) / 2, xs = [], ys = [];   // the grid centred in its area
      for (let x = ins + md(bx - ins + ox, cx); x <= ins + aw + 0.5; x += cx) xs.push(x);
      for (let y = ins + md(by - ins + oy, cy); y <= ins + ah + 0.5; y += cy) ys.push(y);
      const lw = Math.max(0.5, v.lw * u), mk = Math.max(0.5, v.dot * u);
      g.strokeStyle = g.fillStyle = v.col; g.lineWidth = lw; g.lineCap = 'butt';
      g.save(); g.beginPath(); g.rect(ins, ins, aw, ah); g.clip(); g.beginPath();
      if (style === 'lines' || style === 'dotted') {
        if (style === 'dotted') { g.setLineDash([0.01, v.gap * u + lw]); g.lineCap = 'round'; }
        xs.forEach((x) => { g.moveTo(x, ins); g.lineTo(x, ins + ah); });
        ys.forEach((y) => { g.moveTo(ins, y); g.lineTo(ins + aw, y); });
        g.stroke(); g.setLineDash([]); g.lineCap = 'butt';
      } else if (style === 'dots') { xs.forEach((x) => ys.forEach((y) => { g.moveTo(x + mk, y); g.arc(x, y, mk, 0, 6.2832); })); g.fill(); }
      else { const a = mk * 2.5; xs.forEach((x) => ys.forEach((y) => { g.moveTo(x - a, y); g.lineTo(x + a, y); g.moveTo(x, y - a); g.lineTo(x, y + a); })); g.stroke(); }
      g.restore();
      if (v.frame === 'on') { const q = Math.max(lw, 1); g.lineWidth = q; g.strokeRect(ins + q / 2, ins + q / 2, aw - q, ah - q); g.lineWidth = lw; }
      const tk = v.ticks; if (tk === 'none') return;
      const tl = 8 * u, out = ins > 0 ? -1 : 1, fs = v.num * u, lab = (k) => String(((k % 100) + 100) % 100).padStart(2, '0');
      if (tk !== 'numbers') {
        g.beginPath();
        xs.forEach((x) => { g.moveTo(x, ins); g.lineTo(x, ins + out * tl); g.moveTo(x, ins + ah); g.lineTo(x, ins + ah - out * tl); });
        ys.forEach((y) => { g.moveTo(ins, y); g.lineTo(ins + out * tl, y); g.moveTo(ins + aw, y); g.lineTo(ins + aw - out * tl, y); });
        g.stroke();
      }
      if (tk !== 'ticks') {
        g.font = fs + 'px Menlo, Monaco, "Courier New", monospace'; g.textBaseline = 'middle'; g.textAlign = 'center';
        const gap = (tk === 'both' ? tl : 0) + 4 * u;
        xs.forEach((x) => { if (x > ins + fs && x < ins + aw - fs) g.fillText(lab(Math.round((x - bx - ox) / cx)), x, ins + out * (gap + fs * 0.6)); });
        g.textAlign = out < 0 ? 'right' : 'left';
        ys.forEach((y) => { if (y > ins + fs && y < ins + ah - fs) g.fillText(lab(Math.round((y - by - oy) / cy)), ins + out * gap, y); });
      }
    }
    return {
      render(src, dst, f, v) {
        const a = v.dir * Math.PI / 180, ox = X.step(f, Math.cos(a) * v.drift) * f.unit, oy = Y.step(f, Math.sin(a) * v.drift) * f.unit;
        let k = Math.floor(f.beats / (+v.every || 4) + 1e-4); for (let i = 0; i < 64 && hash(k, 31) >= v.chance; i++) k--;   // the last change
        const on = changes(v), mult = on && v.jump > 0 ? Math.max(0.25, 1 - 0.5 * v.jump + hash(k, 32) * 1.5 * v.jump) : 1;
        // another style each time: a step of 1 to 3 along the list from the one before, worked out from the number alone
        const st = v.sw === 'style' || v.sw === 'both' ? STYLES[((k % 4) + 4 + (hash(Math.floor(k / 4), 33) < 0.5 ? 0 : 2)) % 4] : v.style;
        const area = v.sw === 'area' || v.sw === 'both' ? (hash(k, 34) < 0.5 ? 'inset' : 'full') : v.area;
        const key = [src.w, src.h, st, area, mult, ox.toFixed(2), oy.toFixed(2), v.size, v.fit, v.lw, v.gap, v.dot, v.col, v.inset, v.frame, v.ticks, v.num].join();
        if (key !== was) { was = key; paint(src.w, src.h, f.unit, v, st, area, mult, ox, oy); uploadCanvas(gl, tex, cv); }
        draw(gl, prog, dst, { uTex: { tex: src.tex }, uB: { tex }, uRes: [src.w, src.h], uM: v.blend === 'invert' ? 1 : 0, uO: v.op });
      },
      dispose() { gl.deleteTexture(tex); },
    };
  },
};
