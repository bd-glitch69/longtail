// A water's fish as numbers: for every species present, how many young, grown and great. One step is one day. No individual fish here.
// Approximations, all of them gameplay: how many a water holds (from typical size), growth and death rates, how the flood adds room.
import { hash32, RNG } from '../../src/rng.js';
export const speciesIn = (water, rows) => water.stock ? rows.filter((r) => water.stock.includes(r.id)) : rows.filter((r) => r.basins.includes(water.basin) && r.waters.includes(water.kind) && !(water.lowland && r.waters.includes('hillstream') && !r.waters.includes('floodplain'))); // a stocked pond holds what its owner put in it; fish of the hill streams do not live in the lowland waters of the same basin
const q3 = (x) => Math.round(x * 1000) / 1000;                        // counts are kept to a thousandth: a save then holds exactly what the game holds, in a quarter of the space
export function makePop(water, rows, seed) {
  const here = speciesIn(water, rows), r = new RNG(hash32('pop', seed, water.id)), N = [];
  for (const sp of here) { const K = cap(sp, water) * (0.7 + 0.6 * r.next()); N.push(q3(K * 0.6), q3(K * 0.37), q3(Math.max(K * 0.03, 0.4))); }
  return { water: water.id, ids: here.map((s) => s.id), N, day: 0 };
}
// A fish known only from records is given a rarity of its own, worked out from its name, until there is abundance data to put in its place: a gameplay number.
const cap = (sp, water) => 60000 / (sp.commonCm * sp.commonCm) * Math.max(water.km, 0.5) * (sp.native ? 1 : 0.6) * (sp.tier === 'recorded' ? 0.08 + 0.3 * (hash32('rare', sp.id) % 1000) / 1000 : 1);
export function stepPop(pop, water, byId, env) {
  for (let k = 0; k < pop.ids.length; k++) { const sp = byId[pop.ids[k]], i = k * 3, j = pop.N[i], a = pop.N[i + 1], g = pop.N[i + 2], K = cap(sp, water);
    const spawning = sp.spawnMonths.includes(env.date.month) ? 0.3 + env.flood : 0, room = Math.max(0, 1 - (j + a + g) / (K * (1 + 2 * env.flood)));
    const grow = 0.9 / (sp.maxCm + 40), die = 0.0006 + 0.02 / (sp.commonCm + 10);                     // small fish live fast
    const born = (a + g * 3) * 0.5 * spawning * room, up = j * grow, great = a * grow * 0.04;
    pop.N[i] = q3(Math.max(0, j + born - up - j * die * 4)); pop.N[i + 1] = q3(Math.max(0, a + up - great - a * die)); pop.N[i + 2] = q3(Math.max(0, g + great - g * die * 0.4)); }
  pop.day++;
}
/** A fish leaves the water for good (kept), or comes back (released: nothing changes, it was never subtracted). */
export function takeFish(pop, spId, stage) { const k = pop.ids.indexOf(spId); if (k >= 0) pop.N[k * 3 + stage] = Math.max(0, pop.N[k * 3 + stage] - 1); }
