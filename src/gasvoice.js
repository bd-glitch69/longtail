// The simulated engine (src/gasengine.js) as the game's sound uses it: worked out for every other sample and drawn smoothly between, and turned from pascals into something a speaker can manage.
import { GasEngine } from './gasengine.js';

/** Pa five metres off, for a kilogram a second more each second leaving a pipe; and for the block, a guess. AT: how loud the big V8 is flat out, Pa, and what that is made in here. */
const AIR = 1 / (4 * Math.PI * 5), METAL = 5e-7, AT = 13, LOUD = 0.62, SQUEEZE = 0.25;
/** Between two samples: half way, from the four on each side. */
const H = [0.6105, -0.1449, 0.0444, -0.01];

export class GasVoice {
  constructor(plan, sr, rand) {
    this.key = JSON.stringify(plan); this.e = new GasEngine(plan, sr / 2, rand); this.x = [0, 1, 2, 3].map(() => new Float64Array(16)); this.k = 0; this.top = 0; this.ran = 0; this.leak = 1 - Math.exp(-2 / (8 * sr)); this.rpm = 0; this.settle = 0.5 * sr; this.slew = 1 - Math.exp(-2 / (0.0006 * sr)); this.odd = false; this.o = new Float64Array(4); this.deg = 0; this.pow = 0; this.g = 0; this.up = 1 - Math.exp(-2 / (0.12 * sr)); this.down = 1 - Math.exp(-2 / (0.7 * sr)); this.in = 0; this.fade = 25 * 2 / sr; this.last = new Uint8Array(16);
  }
  /** How near the recorder stands, and the most it was ever turned up for this engine while it ran. */
  reset() { this.top = 0; this.ran = 0; this.rpm = 0; this.e.reset(); for (const a of this.x) a.fill(0); this.o.fill(0); this.pow = 0; this.g = 0; this.in = 0; this.deg = 0; this.odd = false; }
  /** The same engine with another part on it (GasEngine.like), and the recorder left as it was. */
  like(o) { if (!this.e.like(o.e)) return false; for (const k of ['k', 'top', 'ran', 'rpm', 'odd', 'deg', 'pow', 'g', 'in']) this[k] = o[k]; this.o.set(o.o); this.last.set(o.last); o.x.forEach((a, i) => this.x[i].set(a)); return true; }
  /** Who says whether cylinder i is to burn: f(i), asked once each time round, just before its spark is due. A rotor has three chambers. */
  asks(f) { const R = this.e.p.kind === 'R'; this.e.ask = R ? (k) => { const i = k / 3 | 0; this.last[i] = k; return f(i); } : f; }
  /** Whether the last fire that was due in cylinder i came: for everything else that sounds when one burns, or does not. */
  burnt(i) { return this.e.ok[this.e.p.kind === 'R' ? this.last[i] : i] === 1; }
  /** The spark, or the squirt, is gone from all of them at once. */
  cut() { this.e.go.fill(0); this.e.wet = 0; }
  /** One sample. o: the left pipes, the right pipes, the intake, the block. deg: how far the crank went. */
  next(rpm, thr, boost) {
    const k = this.k, x = this.x, o = this.o;
    const still = rpm < 4 && rpm > -4; if (still && this.in <= 0) { if (this.deg !== 0 || o[0] !== 0) { this.deg = 0; o.fill(0); for (const a of x) a.fill(0); } return; } // standing still, and all of it died away
    if (this.odd) { this.odd = false; for (let c = 0; c < 4; c++) { const a = x[c], z = k - 4; o[c] = H[0] * (a[z & 15] + a[(z + 1) & 15]) + H[1] * (a[(z - 1) & 15] + a[(z + 2) & 15]) + H[2] * (a[(z - 2) & 15] + a[(z + 3) & 15]) + H[3] * (a[(z - 3) & 15] + a[(z + 4) & 15]); } return; }
    this.odd = true; const e = this.e, was = e.crank, whole = e.p.cycle / e.p.gear; this.rpm += (rpm - this.rpm) * this.slew; /* told its speed in steps, it would tick at each */ e.step(this.rpm, thr, boost); let d = e.crank - was; if (d < -whole / 2) d += whole; else if (d > whole / 2) d -= whole; this.deg = d > 0 ? d / 2 : 0; // the rest of the sound does not run backwards
    // Loudness. An engine flat out is a thousand times as strong as the same one ticking over, and no speaker has both, so of every ten decibels five are kept (three were, until 25 Dec: too even), the way a careful hand on a recorder would. Slow enough to leave each bang alone
    const A = e.outA * AIR, B = e.outB * AIR, I = e.inn * AIR * 0.8, M = e.block * METAL, a = e.canned ? e.dueA * AIR : A, b = e.canned ? e.dueB * AIR : B /* as loud as she would be without her silencers, so that they are heard to work */, p = a * a + b * b + I * I + M * M; this.pow += (p - this.pow) * (p > this.pow ? this.up : this.down);
    const w = 1 / (Math.pow(this.pow / (AT * AT), SQUEEZE) + 0.006), g = LOUD / AT * w; const run = e.wet > 0, to = run || g < this.top ? g : this.top; if (run) { this.ran++; if (this.ran > this.settle) this.top = this.g > this.top ? this.g : this.top + (this.g - this.top) * this.leak; } else this.ran = 0; if (run || to < this.g || this.top > 0) this.g += (to - this.g) * (run ? 0.01 : 0.0004); /* nobody turns the recorder up to hear an engine die away */ this.in = !still ? Math.min(1, this.in + this.fade) : Math.max(0, this.in - this.fade * 0.12); const G = this.g * this.in * this.in * (e.p.back || 1) /* the race V10 is recorded from farther off */, n = (k + 1) & 15; this.k = n;
    x[0][n] = Math.tanh(A * G); x[1][n] = Math.tanh(B * G); /* a pop is not allowed to be a slap */ x[2][n] = I * G; x[3][n] = M * G; for (let c = 0; c < 4; c++) o[c] = x[c][(n - 4) & 15];
  }
}
