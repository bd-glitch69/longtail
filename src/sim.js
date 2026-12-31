// LONG/TAIL race simulation. Side view only: surge (x), heave (y) and pitch. No roll, yaw or sway is modelled.
// Pure and deterministic: fixed 240 Hz step, seeded RNG, and only + - * / sqrt plus dmath's series trig (the Goblin Warz
// rule), so a seed and a launch tick give the same race on every device. No DOM in this file: it runs in node as well.
// Every coefficient here is a game approximation. None of it is engineering-validated.
import { RNG, hash32 } from './rng.js';
import { initStruct, structStep, stepDebris, structSummary } from './struct.js';
import { dsin, dcos, PI, TAU } from './dmath.js';
import { initHeat, resetHeat, heatStep, heatSummary } from './heat.js';
import { benchOf, engineOf, pull, DRIVE } from './dyno.js';
import { firing, reckon, turn, WORN } from './misfire.js';

export const DT = 1 / 240;
export const RHO = 1000, RHO_AIR = 1.2, G = 9.81;
export const NSEC = 24, FREEBOARD = 0.42;
export const WDX = 0.25;
const WAVE_C2 = 6.25, WAVE_DAMP = 0.7, CELL_MASS = 200;
const CN = 1.0, CS = 0.25, CLIN = 1500, CF = 0.005;
export const DEG = PI / 180;
export const STAGE_ANGLE = -7 * DEG;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------------------------------------------------------------- water: one height field per lane
export class Lane {
  constructor(x0, x1, seed, chop) {
    this.x0 = x0; this.n = Math.ceil((x1 - x0) / WDX) + 2;
    this.h = new Float64Array(this.n); this.v = new Float64Array(this.n);
    const r = new RNG(seed), amps = [0.035, 0.02, 0.011], lens = [11, 4.3, 1.9];
    this.w = lens.map((len, k) => { const kk = TAU / len; return { a: amps[k] * chop, k: kk, w: Math.sqrt(G * kk), p: r.range(0, TAU), dir: k === 1 ? -1 : 1 }; });
    this.sh = 0; this.sv = 0;
  }
  /** Surface height and vertical speed at x: ambient swell (analytic) plus the simulated disturbance field. */
  sample(x, t) {
    let h = 0, v = 0;
    for (let k = 0; k < 3; k++) { const w = this.w[k], ph = w.k * x - w.dir * w.w * t + w.p; h += w.a * dsin(ph); v -= w.dir * w.w * w.a * dcos(ph); }
    const f = (x - this.x0) / WDX; let i = Math.floor(f);
    if (i < 0) i = 0; else if (i > this.n - 2) i = this.n - 2;
    const fr = clamp(f - i, 0, 1);
    this.sh = h + this.h[i] * (1 - fr) + this.h[i + 1] * fr; this.sv = v + this.v[i] * (1 - fr) + this.v[i + 1] * fr;
    return this.sh;
  }
  push(x, dv) {
    const f = (x - this.x0) / WDX, i = Math.floor(f);
    if (i < 1 || i > this.n - 3) return;
    const fr = f - i; this.v[i] += dv * (1 - fr); this.v[i + 1] += dv * fr;
  }
  step(lo, hi) {
    const h = this.h, v = this.v, a = clamp(Math.floor((lo - this.x0) / WDX), 1, this.n - 2), b = clamp(Math.floor((hi - this.x0) / WDX), 1, this.n - 2);
    const k = WAVE_C2 / (WDX * WDX);
    for (let i = a; i <= b; i++) { const acc = k * (h[i - 1] - 2 * h[i] + h[i + 1]); v[i] = clamp(v[i] + (acc - WAVE_DAMP * v[i]) * DT, -5, 5); }
    for (let i = a; i <= b; i++) h[i] = clamp(h[i] + v[i] * DT, -0.7, 0.9);
  }
}

// ---------------------------------------------------------------- boat
/** What her engine pulls at full throttle with no boost, N m: by her own gas (src/dyno.js), or by the drawn hump the race used to run on, where there is no such curve or it is switched off. */
export function torqueNA(b, rpm) {
  const s = b.spec, B = b.bench; if (B && B.c) return pull(B.c, s.redline, rpm);
  const r = (rpm - s.peakTorqueRpm) / (s.redline * 0.9);
  let k = 1 - 0.85 * r * r; if (k < 0.15) k = 0.15;
  if (rpm > s.redline) k *= Math.max(0, 1 - (rpm - s.redline) / (0.3 * s.redline));
  return b.Tpk * k;
}
/** The most she pulls with no boost, and what her block holds: so many times that, by the figure on its card. */
export const topOf = (b) => (b.bench && b.bench.c ? b.bench.top : b.Tpk), holds = (b) => topOf(b) * b.spec.strength;

const PL = { thrust: 0, Q: 0, J: 0 };
/** A fully immersed propeller at engine rpm and advance speed Va: thrust (N), the torque the engine feels through any reduction (N m), advance ratio.
 *  Invented open-water curves: thrust falls to zero at J = 1.05 pitch/diameter; load rises with n^2 D^5. */
export function propLoad(s, rpm, Va, out) {
  const gr = s.gearRatio || 1, D = s.propDiameter, n = rpm / 60 / gr, pd = s.propPitch / D, J = Va / (Math.max(n, 1) * D), xj = J / (1.05 * pd);
  const kt0 = 0.125 + 0.1875 * pd, kt = Math.max(-0.3 * kt0, kt0 * (1 - xj)), kq = (0.006 + 0.032 * pd * pd) * Math.max(0.12, 1 - 0.78 * xj), D4 = D * D * D * D;
  out.thrust = RHO * kt * n * n * D4; out.Q = RHO * kq * n * n * D4 * D / gr; out.J = J; return out;
}

