// The picture over the workshop and the free-build garage: your boat on an empty stretch of river. Hold REV and she goes, let go and she coasts.
// It is the race's own simulation (src/sim.js, through src/solo.js) and the race's own picture, with nobody else on the water, no lights, no line and nobody on the bank. The driver is the race's driver too: he only waits for REV instead of the green.
// Nothing here is kept: no wear, no bill, no time on the clock. A boat that is wrecked is put back.
import { DEG, Driver, DT, STAGE_ANGLE } from '../src/sim.js';
import { makeRun, stepRun } from '../src/solo.js';
import { drawFrame, stepParticles, clearParticles, keepSea, W } from '../src/render.js';
import { raceEvent, raceFrame, raceTick } from '../src/audio-feed.js';
import { keepEngine } from './riverengine.js';
import { felt, sharp } from './sharp.js';

/** The canvas on the page: the race's picture is 480 by 270, and this is the part of it from TOP down. */
export const OUT_W = W, OUT_H = 200;
const TOP = 62, FAR = 8000, SEED = 7340;

/** The race's driver, who shuts the throttle whenever REV is let go. Everything he does with it held is what he does in a race.
 *  He leaves the propeller in the water for STAY seconds after that, on enough throttle to keep the engine alive, and only then lifts it out. */
const STAY = 6;
class Hand extends Driver {
  step(b) {
    if (this.rev) { this.down = STAY; super.step(b); return; }
    const was = b.finished, a = b.alpha, thr = b.throttle; b.finished = true; super.step(b); b.finished = was; if (!(this.down > 0) || b.crashed) return; this.down -= DT;
    const s = b.spec, turn = (35 + 35 * this.skill) * DEG * DT, to = (v, by, up) => Math.max(-by, Math.min(up, v)); b.alpha = a + to(s.shaftAngle * DEG + this.adj - a, turn, turn);
    if (!b.stalled && !b.blown) b.throttle = thr + to(Math.max(0, Math.min(0.5, (900 - b.rpm) / 500)) - thr, 10 * DT, 5 * DT);
  }
}
const copy = (o) => JSON.parse(JSON.stringify(o));
const BROKE = { blade: 'The propeller threw a blade', torsion: 'The drive shaft twisted off', holed: 'The bottom stove in' };

export class Outing {
  constructor() { this.race = null; this.key = ''; this.last = 0; this.acc = 0; this.cam = { x: 0, ppm: 16 }; this.rev = false; this.on = false; this.wait = false; this.said = ''; this.mended = false; this.back = 0; this.top = 0; this.cd = { creak: 0, slam: 0 }; this.madeAt = 0; }
  get boat() { return this.race ? this.race.boats[0] : null; }

  /** Put this boat on the water. With one there already, the river stays as it is and she carries on where that one was: a slider can be moved with her under way. fresh: at rest and in one piece. */
  _make(spec, o, fresh) {
    const old = this.race, race = makeRun({ specs: [copy(spec), copy(spec)], distance: FAR, chop: o.chop, wind: o.wind || 0, seed: SEED, structural: !!o.structural, solo: true, aiRT: 1e6 });
    race.hideTree = race.quiet = true; race.phase = 'done'; race.result = { solo: true }; // no lights to wait for and nobody to beat
    const b = race.boats[0], hand = race.drivers[0] = new Hand(race.opts.specs[0]); hand.rev = false; hand.down = 0; b.launched = true; b.launchT = 0; b.rt = 0; b.boost = 0; b.throttle = 0; b.alpha = STAGE_ANGLE; b.rpm = 0; b.stalled = true; this.sunk = !!b.preFail; this.brought = b.waterAboard; /* what a boat with low sides has aboard by the time a race starts her: she is the same boat here */
    if (old && old.boats[0].x < FAR - 400) { const a = old.boats[0]; race.t = old.t; race.tick = old.tick;
      for (let k = 0; k < 2; k++) { race.lanes[k].h.set(old.lanes[k].h); race.lanes[k].v.set(old.lanes[k].v); }
      const dx = a.x - a.cgx + b.cgx - b.x; b.x += dx; b.bowX += dx; keepSea(old, race); keepEngine(a, b);
      if (!fresh && !a.crashed && !b.crashed && a.y < 1.5) { b.vx = a.vx; b.vy = a.vy; b.om = a.om; b.y += a.y - a.restY; b.th += a.th - a.restPitch; b.rpm = a.rpm; b.throttle = a.throttle; b.boost = Math.min(a.boost, b.spec.boostBar || 0); b.alpha = a.alpha; b.stalled = a.stalled; b.blown = a.blown; b.status = a.status; hand.rev = old.drivers[0].rev; hand.adj = old.drivers[0].adj; hand.down = old.drivers[0].down; } }
    this.race = race; this.madeAt = performance.now(); if (fresh || !old) { this.back = 0; this.mended = false; this.said = this.sunk ? 'She will not float like this.' : ''; }
  }

