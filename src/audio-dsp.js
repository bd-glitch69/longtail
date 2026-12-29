// LONG/TAIL causal-acoustic DSP engine.
// Pure JS, zero DOM/WebAudio imports, zero per-sample allocations.
// Shared identically between AudioWorklet (src/audio-worklet.js), ScriptProcessor fallback (src/audio.js),
// and headless Node acoustic verification (tools/audiotest.mjs).

import { mend, sick } from './mend.js';
import { frailty } from './misfire.js';
import { LAYER_IDS, ENGINE_PROFILES, insidesOf, resolveAcousticConfig } from './audio-profiles.js';
import { GasVoice } from './gasvoice.js';
import { ear, landings } from './metal.js';
import { PropLoad } from './propload.js';
import { Blower } from './blower.js';
import { Turbo } from './turbo.js';

const TWO_PI = Math.PI * 2;
const SIN_SIZE = 1024;
const SIN_MASK = SIN_SIZE - 1;
const RAD_TO_SIN = SIN_SIZE / TWO_PI;
const SIN_LUT = new Float32Array(SIN_SIZE + 1); // the first again at the end, so there is always a next one
for (let i = 0; i <= SIN_SIZE; i++) SIN_LUT[i] = Math.sin((i / SIN_SIZE) * TWO_PI);
function fastSin(rad) { const x = rad * RAD_TO_SIN, i = x | 0, j = i & SIN_MASK, a = SIN_LUT[j]; return a + (SIN_LUT[j + 1] - a) * (x - i); } // between two entries, so a clean whistle has no grit of its own. For angles from 0 up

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
  }
  reset() { this.ic1eq = 0; this.ic2eq = 0; this.lastFc = -1; } // and tuned afresh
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
  like(o) { this.lastFc = o.lastFc; this.lastQ = o.lastQ; this.g = o.g; this.k = o.k; this.a1 = o.a1; this.a2 = o.a2; this.a3 = o.a3; }
  /** The same filter, asked for what is around its note, what is under it, or what is over it. */
  step(v0) {
    const e1 = this.ic1eq, e2 = this.ic2eq, v3 = v0 - e2, v1 = this.a1 * e1 + this.a2 * v3, v2 = e2 + this.a2 * e1 + this.a3 * v3;
    this.ic1eq = 2.0 * v1 - e1; this.ic2eq = 2.0 * v2 - e2;
    return v1;
  }
  low(v0) {
    const e1 = this.ic1eq, e2 = this.ic2eq, v3 = v0 - e2, v1 = this.a1 * e1 + this.a2 * v3, v2 = e2 + this.a2 * e1 + this.a3 * v3;
    this.ic1eq = 2.0 * v1 - e1; this.ic2eq = 2.0 * v2 - e2;
    return v2;
  }
  high(v0) {
    const e1 = this.ic1eq, e2 = this.ic2eq, v3 = v0 - e2, v1 = this.a1 * e1 + this.a2 * v3, v2 = e2 + this.a2 * e1 + this.a3 * v3;
    this.ic1eq = 2.0 * v1 - e1; this.ic2eq = 2.0 * v2 - e2;
    return v0 - this.k * v1 - v2;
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
const VALVE_HIT = 0.22; // the valve gear: how loud the landings are. Set by ear and against audio-reference/, not measured. What runs underneath is in Insides
const TAP = 0.5, TICKS = 2; // the simulated engine only. Before a valve opens the slack in its gear is taken up, with a tap: how hard against its landing. And how much louder its valve gear is at idle (no more than before by six tenths of the redline), for its exhaust has the weight of real gas behind it. Chosen by ear, not measured. A diesel already has all the clatter of a real one
const HEADG = [0.9, 1, 0.85, 0.8], HEADT = [0.0034, 0.0028, 0.0021, 0.0014], HEADHZ = [1, 1.63, 2.45, 3.7], LID = 0.6; // the head's four notes, how strong, how long (s) and how high they are when drawn; and how much of a landing the lid over the valves gets, chosen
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
  /** The same for a bank of four that never falls silent: written out, because it is done for every sample. */
  four(drive, hit) {
    const m = this.m, a1 = m[0], b1 = m[6], c1 = m[12], d1 = m[18], a = drive * m[4] + hit * m[5] + m[2] * a1 + m[3] * m[1], b = drive * m[10] + hit * m[11] + m[8] * b1 + m[9] * m[7], c = drive * m[16] + hit * m[17] + m[14] * c1 + m[15] * m[13], d = drive * m[22] + hit * m[23] + m[20] * d1 + m[21] * m[19];
    m[1] = a1; m[0] = a; m[7] = b1; m[6] = b; m[13] = c1; m[12] = c; m[19] = d1; m[18] = d; return a + b + c + d;
  }
  /** Left to ring by itself. */
  fade() { const m = this.m; let s = 0; for (let o = 0; o < m.length; o += 6) { const y1 = m[o], y = m[o + 2] * y1 + m[o + 3] * m[o + 1]; m[o + 1] = y1; m[o] = y; s += y; } return s; }
  /** Once a block: whether it has died away, so a silent part costs nothing. */
  settle() { const m = this.m; let q = true; for (let o = 0; o < m.length; o += 6) { if (Math.abs(m[o]) + Math.abs(m[o + 1]) < 1e-7) m[o] = m[o + 1] = 0; else q = false; } this.quiet = q; }
}

// ---------------------------------------------------------------- Everything inside an engine that is not the bang
// Between one bang and the next a real engine is full of noise, and none of it comes from the exhaust: pistons crossing their bores, fuel being pumped and let go, gears and chains, fans and belts, air
// squeezing past the throttle. Each of them is here by itself, with its own moment or its own speed, and only in an engine that has it (insidesOf in src/audio-profiles.js).
// The engine's angles are when each exhaust valve opens, because that is the bang you hear. The burn itself was at the top of the stroke, this many degrees earlier, with the valves shut: that is when the block knocks.
const OPENS = { 4: 130, 2: 95 }, GEARN = 6;
// How loud each part is. All of these are estimates, set so that the whole layer stays about as loud as it was; none of them is a measurement
const IN_KNOCK = 0.28, IN_TICK = 0.10, IN_PUMP = 0.28, IN_SLAP = 0.062, IN_LASH = 0.42, IN_TURN = 0.23, IN_FAN = 0.045, IN_HISS = 0.09;
// The lowest notes of the sump and the block can be told apart, so they are here one by one: how high against the block's own, how long (s), how strongly the running noise finds them. Above that a block has hundreds, all different and
// all oily, and what a hundred notes make together is not a note: it is a rush that dies away. So the rest is two of those, a middle one and a high one. (With single notes all the way up it was a xylophone.)
const BLOCK = [0.46, 0.71, 1, 1.57], BLOCK_TAU = [0.016, 0.012, 0.008, 0.005], BLOCK_SHAKE = [0.5, 0.6, 0.6, 0.6], WASH_TAU = [0.013, 0.0065];
// How much of each of the four notes and the two rushes every part finds. A piston slaps the wall low down and dull; the pump and the gears hang on the front, thin and bright
const FIND = { knock: [0.6, 0.65, 0.6, 0.35, 1.9, 1.0], slap: [0.9, 0.8, 0.45, 0.15, 0.9, 0.12], pump: [0.05, 0.1, 0.2, 0.3, 0.8, 1.7], lash: [0.08, 0.16, 0.25, 0.35, 1.2, 1.3] };
const round = (p) => (p > TWO_PI ? p % TWO_PI : p);
const KNOCK = 0, SLAP = 1, PUMP = 2, TICK = 3;
class Insides { // it works eight samples at a time: the noise of the last eight goes in, the sound of the next eight comes out
  constructor() { this.chill = 0; /* how much harder a stone-cold diesel knocks, for its next burn */
    this.bank = new ModeBank(4); this.mid = new CytomicSVF(); this.top = new CytomicSVF(); this.deg = new Float64Array(MAX_CYL * 5); this.gulps = 0; this.kind = new Uint8Array(MAX_CYL * 5); this.cyl = new Uint8Array(MAX_CYL * 5); this.amt = new Float64Array(MAX_CYL * 5); this.n = 0; this.at = 0; this.next = 1e9;
    this.shape = new Float64Array(MAX_CYL * GEARN); this.gulp = new Float64Array(MAX_CYL); this.pink = new Float64Array(8); this.white = new Float64Array(8); this.out = new Float64Array(8); this.air = new Float64Array(8); this.was = 0; this.k = insidesOf(null); this.per = 720; this.lobes = 4; this.reset();
  }
  reset() {
    this.pink.fill(0); this.white.fill(0); this.out.fill(0); this.air.fill(0); this.was = 0; this.bank.reset(); this.mid.reset(); this.top.reset(); this.quiet = true; this.low = this.envM = this.envT = this.shake = this.headHit = 0; this.gx = this.gv = this.mesh = this.hunt = this.fan = this.gen = 0; this.a1 = this.a2 = this.airNow = this.h1 = this.h2 = 0;
    this.knockK = this.tickK = this.pumpK = this.slapK = this.lashK = this.turnK = this.fanK = this.genK = this.hissK = 0; this.dt8 = this.deg8 = this.throwK = this.dragK = this.pushK = this.springK = this.meshD = 0; this.burnt = 1; this.spread = 1; this.air1 = this.air2 = 0.1; this.hi1 = this.hi2 = 0.1; this.suck = 0; this.odd = false; this.sang = this.busy = this.breathes = false; this.decM = this.decT = 0.99; this.block4 = 0;
  }
  /** Which parts there are, and when in the cycle each has its moment. */
  fit(c, crankDeg) {
    const k = this.k = c.pistonSlap === undefined ? insidesOf(ENGINE_PROFILES[c.engineId] || c, c.engineId) : c, cy = this.per = c.cycleDeg || 720, n = Math.min(MAX_CYL, c.cyl || 0), E = [], two = c.strokes === 2, top = c.rotary ? 0 : OPENS[two ? 2 : 4]; this.lobes = n || 1;
    let h = (((c.unit >>> 0) || 1) ^ 0x2f6b9c31) >>> 0 || 1; const r = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h & 0xffffff) / 0x1000000 * 2 - 1; };
    for (let i = 0; i < n; i++) {
      const t = c.angles[i] - top, put = (deg, kind, amt) => E.push([((t + deg) % cy + cy) % cy, kind, i, amt]);
      if ((c.ironKnock || 0) > 0.02 || k.finRing > 0) put(3 + 1.5 * r(), KNOCK, 1 + 0.15 * r());
      if (k.injPump > 0) { put(-7 + 1.5 * r(), PUMP, 1 + 0.25 * r()); put(9 + 1.5 * r(), TICK, 1 + 0.3 * r()); } // the pump lets go of the pressure, and the needle drops back on its seat
      if (!c.rotary) { put(15 + 3 * r(), SLAP, 1 + 0.35 * r()); put((two ? 193 : 372) + 4 * r(), SLAP, (two ? 0.5 : 0.45) * (1 + 0.4 * r())); } // over to the other wall: hard just after the burn, and again, softer, with nothing pushing but its own weight
      else { put(70 + 4 * r(), SLAP, 0.5 + 0.2 * r()); put(205 + 4 * r(), SLAP, 0.3 + 0.1 * r()); } // a rotor has no piston: its seals trip over the plug holes and the port
      this.gulp[i] = ((t + (two ? -70 : c.rotary ? 180 : 380)) % cy + cy) % cy; // when it starts to breathe in
      const p = (i * 0.618034) % 1; for (let g = 0; g < GEARN; g++) this.shape[i * GEARN + g] = 0.38 + 0.80 * Math.cos(Math.PI * (g + 1) * p) + 0.10 * r(); // each cylinder stands somewhere else along the block, so each finds its notes differently
    }
    E.sort((a, b) => a[0] - b[0]); this.n = E.length; this.gulps = n; E.forEach((e, i) => { this.deg[i] = e[0]; this.kind[i] = e[1]; this.cyl[i] = e[2]; this.amt[i] = e[3]; });
    this.at = 0; while (this.at < this.n && this.deg[this.at] <= crankDeg) this.at++; this.next = this.at < this.n ? this.deg[this.at] : 1e9; this.was = crankDeg;
  }
  tune(c, k, sr) {
    const hz = (c.blockHz || 850) * k, own = c.gas ? c.gas.metal.low : null; /* the simulated engine's own block (src/metalplan.js) */ let h = ((c.unit >>> 0) || 7) >>> 0;
    for (let i = 0; i < 4; i++) { h = (Math.imul(h, 0x9e3779b1) ^ (h >>> 13)) >>> 0; if (own) this.bank.set(i, own[i][0] * k, own[i][1], Math.sqrt(BLOCK_TAU[i] / own[i][1] * Math.min(1, ear(hz / k * BLOCK[i]) / ear(own[i][0]))), sr); /* a blow as loud to the ear as it was; but a lower note is not turned up to make it so */ else this.bank.set(i, hz * BLOCK[i] * (0.96 + 0.08 * (h & 255) / 255), BLOCK_TAU[i], 1, sr); const o = i * 6; this.bank.m[o + 4] *= BLOCK_SHAKE[i]; } // no two blocks are cast quite alike
    this.mid.set(hz * 1.2, 0.75, sr); this.top.set((c.clatterFreq || 2050) * 1.1 * k, 1.0, sr); this.decM = Math.exp(-1 / (WASH_TAU[0] * sr)); this.decT = Math.exp(-1 / (WASH_TAU[1] * sr));
    this.air1 = 1 - Math.exp(-TWO_PI * 900 * k / sr); this.air2 = 1 - Math.exp(-TWO_PI * 210 * k / sr); this.hi1 = 1 - Math.exp(-TWO_PI * 2400 * k / sr); this.hi2 = 1 - Math.exp(-TWO_PI * 1100 * k / sr);
  }
  /** Once a block: how hard each part is working. */
  block(D, rn, rpm, eff, run) {
    if (!run) this.was = D.crankDeg;
    const c = D.cfg, k = this.k, idle = clamp(1 - (rn - 0.12) / 0.45, 0, 1), e1 = Math.min(1, eff), on = rpm > 40 ? 1 : 0, few = Math.min(1.1, 2 / Math.sqrt(this.lobes));
    // With the engine pulling hard the exhaust is thirty decibels over the small things. Nobody could hear them, so they fade out and are not worked out at all, unless the block is knocking anyway
    const heard = on * clamp(1.6 - 1.7 * eff, 0, 1), sm = (c.ironKnock || 0) > 0.02 ? 1 : heard; this.block4 = sm;
    this.spread = D.calm ? 0.35 : 1; const soft = D.calm ? 0.6 : 1; /* a tape to sleep to: the same engine, better run in */ this.deg8 = rpm * 6 * 8 / D.sr * D.sSlow; this.dt8 = 8 / D.sr * D.sSlow;
    this.knockK = D.gas ? 0 : IN_KNOCK * (c.ironKnock || 0) * Math.pow(clamp(this.lobes, 2.5, 10) / 4, 0.8 - 0.4 * idle) * (0.95 - 0.30 * e1) * (1 - 0.15 * clamp((rn - 0.25) / 0.75, 0, 1)) * (1 + 0.4 * idle); // more bangs overlap at speed, and between them they have to keep up with the exhaust
    this.tickK = soft * IN_TICK * (D.gas ? 1 - D.gas.e.trail : 1) /* no squirt, no tick */ * (c.dieselClatter || 0) * (1 + 0.4 * idle) * (0.80 - 0.32 * e1 + 0.20 * rn); this.pumpK = soft * IN_PUMP * k.injPump * few * (0.9 + 0.2 * e1) * (0.6 + 0.4 * idle);
    this.slapK = D.gas && !(D.key.held && D.key.state === DOWN) ? 0 : IN_SLAP * (k.pistonSlap + 1.2 * (c.forgedSlap || 0)) * few * sm * (1 - 0.5 * e1) * (1.15 - 0.35 * D.heat) * (1 + 0.9 * (D.calm ? 0 : D.sDmg)) * (0.6 + 0.6 * Math.min(1, rn * 1.5)); // pressed hard against one wall by a full load it knocks less; cold, forged or worn it has further to go
    this.turnK = on * IN_TURN * (0.7 * k.timeNoise + (c.strokes === 2 || c.rotary ? 0 : c.valvetrainGain || 0)) * (0.55 + 0.75 * rn); this.meshD = 0.5 * clamp(1.6 - rpm / 60 * k.timeOrder / 800, 0, 1);
    this.fanK = heard * IN_FAN * k.fanGain * Math.min(0.85, rpm / 1500); this.genK = heard * IN_FAN * k.genGain * Math.min(1, rpm / 1800); // the fan's hub slips, so it gains nothing from high revs
    const shut = clamp(1 - D.sThr / 0.45, 0, 1); this.hissK = on * IN_HISS * k.airHiss * shut * shut * Math.min(1.3, 0.4 + rpm / 1500);
    // The timing gears. Each is a little loose between the teeth of the next, about a tenth of a millimetre (here: 1). Every burn hurries the crank and every squeeze slows it, the pump shoves and lets go, and the
    // valve springs do the same: whenever that beats the drag of the bearings the gear is thrown across the gap and hits the other side, and bounces
    const w = rpm / 734; this.lashK = idle * k.timeLash > 0.02 ? soft * on * IN_LASH * k.timeLash * few * Math.min(1, idle * 1.15) : 0; this.throwK = 5.9e6 * (c.crankRipple || 0) * 0.46 * idle * w * w * this.lobes * 180 / this.per; this.dragK = 1.1e5 + 0.9e5 * w * w; this.pushK = 5.5e5 * k.injPump * (1 + e1); this.springK = 1.6e5 * (c.valvetrainGain > 0.1 && !c.rotary ? 1 : 0);
    if (!(c.valvetrainGain > 0.01)) this.headHit = 0; // no head to ring
    this.bank.settle(); if (this.envM + this.envT < 1e-6) this.envM = this.envT = 0; this.quiet = this.bank.quiet && this.shake * sm + this.fanK + this.genK === 0 && this.envM === 0 && this.envT === 0; this.busy = run && !(this.quiet && this.knockK + this.slapK + this.pumpK + this.lashK === 0); this.breathes = this.hissK > 0;
  }
  strike(find, h, cyl, tilt) {
    if (!(h > 0)) return;
    const m = this.bank.m, s = cyl * GEARN;
    for (let g = 0; g < GEARN; g++) {
      const v = h * find[g] * (cyl < 0 ? 1 : this.shape[s + g]) * (1 + tilt * (g - 2)), up = v < 0 ? -v : v;
      if (g < 4) m[g * 6] += v * m[g * 6 + 5]; else if (g === 4) this.envM = Math.min(1.1, this.envM + up); else this.envT = Math.min(1.1, this.envT + up);
    }
    this.quiet = false;
  }
  /** The crank has reached the next of its moments, or gone round. One that passed while nobody was listening does not come late. */
  pass(D, prev, now) {
    if (now < prev) { for (; this.at < this.n; this.at++) if (this.deg[this.at] >= prev) this.one(D, this.at); this.at = 0; }
    for (; this.at < this.n && this.deg[this.at] < now; this.at++) if (now < prev || this.deg[this.at] >= prev) this.one(D, this.at);
    this.next = this.at < this.n ? this.deg[this.at] : 1e9;
  }
  one(D, i) {
    const kind = this.kind[i], cyl = this.cyl[i], a = this.amt[i], sp = this.spread, v = 1 + 0.5 * sp * D._signedRand(), tilt = 0.14 * sp * D._signedRand();
    const alight = !D.cylMisfire[cyl] && D.cycleCount * this.per + D.crankDeg - D.lastFire[cyl] < this.per * 1.6; // no burn, no knock
    if (kind === KNOCK) {
      if (!alight) return; const b = this.burnt = clamp(D.cylAmp[cyl] / (0.38 + 0.82 * Math.min(1.3, D.sThr * 0.64 + D.sLoad * 0.36)), 0.3, 1.7); // a strong burn knocks harder, and finds more of the high notes
      const h = this.knockK * a * v * b * D.breath.knock * (1 + 1.6 * this.chill); this.chill = 0; if (h > 0) { this.strike(FIND.knock, h, cyl, tilt + 0.12 * (b - 1)); } this.headHit += 0.028 * this.k.finRing * a * b * (0.4 + 0.6 * D.sThr); // thin fins ring with the burn
    } else if (kind === SLAP) this.strike(FIND.slap, this.slapK * a * v, cyl, tilt);
    else if (kind === PUMP) this.strike(FIND.pump, this.pumpK * a * v, cyl, tilt);
    else if (alight) { this.headHit += this.tickK * a * v; this.strike(FIND.pump, this.tickK * 0.4 * a * v, cyl, tilt); }
  }
  /** Every eighth sample: what has come due, what turns, the loose gears, and then the next eight samples of all of it. */
  turn(D) {
    const now = D.crankDeg, prev = this.was; this.was = now; if (now >= this.next || now < prev) this.pass(D, prev, now);
    const k = this.k, d = this.deg8 * 0.0174533;
    this.hunt = round(this.hunt + d * 0.6222); if (this.meshD > 0) this.mesh = round(this.mesh + d * k.timeOrder);
    this.shake = this.turnK * (1 + 0.12 * fastSin(this.hunt)) * (this.meshD > 0 ? 1 + this.meshD * fastSin(this.mesh) : 1);
    // Blades beat the air as they pass, one of them more than the rest; the generator has its own small fan. Both hang on a belt that slips, so neither ever keeps step with the firing
    if (this.odd = !this.odd) { // slow things, every other time
      this.fan = round(this.fan + 2 * d * k.fanRatio); this.gen = round(this.gen + 2 * d * k.genRatio);
      this.airNow = this.fanK * (1 + 0.30 * fastSin(this.fan * k.fanBlades % TWO_PI) + 0.14 * fastSin(this.fan)) + this.genK * (1 + 0.22 * fastSin(this.gen) + 0.12 * fastSin(this.gen * 5 % TWO_PI));
    } else if (this.hissK > 0) { let q = 0; for (let i = 0; i < this.gulps; i++) { let u = D.crankDeg - this.gulp[i]; if (u < 0) u += this.per; if (u < 170) q += fastSin(u * 0.018480); } this.suck = q / Math.sqrt(Math.max(1, this.gulps)); } // the piston going down, slow at each end and quick between
    if (this.lashK > 0) {
      const f = D.crankDeg * this.lobes / this.per * TWO_PI, p = fastSin(f + 2.2), s = fastSin(f * 2 % TWO_PI + 0.7), gap = 1 + 0.35 * fastSin(this.hunt);
      const acc = this.throwK * this.burnt * fastSin(f + 1.5708) - this.dragK - this.pushK * p * p * p + this.springK * s; const least = 260 + 1.6 * Math.abs(acc) * this.dt8; /* less than this is one side resting on the other */ let v = this.gv + acc * this.dt8, x = this.gx + clamp(v * this.dt8, -0.9, 0.9), hit = 0;
      if (x <= 0) { x = 0; if (v < 0) { hit = -v; v = hit > least ? hit * 0.42 : 0; } } else if (x >= gap) { x = gap; if (v > 0) { hit = v; v = hit > least ? -hit * 0.42 : 0; } }
      this.gv = v; this.gx = x; if (hit > least) this.strike(FIND.lash, this.lashK * Math.min(1.2, hit / 1200) * (x > 0 ? 0.8 : 1), -1, 0.1 * this.spread * fastSin(this.hunt * 3 % TWO_PI));
    }
    const out = this.out, pink = this.pink, bank = this.bank, mid = this.mid, top = this.top, run = this.shake * this.block4, wind = this.airNow;
    if (this.quiet) { if (this.sang) { out.fill(0); this.sang = false; } } else {
      let low = this.low, em = this.envM, et = this.envT, a1 = this.a1, a2 = this.a2; this.sang = true;
      for (let i = 0; i < 8; i++) {
        const p = pink[i], n = p - low; low += n * 0.09; em *= this.decM; et *= this.decT;
        let v = bank.four(n * run, 0) + mid.step(p * (em + run * 0.13)) + top.step(p * (et + run * 0.10));
        if (wind > 0) { a1 += (p - a1) * this.air1; a2 += (a1 - a2) * this.air2; v += (a1 - a2) * wind; }
        out[i] = v;
      }
      this.low = low; this.envM = em; this.envT = et; this.a1 = a1; this.a2 = a2;
    }
    if (this.hissK > 0) { // air going past a throttle that is nearly shut goes as fast as air can, so it hisses, all the time, and more with each gulp
      const white = this.white, air = this.air, g = this.hissK * (0.75 + 0.9 * Math.min(1.2, this.suck)); let h1 = this.h1, h2 = this.h2;
      for (let i = 0; i < 8; i++) { h1 += (white[i] - h1) * this.hi1; h2 += (h1 - h2) * this.hi2; air[i] = (h1 - h2) * g; } this.h1 = h1; this.h2 = h2;
    }
  }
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

