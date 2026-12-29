// THE ENGINE THAT PUSHES THE BOAT IS THE ONE YOU HEAR. Until 25 December 2026 the race took its torque from a drawn hump (bump, below) and only told the sound what it had decided. Now each engine is put on a test bench
// before it races: the gas simulation that makes its sound (src/gasengine.js, with the sizes src/gasplan.js gives it, its own pipes, cam, pistons and turbo) is run flat out at fifteen speeds, with nobody listening, and what
// its pistons give the crank is written down. The race reads that. So a pipe that rings at the wrong moment takes a bite out of the curve, and the bite is where the pipe says it is.
//
// WHAT IS KEPT FROM THE CARD. How much: the most power the curve makes is the kW on the engine's card, as it always was, so prices, classes and every part's gain or loss in the shop hold. The bench says only WHERE in the
// revs it comes. That is also why nothing is counted twice: a part's effect on how much is the shop's figure (src/engine-mods.js, src/pipework.js), its effect on where is the gas's. The shop's figure for where a pipe or
// an intake moves the pull is therefore left out of the cam the bench is told of: the bench has the pipe itself.
// WHERE THE BENCH IS NOT BELIEVED, or not wholly, is said in FAITH and in pump().
//
// THE SAME ON EVERY MACHINE: the bench runs inside exactly() (src/exactly.js), on a plan with its sizes rounded, with no dice in it, and the curve is kept to a thousandth.
// WHAT IT COSTS: a fifth of a second for a V8 on the author's PC, once for each different engine. The catalogue's are done beforehand (src/dyno-stock.js, by tools/dyno.mjs), and one whose sizes have changed since is noticed, and done again.
import { hash32 } from './rng.js';
import { exactly } from './exactly.js';
import { GasEngine } from './gasengine.js';
import { gasPlan } from './gasplan.js';
import { inferEngineId, inferTurboId, resolveAcousticConfig } from './audio-profiles.js';
import { pipesMove, recipeOf, spinOf } from './engine-mods.js';
import { STOCK } from './dyno-stock.js';

/** THE SWITCH. gas: false puts back the race as it was, to the last bit: the drawn hump, and wear that takes a smooth share and stops no cylinder. */
export const DRIVE = { gas: true, soon: false }; // soon: see benchOf

/** The hump the race used to run on, as a share of its top. Still what an engine is judged by where its sizes are not to be believed, what a block's strength and its friction are reckoned from, and what shapes a diesel's pump. */
export function bump(s, rpm) {
  const r = (rpm - s.peakTorqueRpm) / (s.redline * 0.9); let k = 1 - 0.85 * r * r; if (k < 0.15) k = 0.15;
  if (rpm > s.redline) k *= Math.max(0, 1 - (rpm - s.redline) / (0.3 * s.redline)); return k;
}

/** How far the bench is believed, engine by engine: 1 where it is not listed, and none is. The rule: as stock, with the sizes it was given, an engine has to come within 70% of the power on its card; below that its sizes are wrong, and it
 *  is believed less and less, down to nothing at 35% (tools/dyno.mjs works it out again and says if this list is no longer it). Until the evening of 25 December three were on it. The two small two-strokes choked on their own smoke
 *  (SCAVENGE in src/gasengine.js put that right: the tiller went from 70% of its card to all of it with nothing else touched), the triple had a lawnmower's ports, and the race V10 was asked for its power at 11,000, where three litres
 *  cannot make it: its crank now turns 18,000, through a gear of its own. */
export const FAITH = {};
export const faithRule = (made, card) => Math.max(0, Math.min(1, (made / card - 0.35) / 0.35));

