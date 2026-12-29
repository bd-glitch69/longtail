// LONG/TAIL: the baseline a test run is measured against. c.baseline in the career save. No DOM here.
//
// The baseline is a whole boat, not a tune: the finished specification of the day it was pinned (hull, engine, turbo, gearbox, shaft, propeller, extras, driver as skilled as
// they were then, and every setting), so later changes to the career's boat cannot reach it. It is raced again each time, on the same water as the boat under test:
// a time written down on another day, over another distance, would not be a comparison.
// Wear is left out of both boats, the two leave the line on the same tick, and neither boat's wake reaches the other (src/sim.js `together` and `noWake`, used by test runs only).
// It changes when the player pins another run, and at no other time.
import { START } from './sim.js';
import { loadWords } from './hullwork.js';
import { words as workDone } from './engine-mods.js';
import * as C from './career.js';
const J = (o) => JSON.parse(JSON.stringify(o)), WEAR = ['startDamage', 'hullWear', 'skinWear', 'shaftWear', 'propWear'];
export const TUNES = ['enginePos', 'shaftLength', 'shaftAngle', 'propDiameter', 'propPitch', 'gearRatio'];
const PARTS = ['hull', 'engine', 'turbo', 'gearbox', 'shaft', 'prop'], NAMES = { hull: 'Hull', engine: 'Engine', turbo: 'Turbo', gearbox: 'Gearbox', shaft: 'Shaft', prop: 'Propeller' };
/** The same boat with nothing worn. */
export function fresh(spec) { const s = J(spec); for (const k of WEAR) s[k] = 0; return s; }
/** The career's boat as she stands today, whole. */
export function snapshot(c) {
  const d = C.DRIVERS[c.driver] || C.DRIVERS.lek;
  return { v: 1, day: c.day, spec: fresh(C.buildSpec(c)), parts: Object.fromEntries(PARTS.map((k) => [k, { id: c[k], name: (C.TABLES[k][c[k]] || {}).name || c[k] }])),
    extras: Object.keys(C.EXTRAS).filter((k) => c[k]), tune: Object.assign(Object.fromEntries(TUNES.map((k) => [k, c.tune[k]])), C.oddsOf(c.tune)), driver: { id: c.driver, name: d.name, skill: C.driverSkill(c, c.driver) } };
}
/** The pinned baseline, or null if there is none or it cannot be read. */
export function baselineOf(c) {
  const b = c.baseline, s = b && b.v === 1 && b.spec; if (!s || !b.parts || !b.tune || !b.driver || !Array.isArray(b.extras) || !PARTS.every((k) => b.parts[k])) return null;
  return ['hullLength', 'hullMass', 'beam', 'engineKw', 'engineMass', 'redline', 'driverMass', ...TUNES].every((k) => Number.isFinite(s[k])) ? b : null;
}
/** Pin a finished run: { snap, id, et, d }. */
export function pin(c, run) { if (!run || !run.snap || !Number.isFinite(run.et)) return false; c.baseline = Object.assign(J(run.snap), { run: run.id, et: run.et, d: run.d, start: START }); return true; }
export const words = (b) => `${b.parts.engine.name}, ${b.driver.name}, day ${b.day}`;
/** What the race needs for a test run today. With nothing pinned the other lane holds the same boat. */
export const TEST_WATER = { chop: 1, wind: 0 }; // the same every day, so that two runs can be set against each other. REV in the workshop is on it too
export function testOpts(c, distance) {
  const snap = snapshot(c), b = baselineOf(c);
  return { snap, base: b ? J(b) : null, raceOpts: { specs: [J(snap.spec), fresh((b || snap).spec)], distance, ...TEST_WATER, seed: c.day, structural: !!c.structural, together: true, noWake: true, hour: 17.6 } };
}
/** What is different between the baseline and today's boat, in words. */
export function changes(b, c, label = (k) => k) {
  const n = snapshot(c), out = [];
  for (const k of PARTS) if (b.parts[k].id !== n.parts[k].id) out.push(`${NAMES[k]}: ${b.parts[k].name} → ${n.parts[k].name}`);
  { const w = (s, id) => (s.mods && b.parts.engine.id === n.parts.engine.id ? workDone(id, s.mods) : []), x = w(b.spec, b.spec.engineId), y = w(n.spec, n.spec.engineId); for (const t of y) if (!x.includes(t)) out.push('Engine: ' + t); for (const t of x) if (!y.includes(t)) out.push('Engine: no longer ' + t); }
  for (const k of Object.keys(C.EXTRAS)) if (b.extras.includes(k) !== n.extras.includes(k)) out.push(`${n.extras.includes(k) ? 'with' : 'without'} ${C.EXTRAS[k].name}`);
  if (b.driver.id !== n.driver.id) out.push(`Driver: ${b.driver.name} → ${n.driver.name}`); else if (Math.abs(b.driver.skill - n.driver.skill) > 0.0005) out.push(`${n.driver.name}'s skill: ${Math.round(b.driver.skill * 100)} → ${Math.round(n.driver.skill * 100)}`);
  for (const k of TUNES) if (Math.abs(b.tune[k] - n.tune[k]) > 0.0005) out.push(`${label(k)}: ${b.tune[k]} → ${n.tune[k]}`);
  { const x = C.screwWords(b.tune), y = C.screwWords(n.tune); x.forEach((r, i) => { if (r[1] !== y[i][1]) out.push(`${r[0]}: ${r[1]} → ${y[i][1]}`); }); }
  { const x = loadWords(b.tune), y = loadWords(n.tune); x.forEach((r, i) => { if (r[1] !== y[i][1]) out.push(`${r[0]}: ${r[1]} → ${y[i][1]}`); }); }
  return out;
}
