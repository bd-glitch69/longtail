// Engine heat for LONG/TAIL. Nothing here runs unless a race has heat: a boat's spec carries `heat` (src/engine-mods.js: heatOf), or the race is created with { thermal: true }.
// With no heat in a race the simulation is unchanged to the last bit.
//
// Three temperatures for each engine, 240 times a second, from numbers the race already has:
//   GAS     the exhaust. Follows throttle, revs and boost in about half a second. A richer or cooler-burning fuel lowers it; timing wound forward and fire in the pipe raise it.
//   METAL   the head and pistons: the part that fails. Heated by the gas in proportion to the power being made, and by half of the engine's own friction.
//   FLUID   what carries the heat away: water on a water-cooled engine, oil on an air-cooled one. It takes heat from the metal as fast as the pump moves it, and gives it to
//           the air as fast as air goes through the radiator. An air-cooled engine loses most of its heat straight from its fins instead.
// Air comes from the boat's own speed through the air (so a headwind helps), from a fan, and from ducting that makes it go through and not round.
// A heavy engine is a big lump and takes long to heat and long to cool. Water that boils leaves, and what has left no longer cools.
//
// What heat does, past the engine's own hot line: it takes power (up to a quarter), it wears the engine (by the square of how far past), and far enough past it seizes.
// Nothing is rolled. A boat with no `heat` in a race that has it gets cooling to suit what it runs: rivals arrive with theirs, as they arrive mended.
//
// Every figure is a game approximation: the directions are real, the sizes are chosen so that an engine as it left the shop races all day, and one asked for three times
// its power lasts a sprint. Only + - * / and comparisons, like the rest of the race.

const DT = 1 / 240, TAU = 6.283185307179586;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** How each kind of engine burns: the exhaust flat out (deg C), the share of its power that ends up in the metal as heat, and what each bar of boost adds to the exhaust
 *  (a diesel has air to spare, so boost heats it least). T, a two-stroke diesel: its blower washes cool air through and out of the pipe, but there is a fire on every turn and no rest between. */
export const FIRE = { 4: { e0: 850, cq: 0.55, eb: 140 }, D: { e0: 650, cq: 0.5, eb: 70 }, T: { e0: 560, cq: 0.56, eb: 70 }, 2: { e0: 620, cq: 0.62, eb: 120 }, R: { e0: 950, cq: 0.7, eb: 160 } };
/** Where each kind of cooling runs when the engine is making the power it was built for (deg C): metal, fluid, and the hot line. Critical is 30 past the hot line; it seizes 60 past. */
export const RUN = [{ tm: 105, tc: 90, hot: 120, boil: 128 }, { tm: 150, tc: 110, hot: 180, boil: 1e9 }, { tm: 150, tc: 110, hot: 180, boil: 1e9 }];
export const BAND = 30, AMB_REF = 32, FADE = 0.25, WEAR = 0.08, SEIZE = 2;
const LUMP = 0.08 * 480; // J/K for each kilogram of engine: the head and pistons are what heats, about a twelfth of the weight, at iron's 480 J/kg K
const AIR_REF = 12, AIR_MOST = 1.5; // the air speed (m/s) a cooling system is built around, and how many times that is still worth having
const SHARE = [0.3, 0.75, 0.3]; // how much of the cooling depends on air that the boat's speed brings: a radiator with its own fan, bare fins, fins under a fan and cowl

/** The air over the river at an hour of the day (deg C): 25 before dawn, 36 in the middle of the afternoon. */
export function ambient(hour) {
  const h = hour === undefined ? 17.6 : hour < 0 ? 0 : hour > 24 ? 24 : hour;
  return h < 5 ? 27 - 0.4 * h : h < 14 ? 25 + 11 * (h - 5) / 9 : 36 - 0.9 * (h - 14);
}

/** The cooling a boat gets when nobody has said what it has: water, sized to the power it runs with its boost, and a little in hand. */
export function suited(s) {
  const fire = s.diesel ? 'D' : '4', F = FIRE[fire], bb = s.boostBar || 0;
  return { air: 0, fire, kw: s.engineKw * (1 + 0.85 * bb) * (1 + F.eb * bb / (F.e0 - RUN[0].tm)) * 1.08, g: 1, rad: 1, pump: 1, fl: 0.35, oil: 0, fan: 0, ram: 1, ic: 1 };
}