/** now: she is going to race and has to know what her engine pulls. Otherwise a page may be shown her first and told later (src/dyno.js: benchOf). */
export function buildBoat(spec, laneIdx, now) {
  const L = spec.hullLength, B = spec.beam || 1.05, ds = L / NSEC;
  const b = { spec, lane: laneIdx, L, ds, sx: [], sy: [], sb: [], sca: [], ssa: [],
    x: 0, y: 0, vx: 0, vy: 0, th: 0, om: 0, lean: 0, leanCmd: 0, alpha: STAGE_ANGLE, throttle: 0.1, rpm: 900, boost: 0, dmg: Math.min(0.99, spec.startDamage || 0),
    blown: false, stalled: false, crashed: false, status: '', waterAboard: 0, finished: false, finishT: 0, trapSpeed: 0, launched: false, launchT: 0, foul: false,
    wind: 0, dmgRev: 0, dmgBoost: 0, dmgWear: 0, cgx: 0, cgy: 0, M: 1, I: 1, Tpk: 1, bowX: 0, dist: 0, maxPitch: 0, minPitch: 0, maxSpeed: 0, maxRpm: 0, tele: {} };
  b.fb = spec.freeboard > 0 ? clamp(spec.freeboard, 0.2, 1.2) : FREEBOARD; // how high her sides are; the catalogue's hulls are all the same (src/hullwork.js makes others)
  // the shape of the bottom (src/hullwork.js). Without these she has the one every catalogue hull has: flat aft of the middle, a curve up to the bow, a stern half her width, no V
  const rockH = spec.noseRise > 0 ? clamp(spec.noseRise, 0.1, 2.5) : 0.3 + 0.04 * L, rk = Number.isFinite(spec.rocker) ? clamp(spec.rocker, -0.06, 0.3) : 0, tr = spec.transom > 0 ? clamp(spec.transom, 0.2, 1) : 0.5, dr = spec.deadrise > 0 ? clamp(spec.deadrise, 0, 30) : 0;
  b.vt = 0; b.vd = 0; if (dr) { const a = dr * DEG; b.vt = dsin(a) / dcos(a); b.vc = 1 / dcos(a); b.vk = 1 - 0.016 * dr; b.vs = 1 / (1 + dr / 20); b.vd = 0.5 * B * b.vt; b.fb += b.vd; } // slope of the V; its skin; how much less it lifts (after Savitsky); how much softer it lands (assumed); how deep it is
  b.keelY = (u) => { const w = (u - 0.5) / 0.5; return w > 0 ? rockH * w * w : rk ? rk * w * w : 0; };
  for (let i = 0; i < NSEC; i++) {
    const u = (i + 0.5) / NSEC, w = (u - 0.5) / 0.5;
    const m = w > 0 ? 2 * rockH * w / (0.5 * L) : rk ? 2 * rk * w / (0.5 * L) : 0, q = Math.sqrt(1 + m * m);
    b.sx.push(-L / 2 + u * L); b.sy.push(b.keelY(u)); b.sca.push(1 / q); b.ssa.push(m / q);
    const t = (u - 0.55) / 0.45;
    b.sb.push(B * (u < 0.55 ? tr + (1 - tr) * Math.min(1, u / 0.4) : Math.max(0.1, 1 - 0.9 * t * t)));
  }
  b.bowLX = L / 2; b.bowLY = b.keelY(1) + 0.25;
  b.xe = -L / 2 + clamp(spec.enginePos, 0.03, 0.9) * L;
  b.xd0 = b.xf = clamp(b.xe + 1.25, -L / 2 + 0.6, L / 2 - 1.6); if (spec.seatAt > 1.25) b.xd0 = clamp(b.xe + Math.min(spec.seatAt, 20), -L / 2 + 0.6, L / 2 - 1.6); // xf: where the engine's front comes to, wherever he sits
  b.mb = spec.ballast > 0 ? Math.min(spec.ballast, 400) : 0; b.xb = -L / 2 + clamp(Number.isFinite(spec.ballastAt) ? spec.ballastAt : 0.6, 0.04, 0.96) * L;
  b.cut = spec.limiter && spec.cutAt > 0 ? spec.redline * clamp(spec.cutAt, 0.5, 1.4) : spec.redline; // where her limiter cuts, and what the driver takes for the top: the redline, until somebody moves it
  b.up = b.xd0 > b.xf ? b.keelY(b.xd0 / L + 0.5) - b.keelY(b.xf / L + 0.5) : 0; b.yb = 0.15 + b.keelY(b.xb / L + 0.5); // up where the bow rises, the man and the sand are higher too
  b.leanMin = Math.max(-0.6, -L / 2 + 0.3 - b.xd0); b.leanMax = Math.min(1.0, L / 2 - 0.9 - b.xd0);
  b.pvx = b.xe - 0.45; b.pvy = 0.5;
  // torque scale so that the naturally aspirated power peak is the spec's kW
  b.Tpk = 1; let best = 0;
  for (let rpm = 500; rpm <= spec.redline; rpm += 50) { const p = torqueNA(b, rpm) * rpm * TAU / 60; if (p > best) best = p; }
  b.Tpk = spec.engineKw * 1000 / best;
  b.bench = benchOf(spec, now); // and from here on she pulls as her own gas does (src/dyno.js). Tpk stays what it was: the size her friction goes by
  massProps(b);
  return b;
}