  _hear(audio, e) {
    const b = this.boat, v = Math.round(Math.max(0, b.vx) * 3.6);
    if (e.type === 'crash') { if (b.status !== 'HULL BROKE') this.said = b.status === 'SWAMPED' ? 'She filled up and sank.' : `${b.status === 'BLOWN OVER' ? 'She blew over backwards' : 'She stuffed her nose in'} at ${v} km/h.`; this.back = 3.2; }
    else if (e.type === 'blow') { this.said = e.heat && b.ht ? `The engine ${b.status === 'ENGINE SEIZED' ? 'seized' : 'cooked'} at ${Math.round(b.ht.Tm)} °C.` : `The engine blew at ${Math.round(b.rpm)} rpm.`; this.back = 3.2; }
    else if (e.type === 'stall') { this.said = 'Stalled: the propeller is more than the engine can turn.'; this.back = 1.8; }
    else if (e.type === 'struct') { this.said = `${e.cause === 'bending' ? (e.part === 'hull' ? 'Her back broke' : 'The tail folded') : BROKE[e.cause] || 'Something broke'} at ${v} km/h.`; this.back = 3.2; }
    else return; // the lights, which nobody here is waiting for
    this.wait = true; if (this.on) raceEvent(audio, this.race, e);
  }

  /** One picture. o: { on: the engine is running, rev: REV is held, pull: null or { rpm, thr, boost } while she is on the dyno, chop, wind, hour, wx, structural, scenery, audio } */
  frame(cv, spec, o) {
    if (!cv || !cv.isConnected || !spec) return; { const r = document.getElementById('vRaceLive'); if ((r && r.classList.contains('on')) || !cv.offsetWidth) return; } // a race is on over the top of it: the spray and the processor are the race's
    const now = performance.now(), gap = (now - this.last) / 1000, dt = Math.max(0, Math.min(0.08, gap)); this.last = now; if (gap > 0.6) { clearParticles(); this.acc = 0; }
    const key = JSON.stringify([Object.assign({}, spec, { livery: 0, name: 0, blurb: 0 }), o.chop, o.wind || 0, !!o.structural]);
    try {
      if (!this.race) { this._make(spec, o, true); this.key = key; }
      else if (key !== this.key && now - this.madeAt > 120) { const hurt = this.back > 0 || this.sunk; this._make(spec, o, hurt); this.key = key; }
      else if (this.boat.finished || !Number.isFinite(this.boat.x + this.boat.y + this.boat.th + this.boat.rpm)) { this.race = null; this._make(spec, o, true); }
    } catch (e) { this.said = 'She could not be put on the water like this.'; this.race = null; this.key = ''; return; }
    const race = this.race, hand = race.drivers[0]; let b = race.boats[0]; b.spec.livery = spec.livery; race.opts.wx = o.wx; // paint and weather change nothing she does
    if (!o.rev) this.wait = false; const hold = !!(o.on && o.rev && !this.wait && !o.pull && !b.crashed && !this.sunk);
    if (hold && !hand.rev) { hand.adj = 0; this.said = ''; this.mended = false; this.top = 0; } hand.rev = hold; this.rev = hold; if (o.pull) hand.down = 0;
    if (!b.blown && !b.crashed && !this.back) { if (o.on && b.stalled) { b.stalled = false; b.status = ''; b.rpm = 900; } else if (!o.on && !b.stalled) b.stalled = true; } // the key
    this.on = !!o.on; this.water = `${o.chop < 0.7 ? 'Glassy' : o.chop < 1.3 ? 'A light chop' : o.chop < 2 ? 'Choppy' : 'Rough'}, ${o.wind ? `${Math.abs(o.wind)} m/s ${o.wind > 0 ? 'headwind' : 'tailwind'}` : 'no wind'}`;

    this.acc = Math.min(0.1, this.acc + dt); let n = 0; while (this.acc >= DT && n < 24) {
      stepRun(race, false); this.acc -= DT; n++;
      if (!hold && !b.crashed && Math.abs(b.vx) < 0.5) { b.x -= b.vx * DT; b.bowX -= b.vx * DT; b.vx = 0; // a line ashore, once she has stopped
        if (!this.back) { b.dmg = Math.min(0.99, b.spec.startDamage || 0); if (b.waterAboard > this.brought) b.waterAboard = this.brought; const t = b.st, a = t && t.start; if (a) { t.hull = a.hull; t.skin = a.skin; t.shaft = t.tube = a.shaft; t.prop = a.prop; } } } // and whatever the last go wore or shipped is forgotten
      if (race.events.length) { for (const e of race.events) if (e.boat === 0) this._hear(o.audio, e); race.events.length = 0; }
      if (this.on) raceTick(o.audio, race, this.cd);
    }
    if (b.vx > this.top) this.top = b.vx;
    if (this.back > 0 && (this.back -= dt) <= 0) { this.back = 0; if (b.crashed || b.blown || (b.st && (b.st.drive < 1 || b.st.tail < 1 || b.st.holed || b.st.broke >= 0))) { const said = this.said; this._make(spec, o, true); this.said = said; this.mended = true; b = this.boat; clearParticles(); if (o.on) { b.stalled = false; b.rpm = 900; } } }

    // the camera stays with her, and stands back as she gets going
    const len = b.L + (b.spec.shaftLength || 3), near = Math.max(11, Math.min(22, OUT_W / (len + 9))), want = near * (1 - 0.32 * Math.min(1, Math.abs(b.vx) / 28)); this.cam.ppm += (want - this.cam.ppm) * (gap > 0.6 ? 1 : 1 - Math.exp(-dt * 1.6)); this.cam.x = b.x - (b.spec.shaftLength || 3) * 0.3;
    const real = [b.rpm, b.throttle, b.boost]; if (o.pull) { b.rpm = o.pull.rpm; b.throttle = o.pull.thr; b.boost = o.pull.boost; } // on the dyno she stays where she is, and only looks and smokes like it
    if (dt > 0) stepParticles(this.race, dt); felt(dt);
    const x = sharp(cv, OUT_W, OUT_H).x; x.save(); x.beginPath(); x.rect(0, 0, OUT_W, OUT_H); x.clip(); x.translate(0, -TOP);
    drawFrame(x, this.race, this.cam, now / 1000, o.scenery, false, o.hour === undefined ? 17.6 : o.hour); x.restore();
    [b.rpm, b.throttle, b.boost] = real;
  }

