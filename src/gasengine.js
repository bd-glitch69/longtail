// AN ENGINE MADE OF GAS. Nothing in here is a recording or a drawn pulse: there are cylinders with a pressure in them, valves that open and shut, fuel that burns, and pipes with waves
// running both ways along them. What is heard is the air leaving the open ends, and the block being hit from inside.
//
//   pipes      one-dimensional gas flow by its two travelling waves (Riemann's; the way Benson set it out): src/gaswave.js. l runs away from the engine, b runs back. A strong wave outruns a weak
//              one, so its front steepens by itself; a widening pipe sends some of it back. The gas in a pipe is all at one heat at a time, and what a shock wastes is taken off once for each trip down a pipe
//   cylinders  one pressure and one mass each, with the piston, the fire, the walls and the valves working on them. Burnt gas left behind is counted, and it spoils the next bang:
//              that is where an engine with a wild cam gets its lope from
//   diesels    the fuel waits a moment before it catches, and what has mixed by then goes off at once: that is the knock. The rest burns as it finds air. How much is which goes by how long it waited, in
//              thousandths of a second, and how rich it is: about half of it ticking over, and next to nothing flat out, which is why a diesel knocks at idle and smooths out as it pulls
//   crankcase  a two-stroke breathes in under its piston, through a reed, and up through its ports
//   heat       the gas comes out as hot as the fire left it, a few hundred degrees ticking over and a thousand flat out, and gives some of that to the pipes, which take their time to warm. Sound goes
//              faster in hot gas, so every note a pipe has climbs as the engine is worked and sinks again when it is let be
//   collector  fuel that nobody burnt gathers there, and may go off by itself
//   crank      told its speed by the game; every bang pushes it on a little and every squeeze holds it back
//   the air    as warm as the game says it is over the river. Cool air is denser, so a little more of it goes in at each gulp; sound goes slower in it; and it takes more from the pipes
//
// The equations are the ordinary ones. The sizes put into them (src/gasplan.js) are this game's own, many of them guesses, and nothing here has been checked against a real engine on a bench.
// Used by src/audio-dsp.js. Same seed, same sound. No memory is taken while it runs.
import { Waves } from './gaswave.js';
import { PipeHeat } from './pipeheat.js';
import { fitted, before } from './silencer.js';
import { Body } from './metal.js';
import { dsin } from './dmath.js';

/** SCAVENGE. A two-stroke has both its ports open at once, and the fresh charge comes in while the smoke is still going out. It does not stir itself into the smoke: it is aimed at the back wall, climbs it, and pushes the smoke round and
 *  out ahead of it. So what leaves is smoke first and more and more of the charge as the cylinder fills. Here the share of charge in what leaves is the square of its share in the cylinder. A cylinder given exactly its own fill is then
 *  76% clean (the hyperbolic tangent of 1), between the 63% of gases stirred together and the 100% of a perfect push; a good looped one is said to lie about there. The square is chosen for that and for being simple. The smoke is the
 *  hot part, so what leaves is hotter than the mean by the same sum, the charge being taken to be at COOL. */
const COOL = 330;
const RICH = 43e6 / 14.6; // J of diesel fuel that a kilogram of air can burn
const P0 = 101325, RG = 287, T_AIR = 300, KAP = 1.32, PSI = 0.673, CRIT = 0.53, DEG = Math.PI / 180, SN = new Float64Array(1026); for (let i = 0; i < 1026; i++) SN[i] = dsin(Math.PI * i / 1024); // by src/dmath.js, and squares below written out as x * x: the race asks this engine what it pulls (src/dyno.js), and must get the same answer to the last bit in every browser
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), NEAR = (0.99 - CRIT) / (1 - CRIT), EASE = PSI * Math.sqrt(1 - NEAR * NEAR) / 0.01;
/** How freely gas goes through a hole, for a pressure r times as great on the far side. Past the speed of sound it goes no faster. */
function psi(r) { if (r <= CRIT) return PSI; if (r >= 1) return 0; const q = (r - CRIT) / (1 - CRIT); return PSI * Math.sqrt(1 - q * q); }
/** The same, for a box so nearly level with the air outside that one sample would overshoot: the last hundredth is a straight line down to nothing. */
function ease(r) { return r > 0.99 ? EASE * (1 - r) : psi(r); }
/** How far open a valve is at t, between a and b: 0 to 1, with a while at the top. */
function lift(t, a, b) { if (t <= a || t >= b) return 0; const x = 1024 * (t - a) / (b - a), i = x | 0, s = SN[i] + (SN[i + 1] - SN[i]) * (x - i), y = 1.35 * s * s; return y > 1 ? 1 : y; }

/** The same for a hole that the corner of a rotor sweeps over: there is no valve to lift, so it is open as soon as the corner is past, and shut again as fast. SWEEP: degrees of the chamber's own cycle that takes. */
const SWEEP = 22;
/** A rotor's chamber is long and flat and sliding along, a poor place for a fire, so no two burn alike even flat out: how much more or less a burn can be than the last. */
const UNEVEN = 0.3;
/** And it breathes in through a filter box, so the air going in tears itself up a quarter as loudly as it does past the others' bare throats. By ear: it was all hiss. */
const FILTER = 0.25;
function swept(t, a, b) { if (t <= a || t >= b) return 0; const u = t - a, v = b - t, x = u < v ? u : v; return x > SWEEP ? 1 : x / SWEEP; }

