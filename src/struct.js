// Structural loads and failure for LONG/TAIL. Nothing here runs unless a race is created with { structural: true }.
//
// What is computed (all from forces the hull model already produces, 240 times a second):
//   Each load is then passed through a one-mode spring response at that part's own natural frequency (hull first bending mode,
//   shaft wind-up, tube whip), because a slam that lasts one 240th of a second does not load a hull that takes a tenth of a second
//   to bend, and a load that arrives suddenly overshoots. This is one number per station, not a flexing hull.
//   HULL, bending   the hull as a free beam: the bending moment at every station from the water and air forces on the 24 strips,
//                   gravity, and the inertia of the hull, engine, driver and shipped water. Stress = moment / section modulus.
//   HULL, skin      the peak pressure on any strip of the bottom against what a panel of the skin between two ribs can carry.
//   SHAFT, torsion  the propeller's torque on the inner drive shaft, raised when the load arrives faster than the shaft can wind up.
//   SHAFT, bending  the water's drag on the tail and the weight of the tail under the boat's accelerations, on the outer tube.
//   PROP            the bending stress at a blade root from its share of thrust and torque, doubled while blades pierce the surface.
//
// What is NOT modelled: the hull does not flex in the race (loads come from a rigid hull and the response does not feed back), no buckling, no stress
// concentrations, no real fatigue curves. Material numbers are textbook orders of magnitude; shell fraction, rib spacing and the wear
// law are assumptions. Nothing is rolled: the same loads always do the same damage.

import { EXACT } from './exactly.js';
/** Powers multiplied out, and the race's own cos and cube root: two browsers may round ** and Math.cos differently in the last digit, and two phones in one race must agree to the last digit. */
const p3 = (x) => x * x * x, p4 = (x) => x * x * x * x;
const RHO = 1000, G = 9.81, DT = 1 / 240, NSEC = 24, DEPTH = 0.42, PI = Math.PI;
const SHELL = 0.7;       // share of a hull's weight that is skin (the rest is ribs, thwarts, fittings): assumed
const U0 = 0.6;          // damage starts above 60% of strength: assumed
const TAU = { hull: 0.08, skin: 0.08, shaft: 0.25, prop: 0.25 }; // seconds held at 100% of strength that uses a part up: assumed
const UINST = { hull: 1.0, skin: 1.0, shaft: 1.4, prop: 1.3 };   // breaks at once (wood and laminates at their strength, metals past yield)

/** density kg/m3, bending strength Pa, the spacing of the ribs behind the skin m */
export const HULL_MATS = {
  teak: { name: 'teak planking', rho: 650, s: 90e6, E: 12e9, rib: 0.20 },
  ply: { name: 'plywood', rho: 600, s: 55e6, E: 8e9, rib: 0.20 },
  log: { name: 'a hollowed log', rho: 700, s: 60e6, E: 10e9, rib: 0.30 },
  bamboo: { name: 'lashed bamboo', rho: 700, s: 80e6, E: 15e9, rib: 0.25 },
  alu: { name: 'riveted aluminium', rho: 2700, s: 250e6, E: 70e9, rib: 0.10 },
  glass: { name: 'fibreglass', rho: 1700, s: 200e6, E: 15e9, rib: 0.12 },
  balsa: { name: 'balsa sandwich', rho: 160, s: 20e6, E: 3e9, rib: 0.20 },
  carbon: { name: 'carbon fibre', rho: 1550, s: 600e6, E: 70e9, rib: 0.06 },
};

/** The engine's peak torque at the propeller, N m (boosted, through the gearbox). */
export function peakPropTorque(spec, Tpk) { return Tpk * (1 + 0.85 * (spec.boostBar || 0)) * (spec.gearRatio || 1); }

/** A shaft for a spec that does not name one: an inner steel shaft sized to three times the engine's peak torque (the usual allowance
 *  for shock on a drive shaft), in a steel tube twice its diameter. */