// ---------------------------------------------------------------- One exhaust: the headers that run into it, the pipe, and its open end.
// An engine with a pipe on each side has two of these, and each is only blown through by its own cylinders.
class Exhaust {
  constructor() {
    this.header = new Header(RUNNER_LEN); this.pipe = new DelayLine(PIPE_LEN); this.expTap = new DelayLine(PIPE_LEN);
    this.pipeLP = 0; this.back = 0; this.radLP = 0; this.env = 0; this.popEnv = 0; this.out = 0;
    this.dc = new DCBlocker(0.9985); this.formant = new CytomicSVF(); this.bodyLP = new CytomicSVF(); this.warmLP = new CytomicSVF(); this.radHP = new CytomicSVF(); this.turbLP = new CytomicSVF();
  }
  reset() {
    this.header.reset(); this.pipe.reset(); this.expTap.reset(); this.dc.reset(); this.pipeLP = this.back = this.radLP = this.env = this.popEnv = this.out = 0;
    this.formant.reset(); this.bodyLP.reset(); this.warmLP.reset(); this.radHP.reset(); this.turbLP.reset();
  }
  /** Whether everything in it has died away: the pipe of an engine that has stopped costs nothing. */
  still() { return this.popEnv <= 0.002 && Math.abs(this.back) + Math.abs(this.pipeLP) + Math.abs(this.out) + Math.abs(this.radLP) < 1e-6; }
  /** k: what is the same for every sample of this block (BoatAudioDSP.ek). noise: for the pops. Leaves the note in this.out and gives what the open end radiates. */
  step(k, noise, driveWg) {
    let collector = this.header.next();
    if (this.popEnv > 0.002) { this.popEnv *= k.decPop; collector += this.popEnv * (0.75 + 0.55 * noise) * 1.6; }
    // A strong wave travels faster than a weak one, so at full throttle its front has steepened by the end of the pipe. At idle nothing changes.
    const back = this.pipe.read(k.dPipe - k.steepK * this.back);
    this.radLP += (back - this.back - this.radLP) * k.radA; this.back = back; // what leaves the open end is the change in the flow
    // Heavy high-frequency wall damping inside feedback loop prevents PVC/Karplus-Strong slap!
    this.pipeLP += (back - this.pipeLP) * k.loopA;
    const wgIn = collector + k.refl * this.pipeLP + (k.exp > 0 ? this.expTap.read(k.dExp) * k.exp : 0);
    // Warm asymmetric tube/pipe saturation (adds natural 2nd-harmonic chest growl without fizz)
    const shaped = fastTanh((wgIn + 0.18 * wgIn * wgIn) * driveWg);
    this.pipe.write(shaped); if (k.exp > 0) this.expTap.write(wgIn * 0.80);
    let x = this.dc.step(shaped * 0.72 + collector * 0.34);
    if (k.damp > 0) x = this.turbLP.low(x) * k.damp + x * (1.0 - k.damp); // a turbine in the way takes the edge off
    x = this.bodyLP.low(x);
    this.out = x = x * k.gBody + this.formant.step(x) * k.gForm + this.warmLP.low(x) * k.gSub + this.radLP * k.gRad;
    return this.radHP.high(x) * k.gain;
  }
}

// ---------------------------------------------------------------- Breathing: what happens between moving the throttle and hearing it.
// A petrol engine's throttle is a tap on a box of air. Open it and the air rushes in (the gulp), the box fills, each cylinder takes what is there, and it is half a cycle before that is let out of the exhaust valve.
// Shut it with the engine turning fast and the cylinders pump the box nearly empty: too little is left to burn every time, a cylinder is still below the pressure outside when its valve opens, so
// the pipe is sucked back into it, and the fuel that did not burn gathers in the pipe until something lights it. A diesel has no tap: the fuel changes at once, ahead of the warmth and the turbo's air, and with no
// fuel at all it still takes in and lets out full cylinders. Everything here is measured against the same engine held steady, so held steady it does nothing at all: `on` is false and the sound is what it was.
// The sizes are estimates. How long the bangs take to come and go, and how much is left of them on the way down, were checked against two recordings (audio-reference/: a Mini and a Hilux).
const BREATH = 32;
class Breathing {
  constructor() { this.took = new Float32Array(BREATH); this.reset(0); }
  reset(e) { this.took.fill(e); this.n = 0; this.air = this.out = this.slow = this.film = this.wall = e; this.vac = this.coast = this.fall = this.fuel = this.rush = this.lit = 0; this.rpm = -1; this.on = false; this.hard = 0; this.knock = 1; }
  /** Once a block. e: the effort asked for now, as if the engine had always been held there. */
  step(d, c, dt, e, off) {
    const oil = c.combustion === 'diesel', two = c.strokes === 2, slow = Math.max(0.05, d.sSlow), t = dt * slow, rpm = d.sRpm, red = Math.max(1500, c.redline || 6000);
    if (off || d.calm || this.rpm < 0) { this.reset(e); this.rpm = rpm; return; }
    // The box: emptied by the engine's own strokes, filled through the open throttle much faster. box: its size against the engine's
    const box = oil ? 0 : c.manifold === undefined ? 1.2 : c.manifold, drain = Math.max(0.004, box * (two ? 60 : 120) / Math.max(400, rpm)), fill = Math.max(0.004, box * 78 / red), was = this.air;
    this.air += (e - this.air) * Math.min(1, t / (e > this.air ? fill : drain)); this.rush = this.air > was && box > 0 ? Math.min(1, (this.air - was) / t * 0.016) * box : 0;
    const lag = c.turboLag > 0 && c.turbineDamp > 0.02 ? 0.35 + 0.4 * Math.min(2, c.turboLag) : 0.35; // walls, spark timing and the turbo's air: all late
    this.slow += (this.air - this.slow) * Math.min(1, t / lag); this.film += (this.air - this.film) * Math.min(1, t / 0.09); this.wall += (this.air - this.wall) * Math.min(1, t / (this.air > this.wall ? 0.25 : 0.9));
    // Overrun: throttle shut, and the speed falling or only just let go. An engine that holds its speed on a shut throttle is ticking over, not overrunning
    const down = (this.rpm - rpm) / Math.max(1e-4, t) / red; this.rpm = rpm; this.fall += (down - this.fall) * Math.min(1, t / 0.05);
    const shut = clamp((0.24 - d.sThr) / 0.12, 0, 1) * clamp((rpm - 900) / 300, 0, 1); // about 900 is where the slowest of them tick over
    this.coast = Math.max(this.coast * (1 - Math.min(1, t / 2.5)), shut * clamp((this.slow - e - 0.15) * 3, 0, 1)); if (this.coast < 0.002) this.coast = 0;
    const want = shut * Math.max(clamp(this.fall / 0.06 - 0.6, 0, 1), this.coast * clamp((rpm / red - 0.22) / 0.15, 0, 1)); this.vac += (want - this.vac) * Math.min(1, t / (want > this.vac ? drain + 0.02 : 0.03)); if (this.vac < 0.004 && want === 0) this.vac = 0;
    this.fuel *= 1 - Math.min(1, t * 1.2); if (this.fuel < 0.001) this.fuel = 0;
    const off1 = Math.max(Math.abs(e - this.air), Math.abs(e - this.out), Math.abs(e - this.slow) * 0.5); this.on = this.vac > 0 || off1 > (this.on ? 0.003 : 0.012);
    if (!this.on) this.out = e;
  }
  /** A cylinder is let go: what it burnt went in half a cycle ago, a diesel's fuel just now. */
  take(d, c) {
    const n = this.n = (this.n + 1) & (BREATH - 1); this.took[n] = this.air; this.hard = 0; this.knock = 1; if (!this.on) return;
    this.out = c.combustion === 'diesel' ? this.air : this.took[(n - (Math.min(24, c.cyl || 1) >> 1)) & (BREATH - 1)]; this.hard = clamp(this.out - this.slow, 0, 1);
  }
  /** How hard this one goes off, against the same bang from an engine held steady. */
  bang(d, c, i, rn) {
    const oil = c.combustion === 'diesel', two = c.strokes === 2, v = this.vac, h = this.hard;
    if (h > 0) { // more air than the engine is used to: the spark is still set for less, so more of the burn is left to come out of the valve. A diesel's fuel lies unlit for longer in a cool, thin charge, and then all of it goes at once
      d.cylAmp[i] *= 1 + (oil ? 0.2 : 0.55) * h; d.cylSharp[i] = Math.min(0.75, d.cylSharp[i] + 0.25 * h); if (oil) this.knock = 1 + (c.turbineDamp > 0.02 ? 1.1 : 0.3) * h;
      const wet = c.wetFuel === undefined ? 0.2 : c.wetFuel, lean = oil ? 0 : wet * clamp((this.out - this.film - 0.15) * 1.6, 0, 0.8); if (lean > 0 && d._rand() < lean) d.cylAmp[i] *= 0.35 + 0.3 * d._rand(); // a carburettor's fuel wets the walls first: a stumble
    }
    if (v < 0.02) return;
    const gap = Math.max(1e-4, d.gap), pop = oil ? 0 : c.overrunPop || 0;
    // One with next to nothing in it leaves a slower, rounder wave of its own whether it burnt or not: a pull, or from a diesel a push. If it did burn a little the pull is weaker. It turns from one to the other quickly as the box empties
    const w = clamp((v - 0.25) * 2.5, 0, 1), sp = Math.min(1, rn * 2), lit = !oil && d._rand() > (two ? 0.5 : 0.72), pull = oil ? 0.45 + 0.25 * sp : two ? (lit ? 0.42 : 0.22) : -(0.75 + 0.35 * sp) * (lit ? 0.7 : 1);
    d.cylAmp[i] += (pull * d.cylTrim[i] * (0.9 + 0.2 * d._rand()) - d.cylAmp[i]) * w; d.cylSharp[i] += (-0.3 - d.cylSharp[i]) * w; d.cylWidth[i] *= 1 + (oil ? 0.25 : 0.35) * w; this.knock = this.knock * (1 - w) + 0.8 * w;
    if (!lit) this.fuel = Math.min(1.5, this.fuel + pop * (0.25 + 0.9 * this.wall) * gap * 7 * v);
    // What lies in the pipe goes off when a flame reaches it: sooner when there is more of it and the pipe is hot. Then most of it is gone. (gRad: a pipe that already throws out every sharp edge makes as much of a smaller bang)
    const f = this.fuel; if (f > 0.03 && d._rand() < 16 * f * f * (0.45 + 0.55 * d.heat) * gap) { d._queuePop(Math.floor(d.sr * (0.004 + 0.014 * d._rand())), Math.min(0.7, (0.25 + 0.75 * d._rand()) * f * 0.75) / (1 + 0.45 * d.ek.gRad)); this.fuel *= 0.25; this.lit++; }
  }
}