/** How deep strip i of her bottom counts as being, d under the surface: up to the gunwale, and less for a V. */
export function dunk(b, i, d) { const FB = b.fb || FREEBOARD, dd = d < FB ? d : FB; if (!b.vt || dd <= 0) return dd; const ve = 0.5 * b.sb[i] * b.vt; return dd < ve ? dd * dd / (2 * ve) : dd - 0.5 * ve; }
function massProps(b) {
  const s = b.spec, mh = s.hullMass + b.waterAboard, me = s.engineMass, md = s.driverMass, xd = b.xd0 + b.lean, yd = 0.75 + b.up;
  if (b.mb) { // bags of sand on the floor
    const mb = b.mb, M = mh + me + md + mb, cx = (me * b.xe + md * xd + mb * b.xb) / M, cy = (mh * 0.18 + me * 0.8 + md * yd + mb * b.yb) / M; b.M = M; b.cgx = cx; b.cgy = cy;
    b.I = s.hullMass * b.L * b.L / 12 + mh * (cx * cx + (0.18 - cy) * (0.18 - cy)) + me * ((b.xe - cx) * (b.xe - cx) + (0.8 - cy) * (0.8 - cy) + 0.08) + md * ((xd - cx) * (xd - cx) + (yd - cy) * (yd - cy)) + mb * ((b.xb - cx) * (b.xb - cx) + (b.yb - cy) * (b.yb - cy)); return; }
  const M = mh + me + md, cx = (me * b.xe + md * xd) / M, cy = (mh * 0.18 + me * 0.8 + md * yd) / M;
  b.M = M; b.cgx = cx; b.cgy = cy;
  b.I = s.hullMass * b.L * b.L / 12 + mh * (cx * cx + (0.18 - cy) * (0.18 - cy)) + me * ((b.xe - cx) * (b.xe - cx) + (0.8 - cy) * (0.8 - cy) + 0.08)
    + md * ((xd - cx) * (xd - cx) + (yd - cy) * (yd - cy));
}