/** What a pipe is, apart from its waves. hot: exhaust gas (its powers come out as whole numbers: density A^6, pressure A^8), otherwise air (A^5, A^7). prof: [[metres, width at one end, at the other], ...]. */
export class Pipe {
  constructor(prof, a0, dt, hot, rough = 1, few = false) {
    let len = 0; for (const s of prof) len += s[0]; this.prof = prof; this.a0 = a0; this.hot = hot; this.g1 = hot ? 1 / 6 : 0.2; this.n = Math.max(few ? 1 : 4, Math.round(len * 0.6 / (a0 * dt))); this.dx = len / this.n; this.C = Math.min(0.72, a0 * dt / this.dx); this.rough = rough;
    this.F0 = Math.PI / 4 * prof[0][1] * prof[0][1]; this.dn = prof[prof.length - 1][2]; this.F1 = Math.PI / 4 * this.dn * this.dn; this.rho = (hot ? 4 / 3 : 1.4) * P0 / (a0 * a0); this.k = this.rho * a0 * this.F0 / this.g1; this.rT = Math.sqrt(a0 * a0 / ((hot ? 4 / 3 : 1.4) * RG));
    this.kw = 1 - Math.exp(-2 * Math.PI * Math.min(9000 * Math.sqrt(0.6 / Math.max(0.2, len)), 0.4 / dt) * dt); this.inL = this.inB = this.wl = this.wb = 0; this.i = 0; this.j = 0;
  }
  /** What a wave loses in piece i however quiet it is, with sound going k times as fast: the little that a change of width makes too much (src/gaswave.js; no less of it in a cool pipe than in the one it was built as, or a cool one could still sing; and half as much again, which is chosen: the least tried that left none of 118 pipes sounding with the engine stopped), and the drag and the warmth the wall takes (Kirchhoff's sum for a round
   *  pipe). The wall takes more of a high note than of a low one; here it is what it takes at 500 Hz, for all of them. Without it a flared pipe could go on sounding with the engine stopped. A real wall does it in every pipe; here only a tail with a shape has it, because the plain ones were liked as they are and never sang. */
  still(W, i, k) { const a = W.row[5][this.i + i] / (k < 1 ? k : 1), H = W.row[7][this.i + i]; W.row[8][this.i + i] = 1.5 * a * a * H + this.wall[i] / H; }
  lay(W, at, wall) {
    this.i = at; this.j = at + this.n - 1; const { prof } = this, wide = (x) => { let y = 0; for (const s of prof) { if (x <= y + s[0] || s === prof[prof.length - 1]) return s[1] + (s[2] - s[1]) * clamp((x - y) / s[0], 0, 1); y += s[0]; } return 0.03; };
    this.wall = new Float64Array(this.n); for (let i = 0; i < this.n; i++) { const d0 = wide(i * this.dx), d1 = wide((i + 1) * this.dx); W.row[4][at + i] = this.C; W.row[5][at + i] = this.g1 * 2 * Math.tanh(Math.log(d1 / d0)) * this.C; W.row[6][at + i] = this.g1 * 0.012 * this.rough * 2 * this.dx * this.C / (d0 + d1) + this.g1 * this.C * Math.abs(Math.log(d1 / d0)) * clamp((Math.abs(d1 - d0) / 2 / this.dx - 0.12) / 0.2, 0, 1); W.row[7][at + i] = 0.5 / this.g1; this.wall[i] = (wall ? 1 : 0) * 1.4 * Math.sqrt(Math.PI * 500 * (this.hot ? 7e-5 : 1.6e-5)) / ((d0 + d1) / 4) * this.C * this.dx / this.a0; this.still(W, i, 1); } // widening: tanh, because across a step the gas is fast on one side and slow on the other, and what goes in must come out. Rubbing: an ordinary figure for a steel pipe, more for a rough one, and at a sudden step (from about 7 degrees a side, all of it by 18) what the gas loses tearing off the wall
  }
}

/** A strong wave stands up into a shock, and a shock wastes some of itself as heat, by the cube of how strong it is: a common wave loses nothing to speak of, and the blast from a cylinder on two bars of boost cannot build
 *  on itself for ever. How much for each trip down a pipe is chosen: the least that stops that. */
const SHOCK = 2;
/** What is left of a wave x. Up to EDGE (some eleven bars) it is x less its cube's worth. That sum turns over and then runs away for anything stronger, so from there on it levels off instead, without a corner. */
const EDGE = 0.35, LEFT = EDGE - SHOCK * EDGE * EDGE * EDGE, SLOPE = 1 - 3 * SHOCK * EDGE * EDGE, SPARE = 0.1;
/** What an open end sends back up a hot pipe for a wave x that reaches it. Blowing out, the gas leaves as a jet at the pressure of the air outside. Sucking in, the air has to be got moving first, and it pays for its speed in
 *  pressure: a^2 + u^2/6 stays what it was in still air. And nothing goes in at a hole faster than sound. Without this a pipe could pull itself round and round for ever on air that cost it nothing. */