  /** The engine as the sound wants it: just what a race tells it. */
  tel() { return Object.assign(raceFrame(this.race, this.cam, W / 2, 1, false).boats[0], { slow: 1, launched: this.rev || Math.abs(this.boat.vx) > 1, gain: 1, pan: 0, dist: 0 }); }

  /** The line under the picture. */
  words(pulling) {
    const b = this.boat; if (this.said) return `<span class="ora">${this.said}</span>${this.mended && !this.back ? ' <span class="mut">She is in one piece again, and it cost nothing.</span>' : ''}`;
    if (!b) return ''; if (pulling) return '<span class="mut">On the dyno. She stays where she is.</span>'; const v = Math.max(0, b.vx) * 3.6;
    if (v < 2 && !this.rev) return this.on ? `<span class="mut">Hold REV and she goes. ${this.water}.</span>${this.top > 2 ? ` Best that time: <b>${Math.round(this.top * 3.6)} km/h</b>` : ''}` : `<span class="mut">Start the engine, then hold REV to take her out. ${this.water}.</span>`;
    const kg = Math.round(b.waterAboard), p = b.th * 57.2958, wet = Math.round((b.tele.imm || 0) * 100); return `<b class="yel">${Math.round(v)} km/h</b>${b.ht ? ` · engine <b class="${b.ht.x > 0 ? 'ora' : ''}">${Math.round(b.ht.Tm)} °C</b>` : ''} · nose <b>${p >= 0 ? 'up' : 'down'} ${Math.abs(p).toFixed(1)}°</b> · propeller <b>${wet}%</b> under${b.tele.wetLen === undefined ? '' : b.tele.wetLen > 0.05 ? ` · <b>${b.tele.wetLen.toFixed(1)} m</b> of hull wet` : ' · <b class="cy">hull clear of the water</b>'}${kg > 5 ? ` · <b class="cy">${kg} kg</b> of river aboard` : ''}`;
  }
}