/** What the race keeps for one engine. spec.heat is read here and nowhere else. */
export function initHeat(b, hour) {
  const s = b.spec, h = s.heat || suited(s), air = h.air === 1 || h.air === 2 ? h.air : 0, F = FIRE[h.fire] || FIRE[4], R = RUN[air], num = (x, d) => (typeof x === 'number' && x === x ? x : d);
  const kw = Math.max(1, num(h.kw, s.engineKw)), Qr = (F.cq + 0.06) * kw * 1000, amb = ambient(hour), rad = clamp(num(h.rad, 1), 0.2, 4), pump = clamp(num(h.pump, 1), 0.2, 3), oil = clamp(num(h.oil, 0), 0, 2);
  const ht = { air, amb, e0: F.e0, cq: F.cq, eb: F.eb, g: clamp(num(h.g, 1), 0.5, 1.8), ic: clamp(num(h.ic, 1), 0.3, 1), tn: R.tm, hot: R.hot, boil: R.boil, share: SHARE[air],
    fan: clamp(num(h.fan, 0), 0, 30), ram: clamp(num(h.ram, 1), 0.5, 2.5), fl: clamp(num(h.fl, 0.35), 0.1, 1),
    Tg: 300, Tm: 0, Tc: 0, lost: 0, x: 0, pw: 1, peak: 0, peakC: 0, peakG: 0, hotS: 0, dmg: 0, boiled: false, boilM: 0, seized: false, lift: 0 };
  if (air === 0) { // water: nearly all of it goes through the radiator. An oil cooler is a second, smaller way out
    ht.hm = 0.92 * Qr / (R.tm - R.tc) * pump; ht.uf = 0.92 * Qr / (R.tc - AMB_REF) * rad; ht.um = (0.08 + 0.15 * oil) * Qr / (R.tm - AMB_REF);
    ht.cc = (2 + 0.02 * kw) * (0.5 + 0.5 * rad) * 4186;
  } else { // fins: most of it leaves the metal directly. The oil carries the rest, and an oil cooler widens that way out
    ht.hm = 0.15 * Qr / (R.tm - R.tc) * (1 + 0.6 * oil); ht.uf = 0.15 * Qr / (R.tc - AMB_REF) * (1 + 1.6 * oil); ht.um = 0.85 * Qr / (R.tm - AMB_REF);
    ht.cc = (1.5 + 0.015 * kw) * (1 + 0.5 * oil) * 2000;
  }
  ht.cm = LUMP * s.engineMass;
  resetHeat(ht);
  return ht;
}
/** Warmed through on the line, not yet working. */
export function resetHeat(ht) { ht.Tm = ht.amb + 0.8 * (ht.tn - ht.amb); ht.Tc = ht.amb + 0.8 * ((ht.air ? 110 : 90) - ht.amb); ht.Tg = 300; ht.lost = 0; ht.x = 0; ht.pw = 1; ht.peak = ht.Tm; ht.peakC = ht.Tc; ht.peakG = ht.Tg; ht.hotS = 0; ht.dmg = 0; ht.boiled = false; ht.boilM = 0; ht.seized = false; ht.lift = 0; }

/** One tick. tGross: the torque the engine is making at the crank (N m), fric: its friction torque, thr: throttle after any cut, va: the boat's speed through the air (m/s).
 *  Returns the wear this tick's heat adds (0 when not past the hot line). Sets ht.pw, the share of its power a hot engine still makes, for the next tick. */
