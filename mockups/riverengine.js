// THE REAL ENGINE ON THE BOAT: the workshop's own picture of it (artbench/), brought down in size and stood in the hull. src/render.js asks for it for every boat it draws; until it is ready, or where it
// cannot be made, the boat keeps the plain engine she had before. It reads the boat and never writes to her: how large an engine looks has nothing to do with how large it is.
import { assemble, FLOOR } from '../artbench/assemble.js';
import { newRotor, stepRotor } from '../artbench/compressor.js';
import { coasting, stepDrives } from '../artbench/drives.js';
import { inferEngineId } from '../src/audio-profiles.js';
import { recipeOf, whole } from '../src/engine-mods.js';
import { quiet as hushed } from '../src/pipework.js';
import { setEngineArt } from '../src/render.js';
import './boatart.js';
import { lookOf, piecesReady } from './enginepic.js';
import { ready, shrinkPart } from './enginesizes.js';

/** Painted pixels to a metre. A real engine of these would be about a third smaller next to the boat: this is where the engines are drawn larger than life. */
const PER_M = 150, LONGEST = 2.6, LEAST = 0.62, FLOOR_Y = 0.33;

// ---- putting them together, in a worker where there is one
const made = new Map(), waiting = new Map(); let worker, told = false, next = 1, broken = false; // made: order -> the engine, null for one that could not be made
const settle = (key, e) => { const q = waiting.get(key); waiting.delete(key); made.set(key, e); while (made.size > 10) made.delete(made.keys().next().value); if (q) q.tell(); };
function onPage(key, look, P) { let e = null; try { e = ready(assemble(look, P), FLOOR); } catch (er) { console.warn('this engine could not be drawn:', er); } settle(key, e); }
function gang(P) {
  if (worker === undefined) { worker = null; try { worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' }); } catch (e) { broken = true; }
    if (worker) { worker.onmessage = (m) => { for (const [key, q] of waiting) if (q.id === m.data.id) { if (m.data.bad) console.warn('this engine could not be drawn:', m.data.bad); settle(key, m.data.e || null); return; } };
      worker.onerror = () => { broken = true; worker.terminate(); worker = null; for (const [key, q] of [...waiting]) if (q.id) onPage(key, q.look, P); }; } } // a browser that will not run a module worker
  if (worker && !told) { told = true; worker.postMessage({ pieces: P }); } return worker;
}
function order(key, look) {
  if (made.has(key) || waiting.has(key)) return; const q = { look, id: 0 }; q.done = new Promise((r) => { q.tell = r; }); waiting.set(key, q);
  piecesReady().then((P) => { if (!P) { settle(key, null); return; } const w = broken ? null : gang(P); if (w) { q.id = next++; w.postMessage({ id: q.id, look }); } else onPage(key, look, P); });
}

// ---- one engine on one boat: its own wheel, and the sizes it has been wanted in
class Aboard {
  constructor(e, spec) { this.e = e; this.spec = spec; this.rotor = newRotor(); this.clock = null; this.turn = 0; this.shots = []; this.sh = e.wheels.length || e.drives.length ? { w: e.w, h: e.h, d: e.d.slice(), tag: e.tag, wheels: e.wheels, drives: e.drives } : { w: e.w, h: e.h, d: e.d, wheels: [], drives: [] }; this.img = new ImageData(this.sh.d, e.w, e.h); }
  /** Once for each moment of the race, however many times she is drawn in it; thirty times a second is plenty for a wheel a few pixels across. */
  step(clock, o) {
    if (clock === this.clock || (this.small && this.clock !== null && clock > this.clock && clock - this.clock < 0.03)) return; const dt = this.clock === null ? 0.016 : Math.max(0, Math.min(0.1, clock - this.clock)); this.clock = clock; const runs = o.rpm > 0; const wheels = this.sh.wheels.length && (runs || this.rotor.speed >= 0.0005), drives = !this.small && this.sh.drives.length && (runs || coasting(this.rotor)); if (!wheels && !drives) return; // a belt a pixel wide is not worth the turning
    const now = { rpm: o.rpm || 0, throttle: o.throttle || 0, boost: o.boost || 0, stalled: !runs, blown: false }; if (wheels) stepRotor(this.sh, this.rotor, now, this.spec, dt); if (drives) stepDrives(this.sh, this.rotor, now, this.spec, dt); this.turn++;
  }
  /** The picture at the size next above k, with the wheel as it stands now. */
  shot(k) {
    const S = this.e.sizes; let i = S.length - 1; while (i > 0 && S[i].k < k) i--; const s = S[i]; this.small = s.k < 0.45; let q = this.shots[i];
    if (!q) { const cv = document.createElement('canvas'); cv.width = s.w; cv.height = s.h; q = this.shots[i] = { cv, c: cv.getContext('2d'), k: s.k, w: s.w, h: s.h, turn: 0 }; q.c.putImageData(s.d ? new ImageData(s.d, s.w, s.h) : this.img, 0, 0); if (!s.d) q.turn = this.turn; }
    if (q.turn !== this.turn) { q.turn = this.turn; for (const [a, b, c, e] of [...(this.small ? [] : this.sh.drives.map((w) => [w.x, w.y, w.x + w.w, w.y + w.h])), ...this.sh.wheels.map((w) => [w.x - w.r, w.y - w.r, w.x + w.r + 1, w.y + w.r + 1])]) { const f = (v) => Math.max(0, Math.floor(v * s.k)), x0 = f(a), y0 = f(b), x1 = Math.min(s.w, Math.ceil(c * s.k)), y1 = Math.min(s.h, Math.ceil(e * s.k)); if (x1 <= x0 || y1 <= y0) continue;
      if (s.d) q.c.putImageData(new ImageData(shrinkPart(this.sh.d, this.sh.w, this.sh.h, s.k, x0, y0, x1, y1), x1 - x0, y1 - y0), x0, y0); else q.c.putImageData(this.img, 0, 0, x0, y0, x1 - x0, y1 - y0); } }
    return q;
  }
}

// ---- which engine is on which boat
const ON = new WeakMap(), pool = new Map(); // boat -> { look, art, at }; the pool keeps an engine for the next boat of the same build in the same lane
function recordOf(b, ask = true) {
  let r = ON.get(b); if (!r) { r = { key: '', art: null, at: -1e9, fit: null }; ON.set(b, r); } const now = performance.now();
  if (now - r.at > 250) { r.at = now; const look = lookOf(b.spec), key = JSON.stringify(look); if (key !== r.want) { r.want = key; r.look = look; } }
  if (r.want !== r.key) { if (made.has(r.want)) { const e = made.get(r.want), id = b.lane + '|' + r.want; let a = pool.get(id); if (e && (!a || a.e !== e)) a = new Aboard(e, b.spec); if (a) { pool.delete(id); pool.set(id, a); a.spec = b.spec; a.clock = null; while (pool.size > 4) pool.delete(pool.keys().next().value); } r.art = e ? a : null; r.key = r.want; r.fit = null; } else if (ask) order(r.want, r.look); }
  return r;
}
/** Where it stands in her, in her own metres: the crank at the head of the drive shaft, and the front of it no further on than the driver, unless that would make it a toy: then the driver stands beside it. */
function fitOf(b, r) {
  if (r.fit) return r.fit; const e = r.art.e, [d0, d1] = e.drive, len = Math.max(20, d1 - d0), front = (b.xf === undefined ? b.xd0 : b.xf) - 0.02, m = Math.max(LEAST / PER_M, Math.min(1 / PER_M, LONGEST / len, (front + b.L / 2 - 0.1) / len)), back = Math.max(-b.L / 2 + 0.1, Math.min(b.pvx, front - len * m)), id = recipeOf(b.spec.engineId) ? b.spec.engineId : inferEngineId(b.spec), w = whole(id, b.spec.mods && typeof b.spec.mods === 'object' ? b.spec.mods : null);
  return (r.fit = { m, x: back - d0 * m, y: FLOOR_Y + e.floor * m, tips: e.tips.map(([x, y, a, c]) => [back + (x - d0) * m, FLOOR_Y + (e.floor - y) * m, a, -c]), back, front: back + len * m, quiet: w.exh === 'muff' || hushed(w.exh, w) || w.kind === 'D' });
}
/** What render.js is given: null while there is nothing better than the plain engine. */
setEngineArt({
  on(b, o, t) { const r = recordOf(b); if (!r.art) return null; const f = fitOf(b, r); r.art.step(o.clock === undefined ? t : o.clock, o); return f; },
  /** ctx is in her own metres, y up; fine: the screen's pixels to a metre. */
  put(ctx, b, f, fine, dx, dy) { const a = ON.get(b).art, q = a.shot(fine * f.m), sm = ctx.imageSmoothingEnabled; ctx.save(); ctx.translate(f.x + dx, f.y + dy); ctx.scale(f.m / q.k, -f.m / q.k); ctx.imageSmoothingEnabled = true; ctx.drawImage(q.cv, 0, 0); ctx.imageSmoothingEnabled = sm; ctx.restore(); },
  coming(b, ask) { const r = recordOf(b, ask), q = waiting.get(r.want); return r.key === r.want ? null : q ? q.done : true; },
  tips(b) { const r = ON.get(b); return r && r.art ? fitOf(b, r).tips : null; },
});
/** A boat that takes another's place on the water keeps the engine she was drawn with until her own is ready. */
export function keepEngine(from, to) { const r = ON.get(from); if (r) ON.set(to, { key: r.key, want: r.want, look: r.look, art: r.art, at: -1e9, fit: null }); }
/** True once there is nothing more to wait for on this boat. */
export function engineReady(b) { const r = recordOf(b); return r.key === r.want; }
