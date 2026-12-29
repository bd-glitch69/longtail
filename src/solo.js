// A run against nobody. The race (sim.js) always holds two boats, and is not to be changed, so an empty lane is a boat that is out of it
// before the light: it never leaves, never touches the water and is never drawn or heard. opts.solo asks for it; without that this is
// createRace and stepRace exactly as they are.
import { createRace, stepRace } from './sim.js';

/** What a run alone is asked for: the same boat in the other lane (it needs one), and nobody to press its button. */
export const alone = (raceOpts) => { const o = Object.assign({}, raceOpts, { solo: true, aiRT: 1e6 }); delete o.together; o.specs = [o.specs[0], JSON.parse(JSON.stringify(o.specs[0]))]; return o; };

function park(race) {
  const [a, b] = race.boats; b.crashed = true; b.status = ''; b.launched = false; // out of the race: sim.js then waits for nobody but you
  b.x = a.x; b.y = 0; b.th = 0; b.vx = 0; b.vy = 0; b.om = 0; b.bowX = 0; b.rpm = 0; b.boost = 0; b.waterAboard = 0; // carried along beside you, so the river is worked out where you are
}
export function makeRun(opts) { const race = createRace(opts); if (opts.solo) { race.solo = true; park(race); } return race; }
export function stepRun(race, press) {
  stepRace(race, press); if (!race.solo) return; park(race);
  const R = race.result; if (!R || R.solo) return; const a = race.boats[0]; // nobody won and nobody lost
  R.solo = true; R.winner = -1; R.marginS = 0; R.marginM = 0; R.reason = a.finished ? 'nobody in the other lane' : 'did not reach the line'; R.boats[1].status = ''; R.boats[1].foul = false;
}
/** The lanes with somebody in them, the far one first, as they are drawn. */
export const lanesOf = (race) => (race.solo ? [0] : [1, 0]);