export function heatStep(b, ht, tGross, fric, thr, va, alive) {
  const s = b.spec, w = b.rpm * TAU / 60, rr = b.rpm / s.redline;
  // the gas
  const tgT = alive ? 250 + (ht.e0 * ht.g - 250) * thr * (0.55 + 0.45 * (rr < 1.2 ? rr : 1.2)) + ht.eb * ht.ic * b.boost : ht.amb;
  ht.Tg += (tgT - ht.Tg) * DT / (alive ? 0.5 : 4);
  // into the metal
  let qin = 0.5 * fric * w; if (alive && ht.Tg > ht.Tm) qin += ht.cq * tGross * w * (ht.Tg - ht.Tm) / (ht.e0 - ht.tn);
  // out of it: air, and what the pump moves
  const most = AIR_REF * AIR_MOST * ht.ram, v0 = (va > 0 ? va : 0) * ht.ram + ht.fan, ve = v0 < most ? v0 : most, airF = 1 - ht.share + ht.share * ve / AIR_REF;
  const flow = ht.fl + (1 - ht.fl) * (rr < 0.5 ? rr * 2 : 1), left = 1 - ht.lost;
  const stat = ht.air || ht.Tc > 88 ? 1 : ht.Tc < 78 ? 0.1 : 0.1 + 0.09 * (ht.Tc - 78); // a water-cooled engine has a thermostat: the radiator is shut off until the water is warm
  const qmf = ht.hm * flow * left * (ht.Tm - ht.Tc), qfa = ht.uf * airF * left * stat * (ht.Tc - ht.amb), qma = ht.um * airF * (ht.Tm - ht.amb);
  ht.Tm += (qin - qmf - qma) / ht.cm * DT; ht.Tc += (qmf - qfa) / ht.cc * DT;
  if (ht.Tc > ht.boil && ht.lost < 0.9) { // boiling over: the water that leaves does not come back
    if (!ht.boiled) { ht.boiled = true; ht.boilM = b.bowX; }
    ht.lost += (ht.Tc - ht.boil) * 0.02 * DT; if (ht.lost > 0.9) ht.lost = 0.9;
  }
  const x = (ht.Tm - ht.hot) / BAND; ht.x = x; ht.pw = x > 0 ? 1 - FADE * (x < 1.5 ? x : 1.5) / 1.5 : 1;
  if (ht.Tm > ht.peak) ht.peak = ht.Tm; if (ht.Tc > ht.peakC) ht.peakC = ht.Tc; if (ht.Tg > ht.peakG) ht.peakG = ht.Tg;
  if (x <= 0 || !alive) return 0;
  ht.hotS += DT; if (x >= SEIZE) ht.seized = true;
  const d = WEAR * x * x * DT; ht.dmg += d; return d;
}

/** For the result sheet and the mechanic. */
export function heatSummary(ht) {
  return { air: ht.air, amb: +ht.amb.toFixed(1), hot: ht.hot, peak: +ht.peak.toFixed(1), peakC: +ht.peakC.toFixed(1), peakG: Math.round(ht.peakG), end: +ht.Tm.toFixed(1), hotS: +ht.hotS.toFixed(2), dmg: +ht.dmg.toFixed(4),
    boiled: ht.boiled, boilM: Math.round(ht.boilM), lost: +ht.lost.toFixed(2), seized: ht.seized, lift: +ht.lift.toFixed(2), over: +((ht.peak - ht.hot) / BAND).toFixed(2) };
}

/** For the bench: the power (kW at the crank, boost included) this engine can make all day and stay under its hot line, in air at the speed its cooling was built around
 *  on a hot afternoon. Worked from the same sums as the race, at rest: what leaves the metal at its hot line, over the heat each kilowatt brings. */
export function heatHolds(spec, hour) {
  const ht = initHeat({ spec }, hour === undefined ? 15 : hour), bb = spec.boostBar || 0, most = AIR_REF * AIR_MOST * ht.ram, v0 = AIR_REF * ht.ram + ht.fan, ve = v0 < most ? v0 : most;
  const airF = 1 - ht.share + ht.share * ve / AIR_REF, ufa = ht.uf * airF, out = (ht.hm * ufa / (ht.hm + ufa) + ht.um * airF) * (ht.hot - ht.amb);
  return out / (ht.cq * (ht.e0 * ht.g + ht.eb * ht.ic * bb - ht.hot) / (ht.e0 - ht.tn) + 0.06) / 1000;
}
/** The same in a sentence. asks: the power she makes flat out. */
export function heatWord(spec) {
  const can = heatHolds(spec), asks = spec.engineKw * (1 + 0.85 * (spec.boostBar || 0)), q = asks / can, n = (x) => Math.round(x).toLocaleString();
  const t = `Cooling that holds ${n(can)} kW all day, and she makes ${n(asks)}.`; // t is all a screen may show: two figures. What they mean over a distance is found out in the race, never told beforehand (src/reach.js has the rule)
  return q <= 1 ? { q, cls: 'good', t, tool: t + ' She will not get hot.' } : q <= 1.3 ? { q, cls: 'yel', t, tool: t + ' Warm over a long race on a hot afternoon; no worse.' }
    : q <= 2 ? { q, cls: 'ora', t, tool: t + ' She will pass her hot line inside a long race: short distances, a cool hour, or more cooling.' } : { q, cls: 'bad', t, tool: t + ' A sprint engine. Past her hot line in seconds, and cooked if she is kept at it.' };
}
