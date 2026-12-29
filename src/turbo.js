// A turbo, from what goes on in one. A wheel with a handful of blades on it, blown round by the exhaust and never quite balanced, pushes air into a box; the engine takes the air out of the other end.
//
//   the wheel   it wobbles once a turn: that is the whistle that climbs with the boost. Its blades go by a few times a turn: that is the thin note that climbs faster and leaves the top of your hearing. Near
//               its best speed the tips are quicker than sound, and because no two blades are ground alike the wheel buzzes at every step in between
//   the air     goes in at the mouth, through a pipe and into the box. How hard the wheel can push depends on how much is moving. Shut the throttle and hardly any is, the wheel cannot hold what it has made, and the
//               box empties itself backwards through it; then it catches again, and so on until the wheel has slowed down. That is the flutter. Nobody plays it: it is Greitzer's two equations for a surging
//               compressor (1976), the air in the pipe and the pressure in the box, and it quickens as the wheel slows because there is less to fill
//   the valve   a dump valve is held shut by a spring and opened by the pressure left in front of a shut throttle. What it lets go is the hiss, and it lasts as long as there is something to let go
//
// Sizes are ordinary ones for each kind, off the game's own turbo table. How loud it is against the engine is chosen by ear and not measured.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), TAU = 2 * Math.PI, N = 1024;
const SINE = new Float32Array(N + 1); for (let i = 0; i <= N; i++) SINE[i] = Math.sin(TAU * i / N);
const read = (T, f) => { const x = f * N, i = x | 0; return T[i] + (T[i + 1] - T[i]) * (x - i); };
/** What the wheel can hold the box at, turning at full speed, for x of its full flow. Past the top of the hill it is steady; short of it, it is not. */
const W = 0.36, hill = (x) => { if (x < 0) return 0.30 + 2.2 * x * x; const u = x / W - 1; return 0.30 + 0.35 * (1 + 1.5 * u - 0.5 * u * u * u); };

