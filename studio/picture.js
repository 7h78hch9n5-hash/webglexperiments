/* The picture in a window of its own, for a second screen: nothing but the picture, drawn at the composition's full size.
   Double-click (or F) in it: full screen. It follows the studio's own window, which has to stay visible: a browser stops drawing
   a page that is hidden behind another. */
let win = null, cv = null, g = null;
const open = () => win && !win.closed && cv;

export async function openPicture(say) {
  if (open()) { win.focus(); return; }
  win = window.open('', 'studio-picture', 'popup,width=960,height=540');
  if (!win) { say('The browser blocked the window. Allow pop-ups for this page and press it again.'); return; }
  const d = win.document; d.title = 'Picture'; d.body.textContent = '';
  d.body.style.cssText = 'margin:0;background:#000;overflow:hidden;cursor:none;height:100vh';
  cv = d.createElement('canvas'); cv.style.cssText = 'width:100vw;height:100vh;object-fit:contain;display:block'; d.body.appendChild(cv); g = cv.getContext('2d', { alpha: false });
  const tip = d.createElement('div'); tip.textContent = 'Drag this window to the other screen, then double-click for full screen'; tip.style.cssText = 'position:fixed;left:50%;bottom:32px;transform:translateX(-50%);font:14px system-ui;color:#fff;background:rgba(0,0,0,.6);padding:8px 14px;border-radius:999px;transition:opacity .6s;white-space:nowrap';
  d.body.appendChild(tip); const hide = () => { tip.style.opacity = 0; }; setTimeout(hide, 6000);
  const full = () => { hide(); if (d.fullscreenElement) d.exitFullscreen(); else d.documentElement.requestFullscreen().catch(() => {}); };
  d.addEventListener('dblclick', full); d.addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'F') full(); });
  win.addEventListener('pagehide', () => { cv = null; });
  // onto the second screen by itself, if the browser may tell where that is (it asks once)
  if (window.getScreenDetails && screen.isExtended) {
    try { const s = await window.getScreenDetails(), o = s.screens.find((x) => x !== s.currentScreen); if (o && open()) { win.moveTo(o.availLeft, o.availTop); win.resizeTo(o.availWidth, o.availHeight); tip.textContent = 'Double-click for full screen'; } } catch (e) { /* not allowed: the person drags it */ }
  }
}
addEventListener('pagehide', () => { if (win && !win.closed) win.close(); });
/* the size it wants, or null while there is none */
export const pictureSize = (comp) => (open() ? { w: comp.w, h: comp.h } : null);
/* that part of the studio's canvas, into the window (right after drawing it) */
export function sendPicture(from, x, y, w, h) {
  if (!open()) return;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  g.drawImage(from, x, y, w, h, 0, 0, w, h);
}
