// Who may race the long distances. 800 metres and the mile are for boats that make a race of it: each has a time, and a boat has to have the pace for it.
// It is no table of engines: the boat runs the distance by itself, unseen, on a light chop, in the same race as every other (sim.js).
// PACE ONLY, NEVER SURVIVAL. A boat that is quick enough and will blow up, take off or fall to pieces on the way is let in, and nothing here may say so:
// not to the player, not by leaving a challenger out, not in a log. They find out in front of everybody.
import { alone, makeRun, stepRun } from './solo.js';

/** Seconds from the launch to the line. Shorter distances are open to anybody. */
export const QUICK = { 800: 60, 1600: 90 };
/** You earn them yourself, on a shakedown run: 400 metres alone. The seconds that open each. */
export const SHAKE = 400, OPENS = { 800: 30, 1600: 24 };
/** What a shakedown run was worth: 0, 800 or 1600. r: the boat's line in the race's result. If she went before the line, the speed she had shown by then decides. */
export function earned(r) {
  const broke = !!r.status && r.status !== 'FINISHED' && r.status !== 'DNF', ok = (d) => (!!r.et && r.et <= OPENS[d]) || (broke && r.maxSpeed >= d / QUICK[d]);
  return ok(1600) ? 1600 : ok(800) ? 800 : 0;
}
/** A boat is her hull, her engine and her turbo. Change one of them and she is another boat, and goes again; the set-up and everything else is free. */
export const careerKey = (c) => [c.hull, c.engine, c.turbo].join('|');
export const ticketOf = (c) => (c.tickets && c.tickets[careerKey(c)]) || 0;
const DONE = new Map();
/** { ok, et }: whether she has the pace, and the seconds she would need. There is nothing else to be learnt from it, on purpose. */
export function pace(spec, d) {
  const most = QUICK[d]; if (!most) return { ok: true, et: 0 };
  const s = JSON.parse(JSON.stringify(spec)); for (const k of ['name', 'blurb', 'livery', 'startDamage', 'heat']) delete s[k]; s.livery = {}; s.name = '';
  const key = d + JSON.stringify(s); if (DONE.has(key)) return DONE.get(key); if (DONE.size > 200) DONE.clear();
  const r = makeRun(alone({ specs: [s], distance: d, chop: 1, seed: 5, playerRT: 0, thermal: false })), // no engine heat (src/heat.js): a hot engine makes less and can seize inside a step, and both are survival
     b = r.boats[0]; let n = 0, t = 0;
  while (!r.result && !b.crashed && !b.stalled && t <= most && n++ < 240 * (most + 5)) { b.dmg = 0; b.waterAboard = 0; /* nothing wears, and she is baled: this asks how quick, not how long */ stepRun(r, false); r.events.length = 0; if (b.launched) t = r.t - b.launchT; }
  const cut = !b.finished && t <= most, left = d - Math.max(0, b.bowX), et = b.finished ? b.et : t + left / Math.max(0.5, cut ? b.maxSpeed : b.vx); // over on her back: go by the speed she had
  const out = { ok: et <= most || (cut && (b.maxSpeed >= d / most || t < 8)), et }; // gone before anybody could tell how quick she was: the benefit of the doubt
  DONE.set(key, out); return out;
}