// ---------------------------------------------------------------- The key: an engine being started, and one being shut off
// Everything here follows from one sum: how fast the crank is turning, worked out from what pushes it (a starter, a cord, a handle, a burn) and what holds it back (each piston in turn squeezing its air, and
// friction). A single labours over every compression and falls down the other side; in a V12 there is always one coming down as another goes up. While this has hold of the crank it says how fast the crank turns
// and which cylinders burn; everything that is heard of the engine itself is still made by the rest of this file. With an engine that is simply running it does nothing at all.
// The strengths come from the engine's own numbers. The sizes of the starter, the friction, the mounts and the loudness are estimates.
const RUN = 0, OFF = 1, CRANK = 2, CATCH = 3, SETTLE = 4, DOWN = 5, STILL = 6;
const SPR = 64, squeeze = (r) => { const t = new Float64Array(SPR + 2); let top = 0, area = 0; for (let i = 0; i <= SPR; i++) { const a = Math.PI * i / SPR, k = 1 / (r - 1); t[i] = (Math.pow((k + 1) / (k + (1 - Math.cos(a)) / 2), 1.3) - 0.9) * Math.sin(a); if (t[i] > top) top = t[i]; } for (let i = 0; i <= SPR; i++) { t[i] /= top; area += t[i] * Math.PI / SPR; } return { t, area }; };
const SPRING = { petrol: squeeze(9), diesel: squeeze(17) }; // how hard the squeezed air pushes back on the crank, by how far the piston is from the top
class Key {
  constructor() { this.bell = new ModeBank(4); this.cfg = null; this.who = ''; this.lit = new Uint8Array(MAX_CYL); this.reset(false); }
  /** off: the engine was off, and stays off. */
  reset(off) {
    this.state = off ? OFF : RUN; this.off = !!off; this.fire = 1; /* how strong the last burn was that it let through */ this.on = this.held = this.heard = false; this.bell.reset(); this.lit.fill(0);
    this.w = this.wm = this.ang = this.t = this.ts = this.push = this.motor = this.hit = this.level = this.mesh = this.click = this.my = this.mv = this.mShake = this.cold = this.left = this.n = this.stopT = 0;
    this.gas = 0; this.trap = 1; this.dec = 1; this.move = 1; this.full = 55; this.blend = 1; this.rpm = 0; this.warm = 0; this.pulls = 0; this.pullNow = 0; this.crankT = 0; this.cough = false; this.drag = 1; this.quick = false; this.rocked = false; this.flare = 1; this.gone = true; this.said = false; this.clacked = true;
  }
  /** What this engine is to turn over. Speeds are in radians a second, and everything that pushes is given as what it does to that speed. */
  fit(d) {
    const c = d.cfg; this.cfg = c; const oil = c.combustion === 'diesel', two = c.strokes === 2, cyl = Math.min(MAX_CYL, c.cyl || 4), I = Math.max(0.02, c.inertia || 0.2);
    const kw = 110 * Math.pow(c.kwScale || 1, 6.25), each = c.sweptEach > 0 ? c.sweptEach : clamp(kw / (oil ? 30 : 60) / cyl, 0.08, 2.5); // litres in one cylinder; an older config does not say, so guess from the power
    let h = ((c.unit >>> 0) || 0x9e3779b9) ^ 0x2545f491; const own = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h & 0xffffff) / 0x1000000; };
    this.who = [c.unit, cyl, each.toFixed(3), I].join(); this.cyl = cyl; this.cyc = c.cycleDeg || 720; this.oil = oil; this.each = each; const S = oil ? SPRING.diesel : SPRING.petrol; this.table = S.t;
    // The work of one compression. In an engine with too little flywheel for its size it would stop the crank dead at any speed a starter can manage; those have more flywheel than the race needs to know about, so it is held to what can be got over
    const cap = 0.5 * (oil ? 25 * 25 : 22 * 22), real = each * (oil ? 430 : c.rotary ? 110 : two ? 150 : 250) / I; this.peak = 1.35 * cap * real / (real + 0.35 * cap) / S.area;
    const tau = clamp((c.idleTau || 0.8) * 0.36 + 0.64, 0.8, 1.8); this.fric = 89 / tau;
    // Who turns it: a single has a cord to pull, or a handle if it is a diesel. The rest have an electric motor, slower for a big engine
    this.kind = c.starter || (cyl > 1 ? 'motor' : oil ? 'handle' : 'cord');
    let net = 0, sum = 0; for (let k = 0; k < 180; k++) { const g = -this.spring(k * this.cyc / 180, 1, 0.8); if (g > net) net = g; sum += Math.max(0, g); } const mean = this.fric * 0.6 + sum / 180 * 0.4;
    const turn = this.kind === 'motor' ? clamp(285 - (oil ? 55 : 0) - 7 * each * cyl, 155, 285) * (0.95 + 0.1 * own()) : this.kind === 'cord' ? 520 + 110 * own() : 205;
    this.stall = this.kind === 'motor' ? 1.22 * net + this.fric + 70 : 1.5 * net + this.fric + 260; this.free = turn / 9.5493 * this.stall / Math.max(this.stall * 0.45, this.stall - mean);
    this.loud = KEY_LOUD * (this.kind === 'motor' ? clamp(Math.pow(each * cyl * (oil ? 2.6 : 1) / 2, 0.36), 0.8, 2.1) : 1);                                            // more engine to turn, a bigger starter
    this.burnA = clamp(each * (oil ? 900 : 800) / I, 650, 2600) / (0.8 + cyl / 7) / 0.9;
    this.ease = 0.12 + (oil ? 0.30 : 0) + 0.32 * (c.camLope || 0) + 0.18 * (c.portOverlap || 0) + (two && !oil ? 0.16 : 0) + 0.34 * own(); // some are easier to start than others: a mild cam and petrol, or a high compression and a big cam
    this.teeth = Math.round((oil ? 126 : 112) + 26 * own()); this.mountW = TWO_PI * clamp(10.5 / (c.massScale || 1), 7, 14) * (0.93 + 0.14 * own());
    const k = Math.pow(c.massScale || 1, -0.5) * (0.92 + 0.16 * own()), b = this.bell, sr = d.sr; b.set(0, 720 * k, 0.0030, 0.8, sr); b.set(1, 1290 * k, 0.0032, 1.0, sr); b.set(2, 2240 * k, 0.0024, 0.6, sr); b.set(3, 3900 * k, 0.0016, 0.35, sr); // the housing it is bolted in
  }
  /** What all the squeezed air together does to the crank at this angle. A piston on its way up holds it back; one that has gone over the top gives most of it back. */
  spring(ang, up, down) {
    const a = this.cfg.angles, half = this.cyc / 2, t = this.table; let s = 0;
    for (let i = 0; i < this.cyl; i++) { let x = ang - a[i]; while (x > half) x -= this.cyc; while (x <= -half) x += this.cyc; const m = x < 0 ? -x : x; if (m >= 180) continue; const p = m * SPR / 180, j = p | 0, f = t[j] + (t[j + 1] - t[j]) * (p - j); s += x < 0 ? -f * up : f * down; }
    return s * this.peak;
  }
  /** Listens to what the page says about the key. run missing: the engine is running, as it always was. */
  tell(d, tel) {
    const said = tel.run !== undefined && tel.run !== null, quick = !!tel.quick, go = (!said || !!tel.run) && !d.stalled; this.said = said;
    if (d.blown || d.crashed) { if (this.on || this.state !== RUN || said) this._end(d, said); return; }
    if (go) {
      if (this.state === OFF || this.state === STILL || this.state === DOWN) { if (said) this._start(d, quick); else if (this.state === DOWN && this.w > 8) { this.state = SETTLE; this.ts = 0; this.push = 0; } else { this._end(d, false); d.wake = 0; } }
    } else {
      if (!this.heard && this.state === RUN) { if (said) this._end(d, true); }                       // never was running
      else if (said && !tel.run && quick) this._end(d, true);
      else if (said && tel.run && this.state >= CRANK && this.state <= SETTLE) { /* it is being started: it cannot have stalled yet */ }
      else if (this.state !== OFF && this.state !== DOWN && this.state !== STILL) this._shut(d);
      if (said && !tel.run) d.tThr = d.tLoad = d.tBoost = d.tTorque = 0;
    }
  }
  _end(d, off) { const warm = this.warm, heard = this.heard; this.reset(off); this.warm = warm; this.heard = heard && !off; if (off) d.cylPhase.fill(-1); }
  _start(d, quick) {
    const was = this.state, w = was === DOWN ? this.w : 0; const who = this.who; if (this.cfg !== d.cfg) this.fit(d); if (this.who !== who) this.warm = 0; const r = () => d._rand(), hard = this.ease * (0.8 + 0.4 * r()) * (quick ? 0.3 : this.warm ? 0.5 : 1);
    this.on = this.held = true; this.off = false; this.quick = quick; this.w = Math.max(0, w); this.t = this.ts = this.push = this.n = this.stopT = this.pullNow = 0; this.trap = 1; this.dec = 1; this.drag = 1; this.rocked = false; this.gone = false; this.blend = 0; this.full = 55; this.lit.fill(0); this.cold = 0;
    if (was !== DOWN) { this.ang = d.crankDeg; this.my = this.mv = this.gas = 0; } this.flare = 1.18 + 0.3 * r() - (this.oil ? 0.08 : 0);
    if (this.w > 35 && !quick) { this.state = CATCH; this.n = 3; this.gone = true; this.clacked = true; return; }  // still turning fast enough to pick up by itself
    this.state = CRANK; this.clacked = false; this.wm = this.w; this.cough = !quick && !this.warm && hard > 0.42;
    if (this.kind === 'cord') { this.pulls = quick || hard < 0.30 ? 1 : hard < 0.74 ? 2 : 3; this.crankT = (this.pulls - 1) * 0.60 + 0.12; }
    else if (this.kind === 'handle') { this.dec = 0.05; this.crankT = quick ? 0.25 : 0.50 + 0.25 * hard; }
    else this.crankT = quick ? 0.16 : clamp(0.30 + 0.80 * hard, 0.30, 1.15);
    this.hit += this.kind === 'motor' ? 0.35 : 0.15;                                                       // the solenoid, or a hand taking hold
  }
  /** Ignition off, or fuel off. A stalled engine has been dragged to a stop by its propeller, which goes on dragging. */
  _shut(d) {
    if (this.cfg !== d.cfg) this.fit(d); const running = this.state === RUN; if (running) { this.w = d.sRpm * (1 + d.devS) / 9.5493; this.ang = d.crankDeg; this.my = this.mv = this.gas = this.push = 0; this.wm = 0; this.motor = 0; }
    this.state = DOWN; this.on = this.held = true; this.gone = true; this.clacked = true; this.t = this.stopT = 0; this.trap = this.dec = 1; this.rocked = false; this.warm = 1; this.cold = 0; if (running) this.blend = 1;
    this.fire = 1; /* one already lit as the key turns burns as it would have */ this.full = clamp(this.w, 25, 80); this.left = d.stalled ? 0 : this.oil ? 1 + (d._rand() < 0.5 ? 1 : 0) : d._rand() < 0.35 ? 1 : 0; this.drag = d.stalled ? 2.1 : 1;
  }
  /** Once a block. Gives whether the crank is still ours. */
  block(d, dt) {
    this.bell.settle(); if (this.cfg !== d.cfg) { this.fit(d); if (this.state === SETTLE) this.blend = 1; }
    if (this.held) {
      if (this.state === DOWN || this.state === STILL) d.heat = 0;                                          // an engine that has been shut off does not tick as it cools
      if (this.state === SETTLE && this.ts > 0.16) {                                                       // near enough to the speed it is told to hold: from here it holds it by itself (_idle)
        const told = Math.max(1, d.sRpm), r = this.w * 9.5493 / told - 1; d._idle(0, clamp(this.w * 9.5493 / Math.max(1500, d.cfg.redline || 6000), 0, 1.35), false); const h = d.huntOn;
        if (Math.abs(r) < (h > 0.3 ? 0.10 * h : 0.006) || this.ts > 1.1) { d.air = d.corr = d.linkage = 0; d.dev = h > 0.3 ? clamp(r / h, -0.16, 0.12) : 0; d.devS = d.huntNow = r; this.held = false; this.state = RUN; this.warm = 1; this.move = 1; }
      }
      if (this.state === STILL && this.t > 0.30) { this._end(d, this.said); return false; }
    }
    if (!this.held && this.motor > 0) { this.motor *= Math.exp(-9 * dt); this.wm *= Math.exp(-6 * dt); this.level = this.motor * this.loud; this.meshD = this.wm * this.teeth / d.sr; } // the engine has gone off by itself, and the starter goes on dying down (step does it until then)
    if (!this.held && this.motor <= 0.004 && this.bell.quiet && this.hit === 0) { this.on = false; this.motor = 0; }
    this.rpm = Math.max(0, this.w * 9.5493); return this.held;
  }
  /** Every eighth sample: the sum. Gives the speed of the crank, in turns a minute. */
  step(d, dt) {
    const st = this.state, w = this.w; this.t += dt; let pull = 0;
    // ---- who is turning it
    if (st === CRANK || (st === CATCH && !this.gone)) {
      if (this.kind === 'motor') { if (this.t > 0.05) { if (!this.clacked) { this.clacked = true; this.hit += 0.9; } pull = this.stall * (1 - w / this.free); if (w > 46) this.gone = true; } } // the pinion goes in, and then it has to turn
      else if (this.kind === 'cord') { const k = this.t % 0.60; if (k < 0.30) { if (!this.pullNow) { this.pullNow = 1; this.hit += 0.45; } pull = this.stall * (1 - w / this.free); } else if (this.pullNow) { this.pullNow = 0; this.wm = 26; } }
      else { // a handle: one good heave every half turn, faster and faster, and then the lever that has been holding the valve open is dropped
        const a = this.ang * 0.0055556, u = fastSin((a - (a | 0)) * Math.PI), near = (this.cfg.angles[0] - this.ang + 2 * this.cyc) % this.cyc; pull = (this.dec < 1 ? this.fric * 0.62 + 12 + 105 * u * u : this.stall) * (1 - w / (this.free * 1.25));
        if (this.dec < 1 && this.t > this.crankT && w > 14 && near > 170 && near < 330) { this.dec = 1; this.hit += 0.6; } if (w > 40) { this.gone = true; this.hit += 0.35; } }
      if (pull < 0) pull = 0;
    }
    if (st === CRANK && this.t > 1.85) { this.dec = 1; this.state = CATCH; this.ts = this.n = 0; this.cold = this.oil ? 1 : 0; this.w = Math.max(18, w); this.push = this.burnA; } // whatever has been done to it, it starts
    if (this.kind === 'motor') { // the starter itself, which freewheels when the engine runs away from it and then dies down
      if (pull > 0 && w <= this.wm + 1) this.wm = Math.max(w, this.wm - 300 * dt); else if (this.gone) this.wm -= this.wm * dt * 6; else this.wm += (this.free * 1.25 - this.wm) * dt * 9;
      const want = this.gone ? 0 : st === CRANK || st === CATCH ? (this.t > 0.05 ? 0.30 + 0.70 * Math.min(1, pull / this.stall) : 0) : 0; this.motor += (want - this.motor) * dt * (want > this.motor ? 60 : 9);
    } else { // the cord running out, and the spring winding it back in past its ratchet; or the handle's dogs
      const out = pull > 0 && !this.gone; if (out) this.wm = w; else this.wm -= this.wm * dt * 5; const want = this.kind === 'cord' ? Math.min(1, this.wm / 50) * (out ? 0.5 : 0.28) : 0; this.motor += (want - this.motor) * dt * 50;
      if (!out && this.wm > 5 && this.kind === 'cord') { this.click += this.wm * dt * 1.6; if (this.click > 1) { this.click -= 1; this.hit += 0.10; } }
    }
    // ---- what the engine itself does
    let a = 0;
    if (st === SETTLE) { // running: the flare dies away towards the speed it is told to hold
      this.ts += dt; const goal = Math.max(300, d.sRpm) / 9.5493, tau = 0.20 * Math.max(0.12, 1 - this.ts); this.w += clamp((goal - w) * dt / tau, -900 * dt, 1500 * dt); this.blend = Math.min(1, this.blend + dt / 0.12); this.gas *= 1 - dt * 20;
    } else if (st !== STILL) {
      const slow = w < 0 ? -w : w; if (slow < 3) this.trap += (0.12 - this.trap) * dt * 3.5; else if (this.trap < 1 && !this.rocked) this.trap = Math.min(1, this.trap + dt * 8); // what is squeezed leaks away if it is given time
      const thin = st === DOWN && !this.oil ? clamp(1 - 0.6 * w / 70, 0.4, 1) : 1, up = this.dec * this.trap * thin;   // behind a shut throttle there is little air to squeeze until it has slowed down
      const g = this.spring(this.ang, up, up * (0.60 + 0.24 * Math.min(1, slow / 14))); this.gas = g; const v = slow / 89, late = st === DOWN && this.t > 1.5 ? 1 + 2.5 * (this.t - 1.5) : 1;
      let f = this.fric * (0.55 + 0.38 * v + 0.07 * v * v) * this.drag * late; if (st === CRANK && this.kind === 'cord' && pull === 0) f *= 3.2; /* cold oil, and nobody pulling */ if (st === DOWN && !this.rocked && w > 0) this.blend = Math.min(this.blend, clamp((w - 30) / 45, 0, 1));
      if (this.push > 0) { a += this.push; this.push *= Math.max(0, 1 - slow * dt * 1.11); if (this.push < 1) this.push = 0; }
      a += pull + g; if (this.rocked) f = this.fric * 0.5 + slow * 9; const next = w + a * dt, df = f * dt; this.w = next > df ? next - df : next < -df ? next + df : 0; // friction only ever slows it
      if (this.w <= 0 && st !== DOWN && !this.rocked) this.w = 0;
      if (st === DOWN) { if (this.w <= 0.2 && !this.rocked) { this.rocked = true; } if (this.rocked) { this.stopT += dt; this.trap *= 1 - dt * 1.8; if (this.stopT > 0.75 || (this.stopT > 0.10 && this.w === 0)) { this.state = STILL; this.t = 0; this.w = 0; } } }
      if (st === CATCH) { this.ts += dt; const told = Math.max(300, d.sRpm) / 9.5493; if (this.w > Math.min(told, 105) * this.flare || (this.ts > 0.95 && this.w > 20) || this.t > 2.15) { this.state = SETTLE; this.ts = 0; this.push = 0; this.gone = true; } }
    }
    if (this.state === STILL) { this.gas *= 1 - dt * 14; for (let i = 0; i < this.cyl; i++) if (d.cylPhase[i] >= 0) { d.cylAmp[i] *= 1 - dt * 30; if (this.t > 0.25) d.cylPhase[i] = -1; } }
    // ---- it stands on rubber, and what turns the crank one way turns the engine the other. As the beat of it passes the mounts' own note the whole engine shakes, and lands on its stops
    const F = (this.gas + this.push * 0.5 - pull * 0.3) / 420, mw = this.mountW, acc = F * mw * mw - mw * mw * this.my - 0.26 * mw * this.mv, nv = this.mv + acc * dt; this.my += nv * dt;
    if ((nv > 0) !== (this.mv > 0)) { const y = this.my < 0 ? -this.my : this.my; if (y > 0.55) d.hullHit += (d.calm ? 0.1 : 0.34) * d.cfg.hullRing * Math.min(1, (y - 0.55) * 0.7); } this.mv = nv;
    this.ang += this.w * dt * 57.29578; if (this.ang >= this.cyc) this.ang -= this.cyc; else if (this.ang < 0) this.ang += this.cyc;
    const m = (this.w < 0 ? -this.w : this.w) / this.full; this.move = this.state === STILL ? 0 : m > 1 ? 1 : this.state === SETTLE && this.blend > m ? this.blend : m; this.level = this.motor * this.loud; this.meshD = this.wm * this.teeth / d.sr;
    return this.w > 0 ? this.w * 9.5493 : 0;
  }
  /** A cylinder has come to the top. Gives whether it burns; if it does not, it only breathes. */
  bang(d, i) {
    const st = this.state; let k = 0;
    if (st === SETTLE) k = 1;
    else if (st === CRANK) {
      if (this.dec < 1) return false; const ready = this.t >= this.crankT && this.w > 5;
      if (ready) { this.state = CATCH; this.ts = this.n = 0; this.lit[i] = 1; this.cold = this.oil ? (this.warm ? 0.45 : 1) : 0; k = 1; } else if (this.cough && this.t > this.crankT * 0.45) { this.cough = false; k = 0.4; }
    } else if (st === CATCH) { this.n++; const few = this.cyl < 3, p = this.gone && this.ts > 0.5 ? 1 : this.lit[i] ? 0.93 : (few ? 0.80 : 0.30) + 0.16 * this.n / Math.max(1, this.cyl / 4) + (this.quick ? 0.3 : 0); if (d._rand() < p) { this.lit[i] = 1; k = (0.75 + 0.45 * d._rand()) * (this.ts > 0.6 ? 1.6 : 1); } }
    else if (st === DOWN && this.left > 0) { this.left--; k = 0.45; }
    if (k > 0) { this.fire = st === SETTLE ? 1 : 0.85 + 0.35 * k; if (st !== SETTLE) this.push += this.burnA * k; return true; }
    d.cylMisfire[i] = 1; d.cylPhase[i] = 0; d.cylAmp[i] = (0.05 + 0.13 * Math.min(1, this.w / 60)) * d.cylTrim[i] * (0.85 + 0.3 * d._rand()) * this.trap; d.cylSharp[i] = -0.3; d.cylWidth[i] = d.cfg.pulseWidth * 1.35 * clamp(this.w / 60, 0.45, 1); return false; // a breath of air, pushed out cold
  }
  /** After a burn. Below idling speed the gas is out long before the crank has gone far, so the bang is as short as ever in time; and a cold diesel burns late and all at once, no two alike. */
  burnt(d, i) {
    if (this.held) { d.cylWidth[i] *= clamp(this.w / 75, 0.32, 1); d.cylAmp[i] *= this.fire; }
    if (this.cold > 0) { const r = d._rand(), k = this.cold * (d.calm ? 0.3 : 1) * r * r; d.inside.chill = k; this.cold *= 1 - 1.5 / (this.cyl * 2560 / this.cyc * 2); if (this.cold < 0.03) this.cold = 0; }
  }
  /** Every sample while there is something of it to hear: the starter's teeth, the noise of them, and the housing they ring in. */
  sound(noise) {
    let x = 0; if (this.level > 0.002) { this.mesh += this.meshD; if (this.mesh > TWO_PI) this.mesh -= TWO_PI; const p = this.mesh, a = fastSin(p); x = (this.kind === 'motor' ? a * 0.20 + fastSin(p * 2) * 0.26 + fastSin(p * 3) * 0.18 + noise * (0.62 + 0.55 * a) : noise * 0.8) * this.level; }
    const h = this.hit; this.hit = 0; if (x === 0 && h === 0 && this.bell.quiet) return 0; if (h !== 0) this.bell.quiet = false; return this.bell.step(x, h * KEY_CLACK);
  }
}
const KEY_LOUD = 0.72, KEY_CLACK = 0.3; // how loud the starter is, and its clack. Chosen against the engine's own idle, not measured

