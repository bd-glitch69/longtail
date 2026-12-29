// The prop man: he tries eighteen propellers cut from the blank you own, on the test water, and fits the quickest. Whole races, run one at a time so that the page keeps drawing.
import * as C from './career.js';
import { runHeadless } from './sim.js';

const r2 = (x) => Math.round(x * 100) / 100;
/** The propellers he will try: six pitches at three diameters, all inside what the blank allows. */
export function propJobs(c) {
  const pr = C.PROPS[c.prop], lo = pr.pMin || 0.14, out = []; for (let q = 0; q < 6; q++) for (let k = 0; k < 3; k++) out.push({ propPitch: r2(lo + (pr.pMax - lo) * q / 5), propDiameter: r2(pr.dMin + (pr.dMax - pr.dMin) * k / 2) }); return out;
}
/** Run one setting over the test water: the time, or a very large number if the boat did not get there in one piece. */
export function propRun(c, tune, dist) {
  const was = c.tune; let sp; try { c.tune = Object.assign({}, was, tune || {}); sp = C.buildSpec(c); } finally { c.tune = was; }
  const b = runHeadless({ specs: [sp, sp], distance: dist, chop: 1, wind: 0, seed: c.day, structural: !!c.structural, playerRT: 0.2, aiRT: 0.2 }).result.boats[0]; return b.status === 'FINISHED' && b.dmg < 0.5 ? b.et : 1e9;
}
/** Try them all. step(n, of) is called between runs; done({ before, best, keep, dist, paid }) at the end. He is paid only if he finds something better. */
export function propMan(c, step, done) {
  const i = c.beaten.findIndex((x) => !x), dist = C.rivalAt(c, i < 0 ? C.RIVALS.length - 1 : i).dist, jobs = [null, ...propJobs(c)], key = c.day + c.prop + c.engine + c.hull; let n = 0, before = 1e9, best = 1e9, keep = null;
  const next = () => {
    if (key !== c.day + c.prop + c.engine + c.hull) { done(null); return; }
    const t = propRun(c, jobs[n], dist); if (!n) { before = best = t; } else if (t < best - 0.0005) { best = t; keep = jobs[n]; }
    if (++n < jobs.length) { step(n, jobs.length); setTimeout(next, 0); return; }
    let paid = null; if (keep) { paid = C.tuneQuote(c); if (c.money < paid.due) { done({ before, best, keep: null, dist, broke: true }); return; } C.payTune(c); Object.assign(c.tune, keep); C.clampTune(c); }
    c.log.push(`Day ${c.day}. The prop man tried eighteen propellers. ${keep ? `He fitted ${keep.propDiameter} m by ${keep.propPitch} m: ${best.toFixed(2)} s over ${dist} m${before < 1e9 ? ', from ' + before.toFixed(2) : ''}.` : 'None was better than yours, so he charged nothing.'}`); done({ before, best, keep, dist, paid });
  };
  step(0, jobs.length); setTimeout(next, 20);
}
