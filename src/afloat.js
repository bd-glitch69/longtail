// A boat tied up, in the picture's own river (src/wake.js): the menu, the pier and the workshop. She floats on the water she displaces, rocks on the waves that reach her and sends out rings of her own.
import { Lane, buildBoat, DEG, G } from './sim.js';
import { Water, Moored, sinkOf } from './wake.js';
import { drawBoatLocal, engineComing, halfUnder, lapping, reflect, hullAt } from './render.js';

export class Mooring {
  /** W wide, water from y0 to H; her waterline at y, her middle at x; pz pixels to a metre of the river's width. All in the picture's own pixels. */
  constructor({ W, y0, H, x, y, pz, nx, nz, dx, dz }) { Object.assign(this, { W, y0, H, x, y, pz, z: (y - 2 - y0) / pz, w: new Water({ nx, nz, dx, dz }), chop: -1, key: null, ppm: 15 }); }
  /** Bring the river to time t with this boat on it. still: no movement at all. others: boats going by, { x: picture pixels, y, F: newtons, len, v: metres a second, froth }. churn: 0 to 1, how hard her own screw is working. */
  update(t, spec, key, ppm, chop, { still = false, others = [], churn = 0 } = {}) {
    if (this.chop !== chop) { this.chop = chop; this.lane = new Lane(-30, 30, 11, chop); } if (this.key !== key) { this.key = key; this.b = buildBoat(spec, 0); this.m = new Moored(this.b); } this.b.spec = Object.assign({}, this.b.spec, { livery: spec.livery });
    this.ppm = ppm; this.gx = this.x + this.b.cgx * ppm; /* the water is measured from her centre of gravity, the picture from the middle of the hull */ this.cam = (this.W / 2 - this.gx) / ppm; const { w, z, b, lane } = this; if (still) { this.level = () => 0; w.k = 0; this.sink = sinkOf(b, this.level); w.slopes(lane, 0, 9, z); return; }
    this.level = (x) => lane.sample(x, t) + (w.at(x, z - 1.4) + w.at(x, z + 1.4)) / 2; /* the water beside her: right under her is the hollow she makes herself */
    const dt = w.begin(t, 0);
    if (dt > 0) { this.m.step(Math.min(dt, 0.1), this.level); w.press(-b.cgx, z, b.L * 0.7, (b.spec.beam || 1.05) * 0.8, this.m.load - b.M * G); /* only what is over or under her weight: she makes rings, and the still hollow under her is left out, where it would shine */ const tail = b.pvx - b.cgx - b.spec.shaftLength * Math.cos(9 * DEG);
      if (churn > 0) { w.froth(tail - 0.8, z, 1.4, 0.6, churn * 5); w.press(tail - 0.7, z, 0.9, 0.5, -churn * 700 * (0.7 + 0.3 * Math.sin(t * 23))); }
      for (const o of others) { const ox = (o.x - this.W / 2) / ppm + this.cam, oz = (o.y - this.y0) / this.pz; w.press(ox, oz, o.len, 0.9, o.F, o.v); w.froth(ox - o.len * 0.7, oz, 1, 0.5, o.froth, o.v); }
      w.step(); }
    this.sink = sinkOf(b, this.level); w.slopes(lane, t, 9, z);
  }
  water(ctx, sun) { this.w.paint(ctx, { W: this.W, y0: this.y0, rows: this.H - this.y0, camX: this.cam, ppm: this.ppm, pz: this.pz, sun }); }
  /** After dark: what the moon and the lamps pick out of the water, put back over the darkened picture. */
  shine(ctx, k) { ctx.save(); ctx.globalAlpha = k; this.w.lay(ctx, this.W, this.y0, this.H - this.y0, this.cam, this.ppm); ctx.restore(); }
  /** The boat. o is what drawBoatLocal is told; shake moves her by a pixel or so for a running engine. mirrorToo: the reflection first. */
  draw(ctx, t, o, { sx = 0, sy = 0, mirrorToo = true } = {}) {
    const { b, ppm, w } = this, x = this.gx + sx, h = this.level(0), y = this.y - (b.y - this.sink) * ppm + sy, half = (b.L / 2 + b.spec.shaftLength + 1) * ppm, top = (px) => this.y - this.level((px - this.gx) / ppm) * ppm, all = Object.assign({ th: b.th, vy: b.vy, lean: 0, noDriver: true }, o);
    this.at = { x, y, th: b.th, stern: [x + (-b.L / 2 + 0.35 - b.cgx) * ppm, y - (Math.sin(b.th) * (-b.L / 2 - b.cgx) + 0.35 - b.cgy) * ppm] };
    if (mirrorToo) { const i = ((Math.floor(0 / w.dx) % w.nx) + w.nx) % w.nx, wy = Math.round(this.y - h * ppm);
      reflect(ctx, x, wy, half, Math.min(this.H - wy, Math.round(2.4 * ppm)), (m) => { m.translate(0, (b.y - this.sink - h) * ppm); m.scale(ppm, ppm); m.rotate(b.th); m.translate(-b.cgx, -b.cgy); drawBoatLocal(m, b, ppm, t, all); }, (d) => { const r = Math.min(w.nz - 1, Math.round((this.z + d / this.pz) / w.dz)) * w.nx + i; return w.gx[r] * 1.2 + w.gz[r] * 0.8; }); }
    halfUnder(ctx, x - half, x + half, top, () => { ctx.translate(x, y); ctx.scale(ppm, -ppm); ctx.rotate(b.th); ctx.translate(-b.cgx, -b.cgy); drawBoatLocal(ctx, b, ppm, t, all); });
    lapping(ctx, x - half, x + half, top, hullAt(b, x, y, ppm), 0.4, t, (px) => (px - this.gx) / ppm);
  }
}