// ---- the bench
/** The speeds, as shares of the red line, and how the run is made: samples a second, rounds to settle, and the least time for it (the waves have to have been up and down the pipes). Chosen: they come within 1% of a run ten times as long. */
export const AT = [0.2, 0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.05]; const RATE = 24000, SETTLE = 2, LEAST = 0.03;
const round = (x) => (typeof x === 'number' ? (Number.isFinite(x) ? +x.toPrecision(5) : 1e9) : Array.isArray(x) ? x.map(round) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, round(v)])) : x);
const full = (s) => (s.boostBar > 0.02 ? Math.max(0.1, Math.round(s.boostBar * 10) / 10) : 0);
const num = (x, d) => (Number.isFinite(x) ? x : d);
/** The engine in a boat's spec, as its sound has it: { id, mods, cfg }. */
function read(s) {
  const id = inferEngineId(s), mods = recipeOf(id) && s.mods && s.engineId === id ? s.mods : null, B = full(s), turboId = B ? inferTurboId(s) : 'none';
  // only what the gas can feel. Forged insides, ice, the propeller and the hull change the voice and not the breathing
  return { id, mods, B, cfg: resolveAcousticConfig({ engineId: id, turboId, mods, boostBar: B, redline: s.redline, peakTorqueRpm: num(s.peakTorqueRpm, 0.68 * s.redline) / pipesMove(id, mods, B > 0), diesel: !!s.diesel, engineKw: 100, engineMass: 140, inertia: 0.2 }) };
}
/** What the bench is given: the plan without the parts of it that only make a noise. */
export function benchPlan(s) {
  const { id, mods, B, cfg } = read(s); if (!recipeOf(id)) return null; const p = Object.assign({}, gasPlan(id, mods, cfg));
  for (const k of ['banks', 'lean', 'lights']) delete p[k]; Object.assign(p, { redline: s.redline * spinOf(id), J: 1e9, slap: 0, hiss: 0, modes: [] }); const q = round(p); if (p.bare) q.banks = q.headers.map(() => 0); q.lights = Infinity; return { plan: q, B };
}
/** Run it, a little at a time: it stops for breath every few thousand steps. Gives the torque at each speed of AT, N m. */
function* running({ plan, B }) {
  const g = new GasEngine(plan, RATE, () => 0.5), whole = plan.cycle / plan.gear, T = []; g.calm = true; let n = 0;
  for (const f of AT) {
    const per = Math.max(8, Math.round(whole / 6 / (f * plan.redline) * RATE)), rpm = whole / 6 / per * RATE, first = Math.max(SETTLE * per, Math.ceil(LEAST * RATE)); let sum = 0; // a whole number of samples to a round
    for (let i = 0; i < first + per; i++) { g.age = 0.1; g.step(rpm, 1, B); if (i >= first) sum += g.torque; if (++n % 1500 === 0) yield; } // age: its pipes are kept as warm as this speed makes them, and do not have to wait for it
    T.push(sum / per * plan.gear);
  }
  return T;
}
export function run(b) { return exactly(() => { const it = running(b); let r = it.next(); while (!r.done) r = it.next(); return r.value; }); }
const D36 = (x) => ('0' + Math.max(0, Math.min(999, x)).toString(36)).slice(-2);
/** A curve in thirty letters, and back. Only its shape: the top of it is 999. */
export const pack = (T) => { const m = Math.max(...T); return T.map((x) => D36(Math.round(999 * x / m))).join(''); };
const unpack = (w) => AT.map((_, i) => parseInt(w.slice(i * 2, i * 2 + 2), 36) / 999);
/** A plan's own name. */
export const nameOf = (b) => { const t = JSON.stringify(b); return hash32(t).toString(36) + hash32('again', t).toString(36); };

const KEPT = new Map(), JOBS = new Map(), hold = (M, k, v, n) => { if (M.size >= n) M.delete(M.keys().next().value); M.set(k, v); return v; };
/** How a boat's engine is known here: whatever changes its breathing, and its kW. */
const keyOf = (s) => [s.engineId, s.turboId, s.engineKw, s.engineId ? '' : s.engineMass, s.redline, s.peakTorqueRpm, s.boostBar, s.boostBar > 0 && !s.turboId ? s.turboLag : '', !!s.diesel, s.mods ? JSON.stringify(s.mods) : ''].join('|');
/** What the bench said of this engine: thirty letters. '' for one nobody has the sizes of. */
export function measured(s) { const b = benchPlan(s); if (!b) return ''; const k = nameOf(b); return STOCK[k] || KEPT.get(k) || hold(KEPT, k, pack(run(b)), 400); }

/** The pump of a diesel. The gas engine gives a diesel the same squirt at every speed, so it pulls the same up to the red line. A real pump is set to give less as it climbs, a fifth or so by the top, which is what gives a farm
 *  engine its shove when it is held down. Nothing in the engine's sizes says where that begins: the card does, so over the speed on the card the squirt follows the card. */
const pump = (s, rpm) => (rpm > s.peakTorqueRpm ? bump(s, Math.min(rpm, s.redline)) : 1);
const STEP = 0.05, LAST = 21; // the curve is laid out in twentieths of the red line, 0 to 1.05
function topPower(red, f) { let best = 1e-9; for (let rpm = 500; rpm <= red; rpm += 50) { const p = f(rpm) * rpm; if (p > best) best = p; } return best; }
const sure = (id) => (FAITH[id] === undefined ? 1 : FAITH[id]);
/** From what the bench said (w) to the curve the race runs on, N m at each twentieth of the red line. */
function drawn(s, w) {
  const id = inferEngineId(s), faith = sure(id), M = unpack(w), red = s.redline, oil = !!s.diesel || recipeOf(id).kind === 'D' || recipeOf(id).kind === 'T';
  const gas = new Float64Array(LAST + 1); for (let i = 0; i <= LAST; i++) { const x = i * STEP; let j = 0; while (j < AT.length - 2 && AT[j + 1] < x - 1e-9) j++; const q = (x - AT[j]) / (AT[j + 1] - AT[j]);
    gas[i] = (x < AT[0] ? M[0] * bump(s, x * red) / bump(s, AT[0] * red) /* slower than it was run: down as the hump goes */ : M[j] + (M[j + 1] - M[j]) * q) * (oil ? pump(s, x * red) : 1); }
  const at = (T, rpm) => { const x = rpm / red / STEP, i = Math.min(LAST - 1, Math.floor(x)); return T[i] + (T[i + 1] - T[i]) * Math.min(1, x - i); };
  const g = topPower(red, (rpm) => at(gas, rpm)), h = topPower(red, (rpm) => bump(s, rpm)), c = new Float64Array(LAST + 1); // each set to make the same power, then mixed
  for (let i = 0; i <= LAST; i++) c[i] = faith * gas[i] / g + (1 - faith) * bump(s, Math.min(1, i * STEP) * red) / h;
  const k = s.engineKw * 1000 / (topPower(red, (rpm) => at(c, rpm)) * 6.283185307179586 / 60); for (let i = 0; i <= LAST; i++) c[i] *= k; // and the most of it is what the card says
  return c;
}
/** A boat's engine on the bench: { c, top, done }. c: its curve, null while it is not known or when it is to run on the hump; top: the most torque on it. null with the switch off.
 *  A race cannot wait, so it asks with now. A page that only draws one may set DRIVE.soon: the run is then done in small pieces between frames, the hump stands in, and tell(f) says when it is there. */
