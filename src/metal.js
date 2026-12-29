// THE METAL OF AN ENGINE, RINGING. What it is made of and which notes it has are worked out in src/metalplan.js; this is the part that runs on the sound's own thread, so it needs nothing from the rest of the game.
const TAU = 2 * Math.PI;
/** How far a place x along the block (0 to 1), on side b, moves in each shape: a loose bar bending (its ends swing 1), twisting, or a row of plates going by turns. */
const BAR = [null, [4.730041, 0.982502], [7.853205, 1.000777]];
export function moves(kind, k, x, b) {
  if (kind === 0 || kind === 1) { const [q, s] = BAR[k] || BAR[1], z = q * x, y = (Math.cosh(z) + Math.cos(z) - s * (Math.sinh(z) + Math.sin(z))) / 2; return kind === 1 ? y * b : y; }
  return kind === 2 ? Math.cos(Math.PI * k * x) * b : kind === 3 ? Math.cos(Math.PI * k * x) : 1;
}
export const AIRHZ = 343 / TAU; // a thing r metres across gives the air little of any note under 343 / 2 pi r: it goes round behind it instead
/** How much of a note f the ear takes, in power (the usual A curve). */
export const ear = (f) => { const q = f * f; return (12194 ** 2 * q * q / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2))) ** 2; };
/** The block while it rings. The same notes for every cylinder, but each finds them by its own place. No memory is taken once it is built. */
export class Body {
  constructor(modes, where, size, sr) {
    const n = this.n = modes.length, N = where.length, F = () => new Float64Array(n); this.sr = sr; this.notes = modes.map((m) => [m[0], m[1]]); this.now = F(); this.old = F(); this.struck = F(); this.ring = new Float64Array(n * 2); this.far = new Float64Array(1); this.hit = false;
    this.takes = [4, 5].map((k) => { const W = new Float64Array(n * N); where.forEach(([x, b], i) => modes.forEach((m, j) => { W[i * n + j] = moves(m[2], m[3], x, b) * (m[k] || 0); })); return W; }); this.byBurn = new Float64Array(n * N); this.byPiston = new Float64Array(n * N);
    this.air = 1 - Math.exp(-TAU * AIRHZ / (size || 0.15) / sr); this.pace = 0; this.tune(1);
  }
  /** Slowed time lowers every note a little, as it does those of the hull and the head (src/audio-dsp.js: _tuneModes). */
  tune(pace) {
    if (pace === this.pace) return; this.pace = pace; const n = this.n, c = this.ring, [A, B] = this.takes;
    for (let j = 0; j < n; j++) { const f = this.notes[j][0], r = Math.exp(-1 / (this.notes[j][1] * this.sr)), w = TAU * Math.min(f * pace, this.sr * 0.45) / this.sr, s = Math.sin(w); c[j * 2] = 2 * r * Math.cos(w); c[j * 2 + 1] = -r * r; for (let o = j; o < A.length; o += n) { this.byBurn[o] = A[o] * s; this.byPiston[o] = B[o] * s; } } // struck by 1, a note swings by its share
  }
  clear() { this.now.fill(0); this.old.fill(0); this.struck.fill(0); this.far[0] = 0; }
  like(o) { if (o.n === this.n) { this.now.set(o.now); this.old.set(o.old); this.far[0] = o.far[0]; } }
  burn(i, x) { const W = this.byBurn, s = this.struck, n = this.n; this.hit = true; for (let j = 0, a = i * n; j < n; j++) s[j] += W[a + j] * x; }
  piston(i, x) { const W = this.byPiston, s = this.struck, n = this.n; this.hit = true; for (let j = 0, a = i * n; j < n; j++) s[j] += W[a + j] * x; }
  /** One sample: what its sides give the air. The new values go where the oldest were, and the two rows change names. */
  step() {
    const a = this.now, b = this.old, c = this.ring, n = this.n; let y = 0;
    if (this.hit) { const s = this.struck; this.hit = false; for (let j = 0; j < n; j++) { const z = c[j * 2] * a[j] + c[j * 2 + 1] * b[j] + s[j]; s[j] = 0; b[j] = z; y += z; } } else for (let j = 0; j < n; j++) { const z = c[j * 2] * a[j] + c[j * 2 + 1] * b[j]; b[j] = z; y += z; }
    this.now = b; this.old = a; return y - (this.far[0] += (y - this.far[0]) * this.air);
  }
}
/** How much of each head note, and of each lid note, a valve of cylinder i finds: [cylinder][note], as strong as before on the average. */
export function landings(where, heads, lids) {
  const n = heads + lids, W = new Float64Array(where.length * n); for (let j = 0; j < n; j++) { let e = 0; const k = j < heads ? j + 1 : j - heads + 1; where.forEach(([x], i) => { const y = 0.6 + 0.6 * Math.cos(Math.PI * k * x + (j < heads ? 0 : 0.6)); W[i * n + j] = y; e += y * y / where.length; }); const g = 1 / Math.sqrt(Math.max(e, 0.05)); for (let i = 0; i < where.length; i++) W[i * n + j] *= g; }
  return W;
}
