// WHO TURNS UP LOOKING FOR A RACE: two days in three the day's challenger is one of the later drivers of the roster (src/roster.js, those with a line in it after the first sixteen) and not a stranger with a made-up name.
// They take turns: nobody comes twice until all of them have been. While you are still small they come in what a stranger would have brought that day, painted their way; once you can give it a race they bring their own boat.
import { hash32 } from './rng.js';
import { ROSTER, boatOf } from './roster.js';
import { POWERS, TIMES } from './rostertimes.js';

const FIRST = 16, OWN = [99, 99, 99, 9.3, 8, 7.1, 6.7, 0]; // by rivals beaten: the quickest boat (seconds over 200 m on light water) that anybody would think it fair to bring
const usual = (id) => (TIMES[id] ? TIMES[id][0][0][POWERS.indexOf(1)] : 0);
/** The day's guest, or null on the days a stranger comes. aboard(spec): what they turn up in, from the boat a stranger would have had. */
export function guest(day, lvl) {
  if (day % 3 === 0) return null; const L = ROSTER.slice(FIRST), k = day - Math.floor(day / 3) - 1, lap = Math.floor(k / L.length), key = (d) => hash32('guest ' + d.id, lap), d = L.map((x) => [key(x), x]).sort((a, b) => a[0] - b[0])[k % L.length][1];
  const own = usual(d.id) && usual(d.id) >= OWN[Math.min(lvl, OWN.length - 1)]; if (!own && d.drv[0] > 400) return null; // a rhinoceros does not fit in a stranger's boat: it goes down at the light. They come when they can bring their own
  return { id: d.id, name: d.name, say: d.say, aboard(made) {
    if (own) return boatOf(d);
    const [driverMass, skill, reckless, steady, care] = d.drv, hand = (x) => +(x * (lvl < 3 ? 0.8 : 1)).toFixed(2); return Object.assign({}, made, { name: d.boat, driverMass, skill: hand(skill), reckless, steady, care, livery: Object.assign({}, d.look) }); } };
}
