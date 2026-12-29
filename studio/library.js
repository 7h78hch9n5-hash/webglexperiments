/* The gallery in the left panel: every experiment, building block and effect as a picture.

   Layers: click adds one above the selected layer; dragged onto the timeline it lands where it is dropped (between two rows, starting
   at that beat); dragged onto the picture it goes on top.
   Effects: click makes it a layer of its own (an Effects layer named after it) above the selected one; dragged onto a layer (its row
   or the picture) it goes on that layer only; dragged onto an empty part of the timeline its own layer starts there.
   (Touch: tap to add; a finger that moves scrolls the list.)

   Pictures: an experiment shows its gallery thumbnail (experiments/<slug>/thumb.jpg), the rest studio/thumbs/<kind>.jpg, made by
   `npm run studio-thumbs`. A new layer kind made from an experiment gives its `slug`, and turns up here by itself. */

const BASICS = ['text', 'shape', 'light', 'video', 'adjust'];          // building blocks; every other kind of layer is an experiment
const SLUGS = { plasma: 'plasma-drift', ribbon: 'ribbon-light', leaks: 'light-leaks', fluid: 'fluid-noise', ember: 'ember-blocks',
  eternal: 'eternal-recurrence', particles: 'particle-field', voids: 'voids-ii', words: 'word-field' };
const slugOf = (kind, def) => def.slug || SLUGS[kind] || kind;
const thumbOf = (kind, def) => BASICS.includes(kind) ? 'thumbs/' + kind + '.jpg' : '../experiments/' + slugOf(kind, def) + '/thumb.jpg';
const fileOf = (n) => String(n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset';
/* the picture of one of a layer's presets: the one its gallery page has (npm run preset-thumbs), named as kit/render.js names them */
export const presetPic = (kind, def, name) => BASICS.includes(kind) ? null : '../experiments/' + slugOf(kind, def) + '/presets/' + fileOf(name) + '.jpg';

/* T = { LAYERS, EFFECTS, FX_GROUPS, addLayer(kind, place), addFx(kind, target), target() → { name }, tl(), pickAt(x, y) → layer or null, nameOf(layer) } */
export function createLibrary(T) {
  const notes = [];

  function section(d, title) {
    if (title) { const h = document.createElement('div'); h.className = 'lib-h'; h.textContent = title; d.appendChild(h); }
    const g = document.createElement('div'); g.className = 'lib-grid'; d.appendChild(g); return g;
  }
  function tile(g, item) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lib-tile'; b.dataset.kind = item.kind; b.title = item.title;
    const p = document.createElement('span'); p.className = 'lib-pic';
    const im = document.createElement('img'); im.loading = 'lazy'; im.decoding = 'async'; im.alt = ''; im.draggable = false;
    im.onerror = () => { im.remove(); p.classList.add('none'); p.textContent = item.name.slice(0, 1); };
    im.src = item.src; p.appendChild(im);
    const n = document.createElement('span'); n.className = 'lib-n'; n.textContent = item.name;
    b.append(p, n); g.appendChild(b);
    hold(b, item);
  }
  const add = (item, place) => (item.fx ? T.addFx(item.kind, place) : T.addLayer(item.kind, place));

  /* a tile: a click adds, a drag carries it */
  function hold(b, item) {
    let dragged = false;
    b.addEventListener('click', (e) => { if (dragged) { dragged = false; e.preventDefault(); return; } add(item, null); });
    b.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.button || e.pointerType === 'touch') return;
      const x0 = e.clientX, y0 = e.clientY; let ghost = null, spot = null, seen = 0;
      const look = (ev) => {
        spot = T.tl().dropAt(ev.clientX, ev.clientY, !!item.fx);
        if (!spot && T.overPicture(ev.clientX, ev.clientY)) {
          const L = item.fx ? T.pickAt(ev.clientX, ev.clientY) : null;
          spot = item.fx ? (L ? { on: L, text: 'On ' + L.name } : { layerAt: 0, index: Infinity, text: 'Its own layer, on top' }) : { index: Infinity, text: 'On top' };
        }
        ghost.lastChild.textContent = spot ? spot.text : item.name; ghost.classList.toggle('ok', !!spot);
      };
      const mv = (ev) => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
          dragged = true; b.setPointerCapture(ev.pointerId);
          ghost = document.createElement('div'); ghost.className = 'lib-ghost';
          ghost.append(b.querySelector('.lib-pic').cloneNode(true), document.createElement('span')); document.body.appendChild(ghost);
        }
        ghost.style.transform = 'translate(' + (ev.clientX + 12) + 'px,' + (ev.clientY + 12) + 'px)';
        if (ev.timeStamp - seen > 40) { seen = ev.timeStamp; look(ev); }
      };
      const end = (ev) => {
        ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => b.removeEventListener(t, t === 'pointermove' ? mv : end));
        removeEventListener('keydown', esc, true);
        if (!ghost) return;
        if (ev.type === 'pointerup') look(ev); else spot = null;
        ghost.remove(); T.tl().dropAt(null);
        if (spot) add(item, spot);
        setTimeout(() => { dragged = false; }, 0);                    // (the click that follows a drag is not a click)
      };
      const esc = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); end(ev); } };
      b.addEventListener('pointermove', mv); b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
      addEventListener('keydown', esc, true);
    });
  }

  function buildLayers(d) {
    d.className = 'lib';
    const kinds = Object.keys(T.LAYERS), title = (k) => 'Add ' + T.LAYERS[k].name + ' (or drag it onto the timeline)';
    const put = (g, k) => tile(g, { kind: k, name: T.LAYERS[k].name, src: thumbOf(k, T.LAYERS[k]), title: title(k) });
    const a = section(d, 'Building blocks'); a.classList.add('small'); BASICS.filter((k) => T.LAYERS[k]).forEach((k) => put(a, k));
    const x = section(d, 'Experiments'); kinds.filter((k) => !BASICS.includes(k)).forEach((k) => put(x, k));
  }
  function buildEffects(d) {
    d.className = 'lib';
    const n = document.createElement('div'); n.className = 'lib-to'; d.appendChild(n); notes.push(n); api.refresh();
    T.FX_GROUPS.forEach((name) => {
      const ks = Object.keys(T.EFFECTS).filter((k) => (T.EFFECTS[k].group || 'Light') === name); if (!ks.length) return;
      const g = section(d, name); g.classList.add('small');
      ks.forEach((k) => tile(g, { fx: true, kind: k, name: T.EFFECTS[k].name, src: 'thumbs/fx-' + k + '.jpg', title: 'Add ' + T.EFFECTS[k].name + ' (or drag it onto a layer)' }));
    });
  }

  const api = {
    tabs: [
      { id: 'gallery', name: 'Layers', groups: [{ name: 'Layers', flat: true, rows: [{ type: 'custom', build: buildLayers }] }] },
      { id: 'gallery-fx', name: 'Effects', groups: [{ name: 'Effects', flat: true, rows: [{ type: 'custom', build: buildEffects }] }] },
    ],
    /* where a clicked effect goes */
    refresh() { const t = 'A click makes it a layer of its own, ' + T.target() + '. Drag it onto a layer to change only that one.'; notes.forEach((n) => { if (n.textContent !== t) n.textContent = t; }); },
  };
  return api;
}