export function benchOf(s, now) {
  if (!DRIVE.gas) return null; const key = keyOf(s); let j = JOBS.get(key);
  if (!j) { j = { c: null, top: 0, done: false, s: null, b: null, k: '', it: null }; const b = sure(inferEngineId(s)) > 0 && s.redline > 0 && s.engineKw > 0 ? benchPlan(s) : null;
    if (!b) j.done = true; else { const k = nameOf(b), w = STOCK[k] || KEPT.get(k); j.s = { engineId: s.engineId, turboId: s.turboId, engineKw: s.engineKw, engineMass: s.engineMass, redline: s.redline, peakTorqueRpm: s.peakTorqueRpm, diesel: s.diesel, boostBar: s.boostBar, turboLag: s.turboLag }; if (w) ready(j, w); else { j.b = b; j.k = k; } }
    hold(JOBS, key, j, 400); }
  if (!j.done) { if (now || !DRIVE.soon) finish(j); else { const i = WAIT.indexOf(j); if (i >= 0) WAIT.splice(i, 1); WAIT.push(j); if (WAIT.length > 6) WAIT.shift(); /* a slider being dragged: nobody wants the ones it passed */ wake(); } }
  return j;
}
const WAIT = [], HEAR = new Set(); let awake = false;
export const tell = (f) => { HEAR.add(f); return () => HEAR.delete(f); };
function ready(j, w) { j.c = drawn(j.s, w); for (let i = 0; i <= 20; i++) if (j.c[i] > j.top) j.top = j.c[i]; j.done = true; j.b = j.it = null; }
function finish(j) { let w = KEPT.get(j.k); if (!w) { w = exactly(() => { if (!j.it) j.it = running(j.b); let r = j.it.next(); while (!r.done) r = j.it.next(); return pack(r.value); }); hold(KEPT, j.k, w, 400); } ready(j, w); }
function wake() { if (awake || typeof setTimeout !== 'function') return; awake = true; setTimeout(slice, 0); }
/** Six thousandths of a second of it, the one asked for last first; then the page has its turn. */
function slice() {
  awake = false; const t0 = Date.now(); let j; while ((j = WAIT[WAIT.length - 1])) {
    if (!j.done && KEPT.has(j.k)) ready(j, KEPT.get(j.k)); if (j.done) { WAIT.splice(WAIT.indexOf(j), 1); for (const f of HEAR) f(j); continue; }
    const r = exactly(() => { if (!j.it) j.it = running(j.b); return j.it.next(); }); if (r.done) { const w = pack(r.value); hold(KEPT, j.k, w, 400); ready(j, w); WAIT.splice(WAIT.indexOf(j), 1); for (const f of HEAR) f(j); }
    if (Date.now() - t0 >= 6) break; }
  if (WAIT.length) { awake = true; setTimeout(slice, 8); }
}
/** Torque at rpm on a curve (benchOf). Over the red line it falls away as it always did: the valves no longer follow their cams, and the bench does not know about that. */
export function pull(c, red, rpm) {
  const x = rpm / red / STEP, i = x < LAST - 1 ? (x > 0 ? Math.floor(x) : 0) : LAST - 1, f = x - i, t = c[i] + (c[i + 1] - c[i]) * (f < 0 ? 0 : f > 1 ? 1 : f);
  return rpm > red ? t * Math.max(0, 1 - (rpm - red) / (0.3 * red)) : t;
}
/** When its cylinders fire, for src/misfire.js: the same ones, by the same numbers, as in its sound. */
export function engineOf(s) { const { cfg } = read(s); return { n: Math.min(24, cfg.cyl), cycle: cfg.cycleDeg, angles: cfg.angles, unit: cfg.unit, spin: cfg.spin || 1 }; }
/** The names of the engines that had to be run because they were not in the book. For tools/dyno.mjs. */
export const live = () => [...KEPT.keys()];
