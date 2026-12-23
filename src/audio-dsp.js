// LONG/TAIL causal-acoustic DSP engine.
// Pure JS, zero DOM/WebAudio imports, zero per-sample allocations.
// Shared identically between AudioWorklet (src/audio-worklet.js), ScriptProcessor fallback (src/audio.js),
// and headless Node acoustic verification (tools/audiotest.mjs).

import { LAYER_IDS, ENGINE_PROFILES, resolveAcousticConfig } from './audio-profiles.js';

const TWO_PI = Math.PI * 2;
const SIN_SIZE = 1024;
const SIN_MASK = SIN_SIZE - 1;
const RAD_TO_SIN = SIN_SIZE / TWO_PI;
const SIN_LUT = new Float32Array(SIN_SIZE);
for (let i = 0; i < SIN_SIZE; i++) SIN_LUT[i] = Math.sin((i / SIN_SIZE) * TWO_PI);
function fastSin(rad) { const x = rad * RAD_TO_SIN, i = Math.floor(x), a = SIN_LUT[i & SIN_MASK]; return a + (SIN_LUT[(i + 1) & SIN_MASK] - a) * (x - i); } // between two entries, so a clean whistle has no grit of its own

// Precomputed 256-entry combustion EVO blowdown lookup tables (smooth rise, ZERO step clicks!)
// Diesel ignition-delay knock happens with closed valves and is radiated by the cast-iron block
// (this.ironKnockBP + this.clatterBP); what enters the exhaust at EVO is a wide, heavy gas wave.
const PULSE_SIZE = 256;
const PULSE_MAX = PULSE_SIZE - 1;
const PULSE_PETROL = new Float32Array(PULSE_SIZE);
const PULSE_DIESEL_EXH = new Float32Array(PULSE_SIZE);
const PULSE_2T = new Float32Array(PULSE_SIZE);
const PULSE_DIESEL_2T = new Float32Array(PULSE_SIZE);
const PULSE_ROTARY = new Float32Array(PULSE_SIZE);
for (let i = 0; i < PULSE_SIZE; i++) {
  const u = i / PULSE_MAX;
  // Petrol 4T: smooth sine^2 rise -> meaty rounded blowdown body -> subtle scavenging dip
  const pRise = u < 0.18 ? Math.pow(Math.sin((u / 0.18) * Math.PI * 0.5), 2) : 1.0;
  const pBody = u < 0.85 ? pRise * Math.pow(1.0 - (u / 0.85), 1.15) * (1.0 + 0.22 * Math.sin(u * Math.PI * 1.4)) : 0.0;
  const pDip = u >= 0.85 ? -0.10 * Math.sin(((u - 0.85) / 0.15) * Math.PI) : 0.0;
  PULSE_PETROL[i] = pBody + pDip;

  // Diesel 4T EVO gas blowdown: broad heavy rounded wave, zero TDC click spike!
  const dRise = u < 0.22 ? Math.pow(Math.sin((u / 0.22) * Math.PI * 0.5), 2) : 1.0;
  const dBody = u < 0.82 ? dRise * Math.pow(Math.cos(((u < 0.22 ? 0 : (u - 0.22) / 0.60)) * Math.PI * 0.5), 1.25) : 0.0;
  const dDip = u >= 0.82 ? -0.12 * Math.sin(((u - 0.82) / 0.18) * Math.PI) : 0.0;
  PULSE_DIESEL_EXH[i] = (dBody * 1.08 + dDip);

  // 2-stroke: crisp port-uncover rise with energetic expansion-chamber bounce
  const tRise = u < 0.12 ? Math.pow(Math.sin((u / 0.12) * Math.PI * 0.5), 2) : 1.0;
  PULSE_2T[i] = tRise * (Math.exp(-u * 3.1) - 0.16 * Math.sin(u * Math.PI * 2.2) * Math.exp(-u * 2.0));

  // Two-stroke diesel: the exhaust valves are snapped open on a cylinder still at full pressure, so the front is steep; then the blower pushes the rest out, a second, longer shove
  const sRise = u < 0.07 ? Math.pow(Math.sin((u / 0.07) * Math.PI * 0.5), 2) : 1.0, sBlow = u > 0.10 && u < 0.66 ? Math.pow(Math.sin(((u - 0.10) / 0.56) * Math.PI), 2) : 0;
  PULSE_DIESEL_2T[i] = (sRise * Math.exp(-u * 6.4) * 1.30 + 0.34 * sBlow - 0.24 * Math.sin(u * Math.PI) * Math.exp(-u * 2.2)) * (u > 0.94 ? (1 - u) / 0.06 : 1);

  // Wankel rotary: fast brassy apex-seal rise with thick body (not a razor-thin click)
  const rRise = u < 0.09 ? Math.pow(Math.sin((u / 0.09) * Math.PI * 0.5), 2) : 1.0;
  PULSE_ROTARY[i] = rRise * Math.exp(-u * 4.2) * 1.18;
}

/** Which pulse leaves the cylinder: what it burns and how often are asked separately. */
const PULSE = { petrol: { 4: PULSE_PETROL, 2: PULSE_2T }, diesel: { 4: PULSE_DIESEL_EXH, 2: PULSE_DIESEL_2T } };

const MAX_CYL = 24; // coupled engines fire everything they have (src/engine-mods.js: MAX_FIRING)
const RUNNER_LEN = 2048;   // power of 2 (~42 ms at 48 kHz -> >14 m pipe)
const PIPE_LEN = 2048;
const SLAP_LEN = 4096;     // ~85 ms stereo slapback
const LIM_EXH_BUF = 16;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function fastTanh(x) {
  if (x > 3.2) return 0.9966;
  if (x < -3.2) return -0.9966;
  const x2 = x * x;
  return x * (27 + x2) / (27 + 9 * x2);
}