function mouth(x) { if (x >= 0) return -x; const m = -x, k = 1 + 6 * m, b = m - (k - Math.sqrt(k * k - 42 * m * m)) / 3.5, most = (1 - 3.5 * m) / 2.5; return b < most ? b : most; }
/** How fast gas gets from where the pipes meet (pressure x, coming in at speed v) into a tail with the wave b coming up it, when it would go in at y: speed is bought with pressure here too, and nothing passes the way in faster than sound. */
function entry(y, b, x, v) { const q = 1 + b, S = (1 + x) * (1 + x) + 1.5 * v * v, d = 7 * S - 6 * q * q, z = d > 0 ? (Math.sqrt(d) - q) / 3.5 : 0, most = q / 2.5, m = z < most ? z : most; return m < y ? (m > 0 ? m : 0) : y; }
function shock(x) { if (x <= EDGE && x >= -EDGE) return x - SHOCK * x * x * x; const y = LEFT + SPARE * (1 - Math.exp(-SLOPE * ((x < 0 ? -x : x) - EDGE) / SPARE)); return x < 0 ? -y : y; }
const GO = new Float64Array(1); // in an array, because a plain number that keeps changing is a new object every time, and the sound thread would have to stop and sweep them up
/** Gas that is forced through a narrow place tears itself up, and hisses. TEAR: how much of the push past an exhaust valve is that, at random; GULP: the same for the air past the throttle. Both chosen, by ear and against
 *  133 petrol cars ticking over, which have far more top than smooth gas gives. The ticking of the valves does the rest. A fast jet is far noisier than a slow one, so TEAR counts in full only from a push of PUSH up (as hard as any
 *  engine pushes), and by the square of its share below that. The hiss falls away above so many a second: EDGY at the valves, HUSH at the throttle. Brighter than this, it hid a big end, a gasket and the V8's own edge near the redline. */
const TEAR = 0.12, GULP = 0.04, PUSH = 0.3, EDGY = 2500, HUSH = 2000;
/** Through a valve: how much goes from a cylinder (pc, Tc) by a hole of area Av into the engine's end of a pipe whose arriving wave is w (0: still air). kg/s, out of the cylinder; the wave to send in is left in GO[0].
 *  room: how much of the pipe a kilogram of it takes, against the hot gas the pipe is reckoned to be full of. A cylinder that does not burn pushes out cold air, a third the size, and must not be heard as if it were exhaust. */
function through(q, w, pc, rTc, Av, room = 1) {
  const hot = q.hot; w += 1; const r = pc / P0, y = r - 1, xc = hot ? Math.sqrt(Math.sqrt(Math.sqrt(r))) : Math.abs(y) < 0.05 ? 1 + y * (1 / 7 - y * (3 / 49)) : Math.pow(r, 1 / 7); if (xc - w < 1e-7 && w - xc < 1e-7) { GO[0] = w - 1; return 0; }
  const s = Av / 16.941, out = s * pc / rTc * room, inn = s * P0 / q.rT, k = q.k; let a = w, c = xc, fa = xc > w ? -out * psi(P0 * pw(w, hot) / pc) : inn * pw(w, hot) / w * psi(pc / (P0 * pw(w, hot))), x2 = xc * xc, fc = k * x2 * x2 * (hot ? x2 : xc) * (xc - w), x = xc;
  if (fa * fc < 0) for (let i = 0; i < 5; i++) {
    x = (a * fc - c * fa) / (fc - fa); x2 = x * x; const d = x2 * x2 * (hot ? x2 : x), p = P0 * d * x2, f = k * d * (x - w) - (p < pc ? out * psi(p / pc) : -inn * d * x * psi(pc / p)); if (f < 3e-6 && f > -3e-6) break;
    if (f * fc < 0) { a = c; fa = fc; } else fa *= 0.5; c = x; fc = f; // false position, Illinois's way
  }
  GO[0] = 2 * x - w - 1; x2 = x * x; const go = k * x2 * x2 * (hot ? x2 : x) * (x - w); return go > 0 ? go / room : go;
}
function pw(x, hot) { const y = x * x, z = y * y; return hot ? z * z : z * y * x; }

