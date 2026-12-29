// The river's surface, for the picture only. Nothing in here is read by the race: src/sim.js has its own water, one line of it to a lane, and that is what the boats feel.
// This is the plane between the lanes. It is a real wave field: linear gravity waves over 3 m of water, with the true dispersion (long waves run faster than short ones), stepped exactly in
// Fourier space, so it cannot blow up and any time step will do. The boats press on it with the forces the race worked out for them, and the V behind a boat, the rings when she slams and the
// hollow she sits in are all what that pressure does to the water. None of them is drawn as such. One grid of 256 by 64, two transforms a step, and the picture slides with the camera between steps.
import { RHO, G, FREEBOARD, NSEC, dunk } from './sim.js';

const TAU = Math.PI * 2, HASH = new Uint8Array(4096); { let h = 9176; for (let i = 0; i < 4096; i++) { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e37 >>> 0; HASH[i] = h >>> 24; } }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((x) => (x + 0.5) / 16 - 0.5);

function plan(n) { const rev = new Uint16Array(n), c = new Float32Array(n / 2), s = new Float32Array(n / 2), bits = Math.log2(n); for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; } for (let i = 0; i < n / 2; i++) { c[i] = Math.cos(TAU * i / n); s[i] = -Math.sin(TAU * i / n); } return { n, rev, c, s }; }
/** Two rounds of the transform at once over m sets of four, stride q apart, each set w long side by side: a radix-4 butterfly. */
function four(re, im, a0, q, w, w1r, w1i, w2r, w2i, dir) {
  for (let a = a0, b = a0 + q, c = b + q, d = c + q, e = a0 + w; a < e; a++, b++, c++, d++) {
    const br = re[b] * w1r - im[b] * w1i, bi = re[b] * w1i + im[b] * w1r, dr = re[d] * w1r - im[d] * w1i, di = re[d] * w1i + im[d] * w1r, ar = re[a], ai = im[a], cr = re[c], ci = im[c];
    const pr = ar + br, pi = ai + bi, qr = ar - br, qi = ai - bi, rr = cr + dr, ri = ci + di, sr = cr - dr, si = ci - di, ur = rr * w2r - ri * w2i, ui = rr * w2i + ri * w2r, tr = sr * w2r - si * w2i, ti = sr * w2i + si * w2r, vr = ti * dir, vi = -tr * dir;
    re[a] = pr + ur; im[a] = pi + ui; re[c] = pr - ur; im[c] = pi - ui; re[b] = qr + vr; im[b] = qi + vi; re[d] = qr - vr; im[d] = qi - vi; }
}
/** Complex transform in place over a grid of nz rows of nx. dir 1 forward, -1 back (not scaled). */
function fft2(re, im, px, pz, dir) {
  const nx = px.n, nz = pz.n, n = nx * nz;
  for (let i = 0; i < nx; i++) { const j = px.rev[i]; if (j > i) for (let a = i, b = j; a < n; a += nx, b += nx) { let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
  let len = 1; if (Math.log2(nx) & 1) { for (let a = 0; a < n; a += 2) { const xr = re[a + 1], xi = im[a + 1]; re[a + 1] = re[a] - xr; im[a + 1] = im[a] - xi; re[a] += xr; im[a] += xi; } len = 2; }
  for (; len < nx; len *= 4) { const q = len, s1 = nx / (2 * q), s2 = nx / (4 * q), q4 = 4 * q; // along the rows
    for (let k = 0; k < q; k++) { const w1r = px.c[k * s1], w1i = px.s[k * s1] * dir, w2r = px.c[k * s2], w2i = px.s[k * s2] * dir;
      for (let a = k; a < n; a += q4) { const b = a + q, c = b + q, d = c + q, br = re[b] * w1r - im[b] * w1i, bi = re[b] * w1i + im[b] * w1r, dr = re[d] * w1r - im[d] * w1i, di = re[d] * w1i + im[d] * w1r, ar = re[a], ai = im[a], cr = re[c], ci = im[c];
        const pr = ar + br, pi = ai + bi, qr = ar - br, qi = ai - bi, rr = cr + dr, ri = ci + di, sr = cr - dr, si = ci - di, ur = rr * w2r - ri * w2i, ui = rr * w2i + ri * w2r, vr = (sr * w2i + si * w2r) * dir, vi = (si * w2i - sr * w2r) * dir;
        re[a] = pr + ur; im[a] = pi + ui; re[c] = pr - ur; im[c] = pi - ui; re[b] = qr + vr; im[b] = qi + vi; re[d] = qr - vr; im[d] = qi - vi; } } }
  for (let i = 0; i < nz; i++) { const j = pz.rev[i]; if (j > i) for (let x = 0, a = i * nx, b = j * nx; x < nx; x++, a++, b++) { let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
  len = 1; if (Math.log2(nz) & 1) { for (let r = 0; r < nz; r += 2) for (let a = r * nx, b = a + nx, e = b; a < e; a++, b++) { const xr = re[b], xi = im[b]; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } len = 2; }
  for (; len < nz; len *= 4) { const q = len, s1 = nz / (2 * q), s2 = nz / (4 * q); for (let k = 0; k < q; k++) for (let r = k; r < nz; r += 4 * q) four(re, im, r * nx, q * nx, nx, pz.c[k * s1], pz.s[k * s1] * dir, pz.c[k * s2], pz.s[k * s2] * dir, dir); } // and across them
}

const TICK = 1 / 120, SPARE = 14; // columns painted beyond each side of the picture
export class Water {
  /** nx by nz cells of dx by dz metres; x runs on for ever (the grid follows the camera), z is the distance out from the far bank. */
  constructor({ nx = 256, nz = 64, dx = 0.4, dz = 0.4, depth = 3 } = {}) {
    const n = nx * nz; Object.assign(this, { nx, nz, dx, dz, n, depth, px: plan(nx), pz: plan(nz), h: new Float32Array(n), f: new Float32Array(n), p: new Float32Array(n), foam: new Float32Array(n), gx: new Float32Array(n), gz: new Float32Array(n), t: null, cx: 0, k: 0, least: 4, cost: 0, spent: 0, ran: false, dirty: true, fresh: true, tab: new Map() });
    this.edge = new Float32Array(nz); for (let r = 0; r < nz; r++) this.edge[r] = Math.min(1, 0.55 + 0.15 * Math.min(r, nz - 1 - r)); /* the banks swallow waves: the grid would otherwise bring them back on the other side */
  }
  reset(t, cx) { this.h.fill(0); this.f.fill(0); this.p.fill(0); this.foam.fill(0); this.t = t; this.cx = cx; this.age = 0; this.k = 0; this.dirty = this.fresh = true; }
  /** Start a frame. Returns the seconds of water to be worked out: 0 when no time has passed. A jump in time or place starts the river again. */
  begin(t, cx) {
    const d = this.t === null ? -1 : t - this.t; if (d < -1e-6 || d > 1.5 || Math.abs(cx - this.cx) > this.nx * this.dx * 0.3) this.reset(t, cx);
    let n = Math.min(24, Math.floor((t - this.t) / TICK + 1e-6)); if (n < this.least) n = 0; /* thirty steps a second are enough, and fewer on a slow phone */ this.ran = this.k > 0; this.k = n; this.t = n === 24 ? t : this.t + n * TICK; this.cx = cx; this.age += n * TICK; return n * TICK;
  }
  _splat(into, x, z, len, wid, amt) { // amt spread over a soft-edged patch. Only on the stretch of river the grid covers: a boat further off would come back in on the other side of it
    const { nx, nz, dx, dz } = this, mid = this.cx / dx - 0.5, lo = mid - nx / 2, hi = mid + nx / 2; if (x / dx < lo - 40 || x / dx > hi + 40) return; const a = len / 2 + dx, b = wid / 2 + dz, i0 = Math.ceil((x - a) / dx - 0.5), i1 = Math.floor((x + a) / dx - 0.5), j0 = Math.max(0, Math.ceil((z - b) / dz - 0.5)), j1 = Math.min(nz - 1, Math.floor((z + b) / dz - 0.5)); let sum = 0;
    for (let q = 0; q < 2; q++) { const k = q ? amt / (sum || 1) : 0; for (let j = j0; j <= j1; j++) { const v = ((j + 0.5) * dz - z) / b, wz = 1 - v * v; for (let i = i0; i <= i1; i++) { const u = ((i + 0.5) * dx - x) / a, w = wz * (1 - u * u * u * u); if (!q) sum += w; else if (i > lo && i < hi) into[j * nx + (((i % nx) + nx) % nx)] += w * k; } } }
  }
  /** A force of F newtons downwards, over len by wid metres round (x, z), moving at v: laid along the path it took since the last frame. */
  press(x, z, len, wid, F, v = 0) { const dt = this.k * TICK, run = v * dt, m = Math.min(8, 1 + Math.floor(Math.abs(run) / this.dx)); for (let q = 0; q < m; q++) this._splat(this.p, x - run * (q + 0.5) / m, z, len, wid, F / m); }
  /** Broken white water: amt square metres of it a second. */
  froth(x, z, len, wid, amt, v = 0) { const dt = this.k * TICK, run = v * dt; if (amt > 0) this._splat(this.foam, x - run / 2, z, len + Math.abs(run), wid, amt * dt / (this.dx * this.dz)); }
  _table(k) {
    let T = this.tab.get(k); if (T) return T; const { nx, nz, dx, dz, n } = this, dt = k * TICK; T = { c: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n) };
    for (let r = 0; r < nz; r++) for (let i = 0; i < nx; i++) { const kx = TAU * (i > nx / 2 ? i - nx : i) / (nx * dx), kz = TAU * (r > nz / 2 ? r - nz : r) / (nz * dz), q = Math.hypot(kx, kz), kt = q * Math.tanh(q * this.depth), w = Math.sqrt(G * kt), o = r * nx + i, die = Math.exp(-(0.1 + 0.012 * q * q) * dt) / n; if (!q) continue; /* still water has no level of its own */
      T.c[o] = Math.cos(w * dt) * die; T.a[o] = Math.sin(w * dt) * die * kt / w / 2; T.b[o] = Math.sin(w * dt) * die * G / w / 2; }
    this.tab.set(k, T); return T;
  }
  step() {
    const { nx, nz, dx, dz, h, f, p, foam, n, k } = this; if (!k) return; const at0 = performance.now(), dt = k * TICK, ramp = Math.min(1, this.age / 1.2), imp = dt / RHO / (dx * dz) * ramp * ramp;
    const half = nx * dx / 2, keep = Math.exp(-dt / 2.6);
    for (let i = 0; i < nx; i++) { let d = (i + 0.5) * dx - this.cx; d -= Math.round(d / (2 * half)) * 2 * half; const e = Math.abs(d) / half, m = e > 0.88 ? Math.max(0, 1 - (e - 0.88) * 8) : 1; /* the far edge of the grid is where new river comes in */
      for (let r = 0, o = i; r < nz; r++, o += nx) { const g = m * (this.edge[r] < 1 ? Math.pow(this.edge[r], dt * 12) : 1); f[o] = (f[o] - p[o] * imp) * g; h[o] *= g; foam[o] = foam[o] < 0.004 ? 0 : Math.min(2.2, foam[o]) * keep * m; } }
    p.fill(0); fft2(h, f, this.px, this.pz, 1); const T = this._table(k);
    for (let r = 0; r < nz; r++) { const r2 = (nz - r) % nz; if (r2 < r) break; for (let i = 0; i < nx; i++) { const a = r * nx + i, b = r2 * nx + ((nx - i) % nx); if (r2 === r && b < a) continue; // the two real fields, height and potential, ride in one complex one
      const ar = h[a], ai = f[a], br = h[b], bi = f[b], Sr = ar + br, Si = ai - bi, Dr = ar - br, Di = ai + bi, c = T.c[a], A = T.a[a], B = T.b[a], xr = A * Dr + B * Sr, xi = A * Di + B * Si, yr = -A * Dr + B * Sr, yi = A * Di - B * Si;
      h[a] = c * ar + xi; f[a] = c * ai - xr; if (b !== a) { h[b] = c * br + yi; f[b] = c * bi - yr; } } }
    fft2(h, f, this.px, this.pz, -1); this.dirty = true;
    if (this.spent) { this.cost += (this.spent - this.cost) * 0.08; this.least = this.cost > 9 ? 8 : this.cost > 6 ? 6 : 4; } this.spent = performance.now() - at0; // what one step of the river costs here, in milliseconds. The steps are exact at any length, so a slow phone gets longer ones, not worse ones
  }
  /** Height of the waves the boats have made, at a point. */
  at(x, z) { const { nx, nz, h } = this, fx = x / this.dx - 0.5, fz = Math.max(0, Math.min(nz - 1.001, z / this.dz - 0.5)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = ((i % nx) + nx) % nx, b = (a + 1) % nx, o = j * nx, q = o + nx; return (h[o + a] * (1 - u) + h[o + b] * u) * (1 - v) + (h[q + a] * (1 - u) + h[q + b] * u) * v; }
  /** Slopes of the whole surface: the waves the boats made, and the river's own. swell is a sim Lane, whose waves both lanes share; between the lanes (gap metres apart) the crests wander. */
  slopes(swell, t, gap, z0, calm = 0.22) { /* the river's own waves are shaded more gently than they are, or they would hide the wakes */
    if (!this.dirty || (this.k && !this.ran && !this.fresh)) return; this.dirty = this.fresh = false; this.stale = true; const at0 = performance.now(); // once for each step, and in the frame after it when there is one: the two halves of the work take turns
    const { nx, nz, dx, dz, h, gx, gz, cx } = this, w = swell.w, m = w.length, sa = [], ca = [], len = nx * dx, i2 = 0.75 / dx, j2 = 0.75 / dz; /* and theirs half as strongly again */
    for (let q = 0; q < m; q++) { const s = new Float32Array(nx), c = new Float32Array(nx); for (let i = 0; i < nx; i++) { let x = (i + 0.5) * dx; x += Math.round((cx - x) / len) * len; const ph = w[q].k * x - w[q].dir * w[q].w * t + w[q].p; s[i] = Math.sin(ph); c[i] = Math.cos(ph); } sa.push(s); ca.push(c); }
    for (let r = 0; r < nz; r++) { const o = r * nx, up = Math.max(0, r - 1) * nx, dn = Math.min(nz - 1, r + 1) * nx, a = TAU * ((r + 0.5) * dz - z0) / gap;
      for (let i = 0; i < nx; i++) { gx[o + i] = (h[o + (i + 1 === nx ? 0 : i + 1)] - h[o + (i ? i - 1 : nx - 1)]) * i2; gz[o + i] = (h[dn + i] - h[up + i]) * j2; }
      for (let q = 0; q < m; q++) { const far = 1.3 + q * 1.6, off = far * (Math.sin(a) + 0.5 * Math.sin(3 * a + q) + 0.3 * Math.sin(5 * a)) - far * 0.5 * Math.sin(q), doff = far * (Math.cos(a) + 1.5 * Math.cos(3 * a + q) + 1.5 * Math.cos(5 * a)) * TAU / gap, cs = Math.cos(off), sn = Math.sin(off), A = w[q].a * calm, S = sa[q], C = ca[q], kx = A * w[q].k, kz = A * doff; for (let i = 0; i < nx; i++) { const g = C[i] * cs - S[i] * sn; gx[o + i] += kx * g; gz[o + i] += kz * g; } } }
    this.spent += performance.now() - at0;
  }
  /** The surface as pixels: W by rows of the picture's own grid from y0 down, two wide and one high, lit from the sky behind the far bank. ppm across, pz down. Sun: where its light lies on the water. */
  paint(ctx, { W, y0, rows, camX, ppm, pz, sun = -999, gain = 1 }) {
    const cw = (W >> 1) + 2 * SPARE, { nx, nz, dx, dz, gx, gz, foam } = this; if (!this.cv || this.cv.width !== cw || this.cv.height !== rows) { this.cv = document.createElement('canvas'); this.cv.width = cw; this.cv.height = rows; this.c2 = this.cv.getContext('2d'); this.im = this.c2.createImageData(cw, rows); this.u = new Uint32Array(this.im.data.buffer); this.L = [0, 1, 2].map(() => new Float32Array(nx)); this.cols = [new Int32Array(cw), new Float32Array(cw), new Int32Array(cw)]; this.stale = true; }
    const off = this.stale ? 0 : (this.left - camX) * ppm + W / 2; if (!this.stale && off <= 0 && off + cw * 2 >= W && Math.abs(ppm / this.ppm - 1) < 0.02) return this.lay(ctx, W, y0, rows, camX, ppm); // nothing new: the same water, moved along with the camera
    const at0 = performance.now(); this.stale = false; this.ppm = ppm; const c0 = Math.floor((camX * ppm - W / 2) / 2) - SPARE; this.left = c0 * 2 / ppm; sun -= c0 * 2 - camX * ppm + W / 2; // the pixels keep to the river, not to the screen
    const u = this.u, [lx, lz, lf] = this.L, [at, fr, wx] = this.cols; u.fill(0);
    for (let c = 0; c < cw; c++) { const x = (c0 + c + 0.5) * 2 / ppm, q = x / dx - 0.5, i = Math.floor(q); at[c] = ((i % nx) + nx) % nx; fr[c] = q - i; wx[c] = Math.floor(x * 5); }
    for (let y = 0, o = 0; y < rows; y++) {
      const z = (y + 0.5) / pz, q = Math.max(0, Math.min(nz - 1.001, z / dz - 0.5)), j = Math.floor(q), v = q - j, a = j * nx, b = a + nx, k = gain / 0.026 * (0.55 + 0.45 * y / rows) * Math.min(1, y / 10), kz = k * 1.15, kx = k * -0.75, wz = Math.floor(z * 6) * 67, wy = Math.floor(z * 2.2) * 53, wide = 26 + y * 0.12, by = (y & 3) * 4; let any = 0;
      for (let i = 0; i < nx; i++) { const f = foam[a + i] * (1 - v) + foam[b + i] * v; lx[i] = (gx[a + i] * (1 - v) + gx[b + i] * v) * kx + (gz[a + i] * (1 - v) + gz[b + i] * v) * kz; lf[i] = f; if (f > any) any = f; } // a face leaning away from us shows the bright sky low down; one leaning at us shows the green of the river
      for (let c = 0; c < cw; c++, o++) { const i = at[c], i1 = i + 1 === nx ? 0 : i + 1, e = fr[c];
        if (any > 0.03) { const fo = lf[i] + (lf[i1] - lf[i]) * e; if (fo > 0.03) { const g = fo * 235 - HASH[((wx[c] >> 3) + wy) & 4095] * 0.45 - HASH[((wx[c] >> 1) + wz) & 4095] * 0.55; if (g > 0) { u[o] = g > 110 ? 0xfffffff6 : g > 40 ? 0xe0f0ffe2 : 0x90d4f0bc; continue; } } }
        const s = lx[i] + (lx[i1] - lx[i]) * e + BAYER[((c0 + c) & 3) + by] * 0.8;
        if (s > 0.75) { const glow = Math.abs(c * 2 - sun) < wide; u[o] = s > 2.6 ? (glow ? 0xf0b8e8ff : 0xe0dcffd2) : s > 1.6 ? (glow ? 0xb080ccff : 0x98bce8a2) : glow ? 0x6070b8ff : 0x5094c078; }
        else if (s < -0.9) u[o] = s < -2.4 ? 0x90241c04 : s < -1.6 ? 0x68281e06 : 0x3c281e06; } }
    this.c2.putImageData(this.im, 0, 0); this.spent += performance.now() - at0; this.lay(ctx, W, y0, rows, camX, ppm);
  }
  /** Lay the painted water on the picture, where the camera now has it. */
  lay(ctx, W, y0, rows, camX, ppm) { if (!this.cv) return; const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(this.cv, (this.left - camX) * ppm + W / 2, y0, this.cv.width * 2, rows); ctx.imageSmoothingEnabled = sm;
  }
}

const D = new Float32Array(NSEC);
/** How much deeper she is drawn than the race has her. The race gives every hull a flat bottom, which floats a long-tail in five centimetres of water. The bottom you see is a V, and a V has to go deeper to push the same water aside:
 *  this is how much, so that the water displaced, section by section, comes to the same. None when she is clear of the water. level(x) is the height of the surface at x. */
export function sinkOf(b, level) {
  if (b.crashed) return 0; const c = Math.cos(b.th), s = Math.sin(b.th); let vol = 0; const FB = b.fb || FREEBOARD;
  for (let i = 0; i < NSEC; i++) { const lx = b.sx[i] - b.cgx, ly = b.sy[i] - b.cgy, d = level(b.x + c * lx - s * ly) - (b.y + s * lx + c * ly); D[i] = d; if (d > 0) vol += b.sb[i] * dunk(b, i, d); } if (!(vol > 0)) return 0;
  let lo = 0, hi = 0.4; for (let q = 0; q < 11; q++) { const m = (lo + hi) / 2; let v = 0; for (let i = 0; i < NSEC; i++) { const d = D[i] + m; if (d > 0) v += b.sb[i] * (d < FB ? d * d / (2 * FB) : d - FB / 2); } if (v < vol) lo = m; else hi = m; } return (lo + hi) / 2;
}

/** A boat tied up: she heaves and pitches on the water under her, by the same displaced water, section by section, as in a race. */
export class Moored {
  constructor(b) { this.b = b; b.th = 0; b.om = 0; b.vy = 0; b.vx = 0; b.x = 0; b.y = b.cgy - 0.05; for (let i = 0; i < 1500; i++) this._go(1 / 240, () => 0, 0.98); }
  _go(dt, level, damp = 1) {
    const b = this.b, c = Math.cos(b.th), s = Math.sin(b.th); let F = -b.M * G, T = 0, load = 0;
    for (let i = 0; i < NSEC; i++) { const lx = b.sx[i] - b.cgx, ly = b.sy[i] - b.cgy, rx = c * lx - s * ly, d = level(b.x + rx) - (b.y + s * lx + c * ly); if (d <= 0) continue; const f = RHO * G * b.sb[i] * dunk(b, i, d) * b.ds * 0.72 - 260 * b.sb[i] * b.ds * (b.vy + b.om * rx); F += f; T += rx * f; load += f; }
    b.vy = (b.vy + F / b.M * dt) * damp; b.om = (b.om + T / b.I * dt) * damp; b.y += b.vy * dt; b.th += b.om * dt; if (Math.abs(b.th) > 0.5 || !Number.isFinite(b.y)) { b.th = b.om = b.vy = 0; b.y = b.cgy; } this.load = load;
  }
  step(dt, level) { const n = Math.max(1, Math.ceil(dt * 240)); for (let i = 0; i < n; i++) this._go(dt / n, level); }
}
