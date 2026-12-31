// TWO PEOPLE, ONE RACE, without the pages (mockups/phone/duel.js). Nothing on the river is ever sent from one device to the other. Each runs the whole race itself, and the simulation gives both the same answer to
// the last bit, so all that has to travel is who sails what, on which water, and the tick at which each let go. Each player's own boat is in their near lane: the other device runs the mirror of the same race.
// The board (live-server.mjs) only passes notes and tells the time. It knows no rules, so anything that can pass a note can take its place.
import { ROSTER, boatOf, byId } from './roster.js';
import { POWERS, TIMES } from './rostertimes.js';
import { paceOf, powerFor } from './quick.js';
import { stateHash } from './sim.js';
import { makeRun, stepRun } from './solo.js';

export const HZ = 240, DISTS = [100, 200, 300], RULES = 1;
const num = (x, lo, hi, d) => (Number.isFinite(+x) ? Math.min(hi, Math.max(lo, +x)) : d);
/** What one device tells the other, held to what it may be. A note comes from somebody else's machine. */
export function cleanDeal(d) {
  if (!d || !byId[d.a] || !byId[d.b]) return null;
  return { a: d.a, b: d.b, pa: num(d.pa, POWERS[0], POWERS[POWERS.length - 1], 1), pb: num(d.pb, POWERS[0], POWERS[POWERS.length - 1], 1), dist: DISTS.includes(+d.dist) ? +d.dist : 200, seed: num(d.seed, 0, 0xffffffff, 1) >>> 0, at: num(d.at, 0, 9e15, 0), n: num(d.n, 0, 1e6, 0) | 0, hour: num(d.hour, 0, 24, 17.6) };
}
/** lead: seconds a is still quicker by when no more can be done. Engines turned until the two boats need the same time: the quicker one down, the slower one up, and they meet where they can. */
export function evened(a, b, dist) {
  if (dist < 200) dist = 200; const A = paceOf(a, dist), B = paceOf(b, dist); let best = null;
  for (let i = 0; i <= 40; i++) { const want = A + (B - A) * i / 40, [pa, ta] = powerFor(a, want, dist, 1), [pb, tb] = powerFor(b, want, dist, 1), off = Math.abs(ta - tb) + 0.02 * Math.abs(i / 40 - 0.5); if (!best || off < best.off) best = { pa, pb, off, lead: tb - ta }; }
  return best;
}
/** The race as this device runs it. side 0 made the deal, side 1 was sent it. */
export function optsOf(D, side) {
  const A = boatOf(byId[D.a], { power: D.pa }), B = boatOf(byId[D.b], { power: D.pb });
  return { specs: side ? [B, A] : [A, B], distance: D.dist, chop: 1, wind: 0, seed: D.seed, hour: D.hour, aiRT: 1e9, limit: 40, mirror: !!side }; // aiRT: nobody launches for the other boat but the one whose boat it is
}
/** How far apart two people who let go at the same moment would finish, seconds: side 0's lead. null: one of them does not get there. */
export function trial(D) { const o = optsOf(D, 0), r = makeRun({ ...o, aiRT: 0.25, playerRT: 0.25 }); let guard = HZ * 70; while (!r.result && guard-- > 0) { stepRun(r, false); r.events.length = 0; } const [x, y] = r.boats; return x.finished && y.finished ? y.finishT - x.finishT : null; }
/** A fair race: some water is kinder to one boat than to the other, so a few are tried and the evenest is kept. One trial for each step, so that a page can breathe between them. */
export function* fair(D, rnd, tries = 6) { let best = null; for (let i = 0; i < tries; i++) { const E = { ...D, seed: (rnd() * 0xffffffff) >>> 0 }, gap = trial(E), off = gap === null ? 9 : Math.abs(gap); if (!best || off < best.off) best = { D: E, off, gap }; if (best.off < 0.04) break; yield i; } return best; }

/** The other boat, while its launch is on the way here. The picture runs on at once with it held on the line. A second race follows behind, only as far as the other side has vouched for, so when the news comes it goes back to
 *  that very tick, lets go, catches up in a blink and becomes the picture. */
export class Follow {
  constructor(opts) { this.behind = makeRun(opts); this.sure = 0; this.foe = null; this.mine = null; }
  /** They had not let go before tick t. */
  heard(t) { if (t > this.sure) this.sure = t; }
  /** They let go at tick t. */
  gone(t) { if (this.foe === null) this.foe = t; }
  /** Brings the second race on. Gives it back once it has caught up with the first and both agree about everything that is known. */
  step(race) {
    const f = this.behind; if (!f) return null; if (this.mine !== null) f.opts.playerLaunchTick = this.mine;
    if (this.foe !== null && this.foe >= race.tick) { race.opts.foeLaunchTick = this.foe; this.behind = null; return null; } // it has not happened here yet: nothing to put right
    if (this.foe !== null) f.opts.foeLaunchTick = this.foe; const to = this.foe !== null ? race.tick : Math.min(race.tick, this.sure), told = [];
    while (f.tick < to) { stepRun(f, false); for (const e of f.events) if (e.boat === 1 && (e.type === 'launch' || e.type === 'foul')) told.push(e); f.events.length = 0; }
    if (this.foe === null) return null; this.behind = null; f.events.push(...told); return f;
  }
}
/** The race's number as side 0 would work it out, so that two devices can compare. */
export const seal = (race) => stateHash({ tick: race.tick, boats: race.opts.mirror ? [race.boats[1], race.boats[0]] : race.boats });
export const DRIVERS = ROSTER.map((d) => d.id); void TIMES;
