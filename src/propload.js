// THE PROPELLER, AS THE ENGINE FEELS IT. A longtail's propeller hangs on the end of three metres of bar about as thick as a thumb, and half of it is out of the water. Each blade comes round, goes in, bites, and
// comes out, and the bar twists and gives a little each time before the crank hears of it. src/gasengine.js asks this file, sample by sample, how hard the bar is holding the crank back.
//
//   bar        a spring between two flywheels, the engine and the propeller. Worked out from the parts: its thickness and length, the stiffness of steel, the spinning mass of the propeller in the catalogue, the gearing
//   bite       how hard the water holds the propeller altogether is the race's own: the load it reports, times what the engine can pull at those revs. This file only says how that is dealt out round one turn,
//              from how much of each blade is under water at each angle: plain geometry, for a straight blade that feels the water in proportion to the speed it is moving at, squared
//   roughness  no two bites are alike, and a slipping propeller has air round it and bites worse. Chosen, not measured
//   air        a propeller that slips draws air down to itself, and one that has just come back into the water brings some along. Its blades then lose their grip and find it again, all of them together, for a few
//              turns at a time. That real ones do is well known; how much and how long is chosen. It is most of what is heard, for a long thin bar hides single blades from a heavy engine very well
//   middle     the race has already worked out how the load changes the revs, with engine and propeller as one lump. So only what the lump leaves out is worked out here: the difference between the two ends of the
//              bar, and the difference between one part of a turn and the next. The average is the race's and stays the race's
//
// Left out: play in the couplings, the bar bending or whirling, the weight of the gears, and the teeth. None of it has been checked against a real longtail.
// Nothing here is heard by itself. It moves the crank, and the crank moves the bangs. Same seed, same sound; no memory is taken while it runs. The race never hears of any of it.
import { shaftOf } from './struct.js';

const DEG = Math.PI / 180, TAU = 2 * Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), num = (v, a, b, d) => (Number.isFinite(+v) && +v > 0 ? clamp(+v, a, b) : d);
/** Spinning mass, kg m2, of the catalogue's propellers (src/career.js, PROPS), for a boat that only names one. */
const DRY = { brass: 0.03, alloy: 0.02, tug: 0.09, weedless: 0.015, paddle: 0.06, cleaver: 0.02, mini: 0.005, chopper: 0.012, billet: 0.008 };
const STEEL_G = 79e9, STEEL = 7850;
const WET = 0.25;      // the water a propeller drags round with it when it is all under, as a share of its own spinning mass: an ordinary allowance for a ship's
const RING = 0.1;      // the bar's damping, a share of critical: the race's own figure (src/struct.js). With much less, a four ticking over at just the bar's own note shook like a broken gearbox
const SLAP = 0.35;     // a blade going in is hit harder than one coming out: chosen
const ROUGH = 0.10, SLIPS = 0.45; // how unlike one bite is to the next, running clean, and how much more when it slips: chosen
const CHORD = 1.37;    // width of all the blades together, in diameters (src/struct.js)
const SETTLE = 0.35;   // a blade has its full load after this much of its own width: chosen

const GUST = 0.4, GULP = 0.25, TURNS = 4; // how far a propeller in its own air loses and finds its grip; how long, s, it takes to be rid of the air it brought down with it; how many turns a pocket lasts: chosen
const PULLS = 0.15;    // of the engine's torque: until the water has once asked for this much, she is only sitting there ticking over, and nothing in this file is heard
const HOLD = 45;       // how firmly the crank is kept to the race's speed, 1/s: what is slower than about seven times a second is the race's business and what is quicker is this file's. Less so at low revs (all of it from 3500 up), or an engine ticking over would lose its lope. Chosen

const CS = new Float64Array(1026); for (let i = 0; i < 1026; i++) CS[i] = Math.cos(TAU * i / 1024);
/** How much of a blade's work is being done, 0 to 1, for a blade whose angle from straight down has this cosine, on a hub that is h radii under the surface (below 0: over it). Each part of a blade pulls by its distance from the hub, cubed. */
function under(cos, h) { let x; if (cos > 0) { if (h >= 0) return 1; x = -h / cos; if (x >= 1) return 0; x *= x; return 1 - x * x; } if (h <= 0) return 0; x = -h / cos; if (cos === 0 || x >= 1) return 1; x *= x; return x * x; }
/** The same, averaged round the turn, for 65 depths. */
const MEAN = new Float64Array(66); for (let i = 0; i < 66; i++) { let s = 0; for (let j = 0; j < 1024; j++) s += under(Math.cos(TAU * (j + 0.5) / 1024), Math.min(1, i / 32 - 1)); MEAN[i] = s / 1024; }

