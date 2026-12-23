// Individual fish. A fish is an identity number; everything about it (size, condition, proportions, markings) follows from that number,
// so the same fish is the same fish whenever it is met. Fish that have been caught and released are remembered by number.
import { hash32, RNG } from '../../src/rng.js';
import { BEH, weightG } from './catalogue.js';
import { dexp } from '../../src/dmath.js';
import { swimFit } from './world.js';
/** The fish that identity number uid is. cm may be given for a remembered fish that has grown since. */
export function individual(uid, sp, stage, cm) {
  const r = new RNG(uid), u = r.next(), v = r.next();
  const len = cm || (stage === 0 ? sp.maxCm * (0.22 + 0.2 * u) : stage === 1 ? Math.min(sp.maxCm * 0.72, sp.commonCm * (0.75 + 0.5 * u)) : sp.maxCm * (0.74 + 0.26 * u * u)); // great fish: most are just great, a few are enormous
  const cond = 0.88 + 0.24 * v;                                                    // thin to fat
  const look = { deep: 0.92 + 0.16 * r.next(), fin: 0.85 + 0.3 * r.next(), hue: Math.round(-14 + 28 * r.next()), light: -0.1 + 0.2 * r.next(), spots: Math.floor(r.next() * 9), bars: Math.floor(r.next() * 4), scar: r.next() < 0.12 ? 0.2 + 0.6 * r.next() : 0, nick: r.next() < 0.08 ? 1 : 0, pattern: Math.floor(r.next() * 65536) };
  return { uid, sp: sp.id, stage, cm: len, g: weightG(sp, len) * cond, cond, look, hunger: 0.35 + 0.65 * r.next(), bold: r.next() };
}
export const stageOf = (sp, cm) => cm >= sp.maxCm * 0.74 ? 2 : cm >= sp.maxCm * 0.32 ? 1 : 0;
/** A remembered fish today: it has grown a little towards its species' limit since it was last measured. */
export const grownCm = (sp, k, day) => k.cm + (sp.maxCm - k.cm) * (1 - dexp(-0.0005 * Math.max(0, day - k.day)));

/** Who is in the swim today. Drawn from the water's numbers by seed; remembered fish that live here may be among them.
 *  The sample leans towards variety (square root of abundance) so that a swim is not sixty of the commonest minnow: gameplay, not ecology. */
export function drawSwim(o) {
  const { seed, water, pop, byId, env, day, known, taken, size, swim } = o, week = Math.floor((day - 1) / 7), out = [], r = new RNG(hash32('swim', seed, water.id, day, swim ? swim.id : ''));
  for (const uid in known) { const k = known[uid]; if (k.water !== water.id || k.kept) continue; const sp = byId[k.sp]; if (!sp) continue;
    const u = new RNG(hash32('home', +uid, day)).next(); if (u < 0.4) { const cm = grownCm(sp, k, day), f = individual(+uid, sp, stageOf(sp, cm), cm); f.known = true; f.wary = day - k.day < 5 ? 0.3 : 1; f.u = u; out.push(f); } }
  if (out.length > 8) { out.sort((a, b) => a.u - b.u || a.uid - b.uid); out.length = 8; }                // however many you have put back, a swim is mostly strangers: at most eight old friends at once
  const w = [], slots = [], count = {}; let tot = 0; // no one species may fill more than a sixth of the swim
  for (let k = 0; k < pop.ids.length; k++) { const sp = byId[pop.ids[k]]; for (let st = 0; st < 3; st++) { let n = pop.N[k * 3 + st]; if (sp.guild === 'white') n *= 0.35 + 0.65 * env.flood; // migrants are mostly elsewhere at low water
      const x = n >= 0.5 ? Math.sqrt(n) * (st === 2 ? 1.6 : st === 0 ? 0.5 : 1) * (sp.tier === 'recorded' ? (sp.en === sp.sci ? 0.12 : 0.24) : 1) * (swim ? swimFit(sp, swim) : 1) : 0; /* the well-known fish are met most; the hundreds known only from records turn up among them, and those nobody has an English name for least of all (a guess at how common they are, until there is abundance data) */ w.push(x); tot += x; slots.push([sp, st]); } }
  let guard = 0; while (out.length < size && tot > 0 && guard++ < size * 4) { let u = r.next() * tot, i = 0; while (i < w.length - 1 && u > w[i]) u -= w[i++];
    const [sp, st] = slots[i], school = st === 2 ? 1 : Math.max(1, Math.round(BEH[sp.beh].school * (0.5 + r.next())));
    count[sp.id] = count[sp.id] || 0; for (let j = 0; j < school && out.length < size && count[sp.id] < size / 6; j++) { count[sp.id]++; const uid = hash32('fish', seed, water.id, sp.id, week, st, guard, j); if (taken[uid] || known[uid]) continue; const f = individual(uid, sp, st); f.wary = 1; f.school = guard; out.push(f); } }
  // a match peg is pegged where the target fish are: at least five of them are in front of every competitor (a rule of the match, not of nature)
  if (o.ensure) { const sp = byId[o.ensure]; let have = out.filter((f) => f.sp === sp.id).length; for (let j = 0; have < 5 && j < 40; j++) { const uid = hash32('peg', seed, water.id, sp.id, week, j); if (taken[uid] || known[uid]) continue; const f = individual(uid, sp, j % 4 === 3 ? 2 : 1); f.wary = 1; const at = out.findIndex((q, i) => i >= j && q.sp !== sp.id && !q.known); if (at >= 0) out[at] = f; else out.push(f); have++; } }
  return out;
}
