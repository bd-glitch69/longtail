// LONG/TAIL: how finely a picture is drawn. The scenes are laid out on a small grid (480 by 270 for the river) and the scenery is painted in whole squares of it, so it stays pixel art at any size;
// a boat is drawn from curves, so on a finer canvas it is a finer boat. The canvas is made as fine as the screen can show, up to four times the grid, and gives some back if the pictures come slowly.
// Nothing here is read by the race itself.
const KEY = 'longtail.lowres';
export const lowPicture = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
export const setLowPicture = (low) => { try { localStorage.setItem(KEY, low ? '1' : '0'); } catch (e) { /* only for this visit */ } };
const phone = () => Math.min(screen.width, screen.height) < 600;
let cap = 4, ema = 0.016, slow = 0;
/** Told how long each picture took. Three seconds or so of slow ones and everything is drawn a step coarser for the rest of the visit, never below double. True when that has just happened. */
export function felt(dt) {
  if (!(dt > 0) || dt >= 0.08) return false; /* the tab was away */
  ema += (dt - ema) * 0.05; slow = ema > 1 / 38 ? slow + 1 : 0; if (slow < 90 || cap <= 2) return false;
  slow = 0; ema = 0.016; cap--; return true;
}
const pick = (scale, most) => (lowPicture() ? 1 : Math.max(2, Math.min(cap, most, Math.ceil(scale * (window.devicePixelRatio || 1) - 0.05))));
/** For the race, which fills the window. */
export const raceFine = (w, h) => pick(Math.max(window.innerWidth / w, window.innerHeight / h), phone() ? 3 : 4);
/** Get a canvas ready to be drawn on in its own small units: { x: the context, w, h: the size in those units }. Its width and height attributes in the page are the units. */
export function sharp(cv, w = 0, h = 0) {
  if (!cv.sharpW || (w && (cv.sharpW !== w || cv.sharpH !== h))) { cv.sharpW = w || cv.width; cv.sharpH = h || cv.height; cv.sharpAt = 0; }
  const now = performance.now(); w = cv.sharpW; h = cv.sharpH;
  if (!cv.sharpAt || now - cv.sharpAt > 400) { cv.sharpAt = now; const sc = Math.max((cv.clientWidth || w) / w, (cv.clientHeight || h) / h), n = pick(sc, phone() ? 3 : 4);
    if (cv.width !== w * n || cv.height !== h * n) { cv.width = w * n; cv.height = h * n; } cv.sharpN = n; cv.style.imageRendering = n > 1 ? 'auto' : ''; }
  const x = cv.getContext('2d'); x.setTransform(cv.sharpN, 0, 0, cv.sharpN, 0, 0); x.imageSmoothingEnabled = false; return { x, w, h };
}