export const SHAFT_MARGIN = 3;
export function shaftOf(spec, Tpk) {
  if (spec.coreD) return { coreD: spec.coreD, coreS: spec.coreS || 400e6, tubeD: spec.tubeD || 0.045, tubeK: spec.tubeK === undefined ? 0.86 : spec.tubeK, tubeS: spec.tubeS || 300e6, tubeRho: spec.tubeRho || 7850 };
  const need = SHAFT_MARGIN * peakPropTorque(spec, Tpk), coreD = Math.max(0.019, EXACT.cbrt(16 * need / (PI * 0.577 * 400e6)));
  return { coreD, coreS: 400e6, tubeD: Math.max(0.045, 2 * coreD), tubeK: 0.86, tubeS: 300e6, tubeRho: 7850 };
}
export const torsionCap = (sh) => 0.577 * sh.coreS * PI * p3(sh.coreD) / 16;
export const tubeCap = (sh) => sh.tubeS * PI * p3(sh.tubeD) * (1 - p4(sh.tubeK)) / 32;

/** The skin's area. The usual hull is this wide and this deep, tapered to the ends; a V bottom has more of it, and so has a wide stern. */
export function skinArea(L, B, h, s) { if (!s || !(s.deadrise > 0 || s.transom > 0)) return L * (B + 2 * h) * 0.8; const a = (s.deadrise || 0) * PI / 180; return L * (B / EXACT.cos(a) * (0.8 + 0.2 * ((s.transom || 0.5) - 0.5)) + 2 * h * 0.8); }
export function initStruct(b) {
  const s = b.spec, m = HULL_MATS[s.hullMat] || HULL_MATS.teak, B = s.beam || 1.05, h = b.fb ? b.fb - (b.vd || 0) : DEPTH, share = s.skinShare > 0 ? Math.max(0.4, Math.min(0.9, s.skinShare)) : SHELL, rib = m.rib * (s.ribGap > 0 ? Math.max(0.4, Math.min(2, s.ribGap)) : 1);
  const t = s.deadrise > 0 || s.transom > 0 ? share * s.hullMass / (m.rho * skinArea(b.L, B, h, s)) : share * s.hullMass / (m.rho * b.L * (B + 2 * h) * 0.8); // skin thickness from the hull's weight
  const yb = h * h / (B + 2 * h), I = t * (B * yb * yb + 2 * (h * h * h / 12 + h * (h / 2 - yb) * (h / 2 - yb))), Z = I / Math.max(yb, h - yb); // open U section: bottom and two sides
  const sh = shaftOf(s, b.bench && b.bench.c ? b.bench.top : b.Tpk), D = s.propDiameter, nb = s.propBlades || 3, ps = s.propS || 300e6, tf = s.propTf || 0.06;
  const Ip = s.propInertia || 0.02, kt = 79e9 * PI * p4(sh.coreD) / 32 / s.shaftLength;
  const chord = 1.37 * D / nb, tr = tf * D, Zr = chord * tr * tr / 6; // blade area 0.7 of the disc, root thickness a share of the diameter
  const Mtot = s.hullMass + s.engineMass + s.driverMass + (b.mb || 0), wn = (f, z) => ({ w: Math.min(1 / DT, 2 * PI * f), z });
  const fh = 3.565 * Math.sqrt(m.E * I / (Mtot / b.L * p4(b.L))); // first bending mode of a free beam
  const tubeI = PI * p4(sh.tubeD) * (1 - p4(sh.tubeK)) / 64, tailM = Ip / (0.09 * D * D) + 0.5 * sh.tubeRho * PI / 4 * sh.tubeD * sh.tubeD * (1 - sh.tubeK * sh.tubeK) * s.shaftLength;
  const fb = Math.sqrt(3 * (sh.tubeE || 200e9) * tubeI / p3(s.shaftLength) / tailM) / (2 * PI), ft = Math.sqrt(kt / Ip) / (2 * PI);
  return { on: false, mat: m, skinT: t, Mcap: Z * m.s, pcap: m.s / (0.5 * (rib / t) * (rib / t)),
    sh, Tcap: torsionCap(sh), Bcap: tubeCap(sh), tailM, dynH: wn(fh, 0.15), dynT: wn(ft, 0.1), dynB: wn(fb, 0.25), fh, ft, fb,
    Mx: new Float64Array(NSEC + 1), Mv: new Float64Array(NSEC + 1), Tx: 0, Tv: 0, Bx: 0, Bv: 0,
    blades: nb, bladesLeft: nb, bladeCap: Zr * ps / (0.25 * D), bladeM: Ip / (0.09 * D * D) / nb,
    hull: Math.min(0.95, s.hullWear || 0), skin: Math.min(0.95, s.skinWear || 0), shaft: Math.min(0.95, s.shaftWear || 0), tube: Math.min(0.95, s.shaftWear || 0), prop: Math.min(0.95, s.propWear || 0),
    drive: 1, tail: 1, holed: false, broke: -1, Qp: 0,
    fx: new Float64Array(NSEC), fy: new Float64Array(NSEC), M: new Float64Array(NSEC + 1),
    // stashed by the hull step for this tick
    c: 1, sn: 0, om: 0, prx: 0, pry: 0, ax: 1, ay: 0, thrust: 0, fShaft: 0, Limm: 0, plT: 0, plQ: 0, imm: 0, Q: 0, fAero: 0, slam: 0, pmean: 0,
    u: { hull: 0, skin: 0, tors: 0, tube: 0, blade: 0 }, // this tick's loads as a share of strength
    pk: { hull: 0, hullM: 0, hullAt: 0, hullV: 0, skin: 0, skinP: 0, skinV: 0, tors: 0, torsQ: 0, torsDlf: 1, torsRpm: 0, tube: 0, tubeM: 0, blade: 0, bladeImm: 1, bladeRpm: 0 },
    start: null, fails: [], debris: [], resid: 0 };
}

