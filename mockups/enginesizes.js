// The engine's picture made ready for the river: cut to what is drawn, and brought down to a few sizes in advance, so that a race only ever has to place a picture. Runs in a worker (engine-worker.js), or on the page where there is none.
/** The sizes kept, each about 0.7 of the one before: the river takes the next one up from what it needs. */
export const SIZES = [1, 0.707, 0.5, 0.354, 0.25, 0.177, 0.125];

/** Part of a picture, smaller: X0 to X1 and Y0 to Y1 are the pixels of the small one that are wanted. Averaged as light, not as numbers, so a thin bright pipe stays bright. */
export function shrinkPart(d, w, h, k, X0, Y0, X1, Y1) {
  const W = X1 - X0, H = Y1 - Y0, out = new Uint8ClampedArray(W * H * 4), z = 1 / k;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = (x + X0) * z, x1 = x0 + z, y0 = (y + Y0) * z, y1 = y0 + z; let r = 0, g = 0, b = 0, a = 0;
    for (let v = Math.floor(y0); v < y1 && v < h; v++) { const qy = Math.min(v + 1, y1) - Math.max(v, y0); for (let u = Math.floor(x0); u < x1 && u < w; u++) { const i = (v * w + u) * 4; if (!d[i + 3]) continue; const q = qy * (Math.min(u + 1, x1) - Math.max(u, x0)); r += q * d[i] * d[i]; g += q * d[i + 1] * d[i + 1]; b += q * d[i + 2] * d[i + 2]; a += q; } }
    if (a > 0) { const o = (y * W + x) * 4; out[o] = Math.sqrt(r / a); out[o + 1] = Math.sqrt(g / a); out[o + 2] = Math.sqrt(b / a); out[o + 3] = 255 * a / (z * z); }
  }
  return out;
}

/** What assemble() made, as plain data: { w, h, d, tag, wheels, drives, tips, drive, floor, sizes }. All places are counted from the corner of what is drawn. */
export function ready(sh, FLOOR) {
  let x0 = sh.w, x1 = -1, y0 = sh.h, y1 = -1; for (let y = 0; y < sh.h; y++) for (let x = 0; x < sh.w; x++) if (sh.d[(y * sh.w + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('nothing was drawn'); const w = x1 - x0 + 1, h = y1 - y0 + 1, d = new Uint8ClampedArray(w * h * 4), tag = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const s = (y + y0) * sh.w + x0; d.set(sh.d.subarray(s * 4, (s + w) * 4), y * w * 4); for (let x = 0; x < w; x++) tag[y * w + x] = sh.tag[s + x]; }
  return { w, h, d, tag, wheels: (sh.wheels || []).map((q) => Object.assign({}, q, { x: q.x - x0, y: q.y - y0 })), drives: (sh.drives || []).map((q) => Object.assign({}, q, { x: q.x - x0, y: q.y - y0 })), tips: (sh.tips || []).map(([x, y, a, b]) => [x - x0, y - y0, a, b]), drive: sh.drive ? [sh.drive[0] - x0, sh.drive[1] - x0] : [0, w], floor: (sh.floor || FLOOR) - y0,
    sizes: SIZES.map((k) => { const W = Math.ceil(w * k), H = Math.ceil(h * k); return { k, w: W, h: H, d: k === 1 ? null : shrinkPart(d, w, h, k, 0, 0, W, H) }; }) };
}
