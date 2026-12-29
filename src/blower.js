// A supercharger, from what goes on in one. Two rotors carry pockets of air round the outside of a case. A pocket holds air at the pressure of the open mouth, and the moment its lobe clears the outlet the squeezed
// air waiting there slams back into it: that is the whine, one slam for each lobe that passes, as hard as the boost is high, and never a smooth tone. The mouth of it sings, the case rings, the air is torn, two
// gears keep the rotors apart, and at a tickover, when nothing holds those gears against each other, they chatter. It hangs on the crank by a toothed belt, so whatever the crank does it does.
// The speeds are ordinary ones for each kind. How loud it is against the engine is chosen by ear and not measured.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** order: lobes passing for each turn of the crank. lobes: how many before the same one comes round. edge: how sudden the slam is; a screw squeezes the air on its way through, so it is let out more gently, but higher. gears: teeth for each turn of the crank. */
export const KINDS = { roots: { order: 12.2, lobes: 6, edge: 1, gears: 61, mouth: [390, 980, 2150], air: 1 }, screw: { order: 19.3, lobes: 5, edge: 0.62, gears: 88, mouth: [560, 1500, 3100], air: 0.8 }, built: { order: 11.7, lobes: 6, edge: 0.9, gears: 57, mouth: [330, 840, 1900], air: 1 } };
const sine = (f) => { const x = f < 0.5 ? f * 2 : f * 2 - 1, y = 4 * x * (1 - x); return f < 0.5 ? y : -y; }; // near enough to one, for a tooth

export class Blower {
  constructor(sr) { this.sr = sr; this.kind = ''; this.a = new Float64Array(8).fill(1); this.y = new Float64Array(6); this.r = new Float64Array(9); this.reset(); }
  reset() { this.f = 0; this.lobe = 0; this.g = 0; this.lv = this.want = 0; this.s1 = this.s2 = 0; this.n1 = 0; this.hit = 0; this.was = 0; this.y.fill(0); this.k = 0.1; this.slack = 0; this.load = 0; this.wind = 0; }
  /** unit: the engine's own number, because no two are ground alike. */
  fit(kind, order, unit) {
    const key = kind + order + unit; if (this.key === key) return; this.key = key; const K = this.K = KINDS[kind]; this.order = order || K.order; this.slow = -1; let h = (unit >>> 0) || 7;
    for (let i = 0; i < 8; i++) { h = Math.imul(h ^ (h >>> 13), 0x9e3779b1) >>> 0; this.a[i] = 0.90 + 0.20 * (h & 255) / 255; }
  }
  /** Once a block. rn: speed against the red line. thr: throttle. bar: what it is making. gain: 1 is as it comes. */
  block(rpm, rn, thr, bar, gain, slow) {
    const K = this.K, push = clamp(bar / 0.7, 0, 1.9), idle = clamp(1 - (rn - 0.12) / 0.35, 0, 1), f0 = rpm / 60 * this.order * slow;
    this.want = gain * Math.pow(clamp(rn, 0, 1.3), 0.85) * (0.34 + 0.30 * thr + 0.36 * push); this.load = 0.25 + 0.45 * thr + 0.3 * Math.min(1, push);
    this.k = 1 - Math.exp(-2 * Math.PI * clamp(f0 * (1.5 + 3.6 * this.load * K.edge), 250, 9000) / this.sr); this.slack = idle * (1 - 0.8 * thr); this.wind = K.air * (0.10 + 0.55 * thr) * Math.min(1.2, rn * 1.2);
    this.tooth = f0 / this.order * K.gears < this.sr * 0.3 ? 0.05 + 0.05 * idle : 0; this.hold = Math.exp(-1 / (0.006 * this.sr));
    if (this.slow !== slow) { this.slow = slow; const s = 0.5 + 0.5 * slow; for (let i = 0; i < 3; i++) { const w = 2 * Math.PI * K.mouth[i] * s / this.sr, r = Math.exp(-w / (2 * (i ? 2.2 : 1.6))); this.r[i * 3] = 2 * r * Math.cos(w); this.r[i * 3 + 1] = -r * r; this.r[i * 3 + 2] = (1 - r) * [0.9, 0.52, 0.5][i]; } }
  }
  /** One sample. deg: how far the crank went. kick: how much harder than usual the engine is being pushed just now; each cylinder takes a gulp out of it. noise: white. */
  step(deg, kick, noise) {
    const d = deg / 360 * this.order; let f = this.f + d; if (f >= 1) { f -= Math.floor(f); this.lobe = (this.lobe + 1) % this.K.lobes; } this.f = f;
    // the slam, with its corner rounded off just enough to be carried honestly
    let v = 1 - 2 * f; if (d > 0) { if (f < d) { const t = f / d; v += t + t - t * t - 1; } else if (f > 1 - d) { const t = (f - 1) / d; v += t * t + t + t + 1; } }
    v *= this.a[this.lobe]; this.s1 += (v - this.s1) * this.k; this.s2 += (this.s1 - this.s2) * this.k;
    this.n1 += (noise - this.n1) * 0.42; const torn = this.n1 * this.wind * (0.25 + 1.5 * (1 - f) * (1 - f));
    if (this.slack > 0.02 && kick > 0.12 && this.was <= 0.12) this.hit += this.slack * (0.5 + 0.5 * Math.abs(noise)); this.was = kick; this.hit *= this.hold; // thrown across the gap between their teeth by each bang
    this.g += deg / 360 * this.K.gears; if (this.g >= 1) this.g -= Math.floor(this.g);
    const x = this.s2 + torn, y = this.y, r = this.r; let mouth = 0;
    for (let i = 0; i < 3; i++) { const o = r[i * 3] * y[i * 2] + r[i * 3 + 1] * y[i * 2 + 1] + r[i * 3 + 2] * (x + (i === 2 ? noise * this.hit * 1.6 : 0)); y[i * 2 + 1] = y[i * 2]; y[i * 2] = o; mouth += o; }
    this.lv += (this.want - this.lv) * 0.004; const gulp = clamp(1 + 0.6 * kick, 0.35, 1.9);
    return this.lv * (gulp * (this.s2 * 0.34 + mouth * 0.9 + torn * 0.16) + sine(this.g) * this.tooth);
  }
}
