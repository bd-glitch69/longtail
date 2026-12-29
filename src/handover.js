// CHANGING ENGINES WHILE ONE RUNS (the garage and the workshop). The engine core can only be one engine: told to be another in the middle of a wave it clicked, and the new one came in with cold,
// empty pipes and thumped. So there are two cores. The new engine runs unheard beside the old one until its pipes are going, and then one fades into the other. The spare costs nothing in between.
// A phone has no room for two at once (soft: 'gap'): there the old one fades out first, and the new one is heard when it is going.
import { BoatAudioDSP } from './audio-dsp.js';
const WARM = 0.40, FADE = 0.14, OUT = 0.05, WARM1 = 0.09, FADE1 = 0.03; // seconds: long enough for the slowest idle to have fired every cylinder and for the recorder to have found its level; short enough to feel at once
/** Everything in a that is there in b too, and of the same size. Not what an engine is, only what it is doing. */
const SKIP = new Set(['cfg', 'gas', 'load', 'gasKey']);
function copy(a, b) {
  for (const k in a) { if (SKIP.has(k)) continue; const x = a[k], y = b[k]; if (typeof x === 'number' || typeof x === 'boolean' || typeof x === 'string') b[k] = x; else if (ArrayBuffer.isView(x)) { if (y && y !== x && y.length === x.length) y.set(x); } else if (x && y && x !== y && typeof x === 'object' && x.constructor === y.constructor && !Array.isArray(x)) copy(x, y); }
}
const who = (c) => (c ? [c.engineId, c.cyl, c.cycleDeg, c.unit, c.gas ? JSON.stringify(c.gas) : ''].join('|') : '');

export class EngineSound {
  constructor(sr, seed) { this.sr = sr; this.seed = seed; this.now = new BoatAudioDSP(sr, seed); this.next = this.spare = null; this.cfg = this.later = this.tel = this.mix = null; this.id = ''; this.left = 0; this.other = false; this.fresh = true; this.l = this.r = new Float32Array(0); this.meters = true; }
  get meterOn() { return this.meters; } set meterOn(on) { this.meters = !!on; this.now.meterOn = this.meters; }
  /** soft: somebody is listening to the old one. 'gap': and there is no time to work out both. */
  setConfig(cfg, soft) {
    const id = who(cfg), k = this.now.key; this.cfg = cfg; this.gap = soft === 'gap';
    if (this.next) { if (soft) { if (id === this.id) { this.later = null; this.next.setConfig(cfg); } else this.later = cfg; return; } this._drop(); }
    if (!soft || this.fresh || id === this.id || k.off || (!k.on && !k.heard)) { this.later = null; this.id = id; this.now.setConfig(cfg); return; }
    if (k.held && !k.gone && !k.lit.includes(1)) { this.id = id; this.later = null; this.now.setConfig(cfg); return; } // still on the starter, and nothing has fired: the starter turns the new one
    if (k.held) { this.later = cfg; return; } // somebody has the key: when she runs, or has stopped
    this._begin(cfg, id);
  }
  _begin(cfg, id) {
    const d = this.spare || new BoatAudioDSP(this.sr, this.seed), was = this.now.cfg; this.spare = null; this.id = id; this.other = was.engineId !== cfg.engineId || was.cyl !== cfg.cyl || was.cycleDeg !== cfg.cycleDeg || String(was.angles) !== String(cfg.angles) /* the builder keeps the name and changes the cylinders */; this.later = null;
    d.meterOn = false; if (this.mix) d.setMixer(this.mix); d.key.reset(false); d.setConfig(cfg); if (this.tel) d.setTelemetry(this._fit(this.tel, cfg)); d.reset(); d.wake = 1; this.next = d; this.fade = FADE; this.left = Math.round((WARM + FADE) * this.sr); this.out = this.gap ? Math.round(OUT * this.sr) : 0;
    if (!this.other) { // the same engine with another part on it goes on turning, in step with itself, so that the two do not beat
      const o = this.now; copy(o, d); d.setConfig(cfg); d.crankDeg = o.crankDeg; d.meterOn = false; if (d.gas && !(o.gas && d.gas.like(o.gas))) d.gas.e.reset(o.crankDeg); d._fitParts(); if (!this.gap) { this.fade = FADE1; this.left = Math.round((WARM1 + FADE1) * this.sr); } }
  }
  /** The bench still holds the last engine's revs for a moment. */
  _fit(tel, cfg) { const top = (cfg.redline || 6000) * 1.02; return tel.rpm > top ? Object.assign({}, tel, { rpm: top }) : tel; }
  _drop() { if (this.next) { this.spare = this.next; this.next = null; } this.later = null; this.left = 0; }
  setTelemetry(tel) {
    this.tel = tel; if (!this.next) { this.now.setTelemetry(tel); return; }
    this.next.setTelemetry(this._fit(tel, this.next.cfg)); if (!this.other || tel.run === 0 || tel.blown || tel.crashed || tel.stalled) this.now.setTelemetry(tel); // an engine on its way out holds the speed it had: the new revs are not its own
  }
  setMixer(mix) { this.mix = mix; this.now.setMixer(mix); if (this.next) this.next.setMixer(mix); }
  reset() { this._drop(); this.now.reset(); }
  getMeters() { return this.now.getMeters(); }
  process(L, R, n) {
    this.fresh = false; if (this.next && this.gap && this.out <= 0) { L.fill(0, 0, n); R.fill(0, 0, n); } else this.now.process(L, R, n); if (!this.next) { if (this.later && !this.now.key.held) { const c = this.later; this.later = null; this.setConfig(c, this.gap ? 'gap' : true); } return; }
    if (this.out > 0) { const G = OUT * this.sr; for (let i = 0; i < n; i++) { const a = Math.max(0, (this.out - i) / G); L[i] *= a; R[i] *= a; } this.out -= n; return; }
    if (this.l.length < n) { this.l = new Float32Array(n); this.r = new Float32Array(n); } const l = this.l, r = this.r, F = this.fade * this.sr; this.next.process(l, r, n);
    for (let i = 0; i < n; i++) { const u = 1 - (this.left - i) / F; if (u <= 0) continue; const a = u >= 1 ? 0 : this.other || this.gap ? Math.cos(u * Math.PI / 2) : 1 - u, b = u >= 1 ? 1 : this.other || this.gap ? Math.sin(u * Math.PI / 2) : 1 - a; L[i] = L[i] * a + l[i] * b; R[i] = R[i] * a + r[i] * b; } // two different engines: as loud together as either. One engine in step with itself: added up plainly
    this.left -= n; if (this.left > 0) return;
    const old = this.now; this.now = this.next; this.next = null; this.now.meterOn = this.meters; this.now.resetMeters(); this.spare = old; if (this.later) { const c = this.later; this.later = null; if (who(c) !== this.id) this._begin(c, who(c)); }
  }
}