function stepBoat(b, lane, t, events) {
  const s = b.spec, T = b.tele, ds = b.ds, FB = b.fb, vt = b.vt, st = b.st; // st: structural bookkeeping, present only when the race has it switched on
  if (st) { st.fx.fill(0); st.fy.fill(0); }
  let c = dcos(b.th), sn = dsin(b.th);
  if (b.leanCmd !== b.lean || b.waterAboard > 0) { // the driver (or shipped water) moves the centre of gravity; the hull stays put
    const ox = b.x - (c * b.cgx - sn * b.cgy), oy = b.y - (sn * b.cgx + c * b.cgy);
    b.lean = b.leanCmd; massProps(b);
    b.x = ox + (c * b.cgx - sn * b.cgy); b.y = oy + (sn * b.cgx + c * b.cgy);
  }
  const M = b.M, I = b.I, cx = b.cgx, cy = b.cgy;
  let Fx = 0, Fy = -M * G, Tq = 0;
  let buoyT = 0, liftT = 0, dragT = 0, wetN = 0, frontWet = -1, slam = 0, aeroL = 0, copM = 0, cobM = 0, hullFx = 0;

  const pf = T.frontWet === undefined ? -1 : T.frontWet; // last tick's forward edge of the wetted bottom
  if (b.crashed) { // wreck: a damped floating lump (not the section model, which is only valid upright)
    if (b.wreckRpm === undefined) { b.wreckRpm = b.rpm; b.wreckThr = b.throttle; } // noted for the mending bill only: how fast the engine was turning as it went in. Not part of the state, changes nothing in the race
    lane.sample(b.x, t); const d = lane.sh - b.y, wet = d > -0.4 ? 1 : 0;
    Fy += clamp(d + 0.35, 0, 0.9) * M * G * 2.4 - b.vy * M * 4 * wet;
    Fx -= b.vx * Math.abs(b.vx) * 45 * wet + b.vx * 2;
    { const va = b.vx + b.wind; Fx -= 0.5 * RHO_AIR * 1.2 * 0.6 * s.hullLength * (s.beam || 1.05) * va * Math.abs(va); } // a tumbling hull meets the air like a plate (Cd 1.2 on six tenths of length x beam): before this a wreck off the water felt nothing
    b.om -= b.om * (wet ? 2.5 : 0.1) * DT;
    if (wet && Math.abs(b.vx) > 2) lane.push(b.x, -0.02 * b.vx);
    b.rpm = Math.max(0, b.rpm - 4000 * DT); b.boost *= 0.98; b.throttle = 0;
    T.thrust = 0; T.drag = b.vx * Math.abs(b.vx) * 45 * wet; T.imm = 0; T.load = 0; T.lift = 0; T.buoy = 0; T.wetLen = 0; T.slam = 0;
  } else {
    for (let i = 0; i < NSEC; i++) {
      const rx0 = b.sx[i] - cx, ry0 = b.sy[i] - cy, rx = c * rx0 - sn * ry0, ry = sn * rx0 + c * ry0;
      const px = b.x + rx, py = b.y + ry, ux = b.vx - b.om * ry, uy0 = b.vy + b.om * rx, bw = b.sb[i];
      const sp = sn * b.sca[i] + c * b.ssa[i], cp = c * b.sca[i] - sn * b.ssa[i], nx = sp, ny = -cp; // bottom's outward normal
      lane.sample(px, t); const d = lane.sh - py;
      if (d > 0) {
        const dd = d < FB ? d : FB; let de = dd, ww = bw; // how deep it is as a flat bottom would count it; how much of the width is wet
        if (vt) { const ve = 0.5 * bw * vt; if (dd < ve) { de = dd * dd / (2 * ve); const q = 1.5707963 * dd / ve; if (q < 1) ww = bw * q; } else de = dd - 0.5 * ve; } // a V goes in point first, and the water piles up its sides (Wagner)
        const fb = RHO * G * bw * de * ds * 0.72; Fy += fb; Tq += rx * fb; buoyT += fb; cobM += fb * px; // displaced water (section fullness 0.72)
        const uy = uy0 - lane.sv, un = ux * nx + uy * ny, spd = Math.sqrt(ux * ux + uy * uy), wetf = d < 0.05 ? d / 0.05 : 1;
        // planing/impact pressure on the bottom: 1/2 rho C (u.n)|u| per area, plus a linear heave damper
        // the pressure on a planing bottom peaks just behind where the water first meets it (the spray root), then falls away aft
        const lead = pf >= 0 ? pf - i : 99, peak = lead >= 0 && lead < 4 ? 1 + 1.6 * (1 - lead / 4) : lead < 0 ? 1 : 0.7;
        let fn = (0.5 * RHO * ww * ds * un * spd * (un > 0 ? CN * peak : CS) + CLIN * ww * ds * un) * wetf; if (vt) fn *= b.vk;
        const cap = -RHO * G * (dd + 0.05) * bw * ds * 2; if (fn < cap) fn = cap; // suction cannot exceed roughly the head of water
        const ut = ux * cp + uy * sp, ff = 0.5 * RHO * CF * ((vt ? ww * b.vc : bw) + 2 * dd) * ds * Math.abs(ut) * ut * wetf; // skin friction
        let fx = -nx * fn - cp * ff, fy = -ny * fn - sp * ff;
        if (d > FB) { // deck under: it ploughs and ships water
          const over = Math.min(d - FB, 0.4);
          fx -= 0.5 * RHO * 1.2 * bw * over * 0.5 * ux * Math.abs(ux) * (ds / 1.0);
          b.waterAboard += RHO * bw * ds * over * (0.4 + 0.15 * spd) * DT;
        }
        Fx += fx; Fy += fy; Tq += rx * fy - ry * fx; if (st) { st.fx[i] = fx; st.fy[i] = fy + fb; }
        liftT -= ny * fn; dragT -= fx; copM += -ny * fn * px; hullFx += fx;
        lane.push(px, ny * fn * DT / CELL_MASS); // the water is pushed down by what holds the hull up
        wetN++; frontWet = i; let pr = fn / (ww * ds); if (vt) pr *= b.vs; if (pr > slam) slam = pr;
      } else {
        const uax = ux + b.wind, un = uax * nx + uy0 * ny; // air under the hull (boat speed plus headwind): this is what blows a light boat over
        if (un > 0) { const fa = 0.5 * RHO_AIR * 2.0 * bw * ds * un * Math.sqrt(uax * uax + uy0 * uy0); Fx -= nx * fa; Fy -= ny * fa; Tq += rx * (-ny * fa) - ry * (-nx * fa); aeroL -= ny * fa; dragT += nx * fa; if (st) { st.fx[i] = -nx * fa; st.fy[i] = -ny * fa; } }
      }
    }
    const va = b.vx + b.wind, fAero = 0.5 * RHO_AIR * (0.28 + 0.42 * (s.beam || 1.05) + 0.6 * (FB - FREEBOARD) * (s.beam || 1.05)) * va * Math.abs(va); Fx -= fAero; dragT += fAero; // frontal area grows with the beam, and with sides higher than the usual

    // ---- propeller on the end of the long shaft
    const ca = dcos(b.alpha), sa = dsin(b.alpha);
    const plx = b.pvx - s.shaftLength * ca - cx, ply = b.pvy - s.shaftLength * sa - cy;
    const prx = c * plx - sn * ply, pry = sn * plx + c * ply, ppx = b.x + prx, ppy = b.y + pry;
    const ax = c * ca - sn * sa, ay = sn * ca + c * sa;
    const pvx = b.vx - b.om * pry, pvy = b.vy + b.om * prx;
    lane.sample(ppx, t);
    const depth = lane.sh - ppy, D = s.propDiameter, R = D / 2, imm = clamp((depth + R) / D, 0, 1);
    const Va = pvx * ax + pvy * ay; propLoad(s, b.rpm, Va, PL);
    const vent = imm * Math.sqrt(imm), J = PL.J; let thrust = PL.thrust * vent, Q = PL.Q * vent; if (st) { thrust *= st.drive; Q *= st.drive; } // a lost blade or a broken shaft drives less, or nothing // scaled by how much of the disc is in the water
    Fx += ax * thrust; Fy += ay * thrust; Tq += prx * (ay * thrust) - pry * (ax * thrust);
    const Limm = depth > 0 ? clamp(depth / Math.max(0.1, ay), 0, s.shaftLength) : 0; // wetted shaft runs from the surface to the hub (not to the blade tips)
    let fShaft = 0.5 * RHO * (s.shaftCd === undefined ? 0.6 : s.shaftCd) * (0.03 * Limm * Math.max(0.1, ay) + (imm > 0 ? 0.002 : 0)) * pvx * Math.abs(pvx); // shaft and skeg, by the height they present to the flow
    if (st) fShaft *= st.tail; // the tail is gone
    Fx -= fShaft; Tq += pry * 0.8 * fShaft; dragT += fShaft;
    if (imm > 0) lane.push(ppx - 0.7, Math.abs(thrust) * DT / CELL_MASS * 0.7); // rooster tail

    // ---- engine, turbo, stress
    const alive = !b.blown && !b.stalled;
    let thr = b.throttle; const cut = s.limiter && b.rpm > b.cut; if (cut || !alive) thr = 0;
    const fric = b.Tpk * (0.05 + 0.09 * b.rpm / s.redline);
    if (s.boostBar > 0) {
      const flow = b.rpm * (0.35 + 0.65 * thr), tg = alive ? clamp((flow - 0.55 * s.spoolRpm) / (0.55 * s.spoolRpm), 0, 1) * (0.15 + 0.85 * thr) * s.boostBar : 0;
      const tau = tg > b.boost ? Math.max(0.05, s.turboLag) : 0.2 * s.turboLag + 0.05; b.boost += (tg - b.boost) * DT / tau;
    } else b.boost = 0;
    const ht = b.ht; // heat bookkeeping (src/heat.js), present only when the race has it switched on
    let tGross = torqueNA(b, b.rpm) * (1 + 0.85 * b.boost) * thr; const F = b.fire; let got = 1; // a worn or hurt engine is down on power: up to 30% at the point of failure
    if (F) { if (F.seen < 0 || b.dmg - F.seen > 0.001) { F.seen = b.dmg; reckon(F, b.dmg, b.dmgRev, b.dmgBoost); } tGross *= F.dull; got = turn(F, b.rpm * 6 * DT * F.spin); } else tGross *= 1 - WORN * b.dmg; // and it comes out of particular bangs: the ones that are not heard (src/misfire.js)
    if (ht) tGross *= ht.pw; // and so is a hot one: up to a quarter
    let Te = alive ? tGross * got - fric : -fric * 4;
    if (alive && b.rpm < 850) Te += Math.min(b.Tpk * 0.6, (850 - b.rpm) * 0.4);
    b.rpm = Math.max(0, b.rpm + (Te - Q) / s.inertia * DT * 60 / TAU);
    if (alive) {
      const over = b.rpm / s.redline - 1; if (over > 0) { const d1 = (over * over * 40 + over * 1.5) * DT / s.strength; b.dmg += d1; b.dmgRev += d1; }
      if (b.rpm > 0.9 * s.redline) { b.dmg += 0.003 * thr * DT / s.strength; b.dmgWear += 0.003 * thr * DT / s.strength; } // ordinary fatigue from being held flat out near the redline
      const q = tGross / holds(b); if (q > 1) { b.dmg += (q - 1) * (q - 1) * 4 * DT; b.dmgBoost += (q - 1) * (q - 1) * 4 * DT; }
      if (ht) { const dh = heatStep(b, ht, tGross * got, fric, thr, va, true); if (dh > 0) b.dmg += dh; if (ht.seized) b.dmg = 1; } // past its hot line an engine wears by heat alone, and far enough past it seizes
      if (b.dmg >= 1) { const hot = ht && (ht.seized || (ht.dmg > b.dmgRev && ht.dmg > b.dmgBoost && ht.dmg > b.dmgWear)); b.blown = true; b.status = hot ? (ht.seized ? 'ENGINE SEIZED' : 'ENGINE COOKED') : 'ENGINE BLOWN'; events.push(hot ? { type: 'blow', boat: b.lane, heat: true } : { type: 'blow', boat: b.lane }); }
      else if (b.rpm < 300) { b.stalled = true; b.status = 'STALLED'; events.push({ type: 'stall', boat: b.lane }); }
    }
    else if (ht) heatStep(b, ht, 0, fric, 0, va, false); // a dead engine still cools
    if (ht) { T.temp = ht.Tm; T.cool = ht.Tc; T.egt = ht.Tg; T.hotx = ht.x; }
    T.thrust = thrust; T.drag = dragT; T.imm = imm; T.depth = depth; T.load = clamp(Q / Math.max(1, torqueNA(b, b.rpm) * (1 + 0.85 * b.boost)), 0, 2);
    T.lift = liftT; T.buoy = buoyT; T.aeroLift = aeroL; T.wetLen = wetN * ds; T.frontWet = frontWet; T.slam = slam; T.J = J; T.kw = Te * b.rpm * TAU / 60000;
    T.torque = Te; T.propQ = Q; T.propX = ppx; T.propY = ppy; T.cut = cut;
    if (st) { st.c = c; st.sn = sn; st.om = b.om; st.prx = prx; st.pry = pry; st.ax = ax; st.ay = ay; st.thrust = thrust; st.fShaft = fShaft; st.Limm = Limm; st.plT = PL.thrust; st.plQ = PL.Q; st.imm = imm; st.Q = Q; st.fAero = fAero; st.slam = slam; st.pmean = wetN > 0 ? (liftT + buoyT) / (wetN * ds * (s.beam || 1.05)) : 0; }
    T.copX = Math.abs(liftT) > 1 ? copM / liftT : b.x; T.cobX = buoyT > 1 ? cobM / buoyT : b.x; T.hullFx = hullFx; T.thrX = ax * thrust; T.thrY = ay * thrust; T.shaftDrag = fShaft; T.aeroDrag = fAero;
  }
  const ax0 = Fx / M;
  b.vx += ax0 * DT; b.vy += Fy / M * DT; b.om += Tq / I * DT;
  b.x += b.vx * DT; b.y += b.vy * DT; b.th += b.om * DT;
  T.accel = ax0 / G; T.speed = b.vx; T.pitch = b.th / DEG;
  if (st && !b.crashed) structStep(b, st, ax0, Fy / M, Tq / I, t, events);
  if (!b.crashed) {
    if (b.th > 1.35 || b.th < -1.0) { b.crashed = true; b.status = b.th > 0 ? 'BLOWN OVER' : 'STUFFED'; events.push({ type: 'crash', boat: b.lane }); }
    else if (b.waterAboard > 0.6 * (s.hullMass + s.engineMass + s.driverMass + b.mb)) { b.crashed = true; b.status = 'SWAMPED'; events.push({ type: 'crash', boat: b.lane }); }
    if (b.th > b.maxPitch) b.maxPitch = b.th; if (b.th < b.minPitch) b.minPitch = b.th;
    if (b.vx > b.maxSpeed) b.maxSpeed = b.vx; if (b.rpm > b.maxRpm) b.maxRpm = b.rpm;
  }
  c = dcos(b.th); sn = dsin(b.th);
  b.bowX = b.x + c * (b.bowLX - b.cgx) - sn * (b.bowLY - b.cgy);
}