// ---- pictures painted once. A boat's real engine takes a moment to put together, so she is painted at once without it, and again when it has come. They take turns, so that a list of sixteen never stands in front of a race.
const TURN = new WeakMap(), LINE = []; let owed = null, look = false, busy = false;
const once = (paint, only) => { owed = []; look = only; try { paint(); return owed; } finally { owed = null; look = false; } };
/** Paint a canvas that has such boats on it (afloat, below). paint draws the whole of it. done: called when nothing is missing any more. The latest order for a canvas is the one that counts, and one that has left the page is forgotten. first: it goes to the front of the line. */
export function picture(cv, paint, done, first = false) {
  const q = { cv, paint, done, turn: {} }; TURN.set(cv, q.turn); if (busy && !once(paint, true).length) { if (done) done(cv); return; } if (first) LINE.unshift(q); else LINE.push(q); if (!busy) serve();
}
async function serve() {
  busy = true; for (let q; (q = LINE.shift());) try {
    for (let n = 0; n < 4; n++) {
      if (TURN.get(q.cv) !== q.turn || (n && !q.cv.isConnected)) break; const c = q.cv.getContext('2d'); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, q.cv.width, q.cv.height); c.restore();
      if (n === 3) { q.paint(); break; } const L = once(q.paint, false); if (!L.length) { if (q.done) q.done(q.cv); break; } await Promise.all(L); }
  } catch (e) { console.warn('this picture could not be painted:', e); } busy = false;
}

/** A small still picture of a boat on flat water: she sits as deep and as level as she would. y is the waterline. */
export function afloat(ctx, spec, x, y, ppm, deep, o = {}) {
  const b = buildBoat(spec, 0); new Moored(b); x += b.cgx * ppm; const sink = sinkOf(b, () => 0), half = (b.L / 2 + b.spec.shaftLength + 1) * ppm, by = y - (b.y - sink) * ppm, all = Object.assign({ th: b.th, vy: 0, alpha: (spec.shaftAngle || 8) * DEG, lean: 0, rpm: 0, speed: 4, still: true }, o), late = owed && engineComing(b, !look); if (late) { owed.push(late); all.bare = true; }
  reflect(ctx, x, y, half, Math.max(1, Math.round(Math.min(deep, 2.4 * ppm))), (m) => { m.translate(0, (b.y - sink) * ppm); m.scale(ppm, ppm); m.rotate(b.th); m.translate(-b.cgx, -b.cgy); drawBoatLocal(m, b, ppm, 0.2, all); }, (d) => 0.05 * Math.sin(d * 1.9));
  halfUnder(ctx, x - half, x + half, () => y, () => { ctx.translate(x, by); ctx.scale(ppm, -ppm); ctx.rotate(b.th); ctx.translate(-b.cgx, -b.cgy); drawBoatLocal(ctx, b, ppm, 0.2, all); });
  lapping(ctx, x - half, x + half, () => y, hullAt(b, x, by, ppm), 0.4, 0.2, (px) => (px - x) / ppm); return b;
}
