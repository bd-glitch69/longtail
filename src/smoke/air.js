// From Gobsled (prototypes/gobsled), 25 December: the air, the curling and the painting are that game's own. What a boat lets out into it is in src/riversmoke.js.
// FIRE: the air of gas.js, worked out on another core while the game gets on. The sums took 3 or 4 ms of every picture, which is most of what there is to spare.
// Asked once a picture, answered a picture or so later. Meanwhile the smoke there is slides along the wind, and what has only just been let out is shown where it is.
// With no worker to be had, or with ?onecore, or while a tool is stepping the game by hand (window.hold), it is all done here at once, as it used to be.
import { Gas, MOST, ground } from './gas.js'; import { stops } from './solid.js'; const CELL = 0.125, ROW = 64, PARTS = ['X', 'Y', 'VX', 'VY', 'R', 'M', 'GAS', 'Z', 'A', 'UX', 'UY', 'K'];
/** Fineness, most parcels, and how much sooner smoke goes that is far from the cart. The first is the best. */
export const LEVELS = [[5200, 1400, 0], [3600, 900, 0.6], [2400, 500, 1.2]]; // for each of two boats
export class Air extends Gas {
  constructor() { super(); this.level = 0; this.work = undefined; this.own = {}; for (const k of PARTS) this.own[k] = this[k]; this.flying = []; this.clock2 = 0; this.stamp = 0; this.busy = false; this.sent = new Set(); this.fresh = true; this.took = 0; this.pic = this.fire = this.seen = null; }
  reset() { super.reset(); if (!this.own) return; Object.assign(this, this.own); this.flying = []; this.fresh = true; this.sent.clear(); this.run = (this.run || 0) + 1; this.blown = null; this.stamp = this.clock2 = 0; this.wait = 0; this.drop(); }
  drop() { for (const k of ['pic', 'fire']) { if (this[k]) this[k].close(); this[k] = null; } this.seen = null; }
  /** Somebody to do it. Null if there is nobody. */
  hand() {
    if (window.hold) return null; if (this.work !== undefined) return this.work; this.work = null; try { if (!new URLSearchParams(location.search).has('onecore')) { const w = new Worker(new URL('./airwork.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => this.got(e.data); w.onerror = (e) => { console.warn('the air is being worked out the slow way:', e.message || 'no worker'); w.terminate(); this.work = null; this.busy = false; this.flying = []; this.fresh = true; Object.assign(this, this.own); this.n = 0; this.on = false; this.drop(); }; this.work = w; } } catch (e) { console.warn('the air is being worked out the slow way:', e.message); } return this.work;
  }
  got(m) {
    this.busy = false; this.buf = m.buf; this.took += (m.ms - this.took) * 0.1; if (m.run !== undefined && m.run !== this.run) { this.out = m.out; for (const b of [m.pic, m.fire]) if (b) b.close(); return; }
    if (this.asked !== this.run) { this.out = m.out; for (const b of [m.pic, m.fire]) if (b) b.close(); return; } // that was the last ride's smoke
    const old = this.shown, n = this.n = m.n, a = new Float32Array(m.out); PARTS.forEach((k, i) => { this[k] = a.subarray(i * n, (i + 1) * n); }); this.shown = m.out; this.out = old; this.on = m.on; this.stamp = m.stamp; this.flying = []; this.drop(); this.pic = m.pic; this.fire = m.fire; this.seen = m.cam; if (m.air) this.blown = m.air;
  }
  /** The wind as last worked out, for dye.js, which says it is wanted. */
  get wind() { return this.work && !window.hold ? this.blown : this.a; }
  /** How old the smoke on show is, in seconds of the ride. */
  late(owed) { return this.work && !window.hold ? Math.min(0.09, owed + this.clock2 - this.stamp) : owed; }
  /** W: { cx, cy, vw, vh, near } for the view. cam: only when it is to be painted there as well. */
  go(dt, R, W, cam) {
    [this.cells, this.most, this.far] = LEVELS[this.level]; this.near = W.near; this.blow = R.wx && R.wx.speed ? R.wx.breeze(W.cx - W.vw, W.cx + W.vw) : null; /* WEATHER */ const w = this.hand(); if (!w) { if (this.X !== this.own.X) { Object.assign(this, this.own); this.n = 0; } this.window(W.cx, W.cy, W.vw, W.vh); super.step(dt, R); return; }
    this.clock2 += dt; if (this.busy) return; if (!this.src.length && !this.on) { this.stamp = this.clock2; return; }
    const T = R.track, hw = W.vw * 0.62 + 1.5, hh = W.vh * 0.62 + 1.5, sky = T.zone(W.cx) === 'moor', floor = [], x0 = T.x0 ?? 0, end = T.endX; for (let k = Math.floor((W.cx - hw - 2) / CELL / ROW); k <= Math.floor((W.cx + hw + 2) / CELL / ROW); k++) if (!this.sent.has(k)) { this.sent.add(k); const a = new Float32Array(2 * ROW + 2); for (let i = 0; i <= ROW; i++) { const x = Math.max(x0, Math.min(end, (k * ROW + i) * CELL)); a[i] = ground(R, T, x); a[ROW + 1 + i] = T.up(x); } floor.push([k, a]); }
    const S = this.src; let need = S.length + 64, bodies = 0, o = 0; const L = []; for (const b of R.w.bodies) { if (b.gone || b === R.w.ground || b.x + b.R < W.cx - hw || b.x - b.R > W.cx + hw || b.y + b.R < W.cy - hh || b.y - b.R > W.cy + hh || !(b.r || b.polys)) continue; L.push(b); need += 9; if (!b.r) for (const p of b.polys) need += 1 + (p.wv && p.wn ? p.wv.length * 4 : 0); }
    if (!this.buf || this.buf.byteLength < need * 8) this.buf = new ArrayBuffer(Math.max(8192, need * 1.5 | 0) * 8); const D = new Float64Array(this.buf);
    for (const b of L) { D[o] = b.x; D[o + 1] = b.y; D[o + 2] = b.R; D[o + 3] = b.r || 0; D[o + 4] = b.vx || 0; D[o + 5] = b.vy || 0; D[o + 6] = b.w || 0; D[o + 8] = stops(b) ? 1 : b.wheel ? 2 : 0; const at = o + 7; o += 9; let n = 0; if (!b.r) for (const p of b.polys) { const V = p.wv, N = p.wn; if (!V || !N) continue; n++; D[o++] = V.length; for (let i = 0; i < V.length; i++, o += 4) { D[o] = V[i][0]; D[o + 1] = V[i][1]; D[o + 2] = N[i][0]; D[o + 3] = N[i][1]; } } D[at] = n; bodies++; }
    for (let i = 0; i < S.length; i++) D[o++] = S[i]; this.flying = S; this.src = [];
    const m = { buf: this.buf, out: this.out || null, fresh: this.fresh, floor, sky, x0, endX: end, run: this.run, still: !!this.still, cells: this.cells, most: this.most, far: this.far, near: W.near, bodies, src: S.length, dt: this.clock2 - this.stamp, cx: W.cx, cy: W.cy, vw: W.vw, vh: W.vh, stamp: this.clock2, cam: cam || null, wind: !!this.wanted, blow: this.blow /* WEATHER */, lean: R.w.lean ? R.w.lean.x * R.w.lean.share(W.cx) / 9.81 : 0 /* WILD */ }; this.asked = this.run; this.busy = true; this.fresh = false; const move = [m.buf]; if (m.out) move.push(m.out); this.buf = this.out = null; w.postMessage(m, move);
  }
}