// ---------------------------------------------------------------- driver: the same controls for everyone
const num = (x, d) => (typeof x === 'number' && x === x ? x : d);
/** A reaction's luck, seconds: a steady driver's stay close together. */
export const spread = (j, steady) => 0.045 + (j - 0.045) * (1.8 - 1.4 * num(steady, 0.7));
export class Driver {
  /** steady: how alike his runs are. care: how he treats an engine. The day he is having comes from the race's seed and his lane, never from who he is up against. level: a test run, where he is his usual self. */
  constructor(spec, seed = 1, lane = 0, level = false) {
    const r = new RNG(hash32('driver', seed, level ? 0 : lane)), day = () => (level ? 0 : (r.next() + r.next() + r.next()) / 1.5 - 1), slack = 1 - clamp(num(spec.steady, 0.7), 0, 1); // most days are near the middle, a few are not
    const mood = day(); this.day = level ? null : 0.6 * slack * mood; this.skill = clamp(spec.skill + (this.day || 0), 0, 1); this.reck = clamp(spec.reckless + 0.35 * slack * day(), 0, 1);
    this.care = clamp(num(spec.care, 0.5), 0, 1); this.shake = 2.6 * DEG * slack * (1 - mood) * (1 - mood); this.p1 = r.next() * TAU; this.p2 = r.next() * TAU; this.k = 0; // an unsteady hand on the tiller: the propeller wanders about its depth. Not on a good day, and twice over on a bad one
    this.n = Math.max(1, Math.round((0.04 + 0.14 * (1 - this.skill)) / DT)); // what he sees is this many ticks old
    this.bth = new Float64Array(this.n); this.bom = new Float64Array(this.n); this.brpm = new Float64Array(this.n); this.bimm = new Float64Array(this.n);
    this.i = 0; this.adj = 0; this.thrT = 0; this.shaftT = STAGE_ANGLE; this.leanT = 0;
  }
  step(b) {
    const s = b.spec, T = b.tele, i = this.i, sk = this.skill, rk = this.reck, kind = this.care - 0.5;
    const th = this.bth[i], om = this.bom[i], rpm = this.brpm[i] || b.rpm, imm = this.bimm[i];
    this.bth[i] = b.th; this.bom[i] = b.om; this.brpm[i] = b.rpm; this.bimm[i] = T.imm || 0; this.i = (i + 1) % this.n;
    let thrT, shaftT, leanT;
    if (b.crashed) return;
    if (!b.launched) { // staging: prop held clear of the water, engine held at launch revs
      shaftT = STAGE_ANGLE; leanT = 0;
      thrT = clamp(0.06 + (s.redline * (0.45 + 0.3 * rk) - rpm) / s.redline * 2, 0, 0.6);
    } else if (b.finished || b.blown || b.stalled || (b.st && b.st.drive === 0)) { thrT = 0; shaftT = STAGE_ANGLE; leanT = 0; }
    else {
      if (imm < 0.85) this.adj += (0.85 - imm) * 25 * DEG * DT * (0.5 + sk); else if ((T.depth || 0) > 0.9 * s.propDiameter) this.adj -= Math.min(12, 40 * ((T.depth || 0) / s.propDiameter - 0.9)) * DEG * DT * (0.5 + sk);
      this.adj = clamp(this.adj, -8 * DEG, 14 * DEG);
      { const t = this.k++ * DT; shaftT = s.shaftAngle * DEG + this.adj + this.shake * (0.6 * dsin(3.3 * t + this.p1) + 0.4 * dsin(9 * t + this.p2)); }
      const e = th - (1.2 + 2 * rk) * DEG;
      leanT = (5 + 5 * sk) * e + (0.6 + 1.0 * sk) * om;
      const liftAt = (8 + 10 * rk) * DEG, pred = th + om * (0.15 + 0.25 * sk);
      thrT = 1; if (pred > liftAt) thrT = clamp(1 - (pred - liftAt) / (7 * DEG), 0, 1);
      const lim = b.cut * (0.95 + 0.08 * rk - 0.02 * kind); if (rpm > lim) thrT *= clamp(1 - (rpm - lim) / (0.05 * b.cut), 0.05, 1);
      if (imm < 0.25) thrT *= clamp(0.35 + 0.65 * rk - 0.4 * kind, 0.2, 1);
      { const calm = 0.22 + 0.6 * sk, w = om < 0 ? -om : om; if (w > calm) thrT *= clamp(1 - (w - calm) / 0.5, 0.35, 1); } // a hull pitching faster than he is used to makes him lift: skill is how much he can sit through
      { const hot = Math.max(0.1, 0.3 + 1.2 * rk - 0.8 * kind); if (b.ht && b.ht.x > hot) { thrT *= clamp(1 - (b.ht.x - hot) * 0.8, 0.45, 1); b.ht.lift += DT; } } // he has a gauge too: a careful driver eases a hot engine, a reckless one reads it afterwards
      { const ache = 0.95 - 0.55 * this.care; if (b.dmg > ache) thrT *= clamp(1 - (b.dmg - ache) * 2, 1 - 0.5 * this.care, 1); } // he hears it going: one who cares for engines nurses it to the line, one who does not finds out with everybody else
    }
    this.thrT = thrT; this.shaftT = shaftT; this.leanT = leanT = clamp(leanT, b.leanMin, b.leanMax);
    b.throttle += clamp(thrT - b.throttle, -10 * DT, (5 - 2 * kind) * DT); // how hard he snaps it open is what the shaft feels
    b.alpha += clamp(shaftT - b.alpha, -(35 + 35 * sk) * DEG * DT, (35 + 35 * sk) * DEG * DT);
    { const lr = (0.9 + 1.4 * sk) * DT; b.leanCmd = b.lean + clamp(leanT - b.lean, -lr, lr); } // how fast he can throw his weight forward is skill
  }
}