const wear = (u, tau) => (u > U0 ? ((u - U0) / (1 - U0)) * ((u - U0) / (1 - U0)) * DT / tau : 0);

/** One tick, after the hull step has integrated. ax, ay, al: the accelerations of the centre of gravity and in pitch this tick. */
export function structStep(b, st, ax, ay, al, t, events) {
  if (!st.on) return;
  const s = b.spec, c = st.c, sn = st.sn, om2 = st.om * st.om, // the attitude and pitch rate the forces were worked out at
     cx = b.cgx, cy = b.cgy, L = b.L, ds = b.ds, P = st.pk, U = st.u;
  // ---------------- hull bending: sum everything forward of each cut, from the bow back
  const mh = s.hullMass / NSEC; // (shipped water rides at the middle of the hull, as the hull model has it)
  const ptx = [b.xe, b.xd0 + b.lean, cx, 0, 0, 0], pty = [0.8, 0.75 + b.up, cy, 0, 0, 0.18], pm = [s.engineMass, s.driverMass, 0, 0, 0, b.waterAboard], pfx = [0, 0, -st.fAero, st.ax * st.thrust, -st.fShaft, 0], pfy = [0, 0, 0, st.ay * st.thrust, 0, 0];
  if (b.mb) { ptx.push(b.xb); pty.push(b.yb); pm.push(b.mb); pfx.push(0); pfy.push(0); }
  const nk = pm.length, prx = [0, 0, 0, st.prx, st.prx, 0, 0], pry = [0, 0, 0, st.pry, st.pry * 0.8, 0, 0]; let used = 0;
  for (let k = 0; k < nk; k++) if (k < 3 || k >= 5) { const x0 = ptx[k] - cx, y0 = pty[k] - cy; prx[k] = c * x0 - sn * y0; pry[k] = sn * x0 + c * y0; }
  ptx[3] = ptx[4] = b.pvx > -L / 2 ? b.pvx : -L / 2; // the tail hangs on the hull at its pivot: its forces count for every cut behind the pivot
  let SFx = 0, SFy = 0, SM = 0, worst = 0, worstAt = 0;
  const add = (rx, ry, fx, fy, m) => { if (m > 0) { fx += m * (-(ax - al * ry - om2 * rx)); fy += m * (-G - (ay + al * rx - om2 * ry)); } SFx += fx; SFy += fy; SM += rx * fy - ry * fx; };
  for (let j = NSEC; j >= 0; j--) { // cut j is the boundary astern of strip j (j = NSEC is the bow tip, j = 0 the stern)
    const xc = -L / 2 + j * ds;
    for (let k = 0; k < nk; k++) if (!(used & (1 << k)) && ptx[k] >= xc) { used |= 1 << k; add(prx[k], pry[k], pfx[k], pfy[k], pm[k]); if (k === 0) SM -= 0.08 * s.engineMass * al; } // (the engine is a lump with size: the hull model gives it 0.08 m2 of its own)
    if (j < NSEC) { const x0 = b.sx[j] - cx, y0 = 0.18 - cy, yk = b.sy[j] - cy; add(c * x0 - sn * yk, sn * x0 + c * yk, st.fx[j], st.fy[j], 0); add(c * x0 - sn * y0, sn * x0 + c * y0, 0, 0, mh); } // the water pushes on the keel; the hull's weight is along its middle
    { const x1 = xc - cx, y1 = 0.18 - cy, rcx = c * x1 - sn * y1, rcy = sn * x1 + c * y1; // the cut: everything forward of it has been summed
      const Mz = SM - (rcx * SFy - rcy * SFx); st.M[j] = Mz;
      const H = st.dynH; st.Mv[j] += (H.w * H.w * (Mz - st.Mx[j]) - 2 * H.z * H.w * st.Mv[j]) * DT; st.Mx[j] += st.Mv[j] * DT; // the hull's first bending mode answers the load
      const a = st.Mx[j] < 0 ? -st.Mx[j] : st.Mx[j]; if (j > 0 && j < NSEC && a > worst) { worst = a; worstAt = j; } }
  }
  st.resid = st.M[0]; // everything summed: zero if the books balance (a check on the method, see tools/structprobe.mjs)
  U.hull = worst / st.Mcap; U.skin = st.slam / st.pcap;
  if (U.hull > P.hull) { P.hull = U.hull; P.hullM = worst; P.hullAt = worstAt / NSEC; P.hullV = b.vx; }
  if (U.skin > P.skin) { P.skin = U.skin; P.skinP = st.slam; P.skinV = b.vx; }
  // ---------------- shaft
  if (st.drive > 0 || st.tail > 0) {
    const gr = s.gearRatio || 1, Qp = st.Q * gr, T = st.dynT; st.Qp = Qp;
    // the shaft winds up like a spring between engine and prop: a load that arrives suddenly overshoots, up to twice the steady torque
    st.Tv += (T.w * T.w * (Qp - st.Tx) - 2 * T.z * T.w * st.Tv) * DT; st.Tx += st.Tv * DT;
    const tq = st.Tx < 0 ? -st.Tx : st.Tx; U.tors = st.drive > 0 ? tq / st.Tcap : 0;
    if (U.tors > P.tors) { P.tors = U.tors; P.torsQ = tq; P.torsDlf = Qp > 1 ? tq / Qp : 1; P.torsRpm = b.rpm; }
    // the tube: water drag on the wetted length, and the tail's own weight under the boat's accelerations, both taken at the pivot
    // (the tail hangs on a hinge at the engine mount, so what reaches it is the hinge's own acceleration, not the hull's pitching about it)
    const hx0 = b.pvx - cx, hy0 = b.pvy - cy, hx = c * hx0 - sn * hy0, hy = sn * hx0 + c * hy0, apx = ax - al * hy - om2 * hx, apy = ay + al * hx - om2 * hy, nrm = -st.ay * (-apx) + st.ax * (-G - apy); // load per kg across the shaft
    const Mq = st.fShaft * (s.shaftLength - st.Limm / 2) * (st.ay < 0 ? -st.ay : st.ay) + st.tailM * nrm * s.shaftLength * 0.75, Bd = st.dynB;
    st.Bv += (Bd.w * Bd.w * (Mq - st.Bx) - 2 * Bd.z * Bd.w * st.Bv) * DT; st.Bx += st.Bv * DT; // a long tube is soft: it cannot follow a jolt
    const Mt = st.Bx < 0 ? -st.Bx : st.Bx; U.tube = st.tail > 0 ? Mt / st.Bcap : 0;
    if (U.tube > P.tube) { P.tube = U.tube; P.tubeM = Mt; }
  } else { U.tors = 0; U.tube = 0; }
  // ---------------- propeller blades
  if (st.drive > 0 && st.bladesLeft > 0 && st.imm > 0) {
    const D = s.propDiameter, gr = s.gearRatio || 1, ft = st.plT / st.blades, fq = st.plQ * gr / (st.blades * 0.35 * D), imm = st.imm;
    const pierce = imm < 1 ? 1 + Math.min(1, 8 * imm * (1 - imm)) : 1, part = imm < 0.3333 ? 3 * imm : 1; // a blade that slaps back into the water takes its load at once
    U.blade = Math.sqrt(ft * ft + fq * fq) * pierce * part / st.bladeCap;
    if (U.blade > P.blade) { P.blade = U.blade; P.bladeImm = imm; P.bladeRpm = b.rpm; }
  } else U.blade = 0;
  if (!b.launched || st.measure) return; // loads are watched on the line, but nothing wears until the boat is under way
  // ---------------- damage and failure
  const kmh = b.vx * 3.6, fail = (part, cause, text) => { st.fails.push({ part, cause, t, kmh, text }); events.push({ type: 'struct', boat: b.lane, part, cause }); };
  st.hull += wear(U.hull, TAU.hull); st.skin += wear(U.skin, TAU.skin); st.shaft += wear(U.tors, TAU.shaft); st.tube += wear(U.tube, TAU.shaft); st.prop += wear(U.blade, TAU.prop); // the inner shaft and the outer tube wear separately
  if (!st.holed && (st.skin >= 1 || U.skin >= UINST.skin)) { st.holed = true; st.skin = 1;
    fail('hull', 'holed', `the bottom was stove in at ${kmh.toFixed(0)} km/h: ${(st.slam / 1000).toFixed(0)} kPa on skin that carries about ${(st.pcap / 1000).toFixed(0)} kPa (${(st.skinT * 1000).toFixed(1)} mm of ${st.mat.name})`); }
  if (st.skin > 0.35 || st.holed) { // cracked skin lets the river in, driven by the pressure under the hull
    const k = (st.skin - 0.35) / 0.65, area = 0.003 * (k > 0 ? k * k : 0) + (st.holed ? 0.01 : 0);
    if (st.pmean > 0) b.waterAboard += RHO * area * Math.sqrt(2 * st.pmean / RHO) * DT;
  }
  if (st.drive > 0 && st.bladesLeft > 0 && (st.prop >= 1 || U.blade >= UINST.prop)) {
    st.bladesLeft--; st.prop = st.bladesLeft > 0 ? 0.5 : 1; st.drive = st.bladesLeft / st.blades; if (st.bladesLeft === 0 && !b.status) b.status = 'PROP GONE';
    const w = b.rpm / 60 / (s.gearRatio || 1) * 2 * PI, vt = w * 0.35 * s.propDiameter; // the blade leaves at the speed it was going round
    st.debris.push({ kind: 'blade', x: b.tele.propX || b.x, y: b.tele.propY || b.y, vx: b.vx + 0.35 * vt, vy: b.vy + 0.6 * vt, th: 0, om: 40, m: st.bladeM, age: 0 });
    fail('prop', 'blade', `a blade let go at ${b.rpm.toFixed(0)} rpm with the prop ${st.imm < 1 ? 'breaking the surface' : 'fully under'}: ${(U.blade * 100).toFixed(0)}% of what a blade root carries`);
  }
  if (st.drive > 0 && (st.shaft >= 1 || U.tors >= UINST.shaft)) { st.drive = 0; st.shaft = 1; if (!b.status) b.status = 'SHAFT BROKE';
    fail('shaft', 'torsion', `the drive shaft twisted off: ${(st.Tx < 0 ? -st.Tx : st.Tx).toFixed(0)} N m (the prop was asking ${st.Qp.toFixed(0)}) against ${(st.Tcap).toFixed(0)} N m it carries (${(st.sh.coreD * 1000).toFixed(0)} mm shaft), at ${b.rpm.toFixed(0)} rpm`); }
  if (st.tail > 0 && (st.tube >= 1 || U.tube >= UINST.shaft)) { st.drive = 0; st.tail = 0; st.tube = 1; if (!b.status) b.status = 'TAIL LOST';
    st.debris.push({ kind: 'tail', x: b.x + st.prx * 0.5, y: b.y + st.pry * 0.5, vx: b.vx * 0.9, vy: b.vy + 2, th: b.th + b.alpha, om: -6, len: s.shaftLength, m: st.tailM * 2, age: 0 });
    fail('shaft', 'bending', `the tail folded at the pivot at ${kmh.toFixed(0)} km/h: ${(U.tube * 100).toFixed(0)}% of what the ${(st.sh.tubeD * 1000).toFixed(0)} mm tube carries`); }
  if (st.broke < 0 && (st.hull >= 1 || U.hull >= UINST.hull)) { st.broke = worstAt / NSEC; st.hull = 1;
    const x0 = -L / 2 + (worstAt + (NSEC - worstAt) / 2) * ds - cx, y0 = 0.2 - cy, rx = c * x0 - sn * y0, ry = sn * x0 + c * y0;
    st.debris.push({ kind: 'bow', x: b.x + rx, y: b.y + ry, vx: b.vx - b.om * ry, vy: b.vy + b.om * rx + 1.5, th: b.th, om: b.om + 2.5, from: st.broke, m: s.hullMass * (1 - st.broke), age: 0, lane: b.lane });
    b.crashed = true; b.status = 'HULL BROKE'; events.push({ type: 'crash', boat: b.lane });
    fail('hull', 'bending', `the hull broke its back ${(st.broke * L).toFixed(1)} m from the stern at ${kmh.toFixed(0)} km/h: ${(worst / 1000).toFixed(1)} kN m against ${(st.Mcap / 1000).toFixed(1)} kN m it carries (${(st.skinT * 1000).toFixed(1)} mm of ${st.mat.name})`);
  }
}

