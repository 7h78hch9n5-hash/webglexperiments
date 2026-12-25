/* Text: type set on a 2D canvas the size of the picture, drawn already moved and turned so it stays crisp at any size.
   Sizes are pixels at 1080 high (a 4K render keeps the same look). */
import { uploadCanvas } from '../core/gl.js';

const FONTS = {
  sans: 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
  grotesk: '"Archivo", "Helvetica Neue", Helvetica, Arial, sans-serif',
  narrow: '"Archivo Narrow", "Arial Narrow", "Helvetica Neue Condensed", sans-serif-condensed, sans-serif',
  serif: '"Iowan Old Style", "Times New Roman", Georgia, serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};

// a typeface that arrives after the first drawing redraws the text
let fontsSeen = 0;
if (document.fonts) document.fonts.addEventListener('loadingdone', () => { fontsSeen++; });

export default {
  kind: 'text', name: 'Text', ownsTransform: true,
  create(host) {
    const gl = host.gl, cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    const tex = gl.createTexture();
    let key = '', box = { w: 0, h: 0 };
    const inst = {
      /* the click test for selecting on the picture: inside the block of text (layer pixels at 1080, round its middle) */
      hit(x, y) { return Math.abs(x) <= box.w / 2 + 12 && Math.abs(y) <= box.h / 2 + 12; },
      tabs: [{ id: 'text', name: 'Text', groups: [
        { name: 'Words', flat: true, rows: [
          { k: 'text', type: 'text', label: 'Text', value: 'SIGNAL', multiline: true, maxLength: 400, tip: 'What the layer says. A new line in the box is a new line on screen.' },
        ] },
        { name: 'Type', open: true, rows: [
          { k: 'font', type: 'chips', label: 'Typeface', value: 'grotesk', options: [['sans', 'System'], ['grotesk', 'Grotesk'], ['narrow', 'Narrow'], ['serif', 'Serif'], ['mono', 'Mono']] },
          { k: 'weight', label: 'Weight', min: 100, max: 900, step: 100, value: 700, format: (v) => String(Math.round(v)) },
          { k: 'italic', type: 'chips', label: 'Italic', value: false, options: [[false, 'Off'], [true, 'On']] },
          { k: 'size', label: 'Size', min: 6, max: 800, step: 1, value: 160, format: (v) => Math.round(v) + ' px', tip: 'Height of the letters, in pixels at 1080 high.' },
          { k: 'track', label: 'Letter spacing', min: -200, max: 1000, step: 5, value: 0, format: (v) => Math.round(v) + ' ‰', tip: 'Space added between letters, in thousandths of the type size.' },
          { k: 'lead', label: 'Line height', min: 0.6, max: 3, step: 0.01, value: 1.05, format: (v) => v.toFixed(2) + '×' },
          { k: 'align', type: 'chips', label: 'Align', value: 'center', options: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']] },
          { k: 'case', type: 'chips', label: 'Case', value: 'as', options: [['as', 'As typed'], ['upper', 'Capitals'], ['lower', 'Small']] },
        ] },
        { name: 'Colour', open: true, rows: [
          { type: 'color', colors: [{ k: 'fill', label: 'Fill', value: '#ffffff' }, { k: 'line', label: 'Outline', value: '#ffffff' }] },
          { k: 'fillOn', type: 'chips', label: 'Fill', value: true, options: [[true, 'On'], [false, 'Off']] },
          { k: 'outline', label: 'Outline', min: 0, max: 20, step: 0.25, value: 0, format: (v) => (v ? v.toFixed(2) + ' px' : 'off') },
        ] },
      ] }],
      resize(W, H) { cv.width = W; cv.height = H; key = ''; },
      render(out, f) {
        const v = host.values, xf = f.xf;
        const k = JSON.stringify([v.text, v.font, v.weight, v.italic, v.size, v.track, v.lead, v.align, v.case, v.fill, v.line, v.fillOn, v.outline, xf.px, xf.py, xf.k, xf.r, f.W, f.H, fontsSeen]);
        if (k !== key) {
          key = k;
          if (cv.width !== f.W || cv.height !== f.H) { cv.width = f.W; cv.height = f.H; }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, cv.width, cv.height);
          const r = xf.r * Math.PI / 180, c = Math.cos(r) * xf.k, s = Math.sin(r) * xf.k;
          ctx.setTransform(c, s, -s, c, xf.px, xf.py);
          let text = String(v.text == null ? '' : v.text);
          if (v.case === 'upper') text = text.toUpperCase(); else if (v.case === 'lower') text = text.toLowerCase();
          const lines = text.split('\n'), size = +v.size || 1;
          ctx.font = (v.italic ? 'italic ' : '') + (v.weight | 0) + ' ' + size + 'px ' + (FONTS[v.font] || FONTS.sans);
          if ('letterSpacing' in ctx) ctx.letterSpacing = (size * (+v.track || 0) / 1000) + 'px';
          ctx.textAlign = v.align === 'left' ? 'left' : v.align === 'right' ? 'right' : 'center';
          ctx.textBaseline = 'middle';
          const lh = size * (+v.lead || 1), y0 = -(lines.length - 1) * lh / 2;
          // left and right aligned blocks still sit round the layer's position: measured, then shifted by half the widest line
          let wMax = 0; lines.forEach((l) => { wMax = Math.max(wMax, ctx.measureText(l).width); });
          const x = v.align === 'left' ? -wMax / 2 : v.align === 'right' ? wMax / 2 : 0;
          box = { w: wMax, h: lines.length * lh };
          ctx.lineJoin = 'round';
          lines.forEach((l, i) => {
            const y = y0 + i * lh;
            if (v.fillOn !== false) { ctx.fillStyle = v.fill || '#fff'; ctx.fillText(l, x, y); }
            if (+v.outline > 0) { ctx.strokeStyle = v.line || '#fff'; ctx.lineWidth = +v.outline; ctx.strokeText(l, x, y); }
          });
          uploadCanvas(gl, tex, cv);
        }
        host.engine.blit(tex, out);
      },
      dispose() { gl.deleteTexture(tex); },
    };
    return inst;
  },
};