// ---------------------------------------------------------------- race
/** How boats are put on the line: 2 since 22 December 2026. A kept race carries this number, and one without it is run again with opts.dunk (or a pair of them, one for each lane), so that it ends as it did. */
export const START = 2, dunked = (v) => (v >= 2 ? undefined : true);
// The crew have hold of her until the driver goes: they keep her bow down, her stern up and the worst of the water out. A boat that lies well by herself never feels them, and no race with one in it is changed.
// Before 31 December 2026 they only kept her from drifting, and a boat with too much engine too far back went over backwards on the line. Now she waits for the green to do it.
const HOLD = { up: 0.3, down: -0.22, wet: 0.25 };
function steady(b) {
  const c0 = dcos(b.th), s0 = dsin(b.th), bx = b.x + c0 * (b.bowLX - b.cgx) - s0 * (b.bowLY - b.cgy), th = clamp(b.th, HOLD.down, HOLD.up); if (th !== b.th) { b.th = th; if (th > 0 ? b.om > 0 : b.om < 0) b.om = 0; const c = dcos(th), s = dsin(th); b.x = bx - c * (b.bowLX - b.cgx) + s * (b.bowLY - b.cgy); b.bowX = bx; b.held = true; }
  const most = HOLD.wet * (b.spec.hullMass + b.spec.engineMass + b.spec.driverMass + b.mb); if (b.waterAboard > most) { b.waterAboard = most; b.held = true; }
}