/** Loose pieces: thrown with the speed they had, then gravity, and the water when they reach it. Scenery to the race: nothing reads them back. */
export function stepDebris(d, lane, t) {
  d.age += DT; lane.sample(d.x, t); const dep = lane.sh - d.y;
  d.vy -= G * DT;
  if (dep > 0) { const k = d.kind === 'blade' ? 6 : 3; d.vy += (d.kind === 'blade' ? 0.6 : 1.6) * G * Math.min(1, dep / 0.3) * DT; d.vx -= d.vx * k * DT; d.vy -= d.vy * k * DT; d.om -= d.om * 4 * DT; }
  d.x += d.vx * DT; d.y += d.vy * DT; d.th += d.om * DT;
}

/** What the result carries about each boat's structure. */
export function structSummary(st) {
  return { hull: st.hull, skin: st.skin, shaft: st.shaft > st.tube ? st.shaft : st.tube, prop: st.prop, bladesLeft: st.bladesLeft, blades: st.blades, holed: st.holed, broke: st.broke, drive: st.drive, tail: st.tail, fails: st.fails, pk: Object.assign({}, st.pk),
    start: st.start, caps: { M: st.Mcap, p: st.pcap, T: st.Tcap, B: st.Bcap, blade: st.bladeCap, skinT: st.skinT, mat: st.mat.name, coreD: st.sh.coreD, tubeD: st.sh.tubeD } };
}
