// HOW AN EXHAUST PIPE COOLS THE GAS IN IT, and how the gas warms the pipe. Used by src/gasengine.js, a few hundred times a second. No memory is taken while it runs.
//
//   inside     a stream of gas gives its heat to the wall by the ordinary rule for turbulent flow in a tube (Dittus and Boelter), with more near the mouth, where it has not settled yet. It leaves the pipe the
//              nearer to the wall's heat the longer it was in there and the less of it there is: what is left of the difference is e to the minus (wall it touched x how well / flow x what it carries).
//              Slow gas is in there longer but also touches the wall more gently, so a pipe takes a somewhat larger share from it, not a vastly larger one
//   pulses     gas that comes in puffs gives up more than a steady stream. Simonetti and others measured always more than 1 times, and over 2 where the puffs met a resonance; PULSE is chosen in between
//   the wall   steel of one thickness, warmed from inside and cooled from outside: by still air, by wind when the boat moves, and by its own glow
//
// None of these figures was fitted to a measured exhaust. What they come out as against one that was measured is in audio-reference/README.md, and where they came from is in SOURCES.md.
const CP = 4 * 287, SKIN = 7850 * 480 * 0.0016, GLOW = 0.8 * 5.67e-8, PULSE = 1.5; // J/kgK, as the gas in the pipes has it; J/m2K, steel 1.6 mm thick; rusty steel; see above

/** How sticky a gas is at T kelvin. It carries heat in step with that. */
const mu = (T) => 1.72e-5 * Math.pow(T / 273, 0.7);

export class PipeHeat {
  /** prof: [[metres, width at one end, at the other], ...], as in src/gasplan.js. */
  constructor(prof) { let L = 0, A = 0; for (const [l, a, b] of prof) { L += l; A += Math.PI * l * (a + b) / 2; } this.L = L; this.A = A; this.d = A / Math.PI / L; this.wall = 300; this.mean = this.out = 300; this.hi = this.ho = 0; }
  /** T: how hot the gas comes in, K. flow: kg/s in this one pipe. air: K outside; wind: m/s. t: seconds gone by; 0 for a wall that has had all the time it needs. */
  step(T, flow, air, wind, t) {
    const d = this.d; for (let k = t > 0 ? 1 : 6; k--;) {
      const w = this.wall, f = (w + air) / 2, still = 1.32 * Math.pow(Math.abs(w - air) / d + 1e-6, 0.25), blown = wind > 0.3 ? 0.26 * Math.pow(wind * d * 353 / f / mu(f), 0.6) * 0.89 * mu(f) * 1005 / 0.7 / d : 0;
      this.ho = Math.max(still, blown) + GLOW * (w * w + air * air) * (w + air);
      if (flow > 1e-7) { const m = mu(this.mean), Re = 4 * flow / (Math.PI * d * m), Nu = Math.max(3.66, 0.023 * Math.pow(Re, 0.8) * 0.87 * (1 + Math.pow(d / this.L, 0.7))) * PULSE; this.hi = Nu * m * CP / 0.7 / d; const n = this.hi * this.A / (flow * CP), e = Math.exp(-n); this.out = w + (T - w) * e; this.mean = w + (T - w) * (n > 1e-4 ? (1 - e) / n : 1); } else this.hi = 0;
      const at = (this.hi * this.mean + this.ho * air) / (this.hi + this.ho); this.wall = t > 0 ? at + (w - at) * Math.exp(-(this.hi + this.ho) * t / SKIN) : at;
    }
  }
}