export function createRace(opts) {
  const distance = opts.distance || 200, seed = opts.seed === undefined ? 1 : opts.seed, chop = opts.chop === undefined ? 1 : opts.chop;
  const rng = new RNG(hash32('longtail', seed));
  const thermal = opts.thermal === undefined ? opts.specs.some((s) => s && s.heat) : !!opts.thermal; // heat is on when the race says so, or when either boat brings its cooling with it: then both are under it
  const race = { opts, distance, seed, thermal, t: 0, tick: 0, phase: 'staging', events: [], boats: [], drivers: [], lanes: [], result: null,
    lights: { stage: true, amber: 0, green: false, red: [false, false] }, x0: -45, x1: distance + 260 };
  race.marks = [20, 50, 100, 200, 300, 400, 600, 800, 1000, 1200, 1400].filter((m) => m < distance);
  race.limit = opts.limit > 0 ? opts.limit : distance > 400 && distance <= 5000 ? 90 + (distance - 400) * 0.025 : 90; // seconds after green until whoever is still out there is called in: 120 for the mile
  const ts = 1.2 + rng.range(0, 1.3);
  race.tree = { start: ts, green: ts + 1.5 };
  const who = (k) => (opts.mirror ? 1 - k : k); /* mirror: the same race seen from the other bank. Two devices race each other with each player's own boat in the near lane, and the luck stays with the boat (src/duel.js) */
  for (let k = 0; k < 2; k++) {
    race.lanes.push(new Lane(race.x0, race.x1, hash32('lane', seed), chop)); // the same swell in both lanes: neither is favoured
    const b = buildBoat(opts.specs[k], k, true); if (DRIVE.gas) b.fire = firing(engineOf(opts.specs[k]), new RNG(hash32('fire', seed, opts.together ? 0 : who(k)))); b.wind = opts.wind || 0; if (opts.structural) { b.st = initStruct(b); b.st.measure = opts.structural === 'measure'; } if (thermal) b.ht = initHeat(b, opts.hour); race.boats.push(b); race.drivers.push(new Driver(opts.specs[k], seed, who(k), !!opts.together));
  }
  // the opponent's reaction comes from his skill, his nerve and the seed; a reckless driver guesses the green and may jump it
  const d1 = race.drivers[1];
  race.aiRT = Math.max(0.12, 0.13 + (1 - d1.skill) * 0.3 + spread(rng.range(-0.03, 0.12), opts.specs[1].steady) - (d1.reck > 0.8 ? 0.05 : 0)); // nobody reacts in under 0.12 s
  { const guess = rng.next(), early = rng.range(0.02, 0.2); if (d1.reck > 0.8 && guess < 0.08) race.aiRT = -early; } // one start in twelve, a reckless driver goes on a guess and is early
  race.autoRT = [opts.playerRT, opts.aiRT !== undefined ? opts.aiRT : race.aiRT];
  // let each boat find its waterline, then put its bow on the line
  for (let k = 0; k < 2; k++) {
    const b = race.boats[k], ev = [];
    b.y = 0.1;
    // She is set down from below her waterline and bobs up to it. What came over her sides on the way is not hers to carry: she is baled until she lies still, and the last half second is her own.
    // opts.dunk: as it was before 22 December 2026, when nearly every boat started with it aboard (five to ninety kilos). Only a race recorded then asks for it (START below).
    for (let i = 0; i < 720; i++) { race.drivers[k].step(b); stepBoat(b, race.lanes[k], 0, ev); b.vx = 0; b.vy *= 0.985; b.om *= 0.985; if (!opts.alone) steady(b); if (i < 600 && !(opts.dunk === true || (opts.dunk && opts.dunk[k]))) b.waterAboard = 0; }
    b.x -= b.bowX; b.bowX = 0; b.vx = 0; b.maxPitch = b.th; b.minPitch = b.th; b.maxSpeed = 0; b.maxRpm = 0; b.restPitch = b.th; b.restY = b.y; b.splits = []; b.nextSplit = 0;
    race.lanes[k].h.fill(0); race.lanes[k].v.fill(0);
    if (b.ht) resetHeat(b.ht);
    if (b.status) b.preFail = true;
    if (b.st) { b.st.on = true; b.st.start = { hull: b.st.hull, skin: b.st.skin, shaft: b.st.shaft, prop: b.st.prop }; }
  }
  return race;
}

function launch(race, k) {
  const b = race.boats[k]; if (b.launched) return;
  b.launched = true; b.launchT = race.t; b.rt = race.t - race.tree.green;
  if (race.opts.together && b.fire) { b.fire.deg = b.fire.next = b.fire.owed = 0; b.fire.rng = new RNG(hash32('fire', race.seed, 'go')); } // the two of a test run count their bangs from the same moment, and miss the same ones
  if (b.rt < 0) { b.foul = true; race.lights.red[k] = true; race.events.push({ type: 'foul', boat: k }); }
  race.events.push({ type: 'launch', boat: k });
}