// ---------------------------------------------------------------- Trouble: an engine on its way to letting go, and what is wrong with it
// The race keeps a ledger: how much of the engine is used up, and by what (src/audio-feed.js passes it on). Each entry has a voice of its own and grows with its entry, so nothing is heard that is not so:
//   worn out (earlier races, and being held flat out)  the big end: a knock as the rod is pulled across its slack, once a turn. A little slack is drowned by a hard burn, so it is heard first with the load off
//   over the red line                                  valves thrown off their cams clatter now; the one that got bent stops sealing, and its cylinder begins to miss: always the same one, then the next
//   more torque than the block holds                   now, the charge going off by itself: pings, from the weakest cylinder first. What it has done: the gasket at one cylinder, a chuff at each of its bangs, then a hiss, then no bang
//   hot                                                pings too, steam if the water has gone, and pistons too big for their bores: a dry rub on every stroke, a duller burn, and a crank that is gripped at each end of the stroke
// When it will all be over within seconds at the rate it is going, the voice that is to blame swells. If the driver lifts and the wear stops, so does the swelling; and one hard moment in an engine with most of its life left is not the end of it.
// Without the ledger (older callers, GOBSLED) none of this runs, and dmg and overboost mean what they always meant. The sizes and the notes are chosen, not measured.
const LAST = 3, PINGS = 12; // seconds: what counts as about to let go. And how many pings can be waiting at once
class Trouble {
  constructor(sr) {
    this.sr = sr; this.io = new Float64Array(6); this.known = false; this.mine = false; this.on = false; this.was = new Float64Array(5); this.now = new Float64Array(5); this.big = new Float64Array(5);
    this.rod = new ModeBank(3); this.ping = new ModeBank(2); this.valve = new ModeBank(3); this.gasBP = new CytomicSVF(); this.rubBP = new CytomicSVF(); this.squealBP = new CytomicSVF(); this.steamHP = new CytomicSVF(); this.rumbleBP = new CytomicSVF();
    this.pingAt = new Float32Array(PINGS); this.pingAmp = new Float32Array(PINGS); this.weak = new Float32Array(MAX_CYL); this.order = new Uint8Array(MAX_CYL); this.owes = new Uint8Array(MAX_CYL); this.seen = new Float64Array(MAX_CYL); this.seat = 0; this.gasCyl = 0; this.reset();
  }
  reset() {
    this.told = false; this.out = 0; this.owes.fill(0);
    for (const b of [this.rod, this.ping, this.valve, this.gasBP, this.rubBP, this.squealBP, this.steamHP, this.rumbleBP]) b.reset(); this.pingAt.fill(-1); this.pingN = 0;
    this.big.fill(0); this.dmg = this.tDmg || 0; this.sStrain = this.sHot = this.sSteam = this.near = this.rate = this.hotRate = 0; this.lastDmg = this.lastHot = -1; this.clock = 0;
    this.rodHit = this.pingHit = this.valveHit = 0; this.rodTuned = -1; this.slowTuned = -1; this.gasAmp = this.gasNow = this.waver = this.waverT = 0; this.wander = 1; this.grip = 1; this.float = 0; this.live = this.on = this.alone = false; this.cy = 720; this.B0 = this.deep = this.rodG = this.rubG = this.gasG = this.steamG = 0; this.under = this.eff = 1;
  }
  /** Which cylinder is the weak one belongs to the engine, like the rest of its unevenness. */
  fit(c) {
    const n = Math.min(MAX_CYL, c.cyl || 1), f = frailty(c.unit, n); // the race picks the same ones (src/misfire.js)
    for (let i = 0; i < n; i++) { this.order[i] = f.order[i]; this.weak[i] = f.weak[i]; } this.gasCyl = f.gasket; this.n = n; this.rodTuned = -1; // order: the order they give up in. The weakest is the first to ping and the first to miss; the gasket goes next to another
    const a = c.angles || [0]; this.rodDeg = ((a[this.order[n > 2 ? 2 : 0]] || 0) + 14) % 360; this.gasDeg = a[this.gasCyl] || 0;
  }
  /** One telling from the race. harm: { rev, boost, run, heat, old } as shares of an engine, strain: torque over what the block holds (1 and up does harm), hot: how far past the hot line (2 seizes), steam: water boiling off. */
  tell(tel, dmg, calm) {
    // missed: how many bangs of each cylinder have not come since the race began, counted by the race; out: the cylinders that are quite dead, a bit for each. What is new since the last telling is owed, three at most: a race that was
    // skipped forward does not go silent. A caller that does not send them leaves it to the dice below, as before.
    const m = calm ? undefined : tel.missed; if (m && m.length === this.n) { for (let i = 0; i < this.n; i++) { const d = m[i] - this.seen[i]; this.owes[i] = this.told && d >= 0 ? Math.min(3, this.owes[i] + d) : 0; this.seen[i] = m[i]; } this.told = true; this.out = tel.out | 0; } else if (this.told) { this.told = false; this.owes.fill(0); }
    const h = tel.harm, num = (v, hi) => (Number.isFinite(+v) ? clamp(+v, 0, hi) : 0); this.known = !!h && typeof h === 'object'; this.mine = this.known || calm; this.calm = calm;
    if (!this.known || calm) { this.now.fill(0); this.tDmg = this.tStrain = this.tHot = this.tSteam = 0; this.lastDmg = this.lastHot = -1; this.rate = this.hotRate = 0; if (calm && this.on) { this.big.fill(0); this.near = this.sSteam = this.sHot = this.sStrain = 0; } return; }
    const N = this.now; N[0] = num(h.run, 1) + num(h.old, 1); N[1] = num(h.rev, 9); N[2] = num(h.boost, 9); N[3] = num(h.heat, 9); this.tDmg = dmg; this.tStrain = num(h.strain, 3); this.tHot = num(h.hot, 3); this.tSteam = num(h.steam, 1);
    // a voice is as big as the wear on the whole engine, less what other causes did. Two causes half each are each a little smaller than one alone
    const sum = N[0] + N[1] + N[2] + N[3]; for (let k = 0; k < 4; k++) N[k] = sum > 0 && N[k] > 0 ? dmg * Math.pow(N[k] / sum, 0.7) : 0;
    N[3] = Math.max(N[3], Math.min(1, this.tHot * 0.5)); // heat can end it without wearing it out: it seizes
    if (this.lastDmg < 0 || dmg < this.lastDmg - 0.02) { this.lastDmg = dmg; this.lastHot = this.tHot; this.clock = 0; this.rate = this.hotRate = 0; } // the first telling, or another engine: nothing is known yet of how fast it goes
    else if (this.clock > 0.03) { const q = Math.min(1, this.clock / 0.35); this.rate += ((dmg - this.lastDmg) / this.clock - this.rate) * q; this.hotRate += ((this.tHot - this.lastHot) / this.clock - this.hotRate) * q; this.lastDmg = dmg; this.lastHot = this.tHot; this.clock = 0; }
  }
  /** Once a block. slow: the speed of time, so that seconds are the race's seconds. */
  block(D, dt, rn, eff, slow, dead) {
    const c = D.cfg, sr = this.sr, q = Math.min(1, dt / 0.08), B = this.big, N = this.now; this.clock += dt * slow;
    const left = Math.min(this.rate > 0.004 ? (1 - this.tDmg) / this.rate : 99, this.hotRate > 0.01 && this.tHot > 0.2 ? (2 - this.tHot) / this.hotRate : 99), want = dead || !this.known || this.calm ? 0 : clamp(1.15 - left / LAST, 0, 1) * clamp((Math.max(this.tDmg, this.tHot * 0.5) - 0.4) * 4, 0, 1); this.near += (want - this.near) * Math.min(1, dt / 0.15);
    let any = 0; for (let k = 0; k < 4; k++) { B[k] += (N[k] - B[k]) * q; if (B[k] > any) any = B[k]; }
    this.dmg += (this.tDmg - this.dmg) * q; this.sStrain += (this.tStrain - this.sStrain) * q; this.sHot += (this.tHot - this.sHot) * q; this.sSteam += (this.tSteam - this.sSteam) * Math.min(1, dt / 0.5);
    this.float = dead || !this.known || this.calm ? 0 : clamp((rn - 1 + 0.03 * B[1]) / 0.06, 0, 1.2); // off their cams: over the red line, and a little under it once the springs are tired
    this.rod.settle(); this.ping.settle(); this.valve.settle(); if (dead) { this.pingN = 0; this.pingAt.fill(-1); this.gasNow = 0; }
    const alive = this.known && !this.calm && !dead && (any > 0.04 || this.sStrain > 1 || this.sHot > 0.02 || this.float > 0.01); this.live = alive;
    this.on = alive || this.sSteam > 0.004 || !(this.rod.quiet && this.ping.quiet && this.valve.quiet); this.grip = 1; if (!this.on) { this.rodHit = this.pingHit = this.valveHit = 0; return; }
    const ks = 0.55 + 0.45 * slow, up = 1 + this.near, size = (c.headHz || 1250) / 1250, oil = c.combustion === 'diesel';
    this.rodG = rise(B[0], 0.05) * up * (oil ? 1.5 : 1); this.rubG = rise(B[3], 0.05) * up; this.gasG = rise(B[2], 0.05) * up; this.steamG = Math.sqrt(this.sSteam) * 0.16;
    if (Math.abs(B[0] - this.rodTuned) > 0.01 || Math.abs(ks - this.slowTuned) > 0.01) { // more slack: the rod falls further and lands heavier, so the knock is louder, lower and longer
      this.rodTuned = B[0]; this.slowTuned = ks; const f = (oil ? 830 : 1080) * size * (1.3 - 0.65 * B[0]) * ks; this.rod.set(0, f, 0.0045 + 0.006 * B[0], 1, sr); this.rod.set(1, f * 2.31, 0.003, 1.1 - 0.85 * B[0], sr); this.rod.set(2, f * 0.34, 0.012, 0.75 * B[0], sr);
      const p = 6300 * size * ks; this.ping.set(0, p, 0.0024, 1, sr); this.ping.set(1, p * 1.66, 0.0014, 0.45, sr); const v = 4400 * size * ks; this.valve.set(0, v, 0.0022, 0.8, sr); this.valve.set(1, v * 1.95, 0.0013, 1.1, sr); this.valve.set(2, v * 0.59, 0.003, 0.4, sr); }
    if (this.gasG > 0) this.gasBP.set((3300 - 1500 * B[2]) * ks, 0.8, sr); if (this.steamG > 0.02) this.steamHP.set(3000 * ks, 0.7, sr);
    if (this.rubG > 0) { this.rubBP.set(1500 * size * ks, 1.6, sr); this.squealBP.set((1900 + 500 * rn) * size * ks, 14, sr); } if (this.rodG > 0) this.rumbleBP.set(260 * size * ks, 1.2, sr);
    if (D._rand() < dt * 9) this.waverT = D._rand(); this.waver += (this.waverT - this.waver) * Math.min(1, dt / 0.06); // boiling is never steady, nor is a piston that is about to stick
    this.cy = c.cycleDeg || 720; this.B0 = B[0]; this.deep = B[0] > 0.6 || this.near > 0.02 ? (Math.max(0, B[0] - 0.6) * 1.2 + this.near * B[0]) * 1.6 : 0; this.under = 1 - 0.75 * Math.min(1, eff); this.eff = Math.min(1, eff); this.alone = this.gasG === 0 && this.rubG === 0 && this.steamG <= 0.02 && this.float === 0 && this.sStrain <= 1 && this.sHot <= 0 && this.pingN === 0 && this.ping.quiet && this.valve.quiet;
  }
  /** Before a burn: is this the cylinder that does nothing this time? The race takes up to 30% of a worn engine's power, so no more bangs than that are ever missing. */
  misses(D, i, rn) {
    if (this.told) { if (this.owes[i] > 0) this.owes[i]--; else if (!(this.out >> i & 1)) return false; return this.gone(D); } // the race has said which
    if (!this.live) return false; const all = 0.3 * this.dmg * this.n, B = this.big; let p = 0;
    if (B[1] > 0.06) { const mine = all * Math.min(1, B[1] / this.dmg) * Math.min(1, (B[1] - 0.06) * 5); for (let k = 0; k < this.n; k++) if (this.order[k] === i) { p = clamp(mine - k, 0, 1); break; } }
    if (i === this.gasCyl && B[2] > 0.5) p = Math.max(p, Math.min(all, clamp((B[2] - 0.5) * 2.4, 0, 1)));
    return p > 0 && D._rand() < p && this.gone(D);
  }
  gone(D) {
    const c = D.cfg; if (D.huntOn > 0) D.dev -= D.gap / (c.idleTau || 0.8); // no push from that one
    if (c.combustion !== 'diesel' && D._rand() < 0.10) D._queuePop(Math.floor(this.sr * (0.03 + 0.05 * D._rand())), 0.2 + 0.2 * this.dmg); // what did not burn there may burn in the pipe
    return true;
  }
  /** After a burn: how much worse it was than a good one, and what it set off. */
  burnt(D, i, rn, eff) {
    if (!this.live) return; const B = this.big, hot = this.sHot; let k = this.dmg > 0.2 ? 1 - 0.28 * this.dmg * D._rand() : 1;
    if (i === this.gasCyl && B[2] > 0.1) k *= 1 - 0.55 * Math.min(1, B[2]) * Math.min(1, 0.3 * this.n);                                  // some of it went out past the gasket
    if (this.float > 0) k *= 1 - 0.6 * Math.min(1, this.float) * D._rand(); if (B[3] > 0.04) { k *= 1 - 0.2 * B[3]; D.cylSharp[i] = clamp(D.cylSharp[i] - 0.45 * B[3], -0.3, 0.75); }
    D.cylAmp[i] *= k; if (D.valveN === 0 && this.float > 0) this.land(D, 1);                                                                 // no valves to float: ring flutter, or a rotor's seals skipping
    // The end of the charge goes off by itself. It takes load, and the cylinders do not all start at once
    const over = eff < 0.4 ? 0 : Math.max((this.sStrain - 1) * 1.6, hot > 0 ? Math.min(0.32, hot * 0.4) : 0) - 0.55 * this.weak[i]; if (over > 0 && this.pingN < PINGS && D._rand() < 0.10 + 1.1 * over)
      for (let s = 0; s < PINGS; s++) if (this.pingAt[s] < 0) { this.pingAt[s] = 8 + 26 * D._rand(); this.pingAmp[s] = (0.30 + 0.70 * Math.min(1, over * 1.4)) * (0.5 + D._rand()); this.pingN++; break; }
  }
  /** A valve that left its cam lands when it likes and as hard as it likes. */
  land(D, hit) { const r = D._rand(); this.valveHit += Math.min(1.5, hit) * this.float * (0.15 + 1.5 * r * r) * (0.6 + 0.4 * D._rand()); }
  /** The big end, by itself: the commonest fault, so it is kept apart from the rest. */
  knock(D) {
    const io = this.io, p = io[1], a = io[2], b = io[3]; let out = 0;
    if (this.live && this.rodG > 0) {
      const cy = this.cy, deg = b < a ? b + cy - a : b - a, turn = b >= 360 ? b - 360 : b, B0 = this.B0, away = turn - this.rodDeg; if (deg > 0 && (away >= 0 ? away < deg : away + 360 < deg)) { // the rod changes from being pushed to being pulled
        const fired = b < 360 || cy <= 360, hush = clamp((B0 - 0.20 * this.eff) / (0.25 + 0.50 * this.under), 0, 1), every = fired ? 1 : clamp((B0 - 0.25) * 2.5, 0, 1); // load holds the oil film shut; the turn without a bang joins in later
        if (D._rand() < 0.35 + 2 * B0) { const k = this.rodG * (0.45 + 0.55 * hush) * every * (0.75 + 0.5 * D._rand()); this.rodHit += k; D.hullHit += 0.06 * k; }
      }
      if (this.deep > 0) { const s = fastSin(turn * 0.0087266); out += this.rumbleBP.step(p) * s * s * this.deep; } // the other bearings, following it
    }
    if (this.rodHit > 0 || !this.rod.quiet) { out += struck(this.rod.m, this.rodHit) * 2.6; this.rodHit = 0; }
    io[5] = out;
  }
  /** One sample. In io: the noise everything shares (white, pink), the crank before and after, and valves that shut just now; the answer goes in the last. Numbers handed over this way are not wrapped up one by one, which cost more than the sound did. */
  step(D) {
    const io = this.io, w = io[0], p = io[1], a = io[2], b = io[3], landed = io[4]; this.knock(D); let out = io[5]; if (this.alone) { io[5] = out / (1 + 0.65 * (out < 0 ? -out : out)); return; }
    if (this.live) {
      const cy = this.cy, deg = b < a ? b + cy - a : b - a, turn = b >= 360 ? b - 360 : b;
      if (this.gasG > 0) { // from a little before the bang until the pressure has gone
        const from = 28 + 40 * this.big[2], len = 95 + 95 * this.big[2]; let g = b - this.gasDeg + from; if (g < 0) g += cy; else if (g >= cy) g -= cy;
        if (g < deg) this.gasAmp = 0.75 + 0.5 * D._rand(); const u = g / len, env = u >= 1 ? 0 : u < 0.25 ? u * 4 : (1 - u) * 1.3333, hiss = Math.max(0, this.big[2] - 0.45) * 0.55;
        this.gasNow += (env * env * this.gasAmp + hiss - this.gasNow) * 0.05; out += this.gasBP.step(w) * this.gasNow * this.gasG * (0.35 + 0.65 * this.eff) * 11;
      }
      if (this.rubG > 0) { // as fast as the piston is going, so twice a turn; then it begins to stick, and sings
        const s = fastSin(turn * 0.0174533), v = s < 0 ? -s : s, H = this.big[3], cry = H > 0.35 ? (H - 0.35) * (0.5 + this.waver) : 0;
        out += (this.rubBP.step(p) * v * 1.7 + (cry > 0 ? this.squealBP.step(w) * v * v * cry * 1.8 : 0)) * this.rubG; this.grip = 1 - H * (1 - v) * (0.05 + 0.05 * H * this.waver + 0.08 * this.near * this.waver);
      }
      if (this.pingN > 0) for (let i = 0; i < PINGS; i++) if (this.pingAt[i] >= 0) { this.pingAt[i] -= deg; if (this.pingAt[i] < 0) { this.pingAt[i] = -1; this.pingN--; this.pingHit += this.pingAmp[i]; } }
      if (landed > 0 && this.float > 0) this.land(D, 1);
    }
    if (this.pingHit > 0 || !this.ping.quiet) { out += this.ping.step(0, this.pingHit) * 0.55; this.pingHit = 0; }
    if (this.valveHit > 0 || !this.valve.quiet) { out += struck(this.valve.m, this.valveHit) * 2.2; this.valveHit = 0; }
    if (this.steamG > 0.02) out += this.steamHP.high(w) * this.steamG * (0.55 + 0.9 * this.waver);
    io[5] = out / (1 + 0.65 * (out < 0 ? -out : out)); // near and loud, but the engine is still the engine
  }
}
/** A bank of three that is only ever struck, written out for speed. */
function struck(m, hit) { const a1 = m[0], b1 = m[6], c1 = m[12], a = hit * m[5] + m[2] * a1 + m[3] * m[1], b = hit * m[11] + m[8] * b1 + m[9] * m[7], c = hit * m[17] + m[14] * c1 + m[15] * m[13]; m[1] = a1; m[0] = a; m[7] = b1; m[6] = b; m[13] = c1; m[12] = c; return a + b + c; }
/** How loud a fault is at this much wear: nothing at all under `from`, and then a little more with every bit of it. */
function rise(x, from) { if (x <= from) return 0; const u = (x - from) / (1 - from); return u * (1.5 - 0.5 * u); }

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
    this.tSpeed = 0; this.sSpeed = 0; this.airK = 300;
    this.tImm = 1; this.sImm = 1;
    this.tWetLen = 3; this.sWetLen = 3;
    this.tShaftDrag = 0; this.sShaftDrag = 0;
    this.tDmg = 0; this.sDmg = 0;
    this.tOverboost = 0; this.sOverboost = 0;
    this.tSlow = 1; this.sSlow = 1;
    this.tWaterAboard = 0;
    this.cut = false; this.dueOn = false; this.dueRn = 0; this.dueEff = 0; this.dueDead = false; // how things stand, for a cylinder whose spark is due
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
    this.exA = new Exhaust(); this.exB = new Exhaust(); this.popSide = 0;
    this.ek = { dPipe: 100, dExp: 60, steepK: 0, radA: 0.1, loopA: 0.3, refl: -0.3, exp: 0, damp: 0, gBody: 0.76, gForm: 0.28, gSub: 0.6, gRad: 0, gain: 1, decPop: 0.99 };
    this.tWidth = 1; this.sWidth = 1; this.calm = false; this.wake = 1; this.faults = 0; this.sinceLook = 0; this.mended = 0;
    // The engine's own small changes of speed about the one it is told to hold (see _idle)
    this.tHunt = 1; this.dev = 0; this.devS = 0; this.air = 0; this.corr = 0; this.linkage = 0; this.fireAvg = 1; this.gap = 0.03; this.huntNow = 0; this.huntOn = 0;
    this.cylResid = new Float32Array(MAX_CYL);
    this.hullBank = new ModeBank(4); this.shaftBank = new ModeBank(3); this.propBank = new ModeBank(3); this.caseBank = new ModeBank(2); this.tickBank = new ModeBank(1); this.headBank = new ModeBank(4); this.lidBank = new ModeBank(2); this.lands = null; this.hitNow = new Float64Array(6); /* the simulated engine's valves: each cylinder's own share of the head's four notes and the lid's two (src/metalplan.js) */
    this.valveDeg = new Float64Array(MAX_CYL * 4); this.valveHit = new Float64Array(MAX_CYL * 4); this.valveCyl = new Uint8Array(MAX_CYL * 4); this.valveN = 0; this.valveNext = 0; this.bedLow = 0; this.inside = new Insides(); // when in the cycle each valve shuts, and how hard
    this.modeSlow = -1; this.hullHit = 0; this.shaftHit = 0; this.caseHit = 0; this.tickHit = 0;
    this.pulseAvg = 0; this.rattleEnv = 0; this.jointHalf = 0; this.lastBlade = -1; this.bladeAmp = 1;
    this.pulling = false; this.prevSlam = 0; this.heat = 0; this.howl = 0; this.howlNow = 0; this.blowPhase = 0; this.howlLo = new CytomicSVF(); this.howlHi = new CytomicSVF(); this.blowBP = new CytomicSVF(); this.iceLP = 0; this.beltPhase = 0; this.turboPhase0 = 0; this.leakEnv = 0; this.trouble = new Trouble(this.sr);
    this.buzzBP = new CytomicSVF(); this.sprayBP2 = new CytomicSVF();
    this._fitParts();
    this.cycleCount = 0;
    this.cutPatternIdx = 0;
    this.cutWasOn = false;
    this.breath = new Breathing(); this.gulpNow = 0; this.blower = new Blower(this.sr); this.turbo = new Turbo(this.sr);
    this.popQueue = new Float32Array(LIM_EXH_BUF); // countdown samples for unburnt exhaust pops
    this.popAmp = new Float32Array(LIM_EXH_BUF);
    this.popWrite = 0;
    this.activePops = 0;

    // Rasp turbulence filters
    this.raspBP = new CytomicSVF();
    this.raspEdgeBP = new CytomicSVF();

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
    this.brown = 0; this.leakBP = new CytomicSVF(); this.growlLP = 0;
    this.masterDC_L = new DCBlocker(0.996);
    this.masterDC_R = new DCBlocker(0.996);
    this.lastPipeFundHz = 120;
    this.key = new Key();
  }

  _rand() {
    let x = this.rngState;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rngState = x;
    return (x & 0x00ffffff) * 5.9604644775390625e-8;
  }
  _signedRand() { return this._rand() * 2 - 1; }
  _pink(w) {
    this.pink0 = 0.997 * this.pink0 + w * 0.029;
    this.pink1 = 0.985 * this.pink1 + w * 0.032;
    this.pink2 = 0.950 * this.pink2 + w * 0.048;
    return (this.pink0 + this.pink1 + this.pink2 + w * 0.06) * 2.2;
  }

  /** Something in here is not a number. Put back what is broken from an engine newly built, and start again quietly. Once in a while: building one takes a moment. */
  _mend() {
    this.reset(); if (!sick(this) && !this.gas) return; if (this.mended > 0) return; this.mended = this.sr >> 1;
    const d = new BoatAudioDSP(this.sr, 1); if (this.cfg) d.setConfig(this.cfg); mend(this, d); this.reset();
  }
  /** Back to an engine that has made no sound yet, already at the speed it was last told to hold. */
  reset() {
    this.exA.reset(); this.exB.reset(); this.slapL.reset(); this.slapR.reset(); this.masterDC_L.reset(); this.masterDC_R.reset();
    for (const b of [this.hullBank, this.shaftBank, this.propBank, this.caseBank, this.tickBank, this.headBank, this.lidBank, this.inside, this.howlLo, this.howlHi, this.blowBP, this.buzzBP, this.sprayBP2, this.raspBP, this.raspEdgeBP, this.intakeSVF, this.intakeLugLP, this.intakeNoiseBP,
      this.turboRushBP, this.turboVntBP, this.wgBP, this.bovBP, this.surgeBP, this.jetRumbleLP, this.clatterBP, this.ironKnockBP, this.valveBP, this.slapBP, this.fanBP, this.gearBP, this.detBP, this.rodBP, this.grindBP,
      this.propCavHP, this.propRingBP, this.propChopLP, this.shaftBP, this.hullSprayBP, this.hullModal, this.gurgleBP, this.leakBP]) b.reset();
    this.cylPhase.fill(-1); this.cylResid.fill(0); this.lastFire.fill(-1e9); this.popQueue.fill(0); this.popAmp.fill(0); this.activePops = 0;
    for (const k of ['bedLow', 'hullHit', 'shaftHit', 'caseHit', 'tickHit', 'rattleEnv', 'pulseAvg', 'leakEnv', 'heat', 'howl', 'howlNow', 'blowPhase', 'iceLP', 'growlLP', 'beltPhase', 'slapLP', 'bovEnv', 'surgeEnv', 'surgePhase', 'detEnv', 'detPhase', 'rodEnv', 'floatEnv', 'clatterEnv', 'ironKnockEnv', 'valveEnv', 'slapEnv',
      'turboShaft', 'turboPhase0', 'turboPhase1', 'turboPhase2', 'gearPhase', 'fanPhase', 'propPhase', 'gurglePhase', 'thrLiftAccum', 'pink0', 'pink1', 'pink2', 'brown', 'crankDeg', 'cycleCount', 'dev', 'devS', 'air', 'corr', 'linkage', 'huntNow', 'prevSlam']) this[k] = 0;
    this.fireAvg = 1; this.bladeAmp = 1; this.lastBlade = -1; this.lastRodCycle = -1;
    for (const k of ['Rpm', 'Thr', 'Boost', 'Load', 'Torque', 'Speed', 'Imm', 'WetLen', 'ShaftDrag', 'Dmg', 'Overboost', 'Slow', 'Width']) this['s' + k] = this['t' + k];
    this.modeSlow = -1; this.wake = 0; this.trouble.reset(); this._fitParts(); if (this.gas) this.gas.reset(); if (this.load) this.load.reset(); this.blower.reset(); this.turbo.reset(); this.breath.reset(0); this.gulpNow = 0;
    this.key.reset(this.key.off || this.key.state === DOWN || this.key.state === STILL); if (this.gas && this.key.off) this.gas.cut(); // switched off, it has no fuel until somebody starts it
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
    this.cfg = this._sound(cfg);
    if (cylChanged) {
      this.cylPhase.fill(-1);
      this.crankDeg = this.crankDeg % (cfg.cycleDeg || 720);
      for (let i = 0; i < MAX_CYL; i++) this.cylAngleJitter[i] = 0;
      this.lastFire.fill(-1e9);
    }
    this._fitParts(); this._fitGas(cfg.gas); this._fitLoad(cfg.propDrive);
  }
  /** The simulated engine, when the config brings a plan for one (src/gasplan.js). Without it everything is as it always was. */
  _fitGas(plan) { if (!plan) { this.gas = null; return; } if (this.gas && this.gas.key === JSON.stringify(plan)) return; this.gas = new GasVoice(plan, this.sr, () => this._rand()); this.gas.asks((i) => this._spark(i)); this.crankDeg = 0; this.valveNext = 0; }
  /** The simulated engine asks about cylinder i. Turning too slowly to fire, it is as it was the last time. */
  _spark(i) {
    const e = this.gas.e, key = this.key; if (!this.dueOn) return e.go[i] === 1; const yes = this._burns(i, this.dueRn, this.breath.on ? this.breath.out : this.dueEff, this.trouble.mine ? 0 : this.sDmg, this.dueDead);
    e.wet = key.held && (key.state === CRANK || key.state === DOWN) ? 0 : 1; return yes;
  }

  /** What the simulated engine is turning, on the end of its long bar (src/propload.js). It does nothing until the propeller is in the water. */
  _fitLoad(v) { const g = this.gas; if (!g || !v) { this.load = null; if (g) g.e.prop = null; return; } if (!this.load || this.load.key !== JSON.stringify(v) || this.load.Je !== g.e.p.J) this.load = new PropLoad(v, g.e.p.J, this.sr / 2, () => this._rand()); g.e.prop = this.load; }

  /** A setting that is not a number would go round the pipe for ever, so it never gets in: the last good one is kept. */
  _sound(cfg) {
    let out = cfg; const old = this.cfg, ok = (v) => Number.isFinite(v);
    for (const k in cfg) { const v = cfg[k]; if (typeof v === 'number' ? !ok(v) : Array.isArray(v) && v.some((x) => !ok(x))) { if (out === cfg) out = Object.assign({}, cfg); out[k] = old[k]; } }
    return out;
  }
  /** The small differences between one cylinder, or one blade, and the next. They belong to the part, so an engine sounds like itself every time. */
  _fitParts() {
    const c = this.cfg, cy = c.cycleDeg || 720; let h = (c.unit >>> 0) || 0x9e3779b9;
    const r = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h & 0xffffff) / 0x1000000 * 2 - 1; };
    const sp = c.headerSpread || 0;
    for (let i = 0; i < MAX_CYL; i++) { this.cylTrim[i] = 1 + (0.03 + 0.22 * sp) * r(); this.cylRun[i] = 1 + sp * r(); this.cylWide[i] = 1 + 0.25 * sp * r(); if (i < (c.cyl || 0)) { this.fireAng[i] = (c.angles[i] + this.cylAngleJitter[i] + cy) % cy; this.intAng[i] = (c.angles[i] + cy * 0.5) % cy; } }
    h = (c.propUnit >>> 0) || 1; for (let i = 0; i < 8; i++) this.bladeTrim[i] = 1 + (c.bladeUneven || 0) * r();
    // The valves. A four-stroke's exhaust valve lands a little after the top of the next turn but one, and the inlet well after the bottom that follows it; a two-stroke diesel has exhaust valves only. No two are set
    // quite alike. A rotary and an ordinary two-stroke have none
    const V = [], four = c.strokes !== 2 && !c.rotary, shut = four ? [372, 588] : c.strokes === 2 && c.combustion === 'diesel' ? [236] : []; h = (((c.unit >>> 0) || 1) ^ 0x5bd1e995) >>> 0 || 1;
    for (let i = 0; i < Math.min(MAX_CYL, c.cyl || 0); i++) for (const d of shut) V.push([(c.angles[i] + d - OPENS[four ? 4 : 2] + 5 * r() + cy) % cy, (d === 372 ? 1.1 : 0.9) * (1 + 0.4 * r()), i]);
    if (c.gas && shut.length) for (let i = 0; i < Math.min(MAX_CYL, c.cyl || 0); i++) for (const d of four ? [c.gas.evo, c.gas.ivo] : [c.gas.evo]) V.push([(c.angles[i] + d - OPENS[four ? 4 : 2] + 5 * r() + cy) % cy, TAP * (1 + 0.6 * r()), i]);
    V.sort((a, b) => a[0] - b[0]); this.valveN = V.length; V.forEach((v, i) => { this.valveDeg[i] = v[0]; this.valveHit[i] = v[1]; this.valveCyl[i] = v[2]; }); this.hitNow.fill(0); this.lands = c.gas ? landings(c.gas.metal.where, 4, 2) : null; this.valveNext = 0; while (this.valveNext < V.length && V[this.valveNext][0] <= this.crankDeg) this.valveNext++;
    this.inside.fit(c, this.crankDeg); this.modeSlow = -1; this.trouble.fit(c);
  }
  /** Valve i has come down: what each note of the head and the lid gets of it. */
  _land(i) { const c = this.valveCyl[i] * 6, h = this.valveHit[i], H = this.hitNow, W = this.lands; for (let j = 0; j < 6; j++) H[j] += h * W[c + j]; }
  /** Tune the ringing parts. Only when a part or the speed of time changes. */
  _tuneModes(slow) {
    if (Math.abs(slow - this.modeSlow) < 0.004) return; this.modeSlow = slow;
    const c = this.cfg, sr = this.sr, k = 0.55 + 0.45 * slow, hq = 1;
    for (let i = 0; i < 4; i++) this.hullBank.set(i, c.hullRingHz * c.hullRatios[i] * k, c.hullTau * hq / Math.pow(c.hullRatios[i], 0.6), c.hullGains[i], sr);
    for (let i = 0; i < 3; i++) this.shaftBank.set(i, c.shaftRingHz * c.shaftRatios[i] * k, c.shaftTau / Math.pow(c.shaftRatios[i], 0.5), c.shaftGains[i], sr);
    this.propBank.set(0, c.propSlapHz * k, 0.007, 1.0, sr); this.propBank.set(1, c.propRingHz * k, c.propRingTau * 0.6, 0.34 * c.propRing, sr); this.propBank.set(2, c.propRingHz * 2.37 * k, c.propRingTau * 0.4, 0.17 * c.propRing, sr);
    this.caseBank.set(0, c.gearCaseHz * k, c.gearCaseTau, 1.0, sr); this.caseBank.set(1, c.gearCaseHz * 1.83 * k, c.gearCaseTau * 0.7, 0.55, sr);
    this.tickBank.set(0, 3650 * k, 0.011, 1.0, sr); const fin = this.inside.k.finRing, hh = (c.headHz || 1250) * k * (1 + 0.3 * fin), ht = 1 + 2.5 * fin; this.headBank.set(0, hh, 0.0034 * ht, 0.9, sr); this.headBank.set(1, hh * 1.63, 0.0028 * ht, 1.0, sr); this.headBank.set(2, hh * 2.45, 0.0021 * ht, 0.85, sr); this.headBank.set(3, hh * 3.7, 0.0014 * ht, 0.8, sr); if (c.gas) this._tuneHead(c.gas.metal, k, ht, hh / k); this.inside.tune(c, k, sr); this.buzzBP.set(c.hullBuzzHz * k, 1.3, sr);
  }

  /** The simulated engine has a head and lids of its own (src/metalplan.js). As loud together to the ear, for a landing, as the four notes it takes over from. */
  _tuneHead(M, k, ht, hh) {
    const sr = this.sr, g = HEADG, lid = M.lid, share = (w) => HEADT.reduce((s, t, i) => s + g[i] * g[i] * t * ht * w(hh * HEADHZ[i]), 0) / (M.head.reduce((s, x, i) => s + g[i] * g[i] * x[1] * w(x[0]), 0) + lid.reduce((s, x) => s + LID * LID * x[1] * w(x[0]), 0)), f = Math.sqrt(Math.min(share(ear), share(() => 1))); // whichever is less: a low lid is not turned up to be heard
    for (let i = 0; i < 4; i++) this.headBank.set(i, M.head[i][0] * k, M.head[i][1], g[i] * f, sr); for (let i = 0; i < 2; i++) this.lidBank.set(i, lid[i] ? lid[i][0] * k : 0, lid[i] ? lid[i][1] : 1, LID * f, sr); if (this.gas) this.gas.e.body.tune(k);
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
    { const k = (this.cfg && this.cfg.spin) || 1; this.tRpm = num(tel.rpm * k, 0, 24000, this.tRpm); } // told the shaft's revs; the crank may turn faster (spinOf, src/engine-mods.js)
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
    this.airK = tel.airK > 0 ? num(tel.airK, 260, 325, 300) : 300; // the air the engine breathes; 27 C when nobody says
    this.tWaterAboard = num(tel.waterAboard, 0, 1000, 0);
    this.tHunt = num(tel.hunt, 0, 1, 1); this.tWidth = num(tel.width, 0, 1, 1); this.calm = !!tel.calm; // calm: nothing sudden, for a tape to sleep to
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
    if (!this.blown && (this.cfg.turboKind === 'roots' || this.cfg.turboKind === 'screw' || this.cfg.turboKind === 'nitrous') && /* a turbo's valve and its flutter come out of src/turbo.js by themselves */ activeBoost > 0.22 && (this.thrLiftAccum > 0.28 || (this.prevBoost - this.tBoost) > 0.14)) {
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

    // Fuel going off in the pipe after a lift: see Breathing
    this.prevThr = this.tThr; this.trouble.tell(tel, this.tDmg, this.calm);
    this.prevBoost = this.tBoost;
    this.key.tell(this, tel);
  }

  _queuePop(delaySamples, amp) {
    if (this.calm) return;
    const idx = this.popWrite & (LIM_EXH_BUF - 1);
    if (this.popQueue[idx] <= 0) this.activePops++;
    this.popQueue[idx] = Math.max(1, delaySamples);
    this.popAmp[idx] = amp;
    this.popWrite++;
  }

  /**
   * An engine ticking over holds its own speed, badly. Every burn pushes the crank, a weak one pushes less, friction takes the rest; and what puts it right, the air going into the engine or a diesel's governor,
   * answers late and overshoots. So it sinks, catches itself, and runs on a little. Called once a block; _scheduleCylinderFire adds each burn. rn: revs against the red line.
   * The lags and strengths follow the engine's own inertia, power and cam (src/audio-profiles.js); their sizes are chosen, not measured.
   */
  _idle(dt, rn, dead) {
    const c = this.cfg, h = dead ? 0 : this.tHunt * (c.idleHunt === undefined ? 1 : c.idleHunt) * clamp(1 - (this.sThr - 0.10) / 0.18, 0, 1) * clamp(1 - (rn - 0.42) / 0.2, 0, 1);
    this.huntOn = h;
    if (h > 0) {
      this.air += (this.dev - this.air) * Math.min(1, dt / (c.idleAir || 0.2));
      const slack = c.idleStick || 0; if (this.air - this.linkage > slack) this.linkage = this.air - slack; else if (this.air - this.linkage < -slack) this.linkage = this.air + slack; // a governor's rods have play in them: nothing happens until it is taken up
      this.corr = clamp(-(c.idleGain || 1.6) * this.linkage, -0.5, 0.6);
      this.dev = clamp(this.dev + (this.corr - 0.35 * this.dev) * dt / (c.idleTau || 0.8), -0.16, 0.12);
    } else { this.dev = this.air = this.linkage = this.corr = 0; }
    this.devS += (this.dev * h - this.devS) * Math.min(1, dt / 0.012); this.huntNow = this.devS;
  }

  /** Whether cylinder i burns this time. Asked once for each time it is due, and nowhere else: by the simulated engine just before its spark (src/gasengine.js), by the drawn one as it fires. */
  _burns(i, rpmNorm, effort, dmg, dead) {
    const c = this.cfg, T = this.trouble; if (T.live && T.misses(this, i, rpmNorm)) return false;
    if (dead) return false;
    const key = this.key; if (key.held && !key.bang(this, i)) return false;

    // Hard rev limiter cut: staggered deterministic-ish fuel/ignition cut cadence + unburnt bang!
    if (this.cut) {
      this.cutPatternIdx = (this.cutPatternIdx + 1) & 3;
      const drop = (this.cutPatternIdx === 0 || this.cutPatternIdx === 2) || (rpmNorm > 1.03);
      if (drop) {
        if (!this.cutWasOn || this._rand() < 0.42) {
          this._queuePop(Math.floor(this.sr * (0.015 + 0.025 * this._rand())), 0.72 + 0.48 * c.overrunPop);
        }
        this.cutWasOn = true;
        return false;
      }
    } else {
      this.cutWasOn = false;
    }

    // Engine wear misfire: worn cylinders drop or stumble intermittently
    if (dmg > 0.30) {
      const missProb = (dmg - 0.30) * 0.58 * (1.2 - 0.5 * effort);
      if (this._rand() < missProb) {
        if (this.huntOn > 0) this.dev -= this.gap / (c.idleTau || 0.8); // no push at all from that one
        // Unburnt charge can pop late in the hot exhaust pipe
        if (c.combustion !== 'diesel' && this._rand() < 0.38) {
          this._queuePop(Math.floor(this.sr * (0.03 + 0.06 * this._rand())), 0.55 + 0.55 * dmg);
        }
        return false;
      }
    }
    return true;
  }

  /** Cylinder i has burnt: everything that is to be heard of it. */
  _scheduleCylinderFire(i, rpmNorm, effort, dmg, overboost) {
    const c = this.cfg, key = this.key, oil = c.combustion === 'diesel';
    this.cylMisfire[i] = 0;
    this.cylPhase[i] = 0;

    // Petrol 2-stroke idle "four-stroking" (every other cycle weak/strong): old gas left in the cylinder. A diesel's blower clears it out, so it does not
    let twoStrokeMod = 1.0;
    if (c.strokes === 2 && c.combustion === 'petrol' && this.tThr < 0.28 && rpmNorm < 0.42) {
      twoStrokeMod = ((this.cycleCount + i) & 1) === 0 ? 1.25 : 0.32;
    }

    // Cam lope unevenness at idle (big overlapping cam = choppy surging idle)
    const idleFactor = clamp(1.0 - (rpmNorm - 0.12) / 0.38, 0, 1);
    let lopeMod = 1.0 + c.camLope * idleFactor * 0.45 * this._signedRand(); const h = this.huntOn;
    if (h > 0) { // what a poor burn leaves behind is burnt by the next one in that cylinder, which is then a strong one. A big cam at idle leaves so much old gas that some hardly burn at all
      lopeMod += 0.5 * this.cylResid[i]; if (!oil && !this.calm && this._rand() < h * idleFactor * (c.strokes === 2 ? 0.4 : 1) * (0.10 * c.camLope * c.camLope + 0.03 * c.portOverlap)) lopeMod *= 0.3;
      this.cylResid[i] = clamp(1 - lopeMod, -0.5, 0.8);
    }
    const jitterMod = 1.0 + c.jitter * (0.4 + 0.8 * idleFactor) * this._signedRand();
    const wearWeak = dmg > 0.2 ? (1.0 - 0.28 * dmg * this._rand()) : 1.0;

    // Fuel/air combustion amplitude rises with effort (throttle + load) and rotary port overlap
    const burn = this.cylTrim[i] * lopeMod * jitterMod * twoStrokeMod * wearWeak, baseAmp = (0.38 + 0.82 * effort) * burn * (1 + 0.9 * h * this.corr);
    if (h > 0) { this.dev += (burn / this.fireAvg - 1) * this.gap / (c.idleTau || 0.8); this.fireAvg += (burn - this.fireAvg) * 0.03; }
    this.cylAmp[i] = baseAmp;
    this.cylSharp[i] = clamp((c.sharpness * (0.78 + 0.45 * effort) * (oil ? (1.25 - 0.25 * effort) : 1.0) - 0.52) * 1.1, -0.3, 0.75); // a harder burn: the same pulse, arriving faster
    this.cylWidth[i] = c.pulseWidth * this.cylWide[i] * (1.0 + 0.22 * (1 - effort));
    if (this.breath.on) this.breath.bang(this, c, i, rpmNorm);

    // (the knock in the block, the injector, the valves and the pistons each have their own moment, which is not this one: see Insides)
    this.hullHit += (c.rotary ? 0.5 : 1) * c.hullRing * (0.018 + 0.18 * effort) * baseAmp * (oil ? 1.5 : 1) * (0.8 + 0.4 * this._rand()); // the knock of each burn, straight through the engine mounts: this is what finds the high notes in a hull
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
    if (key.held || key.cold > 0) key.burnt(this, i);
  }

  /**
   * Render `numSamples` stereo frames into outL/outR, 128 at a time whatever was asked for:
   * a page without AudioWorklet asks for 1024, and pitch and filters used to stand still for all of it.
   */
  process(outL, outR, numSamples) {
    for (let o = 0; o < numSamples; o += 128) {
      const n = Math.min(128, numSamples - o); this._render(outL, outR, o, n);
      // Everything here is fed by its own past, so one bad value would silence the engine for good. It shows at the end of the block it happened in: throw that block away and start again, quietly.
      // The simulated engine can also go bad without a sound, so that is looked for too (src/mend.js).
      this.sinceLook += n; if (this.mended > 0) this.mended -= n; let bad = false; if (!(this.sinceLook < this.sr * 0.25)) { this.sinceLook = 0; bad = sick(this); }
      const end = outL[o + n - 1] + outR[o + n - 1]; if (bad || end - end !== 0) { outL.fill(0, o, o + n); outR.fill(0, o, o + n); this.faults++; this._mend(); }
      else if (this.wake < 1) { for (let s = o; s < o + n; s++) { this.wake = Math.min(1, this.wake + 25 * this.invSr); const g = this.wake * this.wake; outL[s] *= g; outR[s] *= g; } }
    }
  }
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
    const key = this.key, held = key.on && key.block(this, numSamples * invSr); // the engine is being started, or shut off
    const dead = this.blown || (this.stalled && !held) || this.crashed || key.off; key.heard = !dead;
    this._idle(numSamples * invSr * this.sSlow, this.sRpm / redline, dead || held); this.gap = cycleDeg / 6 / Math.max(200, this.sRpm) / cylCount;
    const rpmBase = held ? key.rpm : Math.max(dead ? 0 : 280, this.sRpm * (1 + this.devS)), hunted = 1 + this.devS;
    const rn = clamp(rpmBase / redline, 0, 1.35);
    const breath = this.breath; breath.step(this, c, numSamples * invSr, clamp(this.sThr * 0.64 + this.sLoad * 0.36, 0, 1.3), dead);
    const effBase = breath.on ? breath.out : clamp(this.sThr * 0.64 + this.sLoad * 0.36, 0, 1.3);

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
    const two2 = c.pipes === 2, A = this.exA, B = this.exB, ek = this.ek;
    A.formant.set(megFc, c.megaphoneQ * (0.9 + 0.30 * powerband), sr);
    const bodyLpFc = oil
      ? (520 + 680 * rn + 1450 * c.bodyBright * (0.25 + 0.75 * effBase))
      : (920 + 1850 * rn + 2800 * c.bodyBright * (0.25 + 0.75 * effBase));
    A.bodyLP.set(bodyLpFc * (0.5 + 0.5 * slowScale), 0.78, sr);
    // Warm chest-body low-mid resonator (restores physical mass & displacement weight)
    const warmFc = clamp((oil ? 130 : 165) / Math.max(0.75, c.massScale || 1), 85, 240) * (0.8 + 0.2 * slowScale);
    A.warmLP.set(warmFc, 1.35, sr);
    A.radHP.set(c.radHpf * (0.7 + 0.3 * slowScale), 0.70, sr);
    // Exhaust turbine acts as an acoustic lowpass / transient damper
    if (c.turbineDamp > 0.02) A.turbLP.set(Math.max(800, 6200 * (1.0 - c.turbineDamp * 0.70)), 0.7, sr);
    if (two2) { B.formant.like(A.formant); B.bodyLP.like(A.bodyLP); B.warmLP.like(A.warmLP); B.radHP.like(A.radHP); B.turbLP.like(A.turbLP); }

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
    this.hullBank.settle(); this.shaftBank.settle(); this.propBank.settle(); this.caseBank.settle(); this.tickBank.settle(); this.headBank.settle(); this.lidBank.settle();
    this.sprayBP2.set((620 + 3300 * c.hullSplashBright * speedN) * (0.5 + 0.5 * slowScale), 0.7, sr);
    const dtBlock = numSamples * invSr, heatT = dead ? 0 : clamp(effBase * rn * 1.2, 0, 1); this.heat += (heatT - this.heat) * Math.min(1, dtBlock / (heatT > this.heat ? 5 : 22));
    // (Hot pipes used to tick here at idle, as they cooled. Lone 3650 Hz pings 8 to 13 dB over everything near them, in an engine that was running: pipes tick when it has been shut off. Gone, 25 Dec.)
    const chop = speedN * clamp(this.sWetLen / 2, 0, 1); if (chop > 0.05 && this._rand() < (3 + 11 * speedN) * dtBlock) { const a = this._rand(); this.hullHit += 0.34 * chop * a * a; } // small waves knocking on the bottom
    const steepK = c.waveSteep * effBase * effBase * sr * 0.00042, radGain = 1.9 * c.exhCrackle * (effBase * effBase + (c.rotary ? 5.5 * c.portOverlap * clamp(1 - effBase / 0.4, 0, 1) * clamp(1.4 - rn * 2.8, 0, 1) : 0)), radA = 1 - Math.exp(-TWO_PI * (2600 + 2300 * c.bodyBright + 1500 * rn) * (0.5 + 0.5 * slowScale) * invSr);
    const even = c.rotary ? 0.5 : 1, /* nothing in a rotor stops and turns back, and each push lasts three quarters of a turn: it shakes the boat and the shaft less than pistons do. How much less is a guess, by ear */ hullEng = 2.0 * c.hullRing * even, shaftGain = 0.62 * c.shaftRing, whirlD = (propFreq - c.shaftWhirlHz) / (c.shaftWhirlHz * 0.20), whirl = dead ? 0 : Math.exp(-whirlD * whirlD);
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
    const hasTurbo = (c.turboKind !== 'none' && !dead), wheel = hasTurbo && !isBeltDriven && c.turboKind !== 'nitrous';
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
    const hasRasp = (!dead && gRasp > 0.0001 && !this.gas); // the simulated engine tears its own gas
    const hasInt = (!dead && gInt > 0.0001);
    const hasMech = (!dead && gMech > 0.0001), valveN = this.valveN, valveK = c.valvetrainGain * Math.min(1.1, 2 / Math.sqrt(Math.max(1, c.cyl || 1))); // more of them, each a smaller share of the whole
    const hasDiag = (gDiag > 0.0001);
    const invGearRatio = 1 / Math.max(0.4, c.gearRatio || 1);
    const bladeFrac = this.blades > 0 ? clamp(this.bladesLeft / this.blades, 0, 1) : 1;
    const missingBlade = (this.bladesLeft < this.blades && this.bladesLeft > 0) ? 1.0 : 0.0;
    const radScale = 0.85 + 0.25 * (1 - c.harmonicSmooth);
    const invHullWetDenom = 1 / Math.max(3, c.hullLength * 0.65);

    // Precompute per-block exponential decay coefficients (avoids Math.exp in inner loop!)
    const decBov = Math.exp(-invSr / (c.bovTail || 0.19));
    const decSurge = Math.exp(-invSr / 0.34);
    const decValve = Math.exp(-invSr / 0.006);
    const decDet = Math.exp(-invSr / 0.0055);
    const decRod = Math.exp(-invSr / 0.011);
    const decFloat = Math.exp(-invSr / 0.014);
    ek.dPipe = dPipe; ek.dExp = dExp; ek.steepK = steepK; ek.radA = radA; ek.loopA = pipeLoopAlpha; ek.refl = wgReflSign * c.pipeRefl; ek.exp = hasExp ? 0.24 * c.expansionChamber : 0; ek.damp = hasTurbDamp ? c.turbineDamp : 0; ek.decPop = Math.exp(-invSr / 0.011);
    ek.gBody = 0.76 + 0.12 * powerband; ek.gForm = 0.28 + 0.24 * powerband; ek.gSub = subWeight * 0.85; ek.gRad = radGain; ek.gain = c.exhaustGain * (radScale + 0.16 * powerband);
    const exhOn = !dead || this.activePops > 0 || !A.still() || (two2 && !B.still()), afloat = this.sSpeed > 0.02 || this.tSpeed > 0 || this.sShaftDrag > 1 || this.tShaftDrag > 0; // out of the water and standing still, there is no water to hear
    // Where things are: two pipes stand one on each side; one pipe is on one side of the engine and the air goes in on the other. What one ear gains the other loses, so on one speaker it is the same engine
    const wide = this.sWidth, exP = two2 ? 0.46 * wide : 0.17 * wide, inP = two2 ? 0 : 0.30 * wide, bsP = (two2 ? 0.10 : 0.24) * wide, gePan = 0.08 * wide;
    const smFast8 = Math.min(0.4, smFast * 8);
    const smMed8 = Math.min(0.24, smMed * 8);
    const smSlow8 = Math.min(0.12, smSlow * 8);
    const speedCurveBlock = Math.pow(clamp(this.sSpeed / 52, 0, 1.35), 1.2);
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
    const gearPerDeg = c.gearMeshOrder * (c.gearWhineMul || 1) * degToRad;
    const fanDPhase = fanHzBlock * TWO_PI * invSr;
    const cavBrightScale = 0.4 + 0.6 * c.propCavBright;
    // THE SCREAM: a bang from every cylinder on every turn, through valves that open onto full pressure. Two bands of the pipe's own output, so every note in it belongs to the firing; it climbs with the
    // revs, and it takes about half a second of real work to build. Only an engine that has one (c.scream) pays for it.
    const hasScream = c.scream > 0.01 && !dead && !this.gas, hasBlower = (c.blowerGain > 0.01 || isBeltDriven) && !dead;
    if (hasScream) {
      const hard = clamp((effBase - 0.22) / 0.70, 0, 1.15), fast = clamp((rn - 0.22) / 0.66, 0, 1.2), want = c.scream * hard * Math.sqrt(hard) * (0.18 + 0.82 * fast) * (1 - 0.35 * c.turbineDamp);
      this.howl += (want - this.howl) * Math.min(1, dtBlock / (want > this.howl ? 0.38 : 0.16));
      const f = c.screamFreq * (0.50 + 0.72 * rn + 0.16 * Math.min(1, this.howl)) * (0.5 + 0.5 * slowScale); this.howlLo.set(f, 3.6, sr); this.howlHi.set(f * 2.06, 5.0, sr);
    }
    // A BLOWER, bolted on or the one it came with: driven by the crank, so its note is the engine's own speed and nothing else
    if (hasBlower) { const own = c.blowerGain > 0.01, w = this.blower; if (own) w.fit('built', c.blowerOrder, c.unit); else w.fit(c.turboKind, 0, c.unit); /* one bolted on beside the one it came with: the one it came with is heard */ w.block(rpmBase, rn, this.sThr, own ? 0.35 + 0.3 * rn : this.sBoost * (c.boostBar || 0.7), own ? c.blowerGain * 0.36 : c.whineGain * 1.9, Math.max(0.25, this.sSlow)); }
    // A TURBO: a wheel on the exhaust, with a box of air behind it
    if (wheel) { const w = this.turbo; w.fit(c); w.block(clamp(this.sBoost * 0.86 + this.sThr * rn * 0.22, 0, 1.2), this.sThr, shaftTauBlock * 1.4, shaftTauDown, this.calm, Math.max(0.25, this.sSlow), numSamples); }
    if (this.leakEnv > 0.002) this.leakBP.set(3600, 0.8, sr);
    const pulse = c.rotary && !oil ? PULSE_ROTARY : PULSE[oil ? 'diesel' : 'petrol'][two ? 2 : 4];

    // Per-sample synthesis loop (zero transcendentals; control-rate smoothing every 8 samples)
    const T = this.trouble, mine = T.mine; T.block(this, dtBlock, rn, effBase, this.sSlow, dead); // what is wrong with this engine, when the race says what it is
    const headBank = this.headBank, valveDeg = this.valveDeg, valveHit = this.valveHit; let valveNext = this.valveNext, bedLow = this.bedLow; const lands = this.gas ? this.lands : null;
    const G = this.inside, hasRun = gMech > 0.0001 && (!dead || !G.quiet); G.block(this, dead ? 0 : rn, dead ? 0 : this.sRpm * hunted, effBase, hasRun); const gPink = G.pink, gWhite = G.white, gOut = G.out, gAir = G.air, gOn = G.busy, gHiss = G.breathes;
    const load = this.load, gas = this.gas; if (gas) { gas.e.calm = this.calm; /* nothing sudden from it either */ gas.e.held = held; gas.e.wind = this.sSpeed; gas.e.trail = c.combustion === 'diesel' && !held ? breath.vac : 0; /* the same overrun the drawn engines know, so held steady it is nought */ if (Math.abs(gas.e.airK - this.airK) > 0.05) gas.e.breathe(this.airK); if (held && key.state === DOWN && key.left <= 0) gas.cut(); }
    let rpmNow = 0, rnNow = 0, eff = 0, immNow = 0, idleAmt = 0, driveWg = 1, degPer = 0, invAngle = false, sway = 0, wob = 1, ripple = 1;
    for (let s = 0; s < numSamples; s++) {
      if ((s & 7) === 0) { // what changes slowly is worked out every eighth sample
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
        this.sWidth += (this.tWidth - this.sWidth) * smSlow8;
        rpmNow = dead ? 0 : (this.sRpm > 0 ? this.sRpm * hunted : 0); rnNow = clamp(rpmNow / redline, 0, 1.35); eff = breath.on ? breath.out : clamp(this.sThr * 0.64 + this.sLoad * 0.36, 0, 1.3); immNow = clamp(this.sImm, 0, 1);
        if (held) { rpmNow = key.step(this, 8 * invSr * this.sSlow); rnNow = clamp(rpmNow / redline, 0, 1.35); }
        idleAmt = clamp(1.0 - (rnNow - 0.12) / 0.45, 0, 1); driveWg = 1.0 + c.waveSteep * (0.45 + 0.95 * eff); degPer = rpmNow * 6 * invSr * this.sSlow * T.grip; invAngle = rpmNow > 40; this.dueOn = invAngle; this.dueRn = rnNow; this.dueEff = eff; this.dueDead = dead;
        sway = fastSin(this.propPhase); if (hasGear) wob = 1 + c.gearRunIn * fastSin(this.crankDeg * degToRad) + c.gearRunOut * sway; // once a turn: slow enough for this
        ripple = idleAmt > 0 ? 1.0 - c.crankRipple * idleAmt * 0.46 * fastSin(this.crankDeg * cylCount * invCycleDeg * TWO_PI) : 1.0; if (hasRun || gHiss) G.turn(this);
        if (held) ripple = 1 + (ripple - 1) * key.blend;
        if (load) load.tell(8 * invSr, this, held ? 0 : rpmNow * T.grip, this.sBoost * (c.boostBar || 0), this.propPhase / TWO_PI);
      }

      // White, pink, brown noise sources
      const wNoise = this._signedRand();
      const pNoise = this._pink(wNoise);
      this.brown = (this.brown + 0.025 * wNoise) / 1.025;
      const bNoise = this.brown * 3.8;

      // ---- 1. Crank angle with torsional velocity ripple (flywheel inertia physics!)
      if (gas) gas.next((held && key.w < 0 ? key.w * 9.5493 : rpmNow) * this.sSlow * T.grip, this.sThr, this.sBoost * (c.boostBar || 0));
      const degPerSample = gas ? gas.deg : degPer * (ripple > 0.25 ? ripple : 0.25);
      const prevCrank = this.crankDeg;
      let nextCrank = prevCrank + degPerSample;
      if (nextCrank >= cycleDeg) {
        nextCrank -= cycleDeg;
        this.cycleCount++;
      }
      this.crankDeg = nextCrank;

      // Valves shutting: metal on metal, each at its own place in the cycle and not at the bang
      let landed = 0;
      if (hasMech && valveN > 0) {
        if (nextCrank < prevCrank) { for (; valveNext < valveN; valveNext++) if (valveDeg[valveNext] >= prevCrank) { landed += valveHit[valveNext]; if (lands !== null) this._land(valveNext); } valveNext = 0; }
        for (; valveNext < valveN && valveDeg[valveNext] < nextCrank; valveNext++) if (nextCrank < prevCrank || valveDeg[valveNext] >= prevCrank) { landed += valveHit[valveNext]; if (lands !== null) this._land(valveNext); } // one passed while nobody was listening does not land late
        const raw = landed; if (landed > 0) landed *= valveK * (0.5 + 0.9 * rnNow) * (0.8 + 0.4 * this._rand()) * VALVE_HIT * (gas && c.combustion !== 'diesel' ? 1 + (TICKS - 1) * idleAmt : 1); if (landed > 0) this.valveEnv = Math.min(1.5, this.valveEnv + c.valvetrainGain * (0.14 + 0.12 * idleAmt + 0.36 * rnNow * rnNow));
        if (raw > 0 && lands !== null) { const H = this.hitNow, a = headBank.m, b = this.lidBank.m, g = landed / raw; for (let j = 0; j < 4; j++) a[j * 6] += H[j] * g * a[j * 6 + 5]; b[0] += H[4] * g * b[5]; b[6] += H[5] * g * b[11]; H.fill(0); this.lidBank.quiet = false; } // each valve strikes the head, and the lid over it, at its own place
      }

      // Check cylinder firings & accumulate combustion + intake pulses
      let pulseSum = 0, intakeExc = 0;
      for (let i = 0; i < cylCount; i++) {
        const fireAng = fireAngs[i];
        const fired = nextCrank >= prevCrank
          ? (fireAng >= prevCrank && fireAng < nextCrank)
          : (fireAng >= prevCrank || fireAng < nextCrank);
        // once a cycle and no more: a cylinder whose timing wandered later just after it fired used to fire a second time
        if (fired && invAngle && this.cycleCount * cycleDeg + nextCrank - this.lastFire[i] > cycleDeg * 0.5) {
          this.lastFire[i] = this.cycleCount * cycleDeg + nextCrank;
          breath.take(this, c); if (breath.on) eff = breath.out;
          if (gas ? gas.burnt(i) : this._burns(i, rnNow, eff, mine ? 0 : this.sDmg, dead)) { this._scheduleCylinderFire(i, rnNow, eff, mine ? 0 : this.sDmg, mine ? 0 : this.sOverboost); T.burnt(this, i, rnNow, eff); } else this.cylMisfire[i] = 1;
        }

        if (hasInt) {
          let idiff = nextCrank - intAngs[i]; if (idiff < 0) idiff += cycleDeg;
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
            const at = u * (1 + this.cylSharp[i] * (1 - u)) * PULSE_MAX, ti = at < PULSE_MAX - 1 ? at | 0 : PULSE_MAX - 1, p0 = pulse[ti];
            let p = p0 + (pulse[ti + 1] - p0) * (at - ti); // between two entries: read in steps, a slow engine had a fine grit on every bang
            // Gentle breathy gas-puff texture (no gritty white buzz at low RPM)
            p *= this.cylAmp[i] * (1.0 + 0.05 * pNoise * c.bodyBright * (0.35 + 0.65 * rnNow));
            pulseSum += p; (two2 && banks[i] === 1 ? B : A).header.add((banks[i] === 1 ? dRunB : dRunA) * this.cylRun[i], p * invCylScale);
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
              const X = two2 && (this.popSide ^= 1) ? B : A; X.popEnv = Math.min(2.2, X.popEnv + this.popAmp[p]);
            }
          }
        }
      }

      // The push of each firing without its steady part: what shakes the hull, the shaft, the gears and the turbine
      const push = pulseSum * invCylScale; this.pulseAvg += (push - this.pulseAvg) * pulseA; const kick = push - this.pulseAvg;

      // ---- 2. Layer 0: the exhaust, or the two of them
      let exA = gas ? gas.o[0] : exhOn ? A.step(ek, wNoise, driveWg) : 0, exB = gas ? gas.o[1] : 0; if (gas && gas.e.p.lean) { exA *= 1.2; exB *= 0.72; } /* 4 dB between the near side and the far one: a guess, liked by ear */ if (gas && !two2) exA += exB;
      if (two2 && exhOn && !gas) exB = B.step(ek, wNoise, driveWg);
      if (hasScream) {
        this.howlNow += (this.howl - this.howlNow) * 0.002; const edge = fastTanh(((A.radLP + (two2 ? B.radLP : 0)) * 2.2 + (A.out + (two2 ? B.out : 0)) * 0.5) * 1.6);
        const howl = fastTanh((this.howlLo.step(edge) * 1.0 + this.howlHi.step(edge) * 0.85) * 1.5) * this.howlNow * 0.80;
        if (two2) { exA += howl * 0.5; exB += howl * 0.5; } else exA += howl;
      }

      // ---- 3. Layer 1: Exhaust Gas-Flow Turbulence / Rasp (pink noise!) + Approaching-Redline Edge. One wind, let through by whichever pipe is blowing
      let raA = 0, raB = 0;
      if (hasRasp) {
        const edgeGain = clamp((rnNow - 0.70) * 3.125, 0, 1.4), wind = this.raspBP.step(pNoise) * (0.22 + 0.88 * eff), edge = edgeGain > 0 ? this.raspEdgeBP.step(pNoise) * edgeGain * edgeGain * 0.78 * (0.4 + 0.6 * this.sThr) : 0;
        const aA = A.out < 0 ? -A.out : A.out; A.env += (aA - A.env) * (aA > A.env ? 0.05 : 0.006); const mA = A.env + aA * 0.35;
        if (two2) {
          const aB = B.out < 0 ? -B.out : B.out; B.env += (aB - B.env) * (aB > B.env ? 0.05 : 0.006); const mB = B.env + aB * 0.35;
          raA = (wind * (0.06 + 1.25 * (mA > 1.2 ? 1.2 : mA)) + edge * 0.5) * c.raspGain; raB = (wind * (0.06 + 1.25 * (mB > 1.2 ? 1.2 : mB)) + edge * 0.5) * c.raspGain;
        } else raA = (wind * (0.12 + 1.25 * (mA > 1.2 ? 1.2 : mA)) + edge) * c.raspGain;
      }

      // ---- 4. Layer 2: Helmholtz Intake Plenum + Bogging/Lugging Moan
      let sIntake = 0;
      if (gas) sIntake = gas.o[2];
      else if (hasInt) {
        const intNoise = this.intakeNoiseBP.step(pNoise) * this.sThr * (0.15 + 0.65 * rnNow);
        let gulp = 0; if (gas) this.gulpNow = 0; /* it takes its own breath */ else if (breath.rush > 0.002 || this.gulpNow > 0.002) { this.gulpNow += (breath.rush - this.gulpNow) * 0.004; gulp = this.gulpNow * (0.35 + 1.3 * pNoise); } // the box filling
        const intRes = this.intakeSVF.step(intakeExc * invCylScale * 0.65 + intNoise * 0.55 + gulp);
        const bogAmt = clamp((this.sLoad - 0.78) * 2.857, 0, 1) * clamp((peakRpm * 0.85 - rpmNow) / (peakRpm * 0.55), 0, 1) * this.sThr;
        sIntake = intRes * c.intakeHonk * 1.15 + (bogAmt > 0.005 ? this.intakeLugLP.low(intakeExc * 0.9 + bNoise * 0.3) * bogAmt * 0.85 : 0);
        if (gHiss) { sIntake += gAir[s & 7]; gWhite[s & 7] = wNoise; }
      }

      // ---- 5. Layer 3: Causal Forced Induction
      let sBoost = 0;
      if (hasTurbo && gBoost > 0.0001) {
        const targetShaft = isBeltDriven
          ? clamp(rnNow * 0.92 + 0.08 * this.sThr, 0, 1.2)
          : clamp(this.sBoost * 0.86 + this.sThr * rnNow * 0.22, 0, 1.2);
        this.turboShaft += (targetShaft - this.turboShaft) * (targetShaft > this.turboShaft ? alphaUp : alphaDown);
        const ts = this.turboShaft;

        if (wheel) { const w = this.turbo; w.step(kick, wNoise); const cool = 1 - 0.18 * (c.chargeCool || 0); sBoost += w.tone * c.whineGain * 0.42 * cool + (w.air * 0.9 * (1 + 0.45 * (c.chargeCool || 0)) + w.pipe * 0.9 + w.gone * 3) * c.airflowGain; } // src/turbo.js
        const rushAmt = isBeltDriven ? (0.15 + 0.85 * this.sThr) * rnNow : ts * (0.35 + 0.65 * this.sThr);
        if (!wheel) sBoost += this.turboRushBP.step(wNoise) * c.airflowGain * (1 + 0.45 * (c.chargeCool || 0)) * rushAmt * 0.45;

        if (hasVnt) {
          const vntAmt = c.vntIdleWhistle * (0.25 + 0.75 * (1 - ts * 0.55)) * (rnNow * 1.4 > 1 ? 1 : rnNow * 1.4);
          sBoost += this.turboVntBP.step(wNoise) * vntAmt * 0.55;
        }
        if (hasJet) {
          sBoost += this.jetRumbleLP.low(bNoise) * (0.2 + 0.8 * ts) * 0.85;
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

      if (hasBlower && gBoost > 0.0001) sBoost += this.blower.step(degPerSample, kick, wNoise) * 0.42; // src/blower.js

      // ---- 6. Layer 4: Mechanical & Valvetrain (dual-band cast-iron diesel knock + soft injector tick)
      let sMech = 0; if (gOn) { sMech = gOut[s & 7]; gPink[s & 7] = pNoise; }
      if (hasMech) {
        if (gas) sMech += gas.o[3];
        if (this.valveEnv > 0.002) {
          this.valveEnv *= decValve;
          sMech += this.valveBP.step(wNoise) * this.valveEnv * 0.10;
        }
        if (c.valvetrainGain > 0.01) {
          sMech += this.valveBP.step(wNoise) * c.valvetrainGain * rnNow * rnNow * 0.24;
          sMech += headBank.four((pNoise - bedLow) * G.shake * 0.600, (lands !== null ? 0 : landed) + G.headHit); if (!this.lidBank.quiet) sMech += this.lidBank.fade(); G.headHit = 0; bedLow += (pNoise - bedLow) * 0.09; // the head rings with every landing, and with what turns at the front of the engine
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
          const gp = this.gearPhase;
          const tooth = (fastSin(gp) * gearH1 + fastSin(gp * 2) * gearH2 + fastSin(gp * 3) * gearH3) * wob * clamp(1 + 0.6 * kick, 0.3, 1.8);
          let rough = 0; if (c.gearChatter > 0.02) { const m = 0.5 + 0.5 * fastSin(c.gearboxKind === 'belt' ? (this.beltPhase += degPerSample * degToRad * 3) : gp); if (this.beltPhase > TWO_PI) this.beltPhase -= TWO_PI; rough = this.gearBP.step(wNoise) * m * m * c.gearChatter * 1.1; }
          caseIn = (tooth + rough) * tqNorm * (0.22 + 0.78 * rnNow);
          sGear = caseIn * c.gearWhineGain * c.gearLevel * 0.32;
          caseIn *= c.gearWhineGain * 0.45;
        }
        if (this.rattleEnv > 0.002) { this.rattleEnv *= decRattle; caseIn += wNoise * this.rattleEnv * 0.85; }
        if (caseIn !== 0 || this.caseHit !== 0 || !this.caseBank.quiet) { sGear += this.caseBank.step(caseIn, this.caseHit) * 0.55; this.caseHit = 0; }
      }

      if (key.on) { const m = key.move; raA *= m; raB *= m; sBoost *= m; sGear *= m; sMech = sMech * m + key.sound(wNoise); } // what goes round falls silent as it stops; and the starter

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
          sDiag += this.rodBP.step(wNoise * 1.4 + 0.25) * this.rodEnv * 1.12;
        }
        if (this.sDmg > 0.58 && !dead && !mine) {
          const grind = (this.sDmg - 0.58) * 2.381;
          sDiag += this.grindBP.step(wNoise) * grind * grind * (0.25 + 0.75 * rnNow) * 0.48;
        }
        if (this.floatEnv > 0.002) {
          this.floatEnv *= decFloat;
          sDiag += this.valveBP.step(wNoise) * this.floatEnv * 0.55;
        }
      }

      if (T.on && hasDiag) { const io = T.io; io[0] = wNoise; io[1] = pNoise; io[2] = prevCrank; io[3] = nextCrank; io[4] = landed; T.step(this); sDiag += io[5]; }
      if (hasDiag && this.leakEnv > 0.002) { this.leakEnv *= decLeak; sDiag += this.leakBP.step(wNoise) * this.leakEnv * 0.42; }

      // ---- 9. Layer 7: Propeller Surface Chop, Cavitation & Missing-Blade Shudder
      let sProp = 0;
      if (hasProp && rpmNow > 120) {
        const bites = load && load.on; this.propPhase += bites ? load.turned * Math.PI : propDPhase; // one propeller: the blade that is heard going in is the blade the crank feels
        if (this.propPhase > TWO_PI) this.propPhase -= TWO_PI;
        const pierce = 4.0 * immNow * (1.0 - immNow);
        const vent = clamp((0.94 - immNow) * 1.538, 0, 1) * (immNow > 0.03 ? 1 : 0.15) * (0.3 + 0.7 * this.sThr);
        // each blade strikes the water by itself: a slap, the hollow behind it, and the metal ringing. A lost blade is a gap in the beat
        const turn = this.propPhase * 0.15915494 * bladeN, bi = (turn | 0) % bladeN, fr = turn - (turn | 0); let hit = 0;
        if (bi !== this.lastBlade) { this.lastBlade = bi; this.bladeAmp = bi < this.bladesLeft ? (bites ? load.bite[bi & 7] : this.bladeTrim[bi & 7] * (0.86 + 0.28 * this._rand())) : 0; hit = this.bladeAmp * pierce; this.shaftHit += hit * 0.05; this.hullHit += hit * 0.02 * c.propChopWeight; }
        const fall = 1 - fr, bpfPulse = this.bladeAmp * (fr < 0.09 ? fr * 11.1 : 1) * fall * fall * fall * 1.25;

        const chopLP = this.propChopLP.step(pNoise);
        const chopNoise = chopLP * bpfPulse * pierce * c.propChopWeight * (0.45 + 0.75 * this.sThr);
        const cavNoise = vent > 0.005 ? this.propCavHP.step(wNoise) * vent * (0.35 + 0.65 * bpfPulse) * cavBrightScale : 0;
        const metalRing = this.propBank.step(cavNoise * (0.10 + 0.9 * bladeWear), hit * (0.45 + 0.75 * this.sThr) * c.propChopWeight * 0.22);
        const shudder = missingBlade * (0.55 + 0.45 * sway) * (0.35 + 0.65 * immNow) * 0.62;
        const shudderThump = missingBlade === 0 ? 0 : (fastSin(this.propPhase) * 0.34 + fastSin(this.propPhase * 2) * 0.14) * (0.35 + 0.65 * immNow) * (0.4 + 0.6 * this.sThr);
        sProp = (chopNoise * 0.9 + cavNoise * 0.58 + metalRing + shudder * chopLP * 1.4 + shudderThump) * (bladeFrac > 0.2 ? bladeFrac : 0.2);
      }

      // ---- 10. Layer 8: Shaft Drag & Hull Modal Spray + Holed-Hull Gurgle
      let sHydro = 0, side = 0;
      if (hasHydro) {
        const speedNorm = clamp(this.sSpeed * 0.01923, 0, 1.35);
        const dragNorm = clamp(this.sShaftDrag * 0.0003125, 0, 1.4);
        const shaftNoise = !afloat ? 0 : this.shaftBP.step(pNoise) * c.shaftRoar * (0.25 * speedNorm + 0.75 * dragNorm) * (0.2 + 0.8 * immNow) * 0.62;
        const wetNorm = clamp(this.sWetLen * invHullWetDenom, 0.1, 1.3);
        const sprayRaw = !afloat ? 0 : this.hullSprayBP.step(wNoise) * speedCurveBlock * (0.35 + 0.65 * wetNorm) * 0.50;
        const hullRes = !afloat ? 0 : this.hullModal.step(sprayRaw + bNoise * speedNorm * 0.16) * c.hullBodyGain * 0.65;
        let gurgle = 0;
        if (gurgleActive) {
          this.gurglePhase += gurgleDPhase;
          if (this.gurglePhase > TWO_PI) this.gurglePhase -= TWO_PI;
          gurgle = this.gurgleBP.step(pNoise) * (0.45 + 0.55 * fastSin(this.gurglePhase)) * gAmtBlock;
        }
        // The shaft: a long tube with a joint at the engine that tugs twice a turn, ringing in its own metal (or bamboo), and whipping at one speed
        let tug = 0; if (!dead && this.drive > 0) { const half = this.propPhase > Math.PI ? 1 : 0; if (half !== this.jointHalf) { this.jointHalf = half; tug = (0.022 + 0.16 * Math.min(1, this.sLoad)) * (0.7 + 0.6 * this._rand()) * (1 + 2.2 * c.wearShaft); } }
        let ringS = this.shaftBank.step(kick * 0.5 * even + shaftNoise * 0.6, this.shaftHit + tug * even) * shaftGain * (1 + 1.6 * whirl * (0.6 + 0.4 * sway)); this.shaftHit = 0; ringS /= 1 + 2.2 * (ringS < 0 ? -ringS : ringS);
        const growl = c.wearShaft > 0.05 ? (this.growlLP += (pNoise - this.growlLP) * 0.05) * c.wearShaft * (0.5 + 0.5 * sway) * rnNow * 0.5 : 0;
        // The hull: the engine is bolted to it. Its firing, its knocks, the spray and every small wave go through the same planks
        let board = this.hullBank.step(kick * hullEng + sMech * 3.2 * c.hullRing + sprayRaw * 0.8 + ringS * 0.25, this.hullHit); this.hullHit = 0;
        board /= 1 + 1.5 * (board < 0 ? -board : board); // when the firing meets the hull's own note it drums, as real ones do at one engine speed: loud, never louder than the engine
        let buzz = 0; if (c.hullBuzz > 0.01) { const over = (board < 0 ? -board : board) - 0.12; buzz = this.buzzBP.step(over > 0 ? wNoise * (over > 0.5 ? 0.5 : over) : 0) * c.hullBuzz * 1.5; }
        sHydro = shaftNoise + sprayRaw * 0.58 + hullRes + gurgle + ringS + growl + board * 0.62 + buzz + whirl * sway * 0.03;
        if (sideOn) side = this.sprayBP2.step(this._signedRand()) * speedCurveBlock * 0.30;
      }

      // ---- Layer gains & metering
      const c0 = (exA + exB) * gExh;
      const c1 = (raA + raB) * gRasp;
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
      side += (((exA - exB) * gExh + (raA - raB) * gRasp) * exP - c2 * inP + c3 * bsP - c5 * gePan) * 0.42;
      let l = (drySum + side + spL) * gMaster;
      let r = (drySum - side + spR) * gMaster;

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
    this.meterSamples += numSamples; this.valveNext = valveNext; this.bedLow = bedLow;
  }
}

export { ENGINE_PROFILES };