// ---------------------------------------------------------------- Cytomic TPT SVF
class CytomicSVF {
  constructor() {
    this.ic1eq = 0; this.ic2eq = 0;
    this.g = 0.1; this.k = 1.0;
    this.a1 = 0; this.a2 = 0; this.a3 = 0;
    this.lastFc = -1; this.lastQ = -1;
    this.lp = 0; this.bp = 0; this.hp = 0;
  }
  reset() { this.ic1eq = 0; this.ic2eq = 0; this.lp = 0; this.bp = 0; this.hp = 0; }
  set(fc, Q, sr) {
    const f = clamp(fc, 20, sr * 0.42);
    const q = clamp(Q, 0.5, 18.0);
    if (Math.abs(f - this.lastFc) < 0.25 && Math.abs(q - this.lastQ) < 0.01) return;
    this.lastFc = f; this.lastQ = q;
    const g = Math.tan(Math.PI * f / sr);
    const k = 1.0 / q;
    this.g = g; this.k = k;
    this.a1 = 1.0 / (1.0 + g * (g + k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  step(v0) {
    const v3 = v0 - this.ic2eq;
    const v1 = this.a1 * this.ic1eq + this.a2 * v3;
    const v2 = this.ic2eq + this.a2 * this.ic1eq + this.a3 * v3;
    this.ic1eq = 2.0 * v1 - this.ic1eq;
    this.ic2eq = 2.0 * v2 - this.ic2eq;
    this.lp = v2;
    this.bp = v1;
    this.hp = v0 - this.k * v1 - v2;
    return v1;
  }
}

// ---------------------------------------------------------------- Fractional Delay Line (pow2)
class DelayLine {
  constructor(size) {
    this.buf = new Float32Array(size);
    this.mask = size - 1;
    this.w = 0;
  }
  reset() { this.buf.fill(0); this.w = 0; }
  write(x) {
    this.buf[this.w] = x;
    this.w = (this.w + 1) & this.mask;
  }
  read(delaySamples) {
    const maxD = this.mask - 2;
    const d = delaySamples < 1 ? 1 : delaySamples > maxD ? maxD : delaySamples;
    const rp = this.w - d;
    const i0 = Math.floor(rp);
    const frac = rp - i0;
    const a = this.buf[i0 & this.mask];
    const b = this.buf[(i0 + 1) & this.mask];
    return a + (b - a) * frac;
  }
}

// ---------------------------------------------------------------- Header: every cylinder has its own length of pipe to the collector
class Header {
  constructor(size) { this.buf = new Float32Array(size); this.mask = size - 1; this.w = 0; }
  reset() { this.buf.fill(0); this.w = 0; }
  add(d, x) { const i = d | 0, f = d - i, a = (this.w + i) & this.mask; this.buf[a] += x * (1 - f); this.buf[(a + 1) & this.mask] += x * f; }
  next() { const v = this.buf[this.w]; this.buf[this.w] = 0; this.w = (this.w + 1) & this.mask; return v; }
}

// ---------------------------------------------------------------- A thing that rings: a few resonances struck (hit) or shaken (drive) together
class ModeBank {
  constructor(n) { this.n = n; this.m = new Float64Array(n * 6); this.quiet = true; }     // for each: the last two values, then four numbers that say how it rings
  reset() { for (let i = 0; i < this.m.length; i += 6) this.m[i] = this.m[i + 1] = 0; this.quiet = true; }
  set(i, hz, tau, g, sr) {
    const m = this.m, o = i * 6;
    if (!(hz > 20) || hz > sr * 0.42) { m[o + 2] = m[o + 3] = m[o + 4] = m[o + 5] = 0; return; }
    const r = Math.exp(-1 / (Math.max(0.0008, tau) * sr)), w = TWO_PI * hz / sr;
    m[o + 2] = 2 * r * Math.cos(w); m[o + 3] = -r * r;
    m[o + 4] = g * (1 - r) * Math.sqrt(1 - 2 * r * Math.cos(2 * w) + r * r);        // shaken at its own note by 1: answers with g
    m[o + 5] = g * Math.sin(w);                                                     // struck by 1: rings with a height of g
  }
  step(drive, hit) {
    const m = this.m, e = m.length; let s = 0;
    for (let o = 0; o < e; o += 6) { const y1 = m[o], y = drive * m[o + 4] + hit * m[o + 5] + m[o + 2] * y1 + m[o + 3] * m[o + 1]; m[o + 1] = y1; m[o] = y; s += y; }
    return s;
  }
  /** Once a block: whether it has died away, so a silent part costs nothing. */
  settle() { const m = this.m; let q = true; for (let o = 0; o < m.length; o += 6) { if (Math.abs(m[o]) + Math.abs(m[o + 1]) < 1e-7) m[o] = m[o + 1] = 0; else q = false; } this.quiet = q; }
}

// ---------------------------------------------------------------- 1-pole DC Blocker
class DCBlocker {
  constructor(r = 0.995) { this.r = r; this.x1 = 0; this.y1 = 0; }
  reset() { this.x1 = 0; this.y1 = 0; }
  step(x) {
    const y = x - this.x1 + this.r * this.y1;
    this.x1 = x; this.y1 = y;
    return y;
  }
}

// ---------------------------------------------------------------- Core Engine DSP
export class BoatAudioDSP {
  constructor(sampleRate = 48000, seed = 0x51a7f3) {
    this.sr = Math.max(8000, sampleRate || 48000);
    this.invSr = 1 / this.sr;
    this.rngState = (seed >>> 0) || 1;

    // Default config & mixer
    this.cfg = resolveAcousticConfig({ engineId: 'four', turboId: 'none', redline: 7800, peakTorqueRpm: 5600, engineKw: 110, engineMass: 120, inertia: 0.15 });
    this.layerGain = new Float32Array(10);
    this.layerMute = new Uint8Array(10);
    this.layerSolo = new Uint8Array(10);
    this.layerEffGain = new Float32Array(10);
    this.masterGain = 1.0;
    this.layerEffGain.fill(1.0);
    this.layerGain.set([1.05, 0.52, 0.62, 0.85, 0.62, 0.60, 1.0, 0.72, 0.68, 0.24]);

    // Pre-allocated metering arrays (10 layers + master)
    this.meterPeak = new Float32Array(11);
    this.meterSq = new Float32Array(11);
    this.meterRms = new Float32Array(11);
    this.meterSamples = 0;
    this.meterOn = true;        // off in a race: nobody is looking at the needles

    // Telemetry targets & smoothed values
    this.tRpm = 900; this.sRpm = 900;
    this.tThr = 0.08; this.sThr = 0.08;
    this.tBoost = 0; this.sBoost = 0;
    this.tLoad = 0.12; this.sLoad = 0.12;
    this.tTorque = 0; this.sTorque = 0;
    this.tSpeed = 0; this.sSpeed = 0;
    this.tImm = 1; this.sImm = 1;
    this.tWetLen = 3; this.sWetLen = 3;
    this.tShaftDrag = 0; this.sShaftDrag = 0;
    this.tDmg = 0; this.sDmg = 0;
    this.tOverboost = 0; this.sOverboost = 0;
    this.tSlow = 1; this.sSlow = 1;
    this.tWaterAboard = 0;
    this.cut = false;
    this.launched = true;
    this.blown = false;
    this.stalled = false;
    this.crashed = false;
    this.holed = false;
    this.drive = 1;
    this.bladesLeft = 3;
    this.blades = 3;
    this.prevThr = 0.08;
    this.prevBoost = 0;
    this.thrLiftAccum = 0;

    // Crank & per-cylinder state (pre-allocated)
    this.crankDeg = 0;
    this.cylPhase = new Float32Array(MAX_CYL);     // degrees since cylinder fired (-1 = inactive)
    this.cylAmp = new Float32Array(MAX_CYL);       // per-fire amplitude
    this.cylSharp = new Float32Array(MAX_CYL);     // per-fire combustion sharpness
    this.cylWidth = new Float32Array(MAX_CYL);     // per-fire width deg
    this.cylMisfire = new Uint8Array(MAX_CYL);     // 1 if this cycle misfired
    this.cylTrim = new Float32Array(MAX_CYL);      // subtle manufacturing tolerance per cylinder
    this.cylAngleJitter = new Float32Array(MAX_CYL);
    this.cylPhase.fill(-1);
    this.cylRun = new Float32Array(MAX_CYL);       // this cylinder's header against the bank's length
    this.cylWide = new Float32Array(MAX_CYL);      // and how long its pulse is
    this.fireAng = new Float64Array(MAX_CYL);
    this.intAng = new Float64Array(MAX_CYL);
    this.lastFire = new Float64Array(MAX_CYL);
    this.lastFire.fill(-1e9);
    this.bladeTrim = new Float32Array(8);
    this.header = new Header(RUNNER_LEN);
    this.hullBank = new ModeBank(4); this.shaftBank = new ModeBank(3); this.propBank = new ModeBank(3); this.caseBank = new ModeBank(2); this.tickBank = new ModeBank(1);
    this.modeSlow = -1; this.hullHit = 0; this.shaftHit = 0; this.caseHit = 0; this.tickHit = 0;
    this.pulseAvg = 0; this.radLP = 0; this.rattleEnv = 0; this.jointHalf = 0; this.lastBlade = -1; this.bladeAmp = 1;
    this.pulling = false; this.prevSlam = 0; this.heat = 0; this.howl = 0; this.howlNow = 0; this.blowPhase = 0; this.howlLo = new CytomicSVF(); this.howlHi = new CytomicSVF(); this.blowBP = new CytomicSVF(); this.iceLP = 0; this.beltPhase = 0; this.turboPhase0 = 0; this.leakEnv = 0;
    this.buzzBP = new CytomicSVF(); this.sprayBP2 = new CytomicSVF();
    this._fitParts();
    this.cycleCount = 0;
    this.cutPatternIdx = 0;
    this.cutWasOn = false;
    this.popQueue = new Float32Array(LIM_EXH_BUF); // countdown samples for unburnt exhaust pops
    this.popAmp = new Float32Array(LIM_EXH_BUF);
    this.popWrite = 0;
    this.activePops = 0;
    this.popEnv = 0;

    // 1D Acoustic exhaust waveguide
    this.pipe = new DelayLine(PIPE_LEN);
    this.expTap = new DelayLine(PIPE_LEN);
    this.pipeLP = 0;
    this.pipePrevOut = 0;
    this.exhDC = new DCBlocker(0.9985);
    this.exhFormant = new CytomicSVF();
    this.exhBodyLP = new CytomicSVF();
    this.exhWarmLP = new CytomicSVF();
    this.exhRadHP = new CytomicSVF();
    this.exhTurbHP = new CytomicSVF();

    // Rasp turbulence filters
    this.raspBP = new CytomicSVF();
    this.raspEdgeBP = new CytomicSVF();
    this.exhEnv = 0;

    // Intake Helmholtz resonator
    this.intakeSVF = new CytomicSVF();
    this.intakeLugLP = new CytomicSVF();
    this.intakeNoiseBP = new CytomicSVF();

    // Forced induction (turbo shaft speed, surge flutter, BOV, wastegate)
    this.turboShaft = 0;
    this.turboPhase1 = 0;
    this.turboPhase2 = 0;
    this.turboRushBP = new CytomicSVF();
    this.turboVntBP = new CytomicSVF();
    this.wgBP = new CytomicSVF();
    this.bovEnv = 0;
    this.bovFreq = 5200;
    this.bovBP = new CytomicSVF();
    this.surgeEnv = 0;
    this.surgePhase = 0;
    this.surgeBP = new CytomicSVF();
    this.jetRumbleLP = new CytomicSVF();

    // Mechanical & valvetrain (dual-band diesel knock: heavy cast-iron block thud + softer injector tick)
    this.clatterEnv = 0;
    this.clatterBP = new CytomicSVF();
    this.ironKnockEnv = 0;
    this.ironKnockBP = new CytomicSVF();
    this.valveEnv = 0;
    this.valveBP = new CytomicSVF();
    this.slapEnv = 0;
    this.slapBP = new CytomicSVF();
    this.fanPhase = 0;
    this.fanBP = new CytomicSVF();

    // Gearbox whine
    this.gearPhase = 0;
    this.gearPhase2 = 0;
    this.gearBP = new CytomicSVF();

    // Diagnostic / Fault resonators
    this.detPhase = 0;
    this.detEnv = 0;
    this.detFreq = 5800;
    this.detBP = new CytomicSVF();
    this.rodEnv = 0;
    this.rodFreq = 1100;
    this.rodBP = new CytomicSVF();
    this.grindBP = new CytomicSVF();
    this.floatEnv = 0;
    this.lastRodCycle = -1;

    // Propeller & Hydrodynamics
    this.propPhase = 0;
    this.propCavHP = new CytomicSVF();
    this.propRingBP = new CytomicSVF();
    this.propChopLP = new CytomicSVF();
    this.shaftBP = new CytomicSVF();
    this.hullSprayBP = new CytomicSVF();
    this.hullModal = new CytomicSVF();
    this.gurglePhase = 0;
    this.gurgleBP = new CytomicSVF();

    // Stereo water-surface slapback early reflections
    this.slapL = new DelayLine(SLAP_LEN);
    this.slapR = new DelayLine(SLAP_LEN);
    this.slapLP = 0;

    // Noise smoothing
    this.pink0 = 0; this.pink1 = 0; this.pink2 = 0;
    this.brown = 0;
    this.masterDC_L = new DCBlocker(0.996);
    this.masterDC_R = new DCBlocker(0.996);
    this.lastPipeFundHz = 120;
  }

  _rand() {
    let x = this.rngState;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0x00ffffff) / 0x01000000;
  }
  _signedRand() { return this._rand() * 2 - 1; }
  _pink(w) {
    this.pink0 = 0.997 * this.pink0 + w * 0.029;
    this.pink1 = 0.985 * this.pink1 + w * 0.032;
    this.pink2 = 0.950 * this.pink2 + w * 0.048;
    return (this.pink0 + this.pink1 + this.pink2 + w * 0.06) * 2.2;
  }

  reset() {
    this.header.reset(); this.hullBank.reset(); this.shaftBank.reset(); this.propBank.reset(); this.caseBank.reset(); this.tickBank.reset(); this.buzzBP.reset(); this.sprayBP2.reset();
    this.hullHit = this.shaftHit = this.caseHit = this.tickHit = 0; this.rattleEnv = 0; this.radLP = 0; this.pulseAvg = 0; this.leakEnv = 0; this.heat = 0; this.howl = 0; this.howlNow = 0; this.blowPhase = 0; this.howlLo.reset(); this.howlHi.reset(); this.blowBP.reset();
    this.pipe.reset(); this.expTap.reset();
    this.slapL.reset(); this.slapR.reset();
    this.exhDC.reset(); this.masterDC_L.reset(); this.masterDC_R.reset();
    this.exhFormant.reset(); this.exhBodyLP.reset(); this.exhWarmLP.reset(); this.exhRadHP.reset(); this.exhTurbHP.reset();
    this.raspBP.reset(); this.raspEdgeBP.reset(); this.intakeSVF.reset(); this.intakeLugLP.reset();
    this.intakeNoiseBP.reset(); this.turboRushBP.reset(); this.turboVntBP.reset(); this.wgBP.reset();
    this.bovBP.reset(); this.surgeBP.reset(); this.jetRumbleLP.reset();
    this.clatterBP.reset(); this.ironKnockBP.reset(); this.valveBP.reset(); this.slapBP.reset(); this.fanBP.reset();
    this.gearBP.reset(); this.detBP.reset(); this.rodBP.reset(); this.grindBP.reset();
    this.propCavHP.reset(); this.propRingBP.reset(); this.propChopLP.reset();
    this.shaftBP.reset(); this.hullSprayBP.reset(); this.hullModal.reset(); this.gurgleBP.reset();
    this.cylPhase.fill(-1); this.popQueue.fill(0); this.activePops = 0; this.popEnv = 0;
    this.pipeLP = 0; this.pipePrevOut = 0; this.slapLP = 0;
    this.bovEnv = 0; this.surgeEnv = 0; this.detEnv = 0; this.rodEnv = 0;
    this.clatterEnv = 0; this.ironKnockEnv = 0; this.valveEnv = 0; this.slapEnv = 0;
    this.resetMeters();
  }

  resetMeters() {
    this.meterPeak.fill(0);
    this.meterSq.fill(0);
    this.meterSamples = 0;
  }

  getMeters() {
    const n = Math.max(1, this.meterSamples);
    const out = new Float32Array(22);
    for (let i = 0; i < 11; i++) {
      out[i] = this.meterPeak[i];
      out[11 + i] = Math.sqrt(this.meterSq[i] / n);
    }
    this.resetMeters();
    return { peak: out.subarray(0, 11), rms: out.subarray(11, 22), pipeFundHz: this.lastPipeFundHz, turboShaft: this.turboShaft };
  }

  setConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    const cylChanged = (cfg.cyl !== this.cfg.cyl) || (cfg.cycleDeg !== this.cfg.cycleDeg);
    this.cfg = cfg;
    if (cylChanged) {
      this.cylPhase.fill(-1);
      this.crankDeg = this.crankDeg % (cfg.cycleDeg || 720);
      for (let i = 0; i < MAX_CYL; i++) this.cylAngleJitter[i] = 0;
      this.lastFire.fill(-1e9);
    }
    this._fitParts();
  }

  /** The small differences between one cylinder, or one blade, and the next. They belong to the part, so an engine sounds like itself every time. */
  _fitParts() {
    const c = this.cfg, cy = c.cycleDeg || 720; let h = (c.unit >>> 0) || 0x9e3779b9;
    const r = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h & 0xffffff) / 0x1000000 * 2 - 1; };
    const sp = c.headerSpread || 0;
    for (let i = 0; i < MAX_CYL; i++) { this.cylTrim[i] = 1 + (0.03 + 0.22 * sp) * r(); this.cylRun[i] = 1 + sp * r(); this.cylWide[i] = 1 + 0.25 * sp * r(); if (i < (c.cyl || 0)) { this.fireAng[i] = (c.angles[i] + this.cylAngleJitter[i] + cy) % cy; this.intAng[i] = (c.angles[i] + cy * 0.5) % cy; } }
    h = (c.propUnit >>> 0) || 1; for (let i = 0; i < 8; i++) this.bladeTrim[i] = 1 + (c.bladeUneven || 0) * r();
    this.modeSlow = -1;
  }
  /** Tune the ringing parts. Only when a part or the speed of time changes. */
  _tuneModes(slow) {
    if (Math.abs(slow - this.modeSlow) < 0.004) return; this.modeSlow = slow;
    const c = this.cfg, sr = this.sr, k = 0.55 + 0.45 * slow, hq = 1;
    for (let i = 0; i < 4; i++) this.hullBank.set(i, c.hullRingHz * c.hullRatios[i] * k, c.hullTau * hq / Math.pow(c.hullRatios[i], 0.6), c.hullGains[i], sr);
    for (let i = 0; i < 3; i++) this.shaftBank.set(i, c.shaftRingHz * c.shaftRatios[i] * k, c.shaftTau / Math.pow(c.shaftRatios[i], 0.5), c.shaftGains[i], sr);
    this.propBank.set(0, c.propSlapHz * k, 0.007, 1.0, sr); this.propBank.set(1, c.propRingHz * k, c.propRingTau * 0.6, 0.34 * c.propRing, sr); this.propBank.set(2, c.propRingHz * 2.37 * k, c.propRingTau * 0.4, 0.17 * c.propRing, sr);
    this.caseBank.set(0, c.gearCaseHz * k, c.gearCaseTau, 1.0, sr); this.caseBank.set(1, c.gearCaseHz * 1.83 * k, c.gearCaseTau * 0.7, 0.55, sr);
    this.tickBank.set(0, 3650 * k, 0.011, 1.0, sr); this.buzzBP.set(c.hullBuzzHz * k, 1.3, sr);
  }

  setMixer(mix) {
    if (!mix || typeof mix !== 'object') return;
    if (Number.isFinite(+mix.master)) this.masterGain = clamp(+mix.master, 0, 4);
    let anySolo = false;
    if (mix.layers) {
      for (let i = 0; i < LAYER_IDS.length; i++) {
        const l = mix.layers[LAYER_IDS[i]];
        if (!l) continue;
        if (Number.isFinite(+l.gain)) this.layerGain[i] = clamp(+l.gain, 0, 4);
        this.layerMute[i] = l.mute ? 1 : 0;
        this.layerSolo[i] = l.solo ? 1 : 0;
        if (this.layerSolo[i]) anySolo = true;
      }
    }
    for (let i = 0; i < LAYER_IDS.length; i++) {
      const on = anySolo ? (this.layerSolo[i] && !this.layerMute[i]) : !this.layerMute[i];
      this.layerEffGain[i] = on ? this.layerGain[i] : 0;
    }
  }

  setTelemetry(tel) {
    if (!tel || typeof tel !== 'object') return;
    const num = (v, lo, hi, def) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : def);
    this.tRpm = num(tel.rpm, 0, 16000, this.tRpm);
    this.tThr = num(tel.throttle, 0, 1, this.tThr);
    this.tBoost = num(tel.boost, 0, 1.5, this.tBoost);
    this.tLoad = num(tel.load, 0, 2, this.tLoad);
    this.tTorque = num(tel.torque, -2000, 12000, this.tTorque);
    this.tSpeed = num(tel.speed, 0, 100, this.tSpeed);
    this.tImm = num(tel.immersion, 0, 1, this.tImm);
    this.tWetLen = num(tel.wetLen, 0, 16, this.tWetLen);
    this.tShaftDrag = num(tel.shaftDrag, 0, 20000, this.tShaftDrag);
    this.tDmg = num(tel.dmg, 0, 1, this.tDmg);
    this.tOverboost = num(tel.overboost, 0, 2.5, this.tOverboost);
    this.tSlow = num(tel.slow, 0.05, 2, 1);
    this.tWaterAboard = num(tel.waterAboard, 0, 1000, 0);
    this.cut = !!tel.cut;
    const wasUp = !this.launched; this.launched = tel.launched !== undefined ? !!tel.launched : true;
    this.blown = !!tel.blown;
    this.stalled = !!tel.stalled;
    this.crashed = !!tel.crashed;
    this.holed = !!tel.holed;
    this.drive = num(tel.drive, 0, 1, 1);
    this.bladesLeft = Math.round(num(tel.bladesLeft, 0, 6, this.cfg.blades || 3));
    this.blades = Math.round(num(tel.blades, 1, 6, this.cfg.blades || 3));

    // The drive takes up its slack: once when the power comes on, once when it goes off, and when the propeller first bites
    const lash = this.cfg.driveLash || 0; let knock = 0;
    if (!this.pulling && this.tThr > 0.36) { this.pulling = true; knock = 0.75; } else if (this.pulling && this.tThr < 0.14) { this.pulling = false; knock = 0.5; }
    if (this.launched && wasUp) knock += 1.1;
    if (knock > 0 && lash > 0 && !this.blown && !this.stalled && !this.crashed && this.drive > 0) { this.caseHit += knock * lash * 0.30; this.shaftHit += knock * lash * 0.26; this.hullHit += knock * lash * 0.22; }
    // The hull comes down on the water
    const slam = num(tel.slam, 0, 1e6, 0);
    if (slam > 9000 && slam > this.prevSlam * 1.25 + 4000) this.hullHit += 0.75 * clamp(Math.sqrt(slam / 120000), 0, 1.2);
    this.prevSlam = slam;

    // Trigger blow-off valve / compressor surge flutter on throttle lift from boost
    const dThr = this.prevThr - this.tThr;
    if (dThr > 0.04) this.thrLiftAccum = Math.min(1, this.thrLiftAccum + dThr);
    else this.thrLiftAccum *= 0.88;

    const activeBoost = Math.max(this.tBoost, this.turboShaft);
    if (!this.blown && this.cfg.turboKind !== 'none' && activeBoost > 0.22 && (this.thrLiftAccum > 0.28 || (this.prevBoost - this.tBoost) > 0.14)) {
      const strength = clamp(activeBoost * (0.6 + 0.6 * this.thrLiftAccum), 0.15, 1.25);
      if (this.bovEnv < 0.25 && this.surgeEnv < 0.25) {
        if (this.cfg.bovGain > 0.05) {
          this.bovEnv = strength * this.cfg.bovGain;
          this.bovFreq = 4200 + 2800 * strength;
        }
        if (this.cfg.flutterRatio > 0.08) {
          this.surgeEnv = strength * this.cfg.flutterRatio;
          this.surgePhase = 0;
        }
      }
      this.thrLiftAccum = 0;
    }

    // Trigger overrun unburnt-fuel exhaust pop on sharp lift at high RPM
    if (!this.blown && this.cfg.combustion !== 'diesel' && dThr > 0.22 && this.tRpm > this.cfg.redline * 0.50 && this.cfg.overrunPop > 0.05) {
      const nPops = this._rand() < 0.65 ? 2 : 1;
      for (let p = 0; p < nPops; p++) {
        const delayS = Math.floor(this.sr * (0.04 + 0.14 * this._rand() + p * 0.08));
        this._queuePop(delayS, (0.35 + 0.65 * this._rand()) * this.cfg.overrunPop * (this.tRpm / this.cfg.redline));
      }
    }

    this.prevThr = this.tThr;
    this.prevBoost = this.tBoost;
  }

  _queuePop(delaySamples, amp) {
    const idx = this.popWrite & (LIM_EXH_BUF - 1);
    if (this.popQueue[idx] <= 0) this.activePops++;
    this.popQueue[idx] = Math.max(1, delaySamples);
    this.popAmp[idx] = amp;
    this.popWrite++;
  }

  _scheduleCylinderFire(i, rpmNorm, effort, dmg, overboost, dead) {
    const c = this.cfg, oil = c.combustion === 'diesel';
    if (dead) return;

    // Hard rev limiter cut: staggered deterministic-ish fuel/ignition cut cadence + unburnt bang!
    if (this.cut) {
      this.cutPatternIdx = (this.cutPatternIdx + 1) & 3;
      const drop = (this.cutPatternIdx === 0 || this.cutPatternIdx === 2) || (rpmNorm > 1.03);
      if (drop) {
        if (!this.cutWasOn || this._rand() < 0.42) {
          this._queuePop(Math.floor(this.sr * (0.015 + 0.025 * this._rand())), 0.72 + 0.48 * c.overrunPop);
        }
        this.cutWasOn = true;
        this.cylMisfire[i] = 1;
        return;
      }
    } else {
      this.cutWasOn = false;
    }

    // Engine wear misfire: worn cylinders drop or stumble intermittently
    if (dmg > 0.30) {
      const missProb = (dmg - 0.30) * 0.58 * (1.2 - 0.5 * effort);
      if (this._rand() < missProb) {
        this.cylMisfire[i] = 1;
        // Unburnt charge can pop late in the hot exhaust pipe
        if (c.combustion !== 'diesel' && this._rand() < 0.38) {
          this._queuePop(Math.floor(this.sr * (0.03 + 0.06 * this._rand())), 0.55 + 0.55 * dmg);
        }
        return;
      }
    }

    this.cylMisfire[i] = 0;
    this.cylPhase[i] = 0;

    // Petrol 2-stroke idle "four-stroking" (every other cycle weak/strong): old gas left in the cylinder. A diesel's blower clears it out, so it does not
    let twoStrokeMod = 1.0;
    if (c.strokes === 2 && c.combustion === 'petrol' && this.tThr < 0.28 && rpmNorm < 0.42) {
      twoStrokeMod = ((this.cycleCount + i) & 1) === 0 ? 1.25 : 0.32;
    }

    // Cam lope unevenness at idle (big overlapping cam = choppy surging idle)
    const idleFactor = clamp(1.0 - (rpmNorm - 0.12) / 0.38, 0, 1);
    const lopeMod = 1.0 + c.camLope * idleFactor * 0.45 * this._signedRand();
    const jitterMod = 1.0 + c.jitter * (0.4 + 0.8 * idleFactor) * this._signedRand();
    const wearWeak = dmg > 0.2 ? (1.0 - 0.28 * dmg * this._rand()) : 1.0;

    // Fuel/air combustion amplitude rises with effort (throttle + load) and rotary port overlap
    const baseAmp = (0.38 + 0.82 * effort) * this.cylTrim[i] * lopeMod * jitterMod * twoStrokeMod * wearWeak;
    this.cylAmp[i] = baseAmp;
    this.cylSharp[i] = clamp((c.sharpness * (0.78 + 0.45 * effort) * (oil ? (1.25 - 0.25 * effort) : 1.0) - 0.52) * 1.1, -0.3, 0.75); // a harder burn: the same pulse, arriving faster
    this.cylWidth[i] = c.pulseWidth * this.cylWide[i] * (1.0 + 0.22 * (1 - effort));

    // Mechanical injector tick + cast-iron block knock synchronized to firing stroke
    const ironAmt = c.ironKnock || 0;
    if (ironAmt > 0.02) {
      // Strongest at low RPM/idle, naturally blending into the exhaust roar at WOT
      const ironScale = (0.95 - 0.30 * effort) * (1.0 - 0.35 * clamp((rpmNorm - 0.25) / 0.75, 0, 1));
      this.ironKnockEnv = Math.min(1.5, this.ironKnockEnv + ironAmt * ironScale * (1 + 0.4 * idleFactor) * (0.85 + 0.3 * this._rand()));
    }
    if (c.dieselClatter > 0.02) {
      this.clatterEnv = Math.min(1.4, this.clatterEnv + c.dieselClatter * (1 + 0.4 * idleFactor) * (0.80 - 0.32 * effort + 0.20 * rpmNorm) * (0.82 + 0.36 * this._rand()));
    }
    if (c.valvetrainGain > 0.02) {
      this.valveEnv = Math.min(1.5, this.valveEnv + c.valvetrainGain * (0.28 + 0.24 * idleFactor + 0.72 * rpmNorm * rpmNorm));
    }
    if (c.forgedSlap > 0.02) {
      this.slapEnv = Math.min(1.4, this.slapEnv + c.forgedSlap * (0.45 + 0.55 * idleFactor));
    }

    this.hullHit += c.hullRing * (0.018 + 0.18 * effort) * baseAmp * (oil ? 1.5 : 1) * (0.8 + 0.4 * this._rand()); // the knock of each burn, straight through the engine mounts: this is what finds the high notes in a hull
    if (c.gearRattle > 0.02) this.rattleEnv = Math.min(1.2, this.rattleEnv + c.gearRattle * (0.12 + 0.88 * idleFactor) * (1 - 0.75 * Math.min(1, effort)) * (0.45 + 0.75 * this._rand())); // loose teeth, knocked together by every firing
    if (overboost > 0.72) this.leakEnv = Math.min(1.2, this.leakEnv + clamp((overboost - 0.72) * 1.5, 0, 0.8) * effort * (0.5 + 0.5 * this._rand())); // the head lifting: a chuff of gas before it knocks

    // Over-boost / detonation knock ping (metallic 4.8–7.2 kHz ringing right after combustion)
    if (overboost > 0.85 && this.tThr > 0.45) {
      const knockIntensity = clamp((overboost - 0.85) / 0.55, 0, 1.5);
      if (this._rand() < 0.38 + 0.55 * knockIntensity) {
        this.detEnv = Math.min(1.8, this.detEnv + (0.45 + 0.75 * knockIntensity) * (0.75 + 0.5 * this._rand()));
        this.detFreq = 4900 + 2300 * this._rand();
      }
    }

    // Valve float / over-rev stress flutter past redline without limiter
    if (rpmNorm > 0.96 && !this.cut) {
      const stress = clamp((rpmNorm - 0.96) / 0.16, 0, 1.3);
      this.floatEnv = Math.min(1.5, this.floatEnv + 0.5 * stress * this._rand());
      this.cylAngleJitter[i] = this._signedRand() * 14 * stress;
    } else {
      this.cylAngleJitter[i] = c.camLope * idleFactor * 9 * this._signedRand();
    }
    this.fireAng[i] = (c.angles[i] + this.cylAngleJitter[i] + c.cycleDeg) % c.cycleDeg;

    // Rod / big-end bearing knock at 1x crank order when damaged
    if (dmg > 0.15 && i === 0 && this.cycleCount !== this.lastRodCycle) {
      this.lastRodCycle = this.cycleCount;
      const rodStrength = clamp((dmg - 0.15) / 0.75, 0, 1.2) * (0.38 + 0.62 * this.sLoad + 0.3 * this.sThr);
      this.rodEnv = Math.min(1.8, this.rodEnv + rodStrength * (0.85 + 0.3 * this._rand()));
      this.rodFreq = (oil ? 760 : 1080) + 460 * this._rand();
    }
  }

  /**
   * Render `numSamples` stereo frames into outL/outR, 128 at a time whatever was asked for:
   * a page without AudioWorklet asks for 1024, and pitch and filters used to stand still for all of it.
   */
  process(outL, outR, numSamples) { for (let o = 0; o < numSamples; o += 128) this._render(outL, outR, o, Math.min(128, numSamples - o)); }
  _render(outL, outR, off, numSamples) {
    const sr = this.sr;
    const invSr = this.invSr;
    const c = this.cfg;
    const oil = c.combustion === 'diesel', two = c.strokes === 2;
    const cylCount = Math.min(MAX_CYL, c.cyl || 4);
    const cycleDeg = c.cycleDeg || 720;
    const angles = c.angles;
    const banks = c.banks, fireAngs = this.fireAng, intAngs = this.intAng;
    const redline = Math.max(1500, c.redline || 6000);
    const peakRpm = c.peakTorqueRpm || redline * 0.68;

    // Layer effective gains
    const gExh   = this.layerEffGain[0];
    const gRasp  = this.layerEffGain[1];
    const gInt   = this.layerEffGain[2];
    const gBoost = this.layerEffGain[3];
    const gMech  = this.layerEffGain[4];
    const gGear  = this.layerEffGain[5];
    const gDiag  = this.layerEffGain[6];
    const gProp  = this.layerEffGain[7];
    const gHydro = this.layerEffGain[8];
    const gSpace = this.layerEffGain[9];
    const gMaster = this.masterGain;

    // Smoothing coefficients (per-sample)
    const smFast = Math.min(0.05, 85 * invSr);
    const smMed  = Math.min(0.03, 32 * invSr);
    const smSlow = Math.min(0.015, 10 * invSr);

    // Precompute block-rate filter targets from smoothed telemetry
    const dead = this.blown || this.stalled || this.crashed;
    const rpmBase = Math.max(dead ? 0 : 280, this.sRpm);
    const rn = clamp(rpmBase / redline, 0, 1.35);
    const effBase = clamp(this.sThr * 0.64 + this.sLoad * 0.36, 0, 1.3);

    // Hot-gas speed of sound in exhaust header rises with effort/temperature (370..590 m/s)
    const cExh = 370 + 185 * clamp(effBase * 0.75 + rn * 0.35, 0, 1.3);
    const dRunA = clamp((c.runnerA / cExh) * sr, 4, RUNNER_LEN - 4);
    const dRunB = clamp((c.runnerB / cExh) * sr, 4, RUNNER_LEN - 4);
    const dPipe = clamp((c.pipeLen / cExh) * sr, 8, PIPE_LEN - 4);
    const dExp  = clamp((c.pipeLen * 0.56 / cExh) * sr, 4, PIPE_LEN - 4);
    this.lastPipeFundHz = cExh / (2 * Math.max(0.2, c.pipeLen));

    // Powerband resonance surge (peaky cams wake up audibly approaching peak torque)
    const pbDist = (rpmBase - peakRpm * 0.96) / (redline * 0.22);
    const powerband = Math.exp(-pbDist * pbDist) * c.camPeakiness * this.sThr;

    // Update Cytomic SVFs once per block (128 samples -> zero zipper noise, low CPU)
    const slowScale = clamp(this.sSlow, 0.15, 2.0);
    const megFc = c.megaphoneFreq * (0.82 + 0.36 * rn + 0.16 * effBase + 0.14 * powerband) * (0.5 + 0.5 * slowScale);
    this.exhFormant.set(megFc, c.megaphoneQ * (0.9 + 0.30 * powerband), sr);
    const bodyLpFc = oil
      ? (520 + 680 * rn + 1450 * c.bodyBright * (0.25 + 0.75 * effBase))
      : (920 + 1850 * rn + 2800 * c.bodyBright * (0.25 + 0.75 * effBase));
    this.exhBodyLP.set(bodyLpFc * (0.5 + 0.5 * slowScale), 0.78, sr);
    // Warm chest-body low-mid resonator (restores physical mass & displacement weight)
    const warmFc = clamp((oil ? 130 : 165) / Math.max(0.75, c.massScale || 1), 85, 240) * (0.8 + 0.2 * slowScale);
    this.exhWarmLP.set(warmFc, 1.35, sr);
    this.exhRadHP.set(c.radHpf * (0.7 + 0.3 * slowScale), 0.70, sr);
    // Exhaust turbine acts as an acoustic lowpass / transient damper
    this.exhTurbHP.set(Math.max(800, 6200 * (1.0 - c.turbineDamp * 0.70)), 0.7, sr);

    // Much warmer rasp at idle; opens dynamically with load & high RPM
    const raspFc = oil
      ? (340 + 950 * rn + 1050 * effBase)
      : (460 + 1450 * rn + 1350 * effBase);
    this.raspBP.set(raspFc * (0.45 + 0.55 * slowScale), 0.85 + 0.35 * c.bodyBright, sr);
    // Approaching-redline upper harmonic edge (unmistakable redline warning!)
    const redEdge = clamp((rn - 0.72) / 0.30, 0, 1.3);
    this.raspEdgeBP.set((2100 + 2500 * rn) * (0.5 + 0.5 * slowScale), 1.9 + 1.1 * redEdge, sr);

    const intFc = c.intakeFreq * (0.75 + 0.95 * this.sThr + 0.45 * rn) * (0.55 + 0.45 * slowScale);
    this.intakeSVF.set(intFc, c.intakeQ * (0.65 + 0.5 * this.sThr), sr);
    this.intakeLugLP.set(145 + 95 * rn, 1.6, sr);
    this.intakeNoiseBP.set((650 + 1850 * this.sThr + 1100 * rn) * (0.5 + 0.5 * slowScale), 1.4, sr);

    this.turboRushBP.set(Math.max(500, (1600 + 4200 * this.turboShaft) * (0.5 + 0.5 * slowScale)), 1.6, sr);
    this.turboVntBP.set(Math.max(600, (2400 + 3600 * (0.2 + 0.8 * this.turboShaft)) * (0.5 + 0.5 * slowScale)), 5.8, sr);
    this.wgBP.set(Math.max(400, (1850 + 1400 * rn) * (0.5 + 0.5 * slowScale)), 1.8, sr);
    this.bovBP.set(Math.max(400, this.bovFreq * (0.45 + 0.55 * slowScale)), 1.55, sr);
    this.surgeBP.set(Math.max(400, (2600 + 1800 * this.turboShaft) * (0.5 + 0.5 * slowScale)), 3.2, sr);
    this.jetRumbleLP.set(280 + 420 * this.turboShaft, 1.1, sr);

    this.ironKnockBP.set((oil ? 720 : 880) * (0.92 + 0.16 * rn) * (0.55 + 0.45 * slowScale), 1.75, sr);
    this.clatterBP.set(c.clatterFreq * (0.92 + 0.16 * rn) * (0.5 + 0.5 * slowScale), 2.3, sr);
    this.valveBP.set((3400 + 2600 * rn) * (0.5 + 0.5 * slowScale), 2.8, sr);
    this.slapBP.set((1450 + 600 * rn) * (0.5 + 0.5 * slowScale), 3.6, sr);
    this.fanBP.set((420 + 1500 * rn) * (0.5 + 0.5 * slowScale), 2.6, sr);

    this.gearBP.set(Math.max(150, (rpmBase / 60) * Math.max(8, c.gearMeshOrder) * (c.gearWhineMul || 1) * (0.5 + 0.5 * slowScale)), 3.2, sr);

    this.detBP.set(this.detFreq * (0.6 + 0.4 * slowScale), 8.5, sr);
    this.rodBP.set(this.rodFreq * (0.55 + 0.45 * slowScale), 4.8, sr);
    this.grindBP.set((1900 + 1400 * rn) * (0.5 + 0.5 * slowScale), 2.4, sr);

    const speedN = clamp(this.sSpeed / 55, 0, 1.3);
    const imm = clamp(this.sImm, 0, 1);
    const propFreq = (rpmBase / 60) / Math.max(0.4, c.gearRatio || 1);
    this.propCavHP.set((1400 + 2800 * c.propCavBright + 1500 * rn) * (0.5 + 0.5 * slowScale), 0.85, sr);
    this.propRingBP.set((1900 + 1600 * c.propCavBright) * (0.55 + 0.45 * slowScale), 5.5, sr);
    this.propChopLP.set(220 + 520 * c.propCavBright + 260 * rn, 1.2, sr);
    this.shaftBP.set((340 + 1650 * c.shaftSliceBright * speedN + 420 * speedN) * (0.5 + 0.5 * slowScale), 0.9 + 0.6 * c.shaftSliceBright, sr);
    this.hullSprayBP.set((480 + 2900 * c.hullSplashBright * speedN) * (0.5 + 0.5 * slowScale), 0.72, sr);
    this.hullModal.set(c.hullBodyFreq * (0.55 + 0.45 * slowScale), c.hullBodyQ, sr);
    this.gurgleBP.set(290 + 180 * speedN, 2.8, sr);

    // ---- the parts that ring
    this._tuneModes(slowScale);
    this.hullBank.settle(); this.shaftBank.settle(); this.propBank.settle(); this.caseBank.settle(); this.tickBank.settle();
    this.sprayBP2.set((620 + 3300 * c.hullSplashBright * speedN) * (0.5 + 0.5 * slowScale), 0.7, sr);
    const dtBlock = numSamples * invSr, heatT = dead ? 0 : clamp(effBase * rn * 1.2, 0, 1); this.heat += (heatT - this.heat) * Math.min(1, dtBlock / (heatT > this.heat ? 5 : 22));
    if (this.heat > 0.12 && rn < 0.3 && this._rand() < this.heat * 3.2 * dtBlock) this.tickHit += 0.05 + 0.11 * this._rand();    // hot pipes ticking as they cool
    const chop = speedN * clamp(this.sWetLen / 2, 0, 1); if (chop > 0.05 && this._rand() < (3 + 11 * speedN) * dtBlock) { const a = this._rand(); this.hullHit += 0.34 * chop * a * a; } // small waves knocking on the bottom
    const steepK = c.waveSteep * effBase * effBase * sr * 0.00042, radGain = 1.9 * c.exhCrackle * (effBase * effBase + (c.rotary ? 5.5 * c.portOverlap * clamp(1 - effBase / 0.4, 0, 1) * clamp(1.4 - rn * 2.8, 0, 1) : 0)), radA = 1 - Math.exp(-TWO_PI * (2600 + 2300 * c.bodyBright + 1500 * rn) * (0.5 + 0.5 * slowScale) * invSr);
    const hullEng = 2.0 * c.hullRing, shaftGain = 0.62 * c.shaftRing, whirlD = (propFreq - c.shaftWhirlHz) / (c.shaftWhirlHz * 0.20), whirl = dead ? 0 : Math.exp(-whirlD * whirlD);
    const decRattle = Math.exp(-invSr / 0.010), decLeak = Math.exp(-invSr / 0.006), pulseA = Math.min(0.2, TWO_PI * 55 * invSr);
    const gearH1 = c.gearH[0], gearTop = (rpmBase / 60) * c.gearMeshOrder * (c.gearWhineMul || 1), gearH2 = gearTop * 2 < sr * 0.4 ? c.gearH[1] : 0, gearH3 = gearTop * 3 < sr * 0.4 ? c.gearH[2] : 0;
    const bladeN = Math.max(1, this.blades), bladeWear = c.wearProp || 0, sideOn = speedN > 0.02;

    const peakArr = this.meterPeak, meterOn = this.meterOn;
    const sqArr = this.meterSq;
    const invCycleDeg = 1 / cycleDeg;
    const invCylScale = 1 / Math.sqrt(Math.max(1, cylCount * 0.55));
    const dSlapL = Math.floor(sr * 0.0293); // ~10 m water-surface reflection (avoids metallic comb!)
    const dSlapR = Math.floor(sr * 0.0471); // ~16 m canal-bank reflection
    const degToRad = Math.PI / 180;
    const isBeltDriven = (c.turboKind === 'roots' || c.turboKind === 'screw');
    const hasTurbo = (c.turboKind !== 'none' && !dead);
    const hasExp = c.expansionChamber > 0.02;
    const wgReflSign = (two && hasExp) ? 1.0 : -1.0; // open exhaust pipe reflects negatively!
    const pipeLoopAlpha = clamp(0.45 - c.pipeDamp * 0.55, 0.10, 0.42);
    const subWeight = c.subWeight !== undefined ? c.subWeight : 0.72;
    const hasTurbDamp = c.turbineDamp > 0.02;
    const hasVnt = c.vntIdleWhistle > 0.02;
    const hasWg = c.wastegateGain > 0.02;
    const hasJet = c.turboKind === 'jet';
    const hasNitrous = c.turboKind === 'nitrous';
    const hasFan = c.coolingFan > 0.02;
    const hasGear = (c.gearWhineGain > 0.01 && !dead && this.drive > 0);
    const hasProp = (this.drive > 0 && gProp > 0.0001);
    const hasHydro = (gHydro > 0.0001);
    const hasSpace = (gSpace > 0.0001);
    const hasRasp = (!dead && gRasp > 0.0001);
    const hasInt = (!dead && gInt > 0.0001);
    const hasMech = (!dead && gMech > 0.0001);
    const hasDiag = (gDiag > 0.0001);
    const invGearRatio = 1 / Math.max(0.4, c.gearRatio || 1);
    const bladeFrac = this.blades > 0 ? clamp(this.bladesLeft / this.blades, 0, 1) : 1;
    const missingBlade = (this.bladesLeft < this.blades && this.bladesLeft > 0) ? 1.0 : 0.0;
    const harmMul = (c.turboKind === 'compound' || hasJet) ? c.secondaryRatio : (c.turboKind === 'roots' ? 2.0 : c.turboKind === 'screw' ? 1.5 : 2.0);
    const radScale = 0.85 + 0.25 * (1 - c.harmonicSmooth);
    const invHullWetDenom = 1 / Math.max(3, c.hullLength * 0.65);

    // Precompute per-block exponential decay coefficients (avoids Math.exp in inner loop!)
    const decBov = Math.exp(-invSr / (c.bovTail || 0.19));
    const decSurge = Math.exp(-invSr / 0.34);
    const decClatter = Math.exp(-invSr / 0.0052);
    const decIron = Math.exp(-invSr / 0.0105);
    const decValve = Math.exp(-invSr / 0.006);
    const decSlap = Math.exp(-invSr / 0.009);
    const decDet = Math.exp(-invSr / 0.0055);
    const decRod = Math.exp(-invSr / 0.011);
    const decFloat = Math.exp(-invSr / 0.014);
    const decPop = Math.exp(-invSr / 0.011);
    const smFast8 = Math.min(0.4, smFast * 8);
    const smMed8 = Math.min(0.24, smMed * 8);
    const smSlow8 = Math.min(0.12, smSlow * 8);
    const speedCurveBlock = Math.pow(clamp(this.sSpeed / 52, 0, 1.35), 1.2);
    const tsCurveBlock = Math.pow(Math.max(0, this.turboShaft), 0.85);
    // a blower is on a belt: its note is locked to the crank. A turbo's follows its own shaft
    const whineHzBlock = isBeltDriven ? Math.max(c.whineHi * 0.06, c.whineHi * rn) * Math.max(0.25, this.sSlow) : (c.whineLo + (c.whineHi - c.whineLo) * tsCurveBlock) * Math.max(0.25, this.sSlow);
    const gearHzBlock = (rpmBase / 60) * c.gearMeshOrder * (c.gearWhineMul || 1) * Math.max(0.25, this.sSlow);
    const fanHzBlock = (180 + 820 * rn) * Math.max(0.25, this.sSlow);
    const propHzBlock = (rpmBase / 60) * invGearRatio * Math.max(0.25, this.sSlow);
    const propDPhase = propHzBlock * TWO_PI * invSr;
    const shaftTauBlock = isBeltDriven ? 0.015 : (c.turboLag > 0 ? Math.max(0.06, c.turboLag * 0.35) : 0.1);
    const shaftTauDown = 0.25 + 0.2 * c.turboLag;
    const alphaUp = invSr / shaftTauBlock;
    const alphaDown = invSr / shaftTauDown;
    const surgeDPhase = (c.flutterHz * Math.max(0.25, this.sSlow)) * TWO_PI * invSr;
    const detDPhase = this.detFreq * Math.max(0.3, this.sSlow) * TWO_PI * invSr;
    const gurgleDPhase = 5.4 * TWO_PI * invSr;
    const gurgleActive = this.holed || this.tWaterAboard > 15;
    const gAmtBlock = this.holed ? 0.62 : clamp(this.tWaterAboard / 250, 0, 0.5);
    const whineDPhase1 = whineHzBlock * TWO_PI * invSr;
    const whineDPhase2 = whineDPhase1 * harmMul;
    const gearPerDeg = c.gearMeshOrder * (c.gearWhineMul || 1) * degToRad;
    const fanDPhase = fanHzBlock * TWO_PI * invSr;
    const cavBrightScale = 0.4 + 0.6 * c.propCavBright;
    // THE SCREAM: a bang from every cylinder on every turn, through valves that open onto full pressure. Two bands of the pipe's own output, so every note in it belongs to the firing; it climbs with the
    // revs, and it takes about half a second of real work to build. Only an engine that has one (c.scream) pays for it.
    const hasScream = c.scream > 0.01 && !dead, hasBlower = c.blowerGain > 0.01 && !dead;
    if (hasScream) {
      const hard = clamp((effBase - 0.22) / 0.70, 0, 1.15), fast = clamp((rn - 0.22) / 0.66, 0, 1.2), want = c.scream * hard * Math.sqrt(hard) * (0.18 + 0.82 * fast) * (1 - 0.35 * c.turbineDamp);
      this.howl += (want - this.howl) * Math.min(1, dtBlock / (want > this.howl ? 0.38 : 0.16));
      const f = c.screamFreq * (0.50 + 0.72 * rn + 0.16 * Math.min(1, this.howl)) * (0.5 + 0.5 * slowScale); this.howlLo.set(f, 3.6, sr); this.howlHi.set(f * 2.06, 5.0, sr);
    }
    // THE BLOWER THAT CAME WITH IT: geared to the crank, so its note is the engine's own speed and nothing else
    const blowHz = (rpmBase / 60) * (c.blowerOrder || 11.7) * Math.max(0.25, this.sSlow), blowD = blowHz * TWO_PI * invSr, blowTop = blowHz * 3 < sr * 0.4 ? 1 : 0;
    if (hasBlower) this.blowBP.set(Math.max(300, blowHz * 2.5), 1.3, sr);
    const pulse = c.rotary && !oil ? PULSE_ROTARY : PULSE[oil ? 'diesel' : 'petrol'][two ? 2 : 4];

    // Per-sample synthesis loop (zero transcendentals; control-rate smoothing every 8 samples)
    for (let s = 0; s < numSamples; s++) {
      if ((s & 7) === 0) {
        this.sRpm += (this.tRpm - this.sRpm) * smFast8;
        this.sThr += (this.tThr - this.sThr) * smFast8;
        this.sBoost += (this.tBoost - this.sBoost) * smMed8;
        this.sLoad += (this.tLoad - this.sLoad) * smMed8;
        this.sTorque += (this.tTorque - this.sTorque) * smMed8;
        this.sSpeed += (this.tSpeed - this.sSpeed) * smSlow8;
        this.sImm += (this.tImm - this.sImm) * smFast8;
        this.sWetLen += (this.tWetLen - this.sWetLen) * smSlow8;
        this.sShaftDrag += (this.tShaftDrag - this.sShaftDrag) * smSlow8;
        this.sDmg += (this.tDmg - this.sDmg) * smSlow8;
        this.sOverboost += (this.tOverboost - this.sOverboost) * smMed8;
        this.sSlow += (this.tSlow - this.sSlow) * smSlow8;
      }

      const rpmNow = dead ? 0 : (this.sRpm > 0 ? this.sRpm : 0);
      const rnNow = clamp(rpmNow / redline, 0, 1.35);
      const eff = clamp(this.sThr * 0.64 + this.sLoad * 0.36, 0, 1.3);
      const immNow = clamp(this.sImm, 0, 1);

      // White, pink, brown noise sources
      const wNoise = this._signedRand();
      const pNoise = this._pink(wNoise);
      this.brown = (this.brown + 0.025 * wNoise) / 1.025;
      const bNoise = this.brown * 3.8;

      // ---- 1. Crank angle with torsional velocity ripple (flywheel inertia physics!)
      const idleAmt = clamp(1.0 - (rnNow - 0.12) / 0.45, 0, 1);
      const ripplePhase = (this.crankDeg * cylCount * invCycleDeg * 360) * degToRad;
      const ripple = 1.0 - c.crankRipple * idleAmt * 0.46 * fastSin(ripplePhase);
      const degPerSample = (rpmNow / 60) * 360 * invSr * this.sSlow * (ripple > 0.25 ? ripple : 0.25);
      const prevCrank = this.crankDeg;
      let nextCrank = prevCrank + degPerSample;
      if (nextCrank >= cycleDeg) {
        nextCrank -= cycleDeg;
        this.cycleCount++;
      }
      this.crankDeg = nextCrank;

      // Check cylinder firings & accumulate combustion + intake pulses
      let pulseSum = 0, intakeExc = 0;
      const invAngle = (rpmNow > 40);
      for (let i = 0; i < cylCount; i++) {
        const fireAng = fireAngs[i];
        const fired = nextCrank >= prevCrank
          ? (fireAng >= prevCrank && fireAng < nextCrank)
          : (fireAng >= prevCrank || fireAng < nextCrank);
        // once a cycle and no more: a cylinder whose timing wandered later just after it fired used to fire a second time
        if (fired && invAngle && this.cycleCount * cycleDeg + nextCrank - this.lastFire[i] > cycleDeg * 0.5) {
          this.lastFire[i] = this.cycleCount * cycleDeg + nextCrank;
          this._scheduleCylinderFire(i, rnNow, eff, this.sDmg, this.sOverboost, dead);
        }

        if (hasInt) {
          let idiff = nextCrank - intAngs[i];
          if (idiff < -cycleDeg * 0.5) idiff += cycleDeg;
          else if (idiff > cycleDeg * 0.5) idiff -= cycleDeg;
          if (idiff > 0 && idiff < 72) {
            const u = idiff * 0.0138889;
            intakeExc += fastSin(u * Math.PI) * u * (0.25 + 0.95 * this.sThr);
          }
        }

        const ph = this.cylPhase[i];
        if (ph >= 0) {
          const width = this.cylWidth[i] || c.pulseWidth;
          const u = ph / width;
          if (u >= 1.0) {
            this.cylPhase[i] = -1;
          } else {
            const ti = (u * (1 + this.cylSharp[i] * (1 - u)) * PULSE_MAX) | 0;
            let p = pulse[ti];
            // Gentle breathy gas-puff texture (no gritty white buzz at low RPM)
            p *= this.cylAmp[i] * (1.0 + 0.05 * pNoise * c.bodyBright * (0.35 + 0.65 * rnNow));
            pulseSum += p; this.header.add((banks[i] === 1 ? dRunB : dRunA) * this.cylRun[i], p * invCylScale);
            this.cylPhase[i] = ph + degPerSample;
          }
        }
      }

      // Delayed unburnt-fuel exhaust pops (11 ms resonant burst instead of 1-sample spike!)
      if (this.activePops > 0) {
        for (let p = 0; p < LIM_EXH_BUF; p++) {
          if (this.popQueue[p] > 0) {
            this.popQueue[p]--;
            if (this.popQueue[p] <= 0) {
              this.activePops--;
              this.popEnv = Math.min(2.2, this.popEnv + this.popAmp[p]);
            }
          }
        }
      }
      let popSum = 0;
      if (this.popEnv > 0.002) {
        this.popEnv *= decPop;
        popSum = this.popEnv * (0.75 + 0.55 * wNoise) * 1.6;
      }

      // The push of each firing without its steady part: what shakes the hull, the shaft, the gears and the turbine
      const push = pulseSum * invCylScale; this.pulseAvg += (push - this.pulseAvg) * pulseA; const kick = push - this.pulseAvg;

      // ---- 2. Layer 0: 1D Exhaust Waveguide
      const collector = this.header.next() + popSum;

      // A strong wave travels faster than a weak one, so at full throttle its front has steepened by the end of the pipe. At idle nothing changes.
      const pipeBack = this.pipe.read(dPipe - steepK * this.pipePrevOut);
      this.radLP += (pipeBack - this.pipePrevOut - this.radLP) * radA; this.pipePrevOut = pipeBack; // what leaves the open end is the change in the flow
      // Heavy high-frequency wall damping inside feedback loop prevents PVC/Karplus-Strong slap!
      this.pipeLP += (pipeBack - this.pipeLP) * pipeLoopAlpha;
      const expBack = hasExp ? this.expTap.read(dExp) * 0.24 * c.expansionChamber : 0;
      const wgIn = collector + wgReflSign * this.pipeLP * c.pipeRefl + expBack;
      // Warm asymmetric tube/pipe saturation (adds natural 2nd-harmonic chest growl without fizz)
      const driveWg = 1.0 + c.waveSteep * (0.45 + 0.95 * eff);
      const shapedWg = fastTanh((wgIn + 0.18 * wgIn * wgIn) * driveWg);
      this.pipe.write(shapedWg);
      if (hasExp) this.expTap.write(wgIn * 0.80);

      let exhSig = this.exhDC.step(shapedWg * 0.72 + collector * 0.34);
      if (hasTurbDamp) {
        this.exhTurbHP.step(exhSig);
        exhSig = this.exhTurbHP.lp * c.turbineDamp + exhSig * (1.0 - c.turbineDamp);
      }
      // Clean lowpass (zero raw high-frequency bypass that caused digital tinniness!)
      this.exhBodyLP.step(exhSig);
      exhSig = this.exhBodyLP.lp;
      // Warm chest-body low-mid weight
      this.exhWarmLP.step(exhSig);
      const exhForm = this.exhFormant.step(exhSig);
      exhSig = exhSig * (0.76 + 0.12 * powerband) + exhForm * (0.28 + 0.24 * powerband) + this.exhWarmLP.lp * subWeight * 0.85 + this.radLP * radGain;
      this.exhRadHP.step(exhSig);
      let sExhaust = this.exhRadHP.hp * c.exhaustGain * (radScale + 0.16 * powerband);
      if (hasScream) {
        this.howlNow += (this.howl - this.howlNow) * 0.002; const edge = fastTanh((this.radLP * 2.2 + exhSig * 0.5) * 1.6);
        sExhaust += fastTanh((this.howlLo.step(edge) * 1.0 + this.howlHi.step(edge) * 0.85) * 1.5) * this.howlNow * 0.80;
      }

      // ---- 3. Layer 1: Exhaust Gas-Flow Turbulence / Rasp (pink noise!) + Approaching-Redline Edge
      let sRasp = 0;
      if (hasRasp) {
        const absExh = exhSig < 0 ? -exhSig : exhSig;
        this.exhEnv += (absExh - this.exhEnv) * (absExh > this.exhEnv ? 0.05 : 0.006);
        const raspMod = 0.12 + 1.25 * (this.exhEnv + absExh * 0.35 > 1.2 ? 1.2 : this.exhEnv + absExh * 0.35);
        const raspRaw = this.raspBP.step(pNoise) * raspMod * (0.22 + 0.88 * eff);
        const edgeGain = clamp((rnNow - 0.70) * 3.125, 0, 1.4);
        const raspEdge = edgeGain > 0 ? this.raspEdgeBP.step(pNoise) * edgeGain * edgeGain * 0.78 * (0.4 + 0.6 * this.sThr) : 0;
        sRasp = (raspRaw + raspEdge) * c.raspGain;
      }

      // ---- 4. Layer 2: Helmholtz Intake Plenum + Bogging/Lugging Moan
      let sIntake = 0;
      if (hasInt) {
        const intNoise = this.intakeNoiseBP.step(pNoise) * this.sThr * (0.15 + 0.65 * rnNow);
        const intRes = this.intakeSVF.step(intakeExc * invCylScale * 0.65 + intNoise * 0.55);
        const bogAmt = clamp((this.sLoad - 0.78) * 2.857, 0, 1) * clamp((peakRpm * 0.85 - rpmNow) / (peakRpm * 0.55), 0, 1) * this.sThr;
        if (bogAmt > 0.005) this.intakeLugLP.step(intakeExc * 0.9 + bNoise * 0.3);
        sIntake = intRes * c.intakeHonk * 1.15 + (bogAmt > 0.005 ? this.intakeLugLP.lp * bogAmt * 0.85 : 0);
      }

      // ---- 5. Layer 3: Causal Forced Induction
      let sBoost = 0;
      if (hasTurbo && gBoost > 0.0001) {
        const targetShaft = isBeltDriven
          ? clamp(rnNow * 0.92 + 0.08 * this.sThr, 0, 1.2)
          : clamp(this.sBoost * 0.86 + this.sThr * rnNow * 0.22, 0, 1.2);
        this.turboShaft += (targetShaft - this.turboShaft) * (targetShaft > this.turboShaft ? alphaUp : alphaDown);
        const ts = this.turboShaft;

        if (whineHzBlock > 80) {
          this.turboPhase1 += whineDPhase1;
          if (this.turboPhase1 > TWO_PI) this.turboPhase1 -= TWO_PI;
          this.turboPhase2 += whineDPhase2;
          if (this.turboPhase2 > TWO_PI) this.turboPhase2 -= TWO_PI;
          const whineLevel = isBeltDriven
            ? c.whineGain * (0.28 + 0.72 * this.sThr) * (0.30 + 0.70 * rnNow)
            : c.whineGain * (0.10 + 0.90 * ts * ts);
          // the turbine is pushed round by separate puffs, and a wheel is never perfectly balanced
          this.turboPhase0 += whineDPhase1 * 0.0909; if (this.turboPhase0 > TWO_PI) this.turboPhase0 -= TWO_PI;
          const throb = clamp(1 + (isBeltDriven ? 0.30 : 0.55) * kick, 0.4, 1.7) * (1 + 0.10 * fastSin(this.turboPhase0));
          sBoost += throb * (1 - 0.18 * (c.chargeCool || 0)) * (fastSin(this.turboPhase1) * 0.65 + (isBeltDriven ? 0 : fastSin(this.turboPhase0) * 0.10 * ts) + fastSin(this.turboPhase2) * c.whineHarm * 0.45) * whineLevel * 0.42;
        }
        const rushAmt = isBeltDriven ? (0.15 + 0.85 * this.sThr) * rnNow : ts * (0.35 + 0.65 * this.sThr);
        sBoost += this.turboRushBP.step(wNoise) * c.airflowGain * (1 + 0.45 * (c.chargeCool || 0)) * rushAmt * 0.45;

        if (hasVnt) {
          const vntAmt = c.vntIdleWhistle * (0.25 + 0.75 * (1 - ts * 0.55)) * (rnNow * 1.4 > 1 ? 1 : rnNow * 1.4);
          sBoost += this.turboVntBP.step(wNoise) * vntAmt * 0.55;
        }
        if (hasJet) {
          this.jetRumbleLP.step(bNoise);
          sBoost += this.jetRumbleLP.lp * (0.2 + 0.8 * ts) * 0.85;
        }
        if (hasNitrous && this.sThr > 0.4) {
          sBoost += this.turboRushBP.step(wNoise) * 0.48 * this.sThr;
        }
        if (hasWg && this.sBoost > 0.78 && this.sThr > 0.65) {
          const wgOpen = clamp((this.sBoost - 0.78) * 4.0, 0, 1) * this.sThr;
          sBoost += this.wgBP.step(wNoise) * c.wastegateGain * wgOpen * 0.85;
        }
        if (this.bovEnv > 0.002) {
          this.bovEnv *= decBov;
          sBoost += this.bovBP.step(wNoise) * this.bovEnv * 0.95;
        }
        if (this.surgeEnv > 0.002) {
          this.surgeEnv *= decSurge;
          this.surgePhase += surgeDPhase;
          if (this.surgePhase > TWO_PI) this.surgePhase -= TWO_PI;
          const ch = 0.5 + 0.5 * fastSin(this.surgePhase);
          sBoost += this.surgeBP.step(wNoise) * this.surgeEnv * ch * ch * 1.15;
        }
      }

      if (hasBlower && gBoost > 0.0001) { // two three-lobed rotors: a whine with a hard edge to it, chopped by every cylinder it fills, and the air it moves
        this.blowPhase += blowD; if (this.blowPhase > TWO_PI) this.blowPhase -= TWO_PI; const a = this.blowPhase, two2 = a * 2 % TWO_PI, three = a * 3 % TWO_PI;
        const push2 = clamp(1 + 0.45 * kick, 0.4, 1.8), lvl = c.blowerGain * (0.42 + 0.58 * this.sThr) * (0.22 + 0.78 * rnNow);
        sBoost += ((fastSin(a) * 0.50 + fastSin(two2) * 0.34 + fastSin(three) * 0.20 * blowTop) * 0.46 + this.blowBP.step(wNoise) * 0.16) * push2 * lvl;
      }

      // ---- 6. Layer 4: Mechanical & Valvetrain (dual-band cast-iron diesel knock + soft injector tick)
      let sMech = 0;
      if (hasMech) {
        if (this.ironKnockEnv > 0.002) {
          this.ironKnockEnv *= decIron;
          // Heavy cast-iron block thud (~720 Hz, 10 ms decay) — gives diesels real iron mass!
          sMech += this.ironKnockBP.step(pNoise * 1.35 + 0.28) * this.ironKnockEnv * 0.72;
        }
        if (this.clatterEnv > 0.002) {
          this.clatterEnv *= decClatter;
          // Warmer injector tick sitting cleanly on top of the iron knock (not a plastic click)
          sMech += this.clatterBP.step(pNoise * 1.15 + 0.18) * this.clatterEnv * 0.36;
        }
        if (this.valveEnv > 0.002) {
          this.valveEnv *= decValve;
          sMech += this.valveBP.step(wNoise) * this.valveEnv * 0.32;
        }
        if (this.slapEnv > 0.002) {
          this.slapEnv *= decSlap;
          sMech += this.slapBP.step(wNoise * 1.1) * this.slapEnv * 0.42;
        }
        if (c.valvetrainGain > 0.01) {
          sMech += this.valveBP.step(wNoise) * c.valvetrainGain * rnNow * rnNow * 0.24;
        }
        if (hasFan) {
          this.fanPhase += fanDPhase;
          if (this.fanPhase > TWO_PI) this.fanPhase -= TWO_PI;
          sMech += (fastSin(this.fanPhase) * 0.35 + this.fanBP.step(pNoise) * 0.65) * c.coolingFan * (0.2 + 0.8 * rnNow) * 0.42;
        }
      }

      if (this.tickHit > 0 || !this.tickBank.quiet) { sMech += this.tickBank.step(0, this.tickHit); this.tickHit = 0; }
      if (c.iceHiss) { this.iceLP += (wNoise - this.iceLP) * 0.45; sMech += (wNoise - this.iceLP) * 0.022 * (rnNow < 0.8 ? 1 - rnNow : 0.2); }

      // ---- 7. Layer 5: Gearbox Tooth-Mesh Whine
      let sGear = 0;
      if (gGear > 0.0001) {
        let caseIn = 0;
        if (hasGear) {
          // the teeth turn with the crank, so every surge of the crank is in the note; each gear is a little off centre, once a turn
          this.gearPhase += degPerSample * gearPerDeg; if (this.gearPhase > TWO_PI) this.gearPhase -= TWO_PI;
          const tqNorm = clamp(Math.abs(this.sTorque) * 0.00357 + this.sLoad * 0.55 + this.sThr * 0.3, 0, 1.3);
          const gp = this.gearPhase, wob = 1 + c.gearRunIn * fastSin(nextCrank * degToRad) + c.gearRunOut * fastSin(this.propPhase);
          const tooth = (fastSin(gp) * gearH1 + fastSin(gp * 2) * gearH2 + fastSin(gp * 3) * gearH3) * wob * clamp(1 + 0.6 * kick, 0.3, 1.8);
          let rough = 0; if (c.gearChatter > 0.02) { const m = 0.5 + 0.5 * fastSin(c.gearboxKind === 'belt' ? (this.beltPhase += degPerSample * degToRad * 3) : gp); if (this.beltPhase > TWO_PI) this.beltPhase -= TWO_PI; rough = this.gearBP.step(wNoise) * m * m * c.gearChatter * 1.1; }
          caseIn = (tooth + rough) * tqNorm * (0.22 + 0.78 * rnNow);
          sGear = caseIn * c.gearWhineGain * c.gearLevel * 0.32;
          caseIn *= c.gearWhineGain * 0.45;
        }
        if (this.rattleEnv > 0.002) { this.rattleEnv *= decRattle; caseIn += wNoise * this.rattleEnv * 0.85; }
        if (caseIn !== 0 || this.caseHit !== 0 || !this.caseBank.quiet) { sGear += this.caseBank.step(caseIn, this.caseHit) * 0.55; this.caseHit = 0; }
      }

      // ---- 8. Layer 6: Diagnostics & Mechanical Faults
      let sDiag = 0;
      if (hasDiag) {
        if (this.detEnv > 0.002) {
          this.detEnv *= decDet;
          this.detPhase += detDPhase;
          if (this.detPhase > TWO_PI) this.detPhase -= TWO_PI;
          sDiag += (fastSin(this.detPhase) * 0.8 + this.detBP.step(wNoise) * 0.55) * this.detEnv * 0.68;
        }
        if (this.rodEnv > 0.002) {
          this.rodEnv *= decRod;
          sDiag += this.rodBP.step(wNoise * 1.4 + 0.25) * this.rodEnv * 0.85;
        }
        if (this.sDmg > 0.58 && !dead) {
          const grind = (this.sDmg - 0.58) * 2.381;
          sDiag += this.grindBP.step(wNoise) * grind * grind * (0.25 + 0.75 * rnNow) * 0.48;
        }
        if (this.floatEnv > 0.002) {
          this.floatEnv *= decFloat;
          sDiag += this.valveBP.step(wNoise) * this.floatEnv * 0.55;
        }
      }

      if (hasDiag && this.leakEnv > 0.002) { this.leakEnv *= decLeak; sDiag += this.intakeNoiseBP.hp * this.leakEnv * 0.30; }

      // ---- 9. Layer 7: Propeller Surface Chop, Cavitation & Missing-Blade Shudder
      let sProp = 0;
      if (hasProp && rpmNow > 120) {
        this.propPhase += propDPhase;
        if (this.propPhase > TWO_PI) this.propPhase -= TWO_PI;
        const pierce = 4.0 * immNow * (1.0 - immNow);
        const vent = clamp((0.94 - immNow) * 1.538, 0, 1) * (immNow > 0.03 ? 1 : 0.15) * (0.3 + 0.7 * this.sThr);
        // each blade strikes the water by itself: a slap, the hollow behind it, and the metal ringing. A lost blade is a gap in the beat
        const turn = this.propPhase * 0.15915494 * bladeN, bi = (turn | 0) % bladeN, fr = turn - (turn | 0); let hit = 0;
        if (bi !== this.lastBlade) { this.lastBlade = bi; this.bladeAmp = bi < this.bladesLeft ? this.bladeTrim[bi & 7] * (0.86 + 0.28 * this._rand()) : 0; hit = this.bladeAmp * pierce; this.shaftHit += hit * 0.05; this.hullHit += hit * 0.02 * c.propChopWeight; }
        const fall = 1 - fr, bpfPulse = this.bladeAmp * (fr < 0.09 ? fr * 11.1 : 1) * fall * fall * fall * 1.25;

        const chopLP = this.propChopLP.step(pNoise);
        const chopNoise = chopLP * bpfPulse * pierce * c.propChopWeight * (0.45 + 0.75 * this.sThr);
        const cavNoise = vent > 0.005 ? this.propCavHP.step(wNoise) * vent * (0.35 + 0.65 * bpfPulse) * cavBrightScale : 0;
        const metalRing = this.propBank.step(cavNoise * (0.10 + 0.9 * bladeWear), hit * (0.45 + 0.75 * this.sThr) * c.propChopWeight * 0.22);
        const shudder = missingBlade * (0.55 + 0.45 * fastSin(this.propPhase)) * (0.35 + 0.65 * immNow) * 0.62;
        const shudderThump = missingBlade * (fastSin(this.propPhase) * 0.34 + fastSin(this.propPhase * 2) * 0.14) * (0.35 + 0.65 * immNow) * (0.4 + 0.6 * this.sThr);
        sProp = (chopNoise * 0.9 + cavNoise * 0.58 + metalRing + shudder * chopLP * 1.4 + shudderThump) * (bladeFrac > 0.2 ? bladeFrac : 0.2);
      }

      // ---- 10. Layer 8: Shaft Drag & Hull Modal Spray + Holed-Hull Gurgle
      let sHydro = 0, side = 0;
      if (hasHydro) {
        const speedNorm = clamp(this.sSpeed * 0.01923, 0, 1.35);
        const dragNorm = clamp(this.sShaftDrag * 0.0003125, 0, 1.4);
        const shaftNoise = this.shaftBP.step(pNoise) * c.shaftRoar * (0.25 * speedNorm + 0.75 * dragNorm) * (0.2 + 0.8 * immNow) * 0.62;
        const wetNorm = clamp(this.sWetLen * invHullWetDenom, 0.1, 1.3);
        const sprayRaw = this.hullSprayBP.step(wNoise) * speedCurveBlock * (0.35 + 0.65 * wetNorm) * 0.50;
        const hullRes = this.hullModal.step(sprayRaw + bNoise * speedNorm * 0.16) * c.hullBodyGain * 0.65;
        let gurgle = 0;
        if (gurgleActive) {
          this.gurglePhase += gurgleDPhase;
          if (this.gurglePhase > TWO_PI) this.gurglePhase -= TWO_PI;
          gurgle = this.gurgleBP.step(pNoise) * (0.45 + 0.55 * fastSin(this.gurglePhase)) * gAmtBlock;
        }
        // The shaft: a long tube with a joint at the engine that tugs twice a turn, ringing in its own metal (or bamboo), and whipping at one speed
        let tug = 0; if (!dead && this.drive > 0) { const half = this.propPhase > Math.PI ? 1 : 0; if (half !== this.jointHalf) { this.jointHalf = half; tug = (0.022 + 0.16 * Math.min(1, this.sLoad)) * (0.7 + 0.6 * this._rand()) * (1 + 2.2 * c.wearShaft); } }
        const sway = fastSin(this.propPhase); let ringS = this.shaftBank.step(kick * 0.5 + shaftNoise * 0.6, this.shaftHit + tug) * shaftGain * (1 + 1.6 * whirl * (0.6 + 0.4 * sway)); this.shaftHit = 0; ringS /= 1 + 2.2 * (ringS < 0 ? -ringS : ringS);
        const growl = c.wearShaft > 0.05 ? this.shaftBP.lp * c.wearShaft * (0.5 + 0.5 * sway) * rnNow * 0.5 : 0;
        // The hull: the engine is bolted to it. Its firing, its knocks, the spray and every small wave go through the same planks
        let board = this.hullBank.step(kick * hullEng + sMech * 3.2 * c.hullRing + sprayRaw * 0.8 + ringS * 0.25, this.hullHit); this.hullHit = 0;
        board /= 1 + 1.5 * (board < 0 ? -board : board); // when the firing meets the hull's own note it drums, as real ones do at one engine speed: loud, never louder than the engine
        let buzz = 0; if (c.hullBuzz > 0.01) { const over = (board < 0 ? -board : board) - 0.12; buzz = this.buzzBP.step(over > 0 ? wNoise * (over > 0.5 ? 0.5 : over) : 0) * c.hullBuzz * 1.5; }
        sHydro = shaftNoise + sprayRaw * 0.58 + hullRes + gurgle + ringS + growl + board * 0.62 + buzz + whirl * sway * 0.03;
        if (sideOn) side = this.sprayBP2.step(this._signedRand()) * speedCurveBlock * 0.30;
      }

      // ---- Layer gains & metering
      const c0 = sExhaust * gExh;
      const c1 = sRasp    * gRasp;
      const c2 = sIntake  * gInt;
      const c3 = sBoost   * gBoost;
      const c4 = sMech    * gMech;
      const c5 = sGear    * gGear;
      const c6 = sDiag    * gDiag;
      const c7 = sProp    * gProp;
      const c8 = sHydro   * gHydro;

      const drySum = (c0 + c1 + c2 + c3 + c4 + c5 + c6 + c7 + c8) * 0.42;

      // ---- Layer 9: Built-in stereo water-surface slapback early reflections
      let spL = 0, spR = 0, sSpacePeak = 0;
      if (hasSpace) {
        const slapIn = (c0 + c1 + c3 * 0.6 + c6 * 0.8 + c7 * 0.5) * 0.24;
        this.slapLP += (slapIn - this.slapLP) * 0.14;
        this.slapL.write(this.slapLP);
        this.slapR.write(this.slapLP * 0.92 + c2 * 0.08);
        spL = this.slapL.read(dSlapL) * 0.55 * gSpace;
        spR = this.slapR.read(dSlapR) * 0.55 * gSpace;
        sSpacePeak = (spL < 0 ? -spL : spL) > (spR < 0 ? -spR : spR) ? spL : spR;
      }

      side *= gHydro * 0.42; // spray on both sides of you
      let l = (drySum + side + (c2 * 0.06 - c5 * 0.04 - c7 * 0.05) + spL) * gMaster;
      let r = (drySum - side + (-c2 * 0.06 + c5 * 0.04 + c7 * 0.05) + spR) * gMaster;

      l = fastTanh(this.masterDC_L.step(l) * 0.95);
      r = fastTanh(this.masterDC_R.step(r) * 0.95);

      outL[off + s] = l;
      outR[off + s] = r;

      if (!meterOn) continue;
      const v0 = c0 < 0 ? -c0 : c0; if (v0 > peakArr[0]) peakArr[0] = v0; sqArr[0] += c0 * c0;
      const v1 = c1 < 0 ? -c1 : c1; if (v1 > peakArr[1]) peakArr[1] = v1; sqArr[1] += c1 * c1;
      const v2 = c2 < 0 ? -c2 : c2; if (v2 > peakArr[2]) peakArr[2] = v2; sqArr[2] += c2 * c2;
      const v3 = c3 < 0 ? -c3 : c3; if (v3 > peakArr[3]) peakArr[3] = v3; sqArr[3] += c3 * c3;
      const v4 = c4 < 0 ? -c4 : c4; if (v4 > peakArr[4]) peakArr[4] = v4; sqArr[4] += c4 * c4;
      const v5 = c5 < 0 ? -c5 : c5; if (v5 > peakArr[5]) peakArr[5] = v5; sqArr[5] += c5 * c5;
      const v6 = c6 < 0 ? -c6 : c6; if (v6 > peakArr[6]) peakArr[6] = v6; sqArr[6] += c6 * c6;
      const v7 = c7 < 0 ? -c7 : c7; if (v7 > peakArr[7]) peakArr[7] = v7; sqArr[7] += c7 * c7;
      const v8 = c8 < 0 ? -c8 : c8; if (v8 > peakArr[8]) peakArr[8] = v8; sqArr[8] += c8 * c8;
      const v9 = sSpacePeak < 0 ? -sSpacePeak : sSpacePeak; if (v9 > peakArr[9]) peakArr[9] = v9; sqArr[9] += sSpacePeak * sSpacePeak;
      const al = l < 0 ? -l : l, ar = r < 0 ? -r : r;
      const vm = al > ar ? al : ar;
      if (vm > peakArr[10]) peakArr[10] = vm;
      sqArr[10] += 0.5 * (l * l + r * r);
    }
    this.meterSamples += numSamples;
  }
}

export { ENGINE_PROFILES };