export class Turbo {
  constructor(sr) { this.sr = sr; this.key = ''; this.buzz = new Float32Array(N + 1); this.r = new Float64Array(9); this.y = new Float64Array(6); this.fit({ whineHi: 9000, flutterHz: 10, flutterRatio: 0.5, bovGain: 0.5, whineHarm: 0.3 }); this.reset(); }
  reset() { this.w = 0.12; this.a = this.b = 0; this.flow = this.box = 0; this.was = 0; this.fNow = 0; this.valve = 0; this.vent = 0; this.ventNow = 0; this.tone = 0; this.torn = 0; this.whoosh = 0; this.n1 = this.n2 = this.v1 = this.v2 = 0; this.y.fill(0); this.p1 = this.p2 = 0; this.s = 0; this.air = this.pipe = this.gone = 0; this.open = 1; this.shut = 0; this.spd = 1; this.step1 = this.step2 = this.g1 = this.g2 = this.gz = this.gb = 0; this.ka = this.kb = this.kv = this.kw = 0.2; this.slow = -1; }
  /** c: the engine's sound config (src/audio-profiles.js). */
  fit(c) {
    const key = [c.turboKind, c.whineHi, c.flutterHz, c.flutterRatio, c.bovGain, c.whineHarm, c.chargeCool, c.unit].join(); if (key === this.key) return; this.key = key;
    this.top = c.whineHi / 3.2; /* turns a second at its best */ this.blades = c.turboKind === 'leaf' ? 5 : this.top > 2600 ? 6 : 7; this.two = c.turboKind === 'compound' || c.turboKind === 'jet' ? c.secondaryRatio || 1.6 : 0;
    const big = c.chargeCool ? 0.72 : 1, om = TAU * (c.flutterHz || 8) * 1.5 * big; this.k1 = om * 2.4; this.k2 = om / 2.4; // the air in the pipe, and the size of the box: an intercooler makes it bigger, so it is slower to fill
    this.steady = !(c.flutterRatio > 0.05); this.dump = 0.42 * (c.bovGain || 0); this.chop = 0.4 + 0.8 * (c.flutterRatio || 0); this.harm = c.whineHarm || 0.3;
    let h = (c.unit >>> 0) || 7; const dice = () => { h = Math.imul(h ^ (h >>> 13), 0x9e3779b1) >>> 0; return (h & 0xffff) / 0xffff; }; this.buzz.fill(0); const most = Math.min(this.blades - 1, Math.floor(0.42 * this.sr / this.top)); let sum = 0;
    for (let k = 2; k <= most; k++) { const a = 0.35 + 0.65 * dice(), p = dice(); sum += a * a; for (let i = 0; i <= N; i++) this.buzz[i] += a * Math.sin(TAU * (k * i / N + p)); } if (sum > 0) { const g = 1 / Math.sqrt(sum); for (let i = 0; i <= N; i++) this.buzz[i] *= g; }
    this.slow = -1;
  }
  /** Once a block. push: how hard the exhaust blows on it, 0 to 1.2. thr: throttle, which is what the engine breathes. up, down: how quickly it gathers speed and loses it, s. calm: no flutter. */
  block(push, thr, up, down, calm, slow, blocks) {
    this.goal = Math.sqrt(0.015 + 0.985 * clamp(push, 0, 1.2)); const t = blocks / this.sr; this.w += (this.goal - this.w) * (1 - Math.exp(-t / (this.goal > this.w ? up : down * 1.5))); const w = this.w;
    /* the engine can take what a wheel at this throttle would give it, and no more: while the two agree all is well */ const takes = Math.sqrt(0.015 + 0.985 * Math.min(clamp(push, 0, 1.2), 1.1 * thr)); this.open = this.steady || calm ? 1.05 : clamp(1.05 * takes / w, 0.06, 1.12); this.shut = calm ? 0 : clamp((0.45 - thr) * 4, 0, 1); this.spd = slow;
    const hz = this.top * w * slow, sr = this.sr; this.step1 = hz / sr; this.hz = hz; const bp = hz * this.blades, hear = (f) => clamp((sr * 0.44 - f) / (sr * 0.06), 0, 1) * (f < 9000 ? 1 : Math.pow(9000 / f, 1.5)); // the highest notes are thin by the time they are out of the pipe
    this.g1 = 0.85 * w * w * hear(hz); this.gz = this.harm * 1.3 * w * Math.sqrt(w) * hear(bp); this.gb = 0.55 * Math.pow(clamp((w - 0.62) / 0.4, 0, 1.2), 1.5); this.step2 = this.two ? this.step1 * this.two : 0; this.g2 = this.two ? 0.55 * w * w * hear(hz * this.two) : 0;
    this.ka = 1 - Math.exp(-TAU * clamp((2600 + 5200 * w) * (0.5 + 0.5 * slow), 300, sr * 0.4) / sr); this.kb = 1 - Math.exp(-TAU * clamp((700 + 1100 * w) * (0.5 + 0.5 * slow), 200, sr * 0.4) / sr); this.kv = 1 - Math.exp(-TAU * clamp((3400 + 5200 * Math.sqrt(Math.max(0, this.box))) * (0.5 + 0.5 * slow), 300, sr * 0.42) / sr); this.kw = 1 - Math.exp(-TAU * 1500 * (0.5 + 0.5 * slow) / sr);
    if (this.slow !== slow) { this.slow = slow; const s = 0.5 + 0.5 * slow, F = this.top > 2600 ? [240, 760, 1420] : [170, 540, 1050]; for (let i = 0; i < 3; i++) { const o = TAU * F[i] * s / sr, r = Math.exp(-o / (2 * [2.2, 3.2, 3.6][i])); this.r[i * 3] = 2 * r * Math.cos(o); this.r[i * 3 + 1] = -r * r; this.r[i * 3 + 2] = (1 - r * r) * [0.9, 1, 0.8][i]; } } // the pipe it draws through
  }
  /** One sample. kick: how much harder than usual the engine is being pushed just now, which is a puff of exhaust on the wheel. noise: white. Gives the wheel's part in tone, and the air's in air. */
  step(kick, noise) {
    if ((this.s = (this.s + 1) & 7) === 0) { // the air is heavy: eight samples at a time is plenty
      const h = 8 / this.sr * this.spd, w = this.w, x = this.flow / w; let p = this.box; const out = this.open * (p > 0 ? Math.sqrt(p) : 0), want = p > 0.10 ? this.shut * clamp((p - 0.10) * 5, 0, 1) : 0; this.valve += (want - this.valve) * Math.min(1, h / (want > this.valve ? 0.012 : 0.05)); this.vent = this.dump * this.valve * (p > 0 ? Math.sqrt(p) : 0);
      this.flow = clamp(this.flow + (w * w * hill(clamp(x, -1.2, 1.9)) - p) * this.k1 * h, -0.9, 1.6); p += (this.flow - out - this.vent) * this.k2 * h; this.box = p < 0 ? 0 : p > 2 ? 2 : p;
      const f = this.flow, edge = clamp(1 - (f / w - 0.55) * 2.2, 0, 1); this.torn = (f < 0 ? -f * 4.2 * this.chop : f * (0.55 + 0.45 * f)) * w; this.whoosh = 0.5 * edge * w * w; // short of air, the blades let go of it, and it hisses
    }
    this.fNow += (this.flow - this.fNow) * 0.02; const d = this.fNow - this.was; this.was = this.fNow; this.ventNow += (this.vent - this.ventNow) * 0.02;
    // the wheel
    const q = kick > 1.2 ? 1.2 : kick < -0.8 ? -0.8 : kick, puff = 1 + 0.45 * q; let a = this.a + this.step1 * (1 + 0.004 * q); if (a >= 1) a -= 1; this.a = a; let z = a * this.blades; z -= z | 0;
    let o = read(SINE, a) * this.g1 * puff + read(SINE, z) * this.gz * puff + (this.gb > 0.001 ? read(this.buzz, a) * this.gb : 0); if (this.two) { let b = this.b + this.step2; if (b >= 1) b -= b | 0; this.b = b; o += read(SINE, b) * this.g2 * puff; }
    // the air: what goes through the mouth, what the blades let go of, and the shove each time it turns round
    this.n1 += (noise - this.n1) * this.ka; this.n2 += (this.n1 - this.n2) * this.kb; const hiss = (this.n1 - this.n2) * (this.torn + this.whoosh) * puff, shove = d * this.sr * 0.009 * this.chop + (this.n1 - this.n2) * this.torn * 0.5; const y = this.y, r = this.r, push = shove - this.p2; this.p2 = this.p1; this.p1 = shove; let pipe = 0; // only what changes is heard: a steady draught makes no note
    for (let i = 0; i < 6; i += 2) { const j = i * 1.5, v = r[j] * y[i] + r[j + 1] * y[i + 1] + r[j + 2] * push; y[i + 1] = y[i]; y[i] = v; pipe += v; }
    // the dump valve
    let out = 0; if (this.ventNow > 1e-4) { this.v1 += (noise - this.v1) * this.kv; this.v2 += (this.v1 - this.v2) * this.kw; out = (this.v1 - this.v2) * this.ventNow; }
    this.tone = o; this.air = hiss; this.pipe = pipe; this.gone = out;
  }
}
