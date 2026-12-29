// What the sound engine is told about a race on the water. The simulation knows nothing of this; it only reads.
import { torqueNA, holds, DT } from './sim.js';
import { LANE_Z } from './render.js';
import { ambient } from './heat.js';

/** The air over the river, K, for the engine to breathe: the same air that cools the boats in the race (src/heat.js), which goes by the hour and not by the sky. */
export const airAt = (hour) => ambient(hour) + 273.15;

/** What has been using this engine up, and what is hurting it now. All of it is the race's own bookkeeping (src/sim.js, src/heat.js), read and never written, so the ears are told nothing that is not so.
 *  rev, boost, run, heat: the wear it has taken in this race, by cause. old: what it brought to the line (nobody kept the cause). strain: torque over what the block holds, where 1 and up does harm: the same sum the race does, with the
 *  limiter, the wear and the heat taken off. hot: how far past the hot line, 1 for each 30 degrees; at 2 it seizes. steam: the share of its water that has gone, while the rest is still at the boil. */
function harmOf(x, gross) {
  const h = x.ht, rev = x.dmgRev || 0, boost = x.dmgBoost || 0, run = x.dmgWear || 0, heat = h ? h.dmg : 0, hot = h && h.x > 0 ? h.x : 0;
  return { rev, boost, run, heat, old: Math.max(0, (x.dmg || 0) - rev - boost - run - heat), hot, strain: x.tele.cut ? 0 : Math.max(0, gross * (1 - 0.3 * (x.dmg || 0)) * (h ? h.pw : 1) / Math.max(1, holds(x))),
    steam: h ? h.lost * Math.max(0, Math.min(1, (h.Tc - h.boil + 8) / 8)) : 0 };
}
/** One frame of the race for audio.update(): both boats as they are now, heard from where the camera is. half: half the picture's width in its own pixels. */
export function raceFrame(race, cam, half, slow, paused) {
  return { paused: !!paused, slow, ear: cam.x, boats: (race.solo ? race.boats.slice(0, 1) : race.boats).map((x) => {
    const gross = torqueNA(x, x.rpm) * (1 + 0.85 * x.boost) * x.throttle, dist = Math.abs(x.x - cam.x);
    return { spec: x.spec, rpm: x.rpm, redline: x.spec.redline, throttle: x.throttle, boost: x.spec.boostBar > 0 ? x.boost / x.spec.boostBar : 0, load: Math.min(1.5, x.tele.load || 0), torque: x.tele.torque || 0, speed: Math.abs(x.vx), airK: airAt(race.opts && race.opts.hour),
      immersion: x.tele.imm !== undefined ? x.tele.imm : (x.launched ? 1 : 0), launched: !!x.launched, cut: !!x.tele.cut, dmg: x.dmg || 0, overboost: Math.max(0, gross / Math.max(1, holds(x))), wetLen: x.tele.wetLen || 0, shaftDrag: x.tele.shaftDrag || 0, harm: harmOf(x, gross), missed: x.fire && x.fire.missed, out: x.fire ? x.fire.dead : 0 /* the bangs that did not come (src/misfire.js) */, waterAboard: x.waterAboard || 0, slam: x.launched ? x.tele.slam || 0 : 0,
      blown: !!x.blown, stalled: !!x.stalled, crashed: !!x.crashed, st: x.st ? { drive: x.st.drive, tail: x.st.tail, holed: x.st.holed, bladesLeft: x.st.bladesLeft, blades: x.st.blades } : null,
      x: x.x, across: LANE_Z[x.lane], dist, gain: Math.max(0.14, 1 - dist / 68) * (x.lane === 0 ? 1 : 0.72), pan: Math.max(-1, Math.min(1, (x.x - cam.x) * cam.ppm / half)) };
  }) };
}
const SAME = { amber: 1, green: 1, foul: 1, blow: 1, crash: 1, stall: 1, finish: 1 };
/** The bangs and bells: an event of the race, as a sound. */
export function raceEvent(audio, race, e) {
  if (!audio) return; if (SAME[e.type]) audio.event(e.type); else if (e.type === 'struct') audio.event(e.part === 'prop' ? 'ping' : e.part === 'shaft' ? 'snap' : 'crack', { hullMat: race.boats[e.boat].spec.hullMat, shaftId: race.boats[e.boat].spec.shaftId, propId: race.boats[e.boat].spec.propId });
}
/** Once a tick: the hull creaking before it breaks, and landing on the water. cd holds the two countdowns between sounds. */
export function raceTick(audio, race, cd) {
  cd.creak -= DT; cd.slam -= DT; if (!audio) return; const b0 = race.boats[0], st = b0.st;
  if (st && st.u && cd.creak <= 0 && !b0.crashed) { const u = Math.max(st.u.hull, st.u.skin, st.u.tors, st.u.tube); if (u > 0.6) { cd.creak = 0.3; audio.event('creak', { intensity: Math.min(1, (u - 0.6) / 0.5), hullMat: b0.spec.hullMat }); } }
  for (let k = 0; k < 2; k++) { const b = race.boats[k]; if (!b.crashed && b.tele.slam > 30000 && b.vy < -0.4 && cd.slam <= 0) { cd.slam = 0.25; audio.event('splash', Math.min(1, b.tele.slam / 120000) * (k === 0 ? 1 : 0.6)); } }
}
