// WHICH BANGS DO NOT COME. The race (src/sim.js) decides it, with its own numbers, and the engine that is heard (Trouble in src/audio-dsp.js) is told: so the bang you do not hear is the push you did not get.
// The race keeps a ledger of what has used an engine up. Two of its entries stop a cylinder from burning:
//   over the red line                  a valve that was bent no longer seals. Always the same cylinder first; when that one is quite dead, the next
//   more torque than the block holds   the gasket went at one cylinder, and what it squeezes goes out past it: weak at first, and then no bang at all
// Being worn, or hot, takes a little from every bang alike and stops none.
// All of it together costs what wear has always cost, on average: 30% of the power by the time the engine lets go. What is new is that it comes out of particular bangs. The sizes are chosen, not measured.
import { dpow } from './dmath.js';
export const WORN = 0.3;

/** The cylinders in the order they give up, and which one the gasket goes at: a thing of the engine itself, by its own number (unit in src/audio-profiles.js), so it is always the same ones. weak: how far each is from being the first to ping. */
export function frailty(unit, n) {
  let h = ((unit >>> 0) || 1) ^ 0x2f6e2b1; h = h >>> 0 || 1; const r = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h & 0xffffff) / 0x1000000; }, order = [], weak = [];
  for (let i = 0; i < n; i++) { order.push(i); weak.push(r()); } for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), k = order[i]; order[i] = order[j]; order[j] = k; }
  weak[order[0]] = 0; return { order, weak, gasket: order[n > 1 ? 1 : 0] };
}

/** What a boat's engine needs to have its bangs counted. E: { n, angles, cycle, unit } (src/dyno.js: engineOf). rng: the race's own, one for each lane. */
export function firing(E, rng) {
  const n = E.n, f = frailty(E.unit, n), at = E.angles.slice(0, n).map((a, i) => [((a % E.cycle) + E.cycle) % E.cycle, i]).sort((a, b) => a[0] - b[0]);
  return { n, cycle: E.cycle, spin: E.spin || 1, rng, order: f.order, gasket: f.gasket, at: at.map((x) => x[0]), who: at.map((x) => x[1]), next: 0, deg: 0, owed: 0, p: new Array(n).fill(0), any: false, dull: 1, dead: 0, missed: new Array(n).fill(0), seen: -1, share: E.cycle / n };
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
/** How likely each cylinder is to miss (p), and what is taken from every bang that does come (dull), for an engine worn by dmg, of which rev by over-revving and boost by too much torque. */
export function reckon(F, dmg, rev, boost) {
  const n = F.n, all = WORN * dmg * n, p = F.p; let sum = 0; F.any = false; F.dead = 0; F.dull = 1; for (let i = 0; i < n; i++) p[i] = 0; if (!(dmg > 0)) return;
  const of = (x) => (x > 0 ? dmg * dpow(Math.min(1, x / dmg), 0.7) : 0), a = of(rev), b = of(boost); // two causes with half each are each a little less than one alone (as in Trouble.tell)
  if (a > 0.06) { const mine = all * (a / dmg) * Math.min(1, (a - 0.06) * 5); for (let k = 0; k < n; k++) { const q = clamp(mine - k, 0, 1); if (q <= 0) break; p[F.order[k]] = q; sum += q; } }
  if (b > 0.5) { const g = F.gasket, q = Math.min(all - sum + p[g], clamp((b - 0.5) * 2.4, 0, 1)); if (q > p[g]) { sum += q - p[g]; p[g] = q; } }
  for (let i = 0; i < n; i++) if (p[i] >= 1) F.dead |= 1 << i; F.any = sum > 0;
  F.dull = n - sum > 1e-9 ? Math.max(0, 1 - (all - sum) / (n - sum)) : 1; // what the misses do not account for
}
/** The crank goes on by d degrees. Gives the share of its push it gets meanwhile. A bang that does not come leaves the crank with nothing until the next one is due: a whole cycle's share, however many ticks that lasts. */
export function turn(F, d) {
  F.deg += d; while (F.at[F.next] <= F.deg) { // everybody whose moment came in this step
    const i = F.who[F.next], p = F.p[i]; if (p >= 1 || (p > 0 && F.rng.next() < p)) { F.owed += F.share; F.missed[i]++; } if (++F.next >= F.n) { F.next = 0; F.deg -= F.cycle; } }
  if (!(F.owed > 0) || !(d > 0)) return 1; if (F.owed >= d) { F.owed -= d; return 0; } const k = 1 - F.owed / d; F.owed = 0; return k;
}
