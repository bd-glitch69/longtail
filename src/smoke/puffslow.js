// From Gobsled (prototypes/gobsled), 25 December: the air, the curling and the painting are that game's own. What a boat lets out into it is in src/riversmoke.js.
// FIRE: the spare painter, for a computer that cannot do puffgl.js. It has no page to draw on, only numbers, so airwork.js can run it on another core.
import { RNG } from '../rng.js'; import { DUST, BLUE } from './gas.js';
/** Colour, and how much of it you can see through a metre of. Before the lamps are put on it. */
export const INKS = /* the second figure is how thick it looks. The author: "can we make the smoke like dense?" It was 3.4, 1.6, 2.3, 1.1 (dust 1.9, unchanged) */ [[[46, 38, 42], 24], [[150, 143, 152], 16], [[226, 222, 230], 14], [[206, 212, 220], 2.6], [[176, 154, 124], 1.9], [[120, 130, 170], 0.2]];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5), STEPS = 6;
/** Cloudy noise, 0 to 1, in four sizes at once. */
const speck = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 1442695040) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const cloud = (x, y, s) => { let v = 0, a = 0.5, all = 0; for (let k = 0; k < 4; k++) { const i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, u = p * p * (3 - 2 * p), w = q * q * (3 - 2 * q), S = s + k * 31; v += a * ((speck(i, j, S) * (1 - u) + speck(i + 1, j, S) * u) * (1 - w) + (speck(i, j + 1, S) * (1 - u) + speck(i + 1, j + 1, S) * u) * w); all += a; a *= 0.58; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; } return v / all; };
/** Four lumpy balls, once: how thick each is at every dot, and which way its skin faces there. Everything that smokes is made of these. */
export const PW = 64; const PH = 32, TONES = 9; export const PUFFS = [3, 11, 23, 41].map((seed) => {
  const r = new RNG(seed), B = [[0, 0, 0.62]]; for (let i = 0; i < 22; i++) { const a = i * 2.4 + r.range(-0.4, 0.4), d = 0.2 + 0.5 * Math.sqrt((i + 0.5) / 22); B.push([Math.cos(a) * d, Math.sin(a) * d, r.range(0.16, 0.32)]); } const q = new Float32Array(PW * PW), f = new Float32Array(PW * PW), H = new Float32Array(PW * PW), nx = new Float32Array(PW * PW), ny = new Float32Array(PW * PW);
  for (let j = 0; j < PW; j++) for (let i = 0; i < PW; i++) { const x = (i + 0.5) / PH - 1, y = (j + 0.5) / PH - 1; let h = 0; for (const [a, b, c] of B) { const e = c * c - (x - a) * (x - a) - (y - b) * (y - b); if (e > 0) h = Math.max(h, Math.sqrt(e) + 0.35 * (0.7 - Math.sqrt(a * a + b * b))); } const o = j * PW + i, e = Math.max(0, 1 - x * x - y * y); H[o] = h; f[o] = Math.min(1, h * 1.7) * e; /* flame is still cut from the old ball */ const wx = x + 0.34 * (cloud(x * 2.1 + 7, y * 2.1, seed) - 0.5), wy = y + 0.34 * (cloud(x * 2.1, y * 2.1 + 9, seed) - 0.5), u = Math.max(0, 1 - wx * wx - wy * wy), n = cloud(x * 2.7 + 3, y * 2.7 + 5, seed + 9); /* soft, and torn all the way in, so that no edge of it is ever round */ const z = Math.max(0, Math.min(1, (u * 1.15 + (n - 0.5) * 1.9 - 0.12) / 0.95)); q[o] = z * z * (3 - 2 * z) * u * Math.min(1, e * 4); }
  for (let j = 1; j < PW - 1; j++) for (let i = 1; i < PW - 1; i++) { const o = j * PW + i, a = (H[o - 1] - H[o + 1]) * PH / 2, b = (H[o - PW] - H[o + PW]) * PH / 2, l = 1 / Math.sqrt(a * a + b * b + 1); nx[o] = a * l; ny[o] = b * l; } return { q, f, nx, ny };
});

