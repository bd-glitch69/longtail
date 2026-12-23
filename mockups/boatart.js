// WHAT THE BOAT IS MADE OF AND WHAT SHE CARRIES: the painted pieces for her side, her propeller, the art on her and the things aboard (artbench/pieces/), handed to src/render.js. Until they are here, or where
// they will not come, she is drawn plain as before. Looks only: nothing here is read by the race.
import { finish, keyOf } from '../artbench/kit.js';
import { inferPropId } from '../src/audio-profiles.js';
import { setBoatArt } from '../src/render.js';
import { piecesReady } from './enginepic.js';
import { shrinkPart } from './enginesizes.js';

let P = null; piecesReady().then((p) => { P = p; });

// ---- a piece in its paint, at the sizes it has been wanted in
const kept = new Map();
function dyed(p, skin) { const f = skin && finish(skin), brass = finish('brass'), d = new Uint8ClampedArray(p.d); if (!f) return d;
  for (let i = 0; i < d.length; i += 4) { const k = d[i + 3] && keyOf(d[i], d[i + 1], d[i + 2]); if (!k) continue; const q = i >> 2, x = q % p.w, y = (q / p.w) | 0, c = (k[0] === 2 ? brass : f)(k[1], y / p.h, x, y); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
  return d; }
/** The canvas of a piece at the size next above k (screen pixels to a painted one), or null. */
function shot(name, skin, k) {
  const p = P && P[name]; if (!p) return null; const id = name + '|' + (skin || ''); let e = kept.get(id);
  if (e) { kept.delete(id); kept.set(id, e); } else { e = { d: dyed(p, skin), at: [] }; kept.set(id, e); while (kept.size > 60) kept.delete(kept.keys().next().value); }
  const i = k > 0.5 ? 0 : k > 0.25 ? 1 : 2; if (e.at[i]) return e.at[i]; const z = [1, 0.5, 0.25][i], w = Math.ceil(p.w * z), h = Math.ceil(p.h * z), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').putImageData(new ImageData(i ? shrinkPart(e.d, p.w, p.h, z, 0, 0, w, h) : e.d, w, h), 0, 0); return (e.at[i] = cv);
}
/** A piece put down in her own metres, y up: (x, y) is where its point (ax, ay), counted 0 to 1 from the top left, goes; w and h its size; a: turned by this much. */
function put(ctx, name, fine, x, y, w, h, ax = 0.5, ay = 1, a = 0, skin = '') {
  const p = P && P[name], q = p && shot(name, skin, fine * w / p.w); if (!q) return false; const sm = ctx.imageSmoothingEnabled; ctx.save(); ctx.translate(x, y); if (a) ctx.rotate(a); ctx.scale(1, -1); ctx.imageSmoothingEnabled = fine * w / p.w < 1; ctx.drawImage(q, -ax * w, -ay * h, w, h); ctx.imageSmoothingEnabled = sm; ctx.restore(); return true;
}
/** A strip laid along her side from u0 to u1, bent to her shape: lo(u) and hi(u) are its edges, tall a painted strip's height in metres (its length follows). */
function lay(ctx, name, fine, X, lo, hi, u0, u1, tall, skin) {
  const p = P && P[name], k = tall / (p ? p.h : 1), q = p && shot(name, skin, fine * k); if (!q) return false; const len = p.w * k, du = len / (X(1) - X(0)), sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = fine * k < 1;
  const N = 4; for (let u = u0, i = 0; u < u1 - 1e-6; u += du / N, i++) { const part = Math.min(1 / N, (u1 - u) / du), from = (i % N) / N, v = u + du * part, x0 = X(u), x1 = X(v), y0 = lo(u), y1 = lo(v), h = (hi(u) - y0 + hi(v) - y1) / 2, lap = 0.6 / fine; ctx.save(); ctx.transform(1, (y1 - y0) / (x1 - x0), 0, 1, x0, y0); ctx.scale(1, -1); ctx.drawImage(q, q.width * from, 0, q.width * part, q.height, 0, -h, x1 - x0 + lap, h); ctx.restore(); }
  ctx.imageSmoothingEnabled = sm; return true;
}

// ---- what does not change from one picture to the next is painted once for each boat, at the size next above the one wanted, and after that only put in place
const DONE = new WeakMap(), STEP = Math.SQRT2;
function once(ctx, b, name, sig, fine, [x0, y0, x1, y1], draw) {
  let m = DONE.get(b); if (!m) DONE.set(b, (m = new Map())); let q = m.get(name); if (!q || q.sig !== sig) m.set(name, (q = { sig, at: new Map() })); const e = Math.min(Math.ceil(Math.log(fine) / Math.log(STEP)), Math.floor(Math.log(2400 / (x1 - x0)) / Math.log(STEP))), z = Math.pow(STEP, e); let cv = q.at.get(e);
  if (!cv) { cv = document.createElement('canvas'); cv.width = Math.ceil((x1 - x0) * z); cv.height = Math.ceil((y1 - y0) * z); const c = cv.getContext('2d'); c.scale(z, -z); c.translate(-x0, -y1); draw(c, z); q.at.set(e, cv); while (q.at.size > 3) q.at.delete(q.at.keys().next().value); }
  const sm = ctx.imageSmoothingEnabled; ctx.save(); ctx.translate(x0, y1); ctx.scale(1 / z, -1 / z); ctx.imageSmoothingEnabled = true; ctx.drawImage(cv, 0, 0); ctx.imageSmoothingEnabled = sm; ctx.restore();
}

const colour = (c) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : '#8a94a0'), GILT = { brass: 1, tug: 1 };
setBoatArt({
  has: () => !!P, put,
  /** Her side: planks, sheet, poles or weave, in her own colour. path(c) draws the outline of the hull. */
  side(ctx, b, fine, X, ky, FB, path) {
    if (fine < 13 || !P) return; const m = b.spec.hullMat || 'teak', n = P['hull-' + m] ? m : 'teak', skin = (/alu|glass|carbon/.test(n) ? 'paint' : 'matte') + colour(b.spec.livery.hull);
    once(ctx, b, 'side', n + skin, fine, [X(0) - 0.4, -0.15, X(1) + 0.9, ky(1) + FB + 0.6], (c, z) => { path(c); c.clip(); lay(c, 'hull-' + n, z, X, ky, (u) => ky(u) + FB, -0.04, 1, FB, skin);
      const s = shot('hull-' + n, skin, z * FB / 32); c.save(); c.transform(1, 1.05, 0, 1, X(1) - 0.01, ky(1)); c.scale(1, -1); c.drawImage(s, 0, -FB, FB * 2, FB); c.restore(); }); // and on up the prow
  },
  /** A painted border along her side. */
  border(ctx, b, fine, name, X, lo, hi, u0, u1, tall) { once(ctx, b, 'border', name, fine, [X(u0) - 0.1, -0.15, X(u1) + 0.1, hi(u1) + 0.3], (c, z) => lay(c, name, z, X, lo, hi, u0, u1, tall, '')); },
  /** The propeller from the side: R across the blades, turn 0 to 1 how far they have come round, left: the share of its blades it still has. */
  prop(ctx, b, fine, x, y, R, a, turn, blur, left) {
    if (!P || fine * R < 4) return false; const id = inferPropId(b.spec), n = P['prop-' + id] ? id : 'brass', skin = GILT[n] ? '' : 'chrome', p = P['prop-' + n], q = shot('prop-' + n, skin, fine * R / 14); if (!q) return false; const k = R / 14, w = p.w * k, c = Math.cos(turn * 6.2832), h = p.h * k * (0.34 + 0.66 * Math.abs(c));
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); if (blur) { ctx.fillStyle = GILT[n] ? 'rgba(255,226,130,0.3)' : 'rgba(226,238,248,0.3)'; ctx.beginPath(); ctx.ellipse(0, 0, w * 0.24, R * (left < 1 ? 0.9 : 1), 0, 0, 6.3); ctx.fill(); }
    ctx.scale(1, c < 0 ? 1 : -1); if (left <= 0) { ctx.beginPath(); ctx.rect(-w, -R * 0.24, 2 * w, R * 0.48); ctx.clip(); } else if (left < 1) { ctx.beginPath(); ctx.rect(-w, -h, 2 * w, h + R * 0.24); ctx.clip(); } // a lost blade leaves it lopsided
    const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.drawImage(q, -w / 2, -h / 2, w, h); ctx.imageSmoothingEnabled = sm; ctx.restore(); return true; },
});