/** One 240 Hz tick. playerLaunch: the player pressed the button on this tick. */
export function stepRace(race, playerLaunch) {
  const t = race.t, tr = race.tree, L = race.lights;
  if (race.phase === 'staging' && t >= tr.start) { race.phase = 'tree'; }
  if (race.phase === 'tree') {
    const a = Math.min(3, 1 + Math.floor((t - tr.start) / 0.5));
    if (a !== L.amber) { L.amber = a; race.events.push({ type: 'amber', n: a }); }
    if (t >= tr.green) { race.phase = 'running'; L.green = true; L.amber = 0; race.events.push({ type: 'green' }); }
  }
  if (race.phase !== 'staging') {
    if (playerLaunch || race.tick === race.opts.playerLaunchTick) launch(race, 0); if (race.tick === race.opts.foeLaunchTick) launch(race, 1);
    if (race.opts.together) { if (race.boats[0].launched) launch(race, 1); } // test runs only (src/baseline.js): the far lane leaves on the near lane's tick
    for (let k = 0; k < (race.opts.together ? 1 : 2); k++) if (race.autoRT[k] !== undefined && !race.boats[k].launched && t >= tr.green + race.autoRT[k] - 1e-9) launch(race, k);
  }
  let lo = 1e9, hi = -1e9;
  for (let k = 0; k < 2; k++) {
    const b = race.boats[k];
    race.drivers[k].step(b);
    stepBoat(b, race.lanes[k], t, race.events);
    if (!b.launched) { b.x -= b.vx * DT; b.bowX -= b.vx * DT; b.vx = 0; if (!race.opts.alone && !b.crashed) steady(b); } // the crew hold the boat on the line until the driver goes
    b.dist = b.bowX;
    if (b.launched && b.nextSplit < race.marks.length && b.bowX >= race.marks[b.nextSplit]) { b.splits.push({ m: race.marks[b.nextSplit], t: t + DT - b.launchT, v: b.vx }); b.nextSplit++; }
    if (!b.finished && b.launched && b.bowX >= race.distance) {
      b.finished = true; b.finishT = t + DT; b.trapSpeed = b.vx; b.et = b.finishT - b.launchT;
      const o = race.boats[1 - k]; if (!o.finished) b.leadM = race.distance - o.bowX;
      race.events.push({ type: 'finish', boat: k });
    }
    if (b.x < lo) lo = b.x; if (b.x > hi) hi = b.x;
    if (b.st) for (const d of b.st.debris) stepDebris(d, race.lanes[k], t);
  }
  const A = race.lanes[0], B = race.lanes[1];
  A.step(lo - 45, hi + 25); B.step(lo - 45, hi + 25);
  if (!race.opts.noWake) { // a little of each lane's wake reaches the other (not in test runs: it was worth up to 0.6 s to one boat)
    const a = clamp(Math.floor((lo - 45 - A.x0) / WDX), 1, A.n - 2), z = clamp(Math.floor((hi + 25 - A.x0) / WDX), 1, A.n - 2), kc = 0.5 * DT;
    for (let i = a; i <= z; i++) { const d = (A.h[i] - B.h[i]) * kc; A.h[i] -= d; B.h[i] += d; }
  }
  race.t = t + DT; race.tick++;
  if (race.phase === 'running' && !race.result) {
    let done = true;
    for (let k = 0; k < 2; k++) { const b = race.boats[k]; if (!(b.finished || b.crashed || ((b.blown || b.stalled || (b.st && b.st.drive === 0)) && b.vx < 1.5))) done = false; }
    if (done || race.t > tr.green + race.limit) finishRace(race);
  }
}

function finishRace(race) {
  const [a, b] = race.boats, res = { winner: -1, reason: '', marginS: 0, marginM: 0, boats: [] };
  for (const x of race.boats) res.boats.push({ name: x.spec.name, rt: x.launched ? x.rt : null, et: x.finished ? x.et : null, total: x.finished ? x.finishT - race.tree.green : null,
    trap: x.finished ? x.trapSpeed : null, status: x.finished ? (x.status || 'FINISHED') : (x.status || 'DNF'), foul: x.foul, dist: Math.min(race.distance, x.bowX),
    day: race.drivers[x.lane].day, splits: x.splits, maxPitch: x.maxPitch / DEG, minPitch: x.minPitch / DEG, maxSpeed: x.maxSpeed, maxRpm: x.maxRpm, dmg: x.dmg, struct: x.st ? structSummary(x.st) : undefined, heat: x.ht ? heatSummary(x.ht) : undefined });
  if (a.foul && b.foul) { res.winner = a.launchT < b.launchT || (a.launchT === b.launchT && !race.opts.mirror) ? 1 : 0; res.reason = 'both jumped: the first to jump loses'; }
  else if (a.foul || b.foul) { res.winner = a.foul ? 1 : 0; res.reason = 'red light'; }
  else if (a.finished && b.finished) { res.winner = a.finishT < b.finishT || (a.finishT === b.finishT && !race.opts.mirror) ? 0 : 1; res.marginS = Math.abs(a.finishT - b.finishT); res.marginM = race.boats[res.winner].leadM || 0; res.reason = 'at the line'; }
  else if (a.finished || b.finished) { res.winner = a.finished ? 0 : 1; res.reason = 'the other boat did not finish'; res.marginM = race.distance - race.boats[1 - res.winner].bowX; }
  else if (Math.abs(a.bowX - b.bowX) > 0.01) { res.winner = a.bowX > b.bowX ? 0 : 1; res.reason = 'neither finished: on distance'; res.marginM = Math.abs(a.bowX - b.bowX); }
  else res.reason = 'no result';
  race.result = res; race.phase = 'done'; race.events.push({ type: 'result' });
}

export function stateHash(race) {
  const p = [race.tick];
  for (const b of race.boats) { p.push(b.x, b.y, b.vx, b.vy, b.th, b.om, b.rpm, b.boost, b.dmg, b.alpha, b.lean); if (b.st) p.push(b.st.hull, b.st.skin, b.st.shaft, b.st.tube, b.st.prop, b.st.drive, b.st.tail, b.waterAboard); if (b.ht) p.push(b.ht.Tg, b.ht.Tm, b.ht.Tc, b.ht.lost); }
  return hash32(...p).toString(16);
}

/** Run a whole race with no screen. opts.playerRT is the player's reaction in seconds after green (negative = jump). */
export function runHeadless(opts) {
  const o = Object.assign({ playerRT: 0.2 }, opts), race = createRace(o), trace = [];
  const every = opts.traceEvery || 0;
  let guard = 240 * (race.limit + 30);
  while (!race.result && guard-- > 0) {
    stepRace(race, false);
    if (every && race.tick % every === 0) trace.push(race.boats.map((b) => ({ t: race.t, x: b.bowX, v: b.vx, th: b.th / DEG, rpm: b.rpm, imm: b.tele.imm, thr: b.throttle, thrust: b.tele.thrust, drag: b.tele.drag, boost: b.boost, y: b.y, wet: b.tele.wetLen, lean: b.lean, al: b.alpha / DEG, tm: b.ht ? b.ht.Tm : undefined, tc: b.ht ? b.ht.Tc : undefined, egt: b.ht ? b.ht.Tg : undefined })));
    race.events.length = 0;
  }
  if (!race.result) finishRace(race);
  return { result: race.result, hash: stateHash(race), trace, race };
}