/** Room to spare round the edges of the picture, in dots, for the camera to move while it is being painted. Whole fours, or the grain would crawl. */
export const PX = 40, PY = 24;
/** A lick of flame of each ball, at eight points of its wag, once. */
let LICKS = null; const licks = () => LICKS = PUFFS.flatMap(({ f: Q }) => [...Array(8)].map((_, n) => { const L = new Float32Array(PW * PW); for (let j = 0; j < PW; j++) for (let i = 0; i < PW; i++) { const z = Q[j * PW + i], t = (j + 0.5) / PW, u = (i + 0.5) / PH - 1, q = 1 - Math.abs(u - Math.sin(t * 5 + n * 0.7854) * 0.28 * t) / (Math.sqrt(t) * (1 - t) * 2.1 + 0.02); L[j * PW + i] = z > 0.004 && q > 0 ? q * (0.35 + 0.9 * z) : 0; } return L; }));
export class Slow {
  /** Every parcel is a lumpy ball with the light on one side of it. They are added up at half size, then painted dot by dot in the game's own grain, in steps.
   *  g: the parcels. c: where the camera is: { w, h, S, kx, ky, ox, oy, lx, ly, late, dust }. Leaves it in this.img, and gives back which part of that has anything in it. */
  paint(g, c) {
    const w = c.w, h = c.h, dust = c.dust;
    const lw = (w >> 1) + 2, lh = (h >> 1) + 2, S = c.S / 2, C = c.kx, D = c.ky, mx = c.ox / 2, my = c.oy / 2, late = c.late;
    if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.img = new ImageData(w, h); this.px = new Uint32Array(this.img.data.buffer); this.thick = new Float32Array(lw * lh); this.lum = new Float32Array(lw * lh); this.warm = new Float32Array(lw * lh); }
    const { thick, lum, warm, px } = this, tint = INKS.map(([c], k) => { if (k === DUST) c = dust; return [(c[0] + c[1] + c[2]) / 765, (c[0] - c[2]) / 255]; }); let X0 = lw, X1 = -1, Y0 = lh, Y1 = -1; const lx = c.lx / 2, ly = c.ly / 2;
    for (let n = 0; n < g.n; n++) {
      const x = (g.X[n] + g.VX[n] * late - C) * S + mx, y = my - (g.Y[n] + g.VY[n] * late - D) * S, r = Math.max(1.2, g.R[n] * S * 1.15); if (x < -r || y < -r || x > lw + r || y > lh + r) continue; const k = g.K[n], t = INKS[k][1] * g.M[n] / (g.R[n] * g.R[n]) * 1.1; if (t < 0.03) continue; const bright = tint[k][0], hue = tint[k][1];
      let ax = lx - x, ay = ly - y; const d = Math.sqrt(ax * ax + ay * ay) + 1, near = 0.8 * Math.exp(-d / (5 * S)); ax = ax / d * near - 0.35; ay = ay / d * near - 0.75; const l = 0.62 / Math.sqrt(ax * ax + ay * ay); ax *= l; ay *= l; // towards the lantern when that is near, and always partly from above
      const x0 = Math.max(0, Math.ceil(x - r)), x1 = Math.min(lw - 1, Math.floor(x + r)), y0 = Math.max(0, Math.ceil(y - r)), y1 = Math.min(lh - 1, Math.floor(y + r)); if (x0 < X0) X0 = x0; if (x1 > X1) X1 = x1; if (y0 < Y0) Y0 = y0; if (y1 > Y1) Y1 = y1;
      const P = PUFFS[(g.Z[n] * 997 | 0) & 3], ca = Math.cos(g.A[n]), sa = Math.sin(g.A[n]), c = ca * PH / r, sn = sa * PH / r, bx = ax * ca + ay * sa, by = ay * ca - ax * sa, { q: Q, nx, ny } = P;
      for (let j = y0; j <= y1; j++) { const dy = j - y; let u = (x0 - x) * c + dy * sn + PH, m = dy * c - (x0 - x) * sn + PH; for (let i = x0, o = j * lw + x0; i <= x1; i++, o++, u += c, m -= sn) { if (u < 0 || m < 0 || u >= PW || m >= PW) continue; const e = (m | 0) * PW + (u | 0), z = Q[e]; if (z <= 0) continue; const a = t * z; thick[o] += a; lum[o] += a * bright * (0.62 + nx[e] * bx + ny[e] * by); warm[o] += a * hue; } }
    }
    if (X1 < X0 || Y1 < Y0) return false; X0 = Math.max(0, X0 - 1); Y0 = Math.max(0, Y0 - 1); X1 = Math.min(lw - 2, X1); Y1 = Math.min(lh - 2, Y1); const gx = Math.round(C * c.S), gy = Math.round(D * c.S), fx = Math.min(w, 2 * X1 + 2), fy = Math.min(h, 2 * Y1 + 2);
    for (let j = 2 * Y0; j < fy; j++) {
      const J = j >> 1, tj = (j & 1) * 0.5, by = ((j - gy) & 3) * 4, r0 = J * lw, r1 = r0 + lw;
      for (let i = 2 * X0, o = j * w + i; i < fx; i++, o++) {
        const I = i >> 1, a0 = r0 + I, a1 = r1 + I; let t = thick[a0], L = lum[a0], W = warm[a0]; if (i & 1) { t = (t + thick[a0 + 1]) * 0.5; L = (L + lum[a0 + 1]) * 0.5; W = (W + warm[a0 + 1]) * 0.5; } if (tj) { let t2 = thick[a1], L2 = lum[a1], W2 = warm[a1]; if (i & 1) { t2 = (t2 + thick[a1 + 1]) * 0.5; L2 = (L2 + lum[a1 + 1]) * 0.5; W2 = (W2 + warm[a1 + 1]) * 0.5; } t = (t + t2) * 0.5; L = (L + L2) * 0.5; W = (W + W2) * 0.5; }
        if (t < 0.04) { px[o] = 0; continue; } const dot = BAYER[by + ((i + gx) & 3)], a = t * t / (t * t + 0.2) * 0.55 + t / (t + 0.6) * 0.45, e = (a * STEPS + 0.5 + dot * 0.7) | 0; if (e <= 0) { px[o] = 0; continue; }
        const l = ((L / t * TONES + dot * 0.6 + 0.5) | 0) / TONES * 300 + 8, k = W / t, r = l * (1 + k * 0.7), b = l * (1.02 - k * 0.8); px[o] = (e >= STEPS ? 245 : e * 245 / STEPS | 0) << 24 | (b > 255 ? 255 : b) << 16 | (l > 255 ? 255 : l) << 8 | (r > 255 ? 255 : r);
      }
    }
    for (let j = Y0; j <= Y1 + 1; j++) { const a = j * lw + X0, b = j * lw + X1 + 2; thick.fill(0, a, b); lum.fill(0, a, b); warm.fill(0, a, b); }
    return [2 * X0, 2 * Y0, fx - 2 * X0, fy - 2 * Y0];
  }
  /** Flame, as puffgl.js does it: each lick round at the bottom and drawn out to a tip that wags, added up at half size, then four colours by how much burning gas there is behind each dot. Left in this.img2. */
  flames(g, c) {
    const w = c.w, h = c.h, lw = (w >> 1) + 2, lh = (h >> 1) + 2, S = c.S / 2, mx = c.ox / 2, my = c.oy / 2, late = c.late; let X0 = lw, X1 = -1, Y0 = lh, Y1 = -1;
    for (let n = 0; n < g.n; n++) {
      if (!(g.GAS[n] > 0.01)) continue; const f = Math.min(7.9, g.GAS[n] * 1.6), r = g.R[n] * S * 1.15, x = (g.X[n] + g.VX[n] * late - c.kx) * S + mx, y = my - (g.Y[n] + g.VY[n] * late - c.ky) * S; if (x < -r * 3 || y < -r * 3 || x > lw + r * 3 || y > lh + r * 3) continue;
      if (this.w2 !== w || this.h2 !== h) { this.w2 = w; this.h2 = h; this.img2 = new ImageData(w, h); this.px2 = new Uint32Array(this.img2.data.buffer); this.sum = new Float32Array(lw * lh); this.heat = new Float32Array(lw * lh); this.blue = new Float32Array(lw * lh); }
      const ax = g.VX[n] - g.UX[n], ay = g.VY[n] - g.UY[n] + 0.7, l = Math.sqrt(ax * ax + ay * ay), turn = Math.atan2(-ay, ax) - 1.5708 + Math.sin(g.A[n] + c.time * 9) * 0.2 + (g.Z[n] - 0.5) * 0.9, wide = r * 0.95 * Math.min(1, 0.3 + g.GAS[n] * 1.5), long = r * Math.max(1.2, Math.min(2.8, 1.1 + l * 0.32)) * (0.7 + 0.6 * ((g.Z[n] * 53) % 1)), k = Math.cos(turn), s = Math.sin(turn), ex = Math.abs(k) * wide + Math.abs(s) * long, ey = Math.abs(s) * wide + Math.abs(k) * long;
      const x0 = Math.max(0, Math.ceil(x - ex)), x1 = Math.min(lw - 1, Math.floor(x + ex)), y0 = Math.max(0, Math.ceil(y - ey)), y1 = Math.min(lh - 1, Math.floor(y + ey)); if (x1 < x0 || y1 < y0) continue; if (x0 < X0) X0 = x0; if (x1 > X1) X1 = x1; if (y0 < Y0) Y0 = y0; if (y1 > Y1) Y1 = y1;
      const { sum, heat, blue } = this, Q = (LICKS || licks())[((g.Z[n] * 997 | 0) & 3) * 8 + ((g.Z[n] * 114.6 | 0) & 7)], amt = Math.min(1, f * 0.275), is = g.K[n] === BLUE, ku = k / wide * PH, su = s / wide * PH, km = k / long * PH, sm = s / long * PH;
      for (let j = y0; j <= y1; j++) { const dy = j - y; let u = (x0 - x) * ku + dy * su + PH, m = dy * km - (x0 - x) * sm + PH; for (let i = x0, o = j * lw + x0; i <= x1; i++, o++, u += ku, m -= sm) { if (u < 0 || m < 0 || u >= PW || m >= PW) continue; const q = Q[(m | 0) * PW + (u | 0)]; if (q === 0) continue; const a = q * amt; sum[o] += a; heat[o] += a * f; if (is) blue[o] += a; } }
    }
    if (X1 < X0 || Y1 < Y0) return false; X0 = Math.max(0, X0 - 1); Y0 = Math.max(0, Y0 - 1); X1 = Math.min(lw - 2, X1); Y1 = Math.min(lh - 2, Y1); const { sum, heat, blue, px2: px } = this, gx = Math.round(c.kx * c.S), gy = Math.round(c.ky * c.S), fx = Math.min(w, 2 * X1 + 2), fy = Math.min(h, 2 * Y1 + 2);
    for (let j = 2 * Y0; j < fy; j++) for (let i = 2 * X0, o = j * w + i, J = (j >> 1) * lw, up = j & 1 ? lw : 0, by = ((j - gy) & 3) * 4; i < fx; i++, o++) {
      const a = J + (i >> 1), b = a + (i & 1), t0 = (sum[a] + sum[b] + sum[a + up] + sum[b + up]) / 4; if (t0 < 0.16) { px[o] = 0; continue; } const d = BAYER[by + ((i + gx) & 3)], t = t0 * (1 + d * 0.35); if (t < 0.2) { px[o] = 0; continue; } const hot = (heat[a] + heat[b] + heat[a + up] + heat[b + up]) / 4 / t0 * (0.52 + 0.22 * Math.min(t, 2.2)) + d * 0.14; if (t < 0.2 + 2.6 * Math.max(0, 0.5 - hot)) { px[o] = 0; continue; }
      const u = (blue[a] + blue[b] + blue[a + up] + blue[b + up]) / 4 / t0 + d * 0.3 > 0.6; px[o] = u ? hot < 0.3 ? 0x59b83321 : hot < 0.8 ? 0x80f26b33 : hot < 1.15 ? 0x9effad80 : 0xbf99ccfa : hot < 0.2 ? 0x8c0d1a99 : hot < 0.4 ? 0xcc0f40de : hot < 0.72 ? 0xeb1a7aff : hot < 1.12 ? 0xf740bfff : 0xffb3f2ff;
    }
    for (let j = Y0; j <= Y1 + 1; j++) { const a = j * lw + X0, b = j * lw + X1 + 2; sum.fill(0, a, b); heat.fill(0, a, b); blue.fill(0, a, b); }
    return [2 * X0, 2 * Y0, fx - 2 * X0, fy - 2 * Y0];
  }
}