export class GasEngine {
  /** plan: from src/gasplan.js. rand: 0 to 1, the voice's own. */
  constructor(plan, sr, rand, plain = false) {
    this.p = plan; this.sr = sr; this.dt = 1 / sr; this.rand = rand; const n = this.n = plan.angles.length, F = () => new Float64Array(n);
    this.pc = F(); this.m = F(); this.fresh = F(); this.back = F(); this.V = F(); this.burn = F(); this.Q = F(); this.x0 = F(); this.d0 = F(); this.pre = F(); this.side = F(); this.did = new Uint8Array(n); this.pk = F(); this.mk = F(); this.of = new Int32Array(n); plan.groups.forEach((K, g) => { for (const i of K) this.of[i] = g; });
    this.Ap = Math.PI / 4 * plan.bore * plan.bore; this.Vd = this.Ap * plan.stroke; this.Vc = this.Vd / (plan.cr - 1);
    this.heads = plan.headers.map((h) => new Pipe(h.prof, plan.aHead, this.dt, true, h.rough, h.few)); this.tails = plan.tails.map((t) => new Pipe(t.prof, plan.aTail, this.dt, true, t.rough, t.few)); this.runs = plan.runners.map((r) => new Pipe(r.prof, 347, this.dt, false));
    this.all = [...this.heads, ...this.tails, ...this.runs]; this.W = new Waves(this.all.map((q) => q.n), plain); this.all.forEach((q, i) => q.lay(this.W, this.W.at[i], this.tails.includes(q) && q.prof.some((s) => s[1] !== s[2])));
    this.kids = plan.groups; this.outs = plan.groups.map((_, g) => this.tails.filter((_, i) => plan.tails[i].g === g)); this.ends = plan.bare ? this.heads : this.tails; this.first = plan.bare ? 0 : this.heads.length; this.bank = plan.banks || plan.tails.map((t) => t.bank || 0); const N = this.ends.length; this.rad = new Float64Array(N); this.was = new Float64Array(N); this.rw = new Float64Array(this.runs.length); this.kr = this.ends.map((t) => 1 - Math.exp(-this.dt * 1.6 * t.a0 / t.dn)); this.raw = new Float64Array(plan.groups.length); this.go = new Uint8Array(n).fill(1); this.ok = new Uint8Array(n).fill(1); this.ask = null; this.wet = 1; this.pop = new Float64Array(plan.groups.length); this.lit = new Float64Array(plan.groups.length); this.ku = 1 - Math.exp(-1 / (0.0013 * sr));
    this.room = plan.groups.map((K, g) => [...K.map((i) => this.heads[i]), ...this.outs[g]].reduce((v, q) => v + q.F1 * q.n * q.dx, 0)); // the space unburnt fuel gathers in, m3
    // the space above the piston, once round. A rotary's chamber fills and empties the same way, at two thirds of the shaft's speed
    this.vol = new Float64Array(722); for (let i = 0; i < 722; i++) { const r = i * 0.5 * DEG, s = Math.sin(r) * 0.29; this.vol[i] = this.Vc + this.Vd * 0.5 * (1 - Math.cos(r) + (plan.kind === 'R' ? 0 : (1 - Math.sqrt(1 - s * s)) / 0.29)); }
    this.spot = new Int32Array(n); for (let i = 0; i < n; i++) this.spot[i] = (plan.kind === 'R' ? i / 3 | 0 : i) % plan.metal.where.length; /* a rotor's three chambers stand in one place */ this.body = new Body(plan.modes, plan.metal.where, plan.metal.size, sr); this.kh = 1 - Math.exp(-2 * Math.PI * 800 / sr); this.ke = 1 - Math.exp(-2 * Math.PI * EDGY / sr); this.kq = 1 - Math.exp(-2 * Math.PI * HUSH / sr); this.gulp = 0; this.tear = new Float64Array(plan.angles.length); this.kp = Math.exp(-1 / (0.004 * sr)); this.kl = Math.exp(-1 / (0.35 * sr));
    this.cans = this.tails.map((q, i) => { const c = fitted(plan.tails[i].can, q, sr); if (c) this.room[plan.tails[i].g] += c.V; return c; }); this.canned = this.cans.some((c) => c !== null); this.dueA = this.dueB = 0; // the silencers that are more than a shape: src/silencer.js. due: what would have left the pipes without them
    this.hot = [...this.heads, ...this.tails]; this.cool = this.hot.map((q) => ({ rho: q.rho, k: q.k, rT: q.rT, C: q.C, ar: Array.from({ length: q.n }, (_, i) => this.W.row[5][q.i + i]), fr: Array.from({ length: q.n }, (_, i) => this.W.row[6][q.i + i]) })); this.calm = false; this.wind = 0; this.prop = null; // what hangs on the crank (src/propload.js), when there is anything
    this.airK = T_AIR; this.ka = 1; this.still = this.runs.map((q) => ({ rho: q.rho, k: q.k, rT: q.rT, C: q.C, a0: q.a0, ar: Array.from({ length: q.n }, (_, i) => this.W.row[5][q.i + i]), fr: Array.from({ length: q.n }, (_, i) => this.W.row[6][q.i + i]) }));
    this.warm1 = this.heads.map((q) => new PipeHeat(q.prof)); this.warm2 = this.tails.map((q) => new PipeHeat(q.prof)); this.reset();
  }
  /** As it was when it was new: standing at deg, cold, clean, with fuel and a spark for every cylinder, and nobody holding it. What it is told from outside each block (calm, wind, the air) and who it asks stay. An engine that is switched off is told so afterwards (GasVoice.cut). */
  reset(deg = 0) {
    this.go.fill(1); this.ok.fill(1); this.wet = 1; this.held = false; this.crank = deg; this.trail = 0; /* how far a diesel's governor has shut the fuel off because the engine is being let run down, 0 to 1: told from outside, once a block */ this.w = 0; this.mean = 0; this.map = this.p.boosted || this.p.diesel ? P0 : 0.45 * P0; this.outA = this.outB = this.inn = this.block = 0; this.thrW = 0; this.torque = 0; this.air = this.air1 = this.gulp = 0; this.tear.fill(0); this.pops = 0;
    for (let i = 0; i < this.n; i++) { const c = this.place(i); this.pc[i] = P0; this.V[i] = c; this.m[i] = P0 * c / (RG * 600); this.fresh[i] = this.back[i] = this.burn[i] = this.did[i] = this.side[i] = this.Q[i] = 0; this.pk[i] = P0; this.mk[i] = P0 * (this.p.caseV - c) / (RG * 320); }
    this.eT = this.eM = 0; this.Te = this.age = this.spin = this.flow = 0; for (const q of [...this.warm1, ...this.warm2]) q.wall = q.mean = q.out = this.airK; this.kH = this.kT = 1; this.tick = 0; this.Tb = this.p.Tex; for (let i = 0; i < this.hot.length; i++) this.suit(i, 1);
    this.W.clear(); for (const q of this.all) q.inL = q.inB = q.wl = q.wb = 0; this.rad.fill(0); this.was.fill(0); this.rw.fill(0); this.raw.fill(0); this.pop.fill(0); this.body.clear(); for (const c of this.cans) if (c) c.clear();
  }
  /** The same engine o, with another pipe or another part on it: it goes on turning, with the gas and the heat it had. A pipe of another length has the old one's waves spread along it. Gives whether it could. */
  like(o) {
    if (o.n !== this.n || o.p.cycle !== this.p.cycle || o.p.gear !== this.p.gear) return false; const same = (a, b) => a.length === b.length;
    for (const k of ['pc', 'm', 'fresh', 'back', 'burn', 'Q', 'x0', 'd0', 'pre', 'side', 'did', 'pk', 'mk', 'go', 'ok', 'raw', 'pop', 'lit', 'rw', 'tear']) if (same(o[k], this[k])) this[k].set(o[k]);
    for (const k of ['crank', 'w', 'mean', 'map', 'thrW', 'torque', 'air', 'air1', 'gulp', 'eT', 'eM', 'Te', 'age', 'spin', 'flow', 'tick', 'Tb', 'wet', 'held', 'wind', 'trail']) this[k] = o[k];
    for (let i = 0; i < this.n; i++) { const V = this.place(i); this.m[i] *= V / o.V[i]; this.fresh[i] *= V / o.V[i]; this.V[i] = V; } // as full as it was, whatever size it is now
    if (o.airK !== this.airK) this.breathe(o.airK); const heat = (A, B) => { if (same(A, B)) A.forEach((q, i) => { B[i].wall = q.wall; B[i].mean = q.mean; B[i].out = q.out; B[i].hi = q.hi; B[i].ho = q.ho; }); }; heat(o.warm1, this.warm1); heat(o.warm2, this.warm2);
    this.kH = o.kH; for (let i = 0; i < this.heads.length; i++) this.suit(i, o.kH); this.kT = o.kT; for (let i = this.heads.length; i < this.hot.length; i++) this.suit(i, o.kT);
    for (const [A, B] of [[o.heads, this.heads], [o.tails, this.tails], [o.runs, this.runs]]) if (same(A, B)) A.forEach((q, i) => { const z = B[i]; for (const k of ['inL', 'inB', 'wl', 'wb']) z[k] = q[k]; for (const [s, d] of [[o.W.l, this.W.l], [o.W.b, this.W.b]]) for (let j = 0; j < z.n; j++) { const x = z.n > 1 ? j * (q.n - 1) / (z.n - 1) : 0, a = Math.min(q.n - 1, x | 0), b = Math.min(q.n - 1, a + 1); d[z.i + j] = s[q.i + a] + (s[q.i + b] - s[q.i + a]) * (x - a); } });
    if (same(o.ends, this.ends)) { this.rad.set(o.rad); this.was.set(o.was); } this.body.like(o.body); return true;
  }
  /** Pipe i, with sound going k times as fast in it as it was built for. */
  suit(i, k) { const q = this.hot[i], c = this.cool[i], W = this.W.row, n = q.n, at = q.i, h = i - this.first; q.C = c.C * k; for (let j = 0; j < n; j++) { W[4][at + j] = c.C * k; W[5][at + j] = c.ar[j] * k; W[6][at + j] = c.fr[j] * k; q.still(this.W, j, k); } q.a0 = (i < this.heads.length ? this.p.aHead : this.p.aTail) * k; q.rho = c.rho / (k * k); q.k = c.k / k; q.rT = c.rT * k; if (h >= 0) { this.was[h] *= (this.p.bare ? this.kH : this.kT) / k; /* the same breath, not a new one */ this.kr[h] = 1 - Math.exp(-this.dt * 1.6 * q.a0 / q.dn); if (this.cans[h]) this.cans[h].suit(k); } }
  /** The air outside, K. It fills the intake pipes. At 300 every figure is as it was built. */
  breathe(K) {
    const k = Math.sqrt(K / T_AIR), W = this.W.row; for (let i = 0; i < this.runs.length; i++) { const q = this.runs[i], c = this.still[i], at = q.i; q.C = c.C * k; for (let j = 0; j < q.n; j++) { W[4][at + j] = c.C * k; W[5][at + j] = c.ar[j] * k; W[6][at + j] = c.fr[j] * k; q.still(this.W, j, k); } q.a0 = c.a0 * k; q.rho = c.rho / (k * k); q.k = c.k / k; q.rT = c.rT * k; this.rw[i] *= this.ka / k; /* the same breath, not a new one */ }
    this.airK = K; this.ka = k;
  }
  /** The heat in the pipes, a few hundred times a second (src/pipeheat.js). An engine first met running has been running for a while; one that was started with the key was cold. */
  warmth(t) {
    if (this.held && this.age < 0.6) this.age = 9;
    const nh = this.heads.length, nt = this.tails.length, on = this.eM > 1e-9, young = this.age < 0.6; this.flow += (this.eM / t - this.flow) * Math.min(1, t / (young ? this.age + t : 0.25));
    if (on) { const T = clamp(this.eT / this.eM, 330, 1500); this.Te = this.Te ? this.Te + (T - this.Te) * Math.min(1, t / (this.age < 0.2 ? 0.05 : 0.25)) : T; if (young) this.age += t; } this.eT = this.eM = 0; if (!this.Te) return;
    const dt = young && on ? 0 : t, going = this.flow > 1e-5 ? this.flow : 0; let h = 0, out = 0, e = 0;
    for (let i = 0; i < nh; i++) { const q = this.warm1[i]; q.step(this.Te, going / nh, this.airK, this.wind, dt); h += q.mean / nh; out += q.out / nh; }
    if (this.p.turb > 0) out *= 1 - this.spin; // what a turbine takes out to push the air in is gone from the gas behind it
    for (let i = 0; i < nt; i++) { const q = this.warm2[i]; q.step(out, going / nt, this.airK, this.wind, dt); e += q.mean / nt; } if (!nt) e = out; if (!going) return; this.Tb = h;
    const f = (x, a) => clamp(Math.sqrt(x * (4 / 3 * RG)) / a, 0.6, 1.16), kH = f(h, this.p.aHead), kT = f(e, this.p.aTail);
    if (Math.abs(kH - this.kH) > 0.0008) { for (let i = 0; i < nh; i++) this.suit(i, kH); this.kH = kH; } if (Math.abs(kT - this.kT) > 0.0008) { for (let i = nh; i < this.hot.length; i++) this.suit(i, kT); this.kT = kT; }
  }
  /** Where cylinder i is in its round: 0 at the top with the fire in it. */
  turn(i) { let t = this.crank * this.p.gear - this.p.angles[i]; const cy = this.p.cycle; if (t < 0) t += cy; if (t >= cy) t -= cy; return t; }
  place(i) { const t = this.turn(i), y = (t >= 360 ? t - 360 : t) * 2, j = y | 0; return this.vol[j] + (this.vol[j + 1] - this.vol[j]) * (y - j); }
  /** One sample. rpm, throttle 0 to 1, boost bar. Leaves outA, outB (what the two sides' pipes give the air), inn (the intake) and block (the metal). */
  step(rpm, thr, boost) {
    const P = this.p, dt = this.dt, n = this.n, six = rpm * 6, W = this.W, L = W.l, M = W.b, two = P.kind === '2', rotor = P.kind === 'R', cy = P.cycle, vol = this.vol, spd = six + this.w, deg = spd * dt, whole = cy / P.gear; /* it can swing back as it stops */ this.crank += deg; if (this.crank >= whole) this.crank -= whole; else if (this.crank < 0) this.crank += whole;
    const at = this.crank * P.gear, step = deg * P.gear, fast = rpm / P.redline, oil = P.diesel, noise = this.rand() * 2 - 1, wild = this.calm ? 0.5 : 1; let tq = 0, suck = 0, inn = 0; this.gulp += (noise - this.gulp) * this.kq; this.air1 += (noise - this.air1) * this.kh; this.air += (this.air1 - this.air) * this.kh; // a jet a few centimetres wide tears itself up mostly below a thousand a second
    const r7 = this.map / P0, boxX = P.open ? 0 : Math.pow(r7, 1 / 7) - 1, cold = 260, warm = 4.2e-4 * (0.5 + 0.8 * fast);
    for (let i = 0; i < n; i++) {
      let th = at - P.angles[i]; if (th < 0) th += cy; if (th >= cy) th -= cy; const y = (th >= 360 ? th - 360 : th) * 2, j = y | 0, V0 = this.V[i], V = vol[j] + (vol[j + 1] - vol[j]) * (y - j), dV = V - V0, ph = th > cy - 120 ? th - cy : th, head = this.heads[i], run = this.runs[i]; this.V[i] = V;
      let p = this.pc[i], m = this.m[i], T = p * V0 / (m * RG), dH = 0, dm = 0; if (!(T > 200)) T = 200; else if (T > 3200) T = 3200;
      const part = this.fresh[i] / m, le = rotor ? swept(th, P.evo, P.evc) : lift(th, P.evo, P.evc), li = rotor ? swept(th, P.ivo, P.ivc) : lift(th, P.ivo, P.ivc), rT = le + li > 0 ? Math.sqrt(T) : 0;
      if (le > 0) { const cold = this.go[i] ? 1 : T / (head.rT * head.rT), g = through(head, M[head.i], p, rT, P.Ae * le, cold < 1 ? cold : 1) * dt; { const u = GO[0] - M[head.i], s = u < 0 ? -u : u; this.tear[i] += (this.rand() * 2 - 1 - this.tear[i]) * this.ke; head.inL = GO[0] + TEAR * u * (s < PUSH ? s * s / (PUSH * PUSH) : 1) * this.tear[i]; } if (g > 0) { const go = two ? part * part : part, Tg = two && T > COOL ? Math.min(3200, T + part * (T - COOL)) : T; /* what leaves a two-stroke is not a fair share of what is in it: SCAVENGE, above */ this.eT += g * Tg; this.eM += g; dH -= g * Tg; this.fresh[i] -= g * go; this.raw[this.of[i]] += g * go * this.wet; } else dH -= g * this.Tb; dm -= g; } else head.inL = M[head.i];
      if (two) { // up from under the piston, and in from outside to under it
        const k = this.pk[i], C0 = P.caseV - V0, C1 = P.caseV - V, mk = this.mk[i], Tk = clamp(k * C0 / (mk * RG), 220, 700); let g = 0; if (li > 0) { g = (k > p ? P.Ai * li * k / Math.sqrt(RG * Tk) * psi(p / k) : -P.Ai * li * p / (16.941 * rT) * psi(k / p)) * dt; if (g > 0) { dH += g * Tk; this.fresh[i] += g; } else { dH += g * T; this.fresh[i] += g * part; } dm += g; }
        const arr = M[run.i]; let f = 0; if (P0 * pw(arr + 1, false) > k) f = -through(run, arr, k, Math.sqrt(Tk), P.reed) * dt; else GO[0] = arr; run.inL = GO[0]; // the reed opens inwards only
        const c1 = Math.max(2e4, k + (1.38 * RG * (f * (this.airK + 5) - g * (g > 0 ? Tk : T)) + 1.38 * k * dV) / C1); this.pk[i] = c1; this.mk[i] = Math.max(1e-7, mk + f - g);
      } else if (li > 0) { const g = through(run, M[run.i], p, rT, P.Ai * li) * dt; run.inL = GO[0]; if (g > 0) { dH -= g * T; this.fresh[i] -= g * part; this.back[i] += g * (1 - part); } else { const h = -g, old = h < this.back[i] ? h : this.back[i]; this.back[i] -= old; dH += old * 550 + (h - old) * (this.airK + 20); /* the port is warm */ this.fresh[i] += h - old; } dm -= g; } else run.inL = M[run.i];
      // the fire
      let dQ = 0;
      if (ph > -40 && ph < 170) {
        if (this.did[i] === 0 && ph < 0) { if (this.ask) this.go[i] = this.ask(i) ? 1 : 0; /* the one moment it is settled whether this one burns, before there is any fire: whoever cuts it says so here, and whoever wants to know reads ok */ const left = clamp(1 - this.fresh[i] / m, 0, 1), dice = (this.rand() + this.rand() - 1) * wild; this.did[i] = 1; this.burn[i] = 0;
          if (oil) { const wait = clamp(1.05 - 0.55 * thr - 0.2 * boost + 0.12 * dice, 0.35, 1.4), late = wait * 1e-3 * six; this.x0[i] = -P.spark - 4 * fast + late; this.d0[i] = 38 + 40 * thr; this.Q[i] = P.fuel * (0.13 + 0.87 * thr) * (1 + 0.6 * boost) * P.trim[i] * (1 + 0.03 * dice) * (1 - this.trail); /* let go at speed, the governor gives it nothing: air goes in and air comes out, until it is nearly down to its idle */
            this.pre[i] = clamp(1 - 0.926 * Math.pow(clamp(this.Q[i] / RICH / Math.max(this.fresh[i], 1e-7), 0.05, 1.5), 0.37) / Math.pow(wait, 0.26), 0.03, 0.6); } // Watson, Pilley and Marzouk's rule. It goes by the time waited and not by how far the crank went meanwhile, or most of the fuel would go off at the top at speed
          else { const slow = 1 + 2.6 * left * left + 0.4 * (1 - fast) * left, poor = left > P.limp ? clamp((left - P.limp) * 5, 0, 0.95) : 0, miss = !this.calm && this.rand() < poor * 0.8; this.x0[i] = -(P.spark + 20 * Math.min(1, fast * 1.6) * (1 - 0.35 * thr)) + 4 * dice * slow + P.lag; this.d0[i] = P.burn * slow * (1 + ((rotor ? UNEVEN : 0.05) + 0.5 * left * left) * dice); this.Q[i] = miss ? 0 : this.fresh[i] * P.heat * P.trim[i] * (1 - 0.5 * poor) * (rotor ? 1 + UNEVEN * dice : 1); } if (!this.go[i]) this.Q[i] = 0; this.ok[i] = this.Q[i] > 0 ? 1 : 0; }
        if (this.did[i] === 1 && ph > this.x0[i]) { const z = (ph - this.x0[i]) / this.d0[i]; let x; if (oil) { const u = (ph - this.x0[i]) / 7; x = this.pre[i] * (u < 1.6 ? 1 - Math.exp(-6.9 * u * u * u) : 1) + (1 - this.pre[i]) * (1 - Math.exp(-5 * z * Math.sqrt(z))); } else x = 1 - Math.exp(-5 * z * z * z);
          dQ = (x - this.burn[i]) * this.Q[i]; if (dQ < 0) dQ = 0; this.burn[i] = x; if (z > 1.3 || ph > 150) { this.did[i] = 2; if (this.Q[i] > 0) this.fresh[i] = 0; } }
      } else if (th > 200 && th < 235) this.did[i] = 0;
      // the walls, and all of it together
      const wall = (cold + warm * p) * (2 * this.Ap + 4 * V / P.bore) * (T - 430) * dt; let p1 = p + ((KAP - 1) * (dQ - wall) + KAP * RG * dH - KAP * p * dV) / V; if (p1 < 4000) p1 = 4000; m += dm; if (m < 1e-7) m = 1e-7; if (this.fresh[i] < 0) this.fresh[i] = 0; else if (this.fresh[i] > m) this.fresh[i] = m;
      this.pc[i] = p1; this.m[i] = m; if (step > 0) tq += (p1 - P0) * dV / (step * DEG); if (dQ > 0) this.body.burn(this.spot[i], p1 - p + KAP * p * dV / V); // the squeeze is smooth and rings nothing: only what the fire adds
      if (P.slap > 0) { const h = th >= 360 ? th - 360 : th, up = h > 180, a = (up ? h - 180 : h) * (1024 / 180), q = a | 0, sf = (p1 - P0) * (up ? -1 : 1) * SN[q], o = this.side[i]; if (sf * o < 0) { const d = sf > o ? sf - o : o - sf; this.body.piston(this.spot[i], P.slap * (d > 2e5 ? 2e5 : d) * (0.6 + 0.8 * this.rand())); } this.side[i] = sf; } // the piston crosses its bore when the push on its side changes over
      // the intake's far end: the box behind the throttle, or the open air
      const e = L[run.j], flow = run.rho * run.a0 * run.F1 * (e - boxX) / run.g1; run.inB = 2 * boxX - e; if (P.open) { inn -= flow - this.rw[i]; this.rw[i] = flow; } else suck -= flow;
    }
    this.spin = 0.07 * boost / (0.6 + 0.35 * boost); if (!P.open) { const top = P0 * (1 + boost + P.blown), r = this.map / top, A = P.idleA * (1 + 2.6 * fast) + (P.fullA - P.idleA) * (oil ? 1 : thr * thr) /* the idle valve lets more by at speed, as they do, or the box would be sucked flat */, g = r < 1 ? A * top / (293.4 * this.ka) * ease(r) * (1 + (rotor ? 0.05 * FILTER : 0.05) * this.air + (rotor ? GULP * FILTER : GULP) * this.gulp) : -A * this.map / (293.4 * this.ka) * ease(1 / r); this.map = clamp(this.map + 1.4 * RG * this.airK * (g - suck) * dt / P.box, 6000, 6e5); inn = g - this.thrW; this.thrW = g; } // the box and the throttle
    // where the pipes meet: one pressure for all of them, and what goes in comes out. A turbine holds the gas back on its way to the tail
    if ((this.tick = (this.tick + 1) & 63) === 0) this.warmth(64 * dt); const wh = 1 / (P.aHead * this.kH), wt = 1 / (P.aTail * this.kT); let A = 0, B = 0;
    for (let g = 0; g < this.kids.length; g++) {
      const K = this.kids[g], O = this.outs[g]; let s = 0, t = 0; for (let j = 0; j < K.length; j++) { const q = this.heads[K[j]], w = q.F1 * wh; s += w * L[q.j]; t += w; } for (let j = 0; j < O.length; j++) { const w = O[j].F0 * wt / (1 + P.turb); s += w * M[O[j].i]; t += w; }
      let x = s / t; const raw = this.raw[g] *= this.kl; if (raw > P.lights && !this.calm) { const c = raw / P.lights; if (this.rand() < dt * 9 * (c - 1) * (0.3 + fast)) { const d = 0.33 * raw * P.heat * 0.5 / (this.room[g] * P0) / 8; this.pop[g] = d > 0.055 ? 0.055 : d; /* half a bar: a bang, and not a shell */ this.raw[g] = 0; this.lit[g] = 0; this.pops++; } } if (this.pop[g] > 1e-5) { this.lit[g] += (1 - this.lit[g]) * this.ku; x += this.pop[g] * this.lit[g] * this.lit[g]; this.pop[g] *= this.kp; } // it takes a moment to catch, and a little longer to be over
      let free = 0, less = 0; for (let j = 0; j < K.length; j++) { const y = 2 * (L[this.heads[K[j]].j] - x); if (y > free) free = y; } // the speed the gas comes with. Any more than that it has to find for itself on the way into the tail, and pays for it (entry)
      for (let j = 0; j < O.length; j++) { const o = O[j], b = M[o.i], y = 2 * (x - b) / (1 + P.turb), v = y > free ? entry(y, b, x, free) : y; o.inL = b + v; less += (y - v) * o.F0 * wt; } if (less > 0) x += 0.5 * less / t; // what will not go in stays, and pushes back
      for (let j = 0; j < K.length; j++) { const q = this.heads[K[j]]; q.inB = 2 * x - L[q.j]; }
    }
    // the open ends: the air outside gives way, so the wave comes back upside down, all but the top of it, which gets out. What is heard is how fast the flow changes, and the tearing of a fast jet
    let dA = 0, dB = 0; for (let i = 0; i < this.ends.length; i++) { const q = this.ends[i], c = i < this.cans.length ? this.cans[i] : null, box = c !== null && c.box, e = box ? c.mouth() : L[q.j]; this.rad[i] += (e - this.rad[i]) * this.kr[i]; const back = mouth(this.rad[i]); q.inB = box ? c.pass(L[q.j], back) : back; const u = (e - back) * 0.5 / q.g1, f = q.rho * q.a0 * q.F1 * (u + P.hiss * u * (u < 0 ? -u : u) * this.air), d = f - this.was[i]; this.was[i] = f; if (this.bank[i]) B += d; else A += d; if (this.canned) { const g = c !== null ? before(c, q, L) : d; if (this.bank[i]) dB += g; else dA += g; } }
    for (let i = 0; i < this.all.length; i++) { const q = this.all[i], a = q.i, z = q.j; const x = shock(q.inL), y = shock(q.inB); q.wl += (x - q.wl) * q.kw; q.wb += (y - q.wb) * q.kw; L[a - 1] = L[a - 2] = q.wl; M[a - 1] = 2 * M[a] - M[a + 1]; M[z + 1] = M[z + 2] = q.wb; L[z + 1] = 2 * L[z] - L[z - 1]; } W.step(); // the walls take the top off a wave: done once, on the way in
    for (let i = 0; i < this.cans.length; i++) { const c = this.cans[i]; if (c !== null && !c.box) c.soak(W.l, W.b); }
    this.mean += (tq - this.mean) * 3 * dt; this.torque = tq; const hold = this.prop !== null && this.prop.on && !this.held ? this.prop.step(six, this.w) : 0, v = this.held ? this.w * 0.99 : this.w + ((tq - this.mean - hold) / P.J / DEG - this.w * 9) * dt, lim = 0.22 * six; this.w = v > lim ? lim : v < -lim ? -lim : v; // the crank gives a little to every push, and to every bite of the propeller
    this.outA = A * this.sr; this.outB = B * this.sr; this.inn = inn * this.sr; this.block = this.body.step(); if (this.canned) { this.dueA = dA * this.sr; this.dueB = dB * this.sr; }
  }
}