/** What the sound has to know about a boat's drive, from its spec. Everything as the propeller's end of the gears has it; k: N m for each radian of twist. */
export function driveOf(s, gear, dia, pitch, blades, len, redline, peakRpm, kw) {
  let best = 0; const pull = (r) => { const x = (r - peakRpm) / (redline * 0.9); return Math.max(0.15, 1 - 0.85 * x * x); }; for (let r = 500; r <= redline; r += 50) best = Math.max(best, pull(r) * r * TAU / 60);
  const Tpk = kw * 1000 / best, d = num(shaftOf(s, Tpk).coreD, 0.012, 0.08, 0.03), Ip = Math.PI * d ** 4 / 32; // the torque curve and the bar are the race's (src/sim.js, src/struct.js)
  return { Tpk, d, k: STEEL_G * Ip / len, J: num(s.propInertia, 0.001, 0.5, DRY[s.propId] || 0.02), Jbar: STEEL * Ip * len, gear, dia, pitch, blades, redline, peakRpm };
}
/** How often the bar rings, Hz, between a propeller this deep in the water (0 to 1) and an engine of J kg m2. */
export function ringOf(v, J, imm = 1) { const Jp = v.J * (1 + WET * imm) + v.Jbar / 3, Je = J * v.gear * v.gear; return Math.sqrt(v.k * (1 / Jp + 1 / Je)) / TAU; }

export class PropLoad {
  /** sr: how often step() is called. J: the engine's own spinning mass. rand: 0 to 1, the voice's own. */
  constructor(v, J, sr, rand) { this.key = JSON.stringify(v); this.v = v; this.Je = J; this.dt = 1 / sr; this.rand = rand; this.bite = new Float64Array(8); this.up = new Uint8Array(8); this.reset(); }
  reset() {
    this.on = false; this.z = this.u = this.S = this.Q = this.q = this.lag = this.mid = this.far = this.shift = this.turned = 0; this.phase = 0; this.bite.fill(1); this.up.fill(0);
    this.i1 = this.i2 = this.l1 = this.l2 = 0; this.h = -1; this.scale = 0; this.n = 3; this.left = 3; this.rough = this.air = this.gulp = this.gust = this.grip = 0; this.keep = this.kick = 0; this.beat = 0; this.hold = HOLD; this.slap = this.K = this.C = this.D = this.whole = this.six = 0; this.Jp = 1; this.soft = 1; this.pace = 1; this.trim = this.bite;
  }
  /** Every few samples: what the race says. dt: seconds since the last time. wet: there is a boat, and it is in a river. Before the propeller has first bitten the water this is not here at all, and the engine is as it was. */
  tell(dt, d, rpm, boost, lead) {
    const v = this.v, g = v.gear, imm = clamp(d.tImm, 0, 1), up = d.launched && d.drive > 0 && !d.blown && !d.stalled && !d.crashed && rpm > 200;
    if (!up) { if (this.on) this.reset(); return false; }
    if (!this.on) { if (!(imm > 0.001 && d.tWetLen > 0.01 && d.tLoad > PULLS)) return false; this.on = true; this.phase = (lead + 0.75) % 1; } // the same blade is the same blade in src/audio-dsp.js, where 0 is a blade lying level and going in
    if (this.beat++ & 3) return true; dt *= 4; // every fourth time is often enough for what follows
    const a = 1 - Math.exp(-dt / 0.008); this.i1 += (imm - this.i1) * a; this.i2 += (this.i1 - this.i2) * a; this.l1 += (d.tLoad - this.l1) * a; this.l2 += (this.l1 - this.l2) * a; // told in steps, sixty a second, it would hum at that; so they are rounded off
    const x = (rpm - v.peakRpm) / (v.redline * 0.9), slow = clamp(d.sSlow, 0.05, 2), s2 = slow * slow, i = this.i2; let pull = Math.max(0.15, 1 - 0.85 * x * x); if (rpm > v.redline) pull *= Math.max(0, 1 - (rpm - v.redline) / (0.3 * v.redline));
    // everything from here on is as the crank has it, through the gears. In slow motion the crank is told to turn slowly, so its swings are slowed alike: a torque counts by the square of that
    const Q = i > 0.004 ? this.l2 * v.Tpk * pull * (1 + 0.85 * boost) * s2 : 0, w = Math.max(200, rpm) * TAU / 60 * slow, Jp = (v.J * (1 + WET * i) + v.Jbar / 3) / (g * g), Jr = Jp * this.Je / (Jp + this.Je), stiff = this.dt * this.dt; let K = v.k / (g * g) * s2;
    if (K * stiff > 0.5 * Jr) K = 0.5 * Jr / stiff; // a bar too stiff for the sample rate. No boat in the catalogue has one
    const T = Q * this.Je / (this.Je + Jp); this.shift = (T / K - this.Q) * this.dt / dt; this.Q = T / K; // how far the bar is wound up on the average
    this.K = K; this.C = 2 * RING * Math.sqrt(K * Jr); this.Jp = Jp; this.D = Math.min(2 * Q / w, 0.3 * Jp / this.dt); // hold a propeller back and the water lets go of it: by the square of its speed
    const h = 2 * i - 1, m = (h + 1) * 32, j = m | 0, mean = MEAN[j] + (MEAN[j + 1] - MEAN[j]) * (m - j); this.h = h; this.n = clamp(d.blades | 0, 1, 6); this.left = clamp(d.bladesLeft | 0, 0, this.n);
    const slip = clamp(1 - d.sSpeed / Math.max(0.1, rpm / 60 / g * v.pitch), 0, 1), cut = 4 * i * (1 - i); this.rough = (ROUGH + SLIPS * slip) * Math.max(cut, 0.5 * slip) * (d.calm ? 0.3 : 1); this.slap = SLAP * cut;
    if (i < 0.08) this.gulp = 1; else this.gulp *= Math.exp(-dt * slow / GULP); this.air = GUST * Math.min(1, slip * Math.max(cut, 0.5 * slip) + 0.8 * this.gulp) * (d.calm ? 0.3 : 1); this.keep = Math.exp(-1 / (this.n * TURNS)); this.kick = Math.sqrt(3 * (1 - this.keep * this.keep)); // as many pockets as blades, each like the last
    this.scale = this.left > 0 ? Q / (this.left * Math.max(0.004, mean)) : 0; this.whole = Q; this.six = 1 / (360 * g); this.hold = HOLD * clamp(rpm * slow / 3500, 0.2, 1); this.soft = this.n * 0.7 / (SETTLE * 2 * CHORD); this.trim = d.bladeTrim; this.pace = 1 - Math.exp(-this.dt * slow / 0.3); return true;
  }
  /** One sample. six: how fast the race says the crank goes, degrees a second; w: how much faster it is going than that. How hard it is held back beyond what the race has counted, N m. */
  step(six, w) {
    const dt = this.dt; w *= DEG; this.z += (w - this.u) * dt - this.shift; const S = this.S = this.K * this.z + this.C * (w - this.u);
    const go = (six + this.u / DEG) * dt * this.six; this.turned = go > 0 ? go : 0; let p = this.phase + this.turned; if (p >= 1) p -= 1; this.phase = p;
    let q = 0; const n = this.n, h = this.h; if (this.scale > 0) for (let j = 0; j < n; j++) {
      let f = p - j / n; if (f < 0) f += 1; const x = f * 1024, i = x | 0, c = CS[i] + (CS[i + 1] - CS[i]) * (x - i);
      if (f > 0.5) { if (this.up[j] === 0) { this.up[j] = 1; this.bite[j] = this.trim[j] * (1 + this.rough * (2 * this.rand() - 1)); this.gust = this.keep * this.gust + this.kick * (2 * this.rand() - 1); } } else this.up[j] = 0; // at the top, going round again
      if (j < this.left) { const y = under(c, h); if (y > 0) q += y * this.bite[j] * (1 - this.slap * CS[(i + 768) & 1023]); }
    }
    this.grip += (this.gust * this.air - this.grip) * Math.min(1, this.turned * 6); q = q * this.scale * (this.grip > -1 ? 1 + this.grip : 0) - this.whole; this.lag += (q - this.lag) * Math.min(1, this.turned * TAU * this.soft); this.mid += (this.lag - this.mid) * this.pace;
    this.u += (S - (this.lag - this.mid) - this.D * this.u) / this.Jp * dt;
    // Pedal down, the engine's own torque jumps, and the race has counted that as well. Left to itself the crank would run up to a fifth away from the race's revs for half a second; it is brought back by how fast it strays and by how far
    this.far += w * dt; return S + this.Je * ((1.6 * this.hold - 9) * w + this.hold * this.hold * this.far);
  }
}
