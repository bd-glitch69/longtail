// Screens 4 & 5: ACTIVE RACE (Player / Spectator / Workshop Test-Tune) + POST-RACE RESULTS.
// Design Update 02 (Pass A + B4 foundations):
//   - Immutable frozenResult computed ONCE at original finish; replay/tabs/peek NEVER mutate deltas or logs
//   - Deterministic SLO-MO FINISH replay using exact playerLaunchTick; preserves original result & hash
//   - Role-accurate slips: Spectator (no own-workshop shortcut, per-boat observations), Career (ledger vs repair est), Test (ET-first)
//   - Single heat resolution guard (heatResolved) across Back to Bracket, Watch Next Race, and Replay
//   - Accurate finish wording: PHOTO FINISH only when 0 < marginS <= 0.25; trailing "XX m to go" banner
//   - 3 optional playtest regression fixtures (never hardcoded for normal seeds)
import * as C from '../src/career.js';
import * as CH from '../src/champ.js';
import * as F from '../src/factory.js';
import * as BL from '../src/baseline.js';
import { DT, DEG, stateHash, runHeadless, dunked, START } from '../src/sim.js';
import { alone, makeRun, stepRun } from '../src/solo.js';
import { heatWord, suited } from '../src/heat.js';
import { inferEngineId } from '../src/audio-profiles.js';
import { DISTANCES, PARAMS, SCREWS } from '../src/presets.js';
import { drawFrame, stepParticles, clearParticles, burst, W, H } from '../src/render.js';
import { drawPrettyTree } from './atmosphere.js';
import { felt, raceFine } from './sharp.js';
import { RaceCam } from './racecam.js';
import { judge, verdictHtml } from './shakedown.js';
import { SHAKE } from '../src/reach.js';
import { engineReady } from './riverengine.js';
import { raceFrame, raceEvent, raceTick } from '../src/audio-feed.js';
import { baht, esc, fmtDate, todaysWater } from './state.js';
import { waterById, envOf } from '../fishing/src/world.js';
import { after, careerAt, clockOn, freeAt, hm, passCareer, setFree, stamp } from './clock.js';
import { garageNoteRun, garageSlips } from './garage.js';
import { copyText, openCompare, raceSlips, slipRows, slipText, testSlips, tuneText } from './slips.js';
import { challengeLink, getHandle, setHandle, cleanHandle } from './challenge.js';

let cur = null;
/** Where the race is being heard from, in metres down the course; null when nobody is racing. */
export const raceEar = () => (cur && cur.cam && cur.race && !cur.race.quiet ? cur.cam.ear : null);
const audioOf = (s) => (s && s.ctxApp && s.ctxApp.getAudio ? s.ctxApp.getAudio() : null);
const isMuted = () => { try { return localStorage.getItem('longtail.mute') === '1'; } catch (e) { return false; } };
const setMute = (m) => { try { localStorage.setItem('longtail.mute', m ? '1' : '0'); } catch (e) { /* it is only remembered for this visit */ } };
let mutedNow = isMuted(); // read again at every start: a phone has one sound switch for the whole game, under MORE
/** How finely the race is drawn, on this device: 2 (normal) or 1 (low, the old look). Drawing only. Everything is still placed on the same 480 by 270 grid. */
let raf = null, lastNow = 0, acc = 0;

export function stopRaceLoop() {
  if (raf) { cancelAnimationFrame(raf); raf = null; }
  if (cur && cur.ctxApp && cur.ctxApp.getAudio) {
    const a = cur.ctxApp.getAudio();
    if (a) a.update({ paused: true, boats: [] });
  }
}

function buildRaceConfig(ctxApp, mode, opts = {}) {
  const c = ctxApp.state.c, h = CH.ensure(c);
  if (opts.fixture) {
    // Optional playtest regression fixtures (explicitly triggered from review bar only)
    if (opts.fixture === 'runaway') {
      return {
        mode: 'spectator', title: 'FIXTURE · HYPOTHESIS FOUR v LAST CROSSING', isFixture: true,
        labels: ['Professor Wichai', 'Ferry Pensioners'],
        boatNames: ['Hypothesis Four', 'Last Crossing'],
        roundName: 'Quarter-final (Fixture)',
        matchupNote: 'Speed vs. reliability · 200 m course',
        raceOpts: { specs: [CH.teamSpec(c, 'wichai'), CH.teamSpec(c, 'ferry')], distance: 200, chop: 0.7, wind: 0, seed: 7711, structural: true, playerRT: 0.18, aiRT: 0.22, hour: 17.6 },
      };
    }
    if (opts.fixture === 'close') {
      const fresh = C.newCareer();
      CH.ensure(fresh);
      return {
        mode: 'spectator', title: 'FIXTURE · CHAO PHRAYA THUNDER v RAIN DOG', isFixture: true,
        labels: ['Big Chai', 'Monsoon Sisters'],
        boatNames: ['Chao Phraya Thunder', 'Rain Dog'],
        roundName: 'Semi-final (Fixture)',
        matchupNote: 'Close finish fixture · pre-upgrade champ specs · 200 m rough chop',
        raceOpts: { specs: [CH.teamSpec(fresh, 'chai'), CH.teamSpec(fresh, 'monsoon')], distance: 200, chop: 2.8, wind: 2, seed: 12, structural: true, playerRT: 0.35, aiRT: 0.19, hour: 17.6 },
      };
    }
    if (opts.fixture === 'nongtai') {
      return {
        mode: 'spectator', title: 'FIXTURE · NONG TAI v LUCKY NINE', isFixture: true,
        labels: ['Doctor Death', 'Lucky 9 Batteries'],
        boatNames: ['Nong Tai', 'Lucky Nine'],
        roundName: 'FINAL (Fixture)',
        matchupNote: 'Blade-root strain & over-redline telemetry · historical fixture',
        raceOpts: { specs: [CH.teamSpec(c, 'death'), CH.teamSpec(c, 'lucky')], distance: 300, chop: 1.0, wind: 0, seed: 9104, structural: true, playerRT: 0.20, aiRT: 0.188, hour: 18.8 },
      };
    }
  }
  if (opts.online) { // a race from the online river: a replay of one the judge has settled, or a practice start for your launch. Nothing here touches the career.
    const O = opts.online, cl = (x) => JSON.parse(JSON.stringify(x)), names = O.specs.map((sp) => String(sp.name || 'Boat')), who = O.watch && O.rival && String(O.rival.name).includes(' v ') ? String(O.rival.name).split(' v ') : ['You', (O.rival && O.rival.name) || 'The pace boat'];
    return { mode: O.watch ? 'spectator' : 'player', title: String(O.title || (O.test ? 'ONLINE · MAKE YOUR LAUNCH' : 'ONLINE')).toUpperCase(), labels: who, boatNames: names, roundName: 'Online', isFixture: true, free: true, online: O,
      matchupNote: `${O.distance} m · chop ${O.chop}${O.rival && O.rival.name ? ' · ' + O.rival.name : ''}`,
      raceOpts: { specs: cl(O.specs), distance: O.distance, chop: O.chop, wind: O.wind || 0, seed: O.seed >>> 0, structural: !!O.structural, dunk: O.dunk, playerRT: O.watch ? O.watchRT : undefined, aiRT: O.aiRT, hour: O.hour === undefined ? 17.6 : O.hour } };
  }
  if (opts.quick) { // quick play and the tournament (src/quick.js): finished boats, no career, no bills
    const Q = opts.quick; return { mode: 'player', title: Q.title.toUpperCase(), labels: ['You', Q.foe], boatNames: Q.boats, roundName: Q.round, isFixture: true, free: true, quick: Q, driverName: Q.driver, matchupNote: Q.note, raceOpts: JSON.parse(JSON.stringify(Q.opts)) };
  }
  if (opts.free) { // the free-build sandbox: any two boats, no bills, nothing booked
    const F = opts.free, cl = (x) => JSON.parse(JSON.stringify(x)), late = F.distance > 400 ? { limit: 360 } : null, hs = (x) => C.heatSpec(cl(x), !!c.heat, inferEngineId(x)); // any boat over any distance, and time for the slowest to get there. Engine heat follows the setting; a challenger's boat comes as it was sent
    if (F.solo) return { mode: F.equal ? 'spectator' : 'player', title: `${F.equal ? 'COMPARISON PASS' : 'FREE RUN'} · ${F.a.name.toUpperCase()}`, labels: [F.a.name, 'Nobody'], boatNames: [F.a.name, 'Nobody'], roundName: 'Free-build', isFixture: true, free: true, freeOpts: F, solo: true,
      matchupNote: `${F.distance} m · chop ${F.chop}${F.wind ? ' · wind ' + F.wind + ' m/s' : ''} · nobody in the other lane`,
      raceOpts: alone({ ...late, specs: [hs(F.a)], distance: F.distance, chop: F.chop, wind: F.wind || 0, seed: F.seed >>> 0, structural: !!c.structural, playerRT: F.equal ? 0.3 : undefined, hour: F.hour === undefined ? 17.6 : F.hour }) };
    return { mode: F.equal ? 'spectator' : 'player', title: `${F.equal ? 'COMPARISON PASS' : 'FREE RUN'} · ${F.a.name.toUpperCase()} v ${F.b.name.toUpperCase()}`, labels: [F.a.name, F.b.name], boatNames: [F.a.name, F.b.name], roundName: 'Free-build', isFixture: true, free: true, freeOpts: F,
      matchupNote: F.challenge ? `${F.distance} m · chop ${F.chop} · a challenge from ${F.challenge.by}: their boat, their reaction, the same river` : `${F.distance} m · chop ${F.chop}${F.wind ? ' · wind ' + F.wind + ' m/s' : ''} · ${F.equal ? 'both boats leave 0.300 s after green, on the same water every pass' : 'no bills, nothing booked'}`,
      raceOpts: { ...late, specs: [hs(F.a), F.challenge ? cl(F.b) : hs(F.b)], distance: F.distance, chop: F.chop, wind: F.wind || 0, seed: F.seed >>> 0, structural: !!c.structural, dunk: F.challenge && dunked(F.challenge.p) ? [false, true] : undefined, aiRT: F.equal ? 0.3 : F.aiRT, playerRT: F.equal ? 0.3 : undefined, hour: F.hour === undefined ? 17.6 : F.hour } };
  }
  if (opts.works) { // your race in a factory round: the team's boat, the set-up you asked for, the round's own water and seed
    const { nx, set } = opts.works, R = F.prepare(c, nx, set), p = F.pack(R.a.t), q = F.pack(R.b.t);
    return { mode: 'player', title: `FACTORY LEAGUE · ${p.boat.toUpperCase()} v ${q.boat.toUpperCase()}`, labels: ['You', F.nameOf(c, R.b.who)], boatNames: [p.boat, q.boat], roundName: { H: 'Heat', S: 'Semi-final', F: 'Final' }[R.rd], works: { set }, team: true, matchupNote: `${F.nameOf(c, R.b.who)} for ${q.name} · 600 m · ${c.works.cur.words} · ${set === 'f' ? 'fast' : 'safe'} set-up`, raceOpts: F.optsOf(R) };
  }
  if (opts.trial) { const I = c.works.inv; if (!I || I.runs.length >= 3) return null; const p = F.pack(I.team);
    return { mode: 'player', title: `TEST FOR ${p.name.toUpperCase()} · RUN ${I.runs.length + 1} OF 3`, labels: ['You', 'The test boat'], boatNames: [p.boat, p.boat], roundName: 'Test', trial: true, team: true, matchupNote: `${p.name} · 600 m · your reaction counts, and so does doing it again`, raceOpts: F.trialOpts(c, I.team, I.runs.length, F.myDrive(c), undefined) }; }
  if (opts.worksReplay) { const R = opts.worksReplay, n = (x) => F.nameOf(c, x.who);
    return { mode: 'spectator', title: `FACTORY LEAGUE · ${{ H: 'HEAT', S: 'SEMI-FINAL', F: 'FINAL' }[R.rd]}`, labels: [n(R.a), n(R.b)], boatNames: [F.pack(R.a.t).boat, F.pack(R.b.t).boat], roundName: `${{ H: 'Heat', S: 'Semi-final', F: 'Final' }[R.rd]}, ${opts.note.place}`, isHistorical: true, isFixture: true, worksReplay: true, team: true, matchupNote: `600 m · ${opts.note.words} · the race as it was run`, raceOpts: F.optsOf(R) }; }
  if (mode === 'player' && opts.champNx) { // your own race in the championship: the meeting's water, seed and their reaction
    const nx = opts.champNx, info = h.cur.info; CH.readyRace(c); if (!CH.canStart(c, nx.b)) { const w = CH.runNext(c); ctxApp.save(); return { walkover: `${CH.nameOf(c, nx.b)} could not mend the boat in time. ${w && w.rec ? 'You go through: ' + w.rec.why + '.' : ''}` }; }
    const ro = CH.raceOpts(c, nx);
    return { mode: 'player', title: `${CH.ROUND_NAMES[nx.rd].toUpperCase()} v ${CH.nameOf(c, nx.b).toUpperCase()}`, labels: [c.name, CH.nameOf(c, nx.b)], boatNames: [c.name, CH.boatOf(c, nx.b)],
      roundName: CH.ROUND_NAMES[nx.rd], isFinal: nx.rd === 'F', champMine: true, matchupNote: `${info.dist} m · ${info.words} · ${info.place}`, raceOpts: ro };
  }
  if (mode === 'player' && (opts.daily || opts.cup)) { // today's challenger, or the Lantern Cup
    const K = opts.cup ? C.cup(c) : null, R = opts.cup ? K.R : C.challenger(c), cond = opts.cup ? K.cond : C.conditions(c, 99);
    return { mode: 'player', title: `${opts.cup ? 'LANTERN CUP ' + (K.stage === 'final' ? 'FINAL' : 'SEMI-FINAL') : 'CHALLENGER'} v ${R.name.toUpperCase()}`, labels: [c.name, R.name], boatNames: [c.name, R.boat],
      roundName: opts.cup ? 'Lantern Cup' : "Today's challenger", matchupNote: `${R.dist} m · ${cond.words}${R.purse ? ' · Purse ' + baht(R.purse) : ''}`, rival: R, daily: R, rivalIdx: -1, bet: opts.cup ? 0 : (opts.bet || 0),
      raceOpts: { specs: [C.buildSpec(c), JSON.parse(JSON.stringify(R.spec))], distance: R.dist, chop: cond.chop, wind: cond.wind, seed: cond.seed, structural: !!c.structural, hour: cond.hour } };
  }
  if (mode === 'spectator' && opts.card) { // tonight's undercard, with your money on one of them
    const U = C.undercard(c), A = C.rivalAt(c, U.a), B = C.rivalAt(c, U.b), k = opts.card;
    return { mode: 'spectator', title: `UNDERCARD · ${A.name.toUpperCase()} v ${B.name.toUpperCase()}`, labels: [A.name, B.name], boatNames: [A.boat, B.boat], roundName: 'Undercard', card: k,
      matchupNote: `${U.dist} m · ${U.cond.words} · ${baht(k.stake)} on ${[A, B][k.pick].name}, pays ${k.pays[k.pick]} to 1`,
      raceOpts: { specs: [JSON.parse(JSON.stringify(A.spec)), JSON.parse(JSON.stringify(B.spec))], distance: U.dist, chop: U.cond.chop, wind: U.cond.wind, seed: U.seed, structural: !!c.structural, playerRT: U.rtA, hour: U.cond.hour } };
  }
  if (mode === 'test') {
    const nx = C.rivalAt(c, Math.max(0, c.beaten.findIndex(x => !x))) || C.rivalAt(c, C.RIVALS.length - 1);
    const { snap, base, raceOpts } = BL.testOpts(c, opts.shake ? SHAKE : DISTANCES.includes(c.testDist) ? c.testDist : nx.dist);
    const alike = { snap, tuneSnap: { ...c.tune }, condKey: `d${c.day}:c1:w0:s${START}`, boatUid: ctxApp.state.boatUid };
    if (c.testAlone || opts.shake) return { mode, shake: !!opts.shake, title: opts.shake ? 'SHAKEDOWN RUN' : 'TEST RUN', labels: [c.name, 'Nobody in the other lane'], boatNames: [c.name, 'Nobody'], tags: [c.name, 'Nobody'], roundName: 'Test run', base: null, solo: true, ...alike, raceOpts: alone(raceOpts) };
    return {
      mode, title: 'TEST RUN', labels: [c.name, base ? `BASELINE: ${BL.words(base)}` : 'No baseline yet: your first finished run becomes it'],
      boatNames: [c.name, base ? 'Baseline' : 'Your own boat'], tags: [c.name, base ? 'Baseline' : 'Your own boat'],
      roundName: 'Test run',
      snap, base,
      tuneSnap: { ...c.tune },
      condKey: `d${c.day}:c1:w0:s${START}`,
      boatUid: ctxApp.state.boatUid,
      raceOpts,
    };
  }
  if (mode === 'spectator') {
    if (opts.replayRec) {
      const r = opts.replayRec, info = opts.info;
      return {
        mode, title: `HISTORICAL REPLAY · ${CH.ROUND_NAMES[r.rd]}`,
        labels: [CH.nameOf(c, r.a), CH.nameOf(c, r.b)],
        boatNames: [CH.boatOf(c, r.a), CH.boatOf(c, r.b)],
        roundName: CH.ROUND_NAMES[r.rd],
        isHistorical: true,
        matchupNote: 'Archived race replay · will not alter standings',
        raceOpts: { specs: JSON.parse(JSON.stringify(r.sp)), distance: info.dist, chop: info.chop, wind: info.wind, seed: r.o.seed, structural: r.o.st, dunk: dunked(r.o.v), playerRT: r.o.rt[0] ?? 0.2, aiRT: r.o.rt[1], hour: info.hour },
      };
    }
    const nx = opts.champNx || CH.nextRace(c);
    if (nx && !nx.mine && h.cur) { // as the career screen always did it: the river runs the race and books it, then you watch that same race
      const sa0 = CH.statsOf(c, nx.a), sb0 = CH.statsOf(c, nx.b), d0 = h.cur.info.dist, note0 = `Best before today: ${sa0.best[d0] ? sa0.best[d0].toFixed(2) + ' s' : '—'} vs ${sb0.best[d0] ? sb0.best[d0].toFixed(2) + ' s' : '—'}`;
      const done = CH.runNext(c); ctxApp.save();
      if (!done || !done.rec) return null;
      const r = done.rec, info = h.cur.info;
      if (!r.sp) return { walkover: `${CH.nameOf(c, r.w === 0 ? r.a : r.b)} go through: ${r.why}.` };
      return { mode, title: `SPECTATOR · ${CH.ROUND_NAMES[r.rd]}`, labels: [CH.nameOf(c, r.a), CH.nameOf(c, r.b)], boatNames: [CH.boatOf(c, r.a), CH.boatOf(c, r.b)], roundName: CH.ROUND_NAMES[r.rd], isFinal: r.rd === 'F', isHistorical: true, booked: true, matchupNote: note0,
        raceOpts: { specs: JSON.parse(JSON.stringify(r.sp)), distance: info.dist, chop: info.chop, wind: info.wind, seed: r.o.seed, structural: r.o.st, dunk: dunked(r.o.v), playerRT: r.o.rt[0] ?? undefined, aiRT: r.o.rt[1], hour: info.hour } };
    }
    if (false) {
      const ro = CH.raceOpts(c, nx);
      const sa = CH.statsOf(c, nx.a), sb = CH.statsOf(c, nx.b);
      const note = `Last best: ${sa.best[h.cur.info.dist] ? sa.best[h.cur.info.dist].toFixed(2) + 's' : '—'} vs ${sb.best[h.cur.info.dist] ? sb.best[h.cur.info.dist].toFixed(2) + 's' : '—'}`;
      return {
        mode, title: `SPECTATOR · ${CH.ROUND_NAMES[nx.rd]}`,
        labels: [CH.nameOf(c, nx.a), CH.nameOf(c, nx.b)],
        boatNames: [CH.boatOf(c, nx.a), CH.boatOf(c, nx.b)],
        roundName: CH.ROUND_NAMES[nx.rd],
        isFinal: nx.rd === 'F',
        champNx: nx,
        matchupNote: note,
        raceOpts: ro,
      };
    }
    const sa = CH.teamSpec(c, 'fon'), sb = CH.teamSpec(c, 'chai');
    return {
      mode, title: 'SPECTATOR · EXHIBITION', isHistorical: true,
      labels: ['Miss Fon', 'Big Chai'],
      boatNames: ['Pink Mosquito', 'Chao Phraya Thunder'],
      roundName: 'Exhibition',
      matchupNote: 'Light hull vs. boosted truck diesel · 200 m',
      raceOpts: { specs: [sa, sb], distance: 200, chop: 1.1, wind: 2, seed: 8821 + Math.floor(Math.random() * 500), structural: true, playerRT: 0.17, aiRT: 0.21, hour: 17.6 },
    };
  }
  const rIdx = opts.rivalIdx !== undefined ? opts.rivalIdx : Math.max(0, c.beaten.findIndex(x => !x));
  const R = C.rivalAt(c, rIdx) || C.rivalAt(c, 0);
  const cond = C.conditions(c, rIdx);
  return {
    mode: 'player', title: `v ${R.name.toUpperCase()}`,
    labels: [c.name, R.name],
    boatNames: [c.name, R.boat],
    roundName: `Ladder #${rIdx + 1}`,
    matchupNote: `${R.dist} m · ${cond.words} · Purse ${baht(C.purseFor(c, rIdx))}`,
    rival: R, rivalIdx: rIdx,
    bet: opts.bet || 0,
    raceOpts: { specs: [C.buildSpec(c), JSON.parse(JSON.stringify(R.spec))], distance: R.dist, chop: cond.chop, wind: cond.wind, seed: cond.seed, structural: !!c.structural, hour: cond.hour },
  };
}

function fastForwardToResult(cfg) {
  const r = makeRun({ ...cfg.raceOpts, playerRT: cfg.raceOpts.playerRT ?? 0.19 });
  const logs = [[], []];
  let launchTick = null, finTick = null, finW = null;
  let guard = 240 * (r.limit + 30);
  while (!r.result && guard-- > 0) {
    stepRun(r, false);
    for (const e of r.events) {
      if (e.type === 'launch' && e.boat === 0) launchTick = r.tick - 1;
    }
    if (finTick === null) {
      for (let k = 0; k < 2; k++) {
        if (r.boats[k].finished) { finTick = r.tick; finW = k; break; }
      }
    }
    if (r.tick % 8 === 0) {
      for (let k = 0; k < 2; k++) {
        const b = r.boats[k];
        if (b.launched) logs[k].push({ x: b.bowX, v: b.vx, rpm: b.rpm / b.spec.redline, th: b.th / DEG, imm: b.tele.imm || 0 });
      }
    }
    r.events.length = 0;
  }
  return { race: r, logs, launchTick, finTick, finW };
}

/** What the boat was doing between the launch and the line, from the samples the graphs use: peak revs, time at the redline,
 *  how much the propeller slipped, and how much of the run it spent out of the water. Read off the run; nothing is estimated. */
function runClues(s, k) {
  const b = s.race.boats[k], sp = b.spec, L = (s.logs && s.logs[k] || []).filter((p) => p.x <= s.race.distance + 1 && p.v > 0.5); if (L.length < 6) return null;
  const gr = sp.gearRatio || 1; let lim = 0, slip = 0, ns = 0, air = 0, pk = 0;
  for (const p of L) { if (p.rpm >= 0.985 * (sp.limiter && sp.cutAt > 0 ? sp.cutAt : 1)) lim++; if (p.rpm > pk) pk = p.rpm; if (p.imm < 0.5) air++; const ideal = p.rpm * sp.redline / 60 / gr * sp.propPitch; if (ideal > 1) { slip += Math.max(0, Math.min(1, 1 - p.v / ideal)); ns++; } }
  return { peak: Math.round(pk * sp.redline), redline: sp.redline, lim: lim / L.length, slip: ns ? slip / ns : 0, air: air / L.length };
}
function buildBoatNotes(s, k) {
  const b = s.race.boats[k], R = s.race.result.boats[k];
  const nm = s.cfg.boatNames ? s.cfg.boatNames[k] : s.cfg.labels[k];
  const isSpec = s.cfg.mode === 'spectator';
  const notes = [];
  const hot = R.heat && R.heat.over > 0 ? R.heat : null, cooked = hot && b.blown && /COOKED|SEIZED/.test(b.status);
  const heatSaid = hot ? `The metal reached ${Math.round(hot.peak)} °C against a hot line of ${hot.hot} and was past it for ${hot.hotS.toFixed(1)} s: ${Math.round(hot.dmg * 100)}% wear from heat alone${hot.boiled ? `, and she boiled over at ${hot.boilM} m` : ''}. ${heatWord(b.spec.heat ? b.spec : Object.assign({}, b.spec, { heat: suited(b.spec) })).t}${hot.lift > 0.2 ? ` The driver eased her for ${hot.lift.toFixed(1)} s.` : ''}` : '';
  if (b.blown) notes.push({ rank: 1, cls: 'crit', text: cooked ? `${nm}: engine ${b.status === 'ENGINE SEIZED' ? 'seized' : 'cooked'}. ${heatSaid}` : `${nm}: engine blown on the run.`, btn: isSpec ? null : 'MEND ENGINE →', dest: 'workshop:parts' });
  if (hot && !cooked) notes.push({ rank: 2, cls: 'warn', text: `${nm}: ran hot. ${heatSaid} More cooling, a cooler fuel, less boost, a shorter race or a later hour.`, btn: null, dest: null });
  if (b.crashed) notes.push({ rank: 1, cls: 'crit', text: `${nm}: hull wrecked (${b.status}).`, btn: isSpec ? null : 'REPAIR HULL →', dest: 'workshop:parts' });
  if (b.stalled) notes.push({ rank: 1, cls: 'crit', text: `${nm}: engine stalled (${b.status || 'STALLED'}).`, btn: isSpec ? null : 'CHECK TUNE →', dest: 'workshop:tune' });
  const fails = R.struct && Array.isArray(R.struct.fails) ? R.struct.fails : [];
  for (const f of fails) {
    if (b.crashed && f.part === 'hull' && f.cause === 'bending') continue;
    const lbl = f.part === 'shaft' && f.cause === 'bending' ? 'TAIL LOST'
      : f.part === 'shaft' && f.cause === 'torsion' ? 'SHAFT BROKE'
      : f.part === 'prop' && f.cause === 'blade' ? (R.struct.bladesLeft === 0 ? 'PROP GONE' : 'BLADE LOST')
      : f.cause === 'holed' ? 'HULL HOLED'
      : `${String(f.part || 'PART').toUpperCase()} FAILED`;
    notes.push({
      rank: 1, cls: 'crit',
      text: `${nm}: ${lbl} — ${f.text}`,
      btn: isSpec ? null : 'REPAIR PARTS →',
      dest: 'workshop:parts',
    });
  }
  const hasCrit = notes.some(n => n.cls === 'crit');
  if (!hasCrit && b.status && b.status !== 'FINISHED') {
    notes.push({
      rank: 1, cls: 'crit',
      text: `${nm}: ${b.status}.`,
      btn: isSpec ? null : 'INSPECT BOAT →',
      dest: 'workshop:parts',
    });
  }
  if (R.struct && R.struct.pk && R.struct.pk.blade > 0.9) {
    notes.push({ rank: 2, cls: 'warn', text: `${nm}: blade roots peaked at ${Math.round(R.struct.pk.blade * 100)}% load${R.struct.bladesLeft < R.struct.blades ? ' (blade lost!)' : ' (held together)'}.`, btn: null, dest: null });
  }
  if (R.maxRpm > b.spec.redline * 1.01) {
    notes.push({ rank: 2, cls: 'warn', text: `${nm}: peaked at ${Math.round(R.maxRpm)} rpm (over ${b.spec.redline} redline). ${b.spec.limiter && b.spec.cutAt > 1 ? 'The rev limit is set past it: that is wear, every second.' : 'Add pitch or fit limiter.'}`, btn: isSpec ? null : 'ADJUST PROP PITCH →', dest: 'workshop:tune' });
  } else if (R.maxRpm < b.spec.peakTorqueRpm * 0.9 && b.launched && !b.blown && !b.crashed && !b.stalled && !(R.struct && R.struct.drive === 0)) {
    notes.push({ rank: 2, cls: 'warn', text: `${nm}: bogged below torque peak (${Math.round(R.maxRpm)} rpm). Less pitch or diameter.`, btn: isSpec ? null : 'ADJUST PROP PITCH →', dest: 'workshop:tune' });
  }
  if (!notes.length && !b.blown && !b.crashed && !b.stalled && !fails.length && (!b.status || b.status === 'FINISHED')) {
    notes.push({ rank: 3, cls: 'ok', text: b.foul ? `${nm}: nothing broke. The foul was at the lights, not in the boat.` : `${nm}: clean run. Hull stayed planted and revs tracked cleanly to the line.`, btn: s.cfg.mode === 'test' ? 'OPEN TUNE & DYNO →' : null, dest: 'workshop:tune' });
  }
  const cl = runClues(s, k);
  if (cl && (b.status === 'FINISHED' || !b.status)) {
    const why = cl.air > 0.3 ? 'The propeller was out of the water much of the way: the power had nothing to push on. Trim, shaft angle or a calmer river.'
      : cl.lim > 0.3 && b.spec.limiter && b.spec.cutAt < 1 ? 'It sat against the rev limit you set, short of the redline. Turn the limit back up, or give it more pitch.'
      : cl.lim > 0.3 ? 'It sat at the redline: the engine had more to give than this propeller could use. More pitch, or taller gearing.'
      : cl.slip > 0.5 ? 'The propeller slipped badly: it was spinning far faster than the boat was moving. Less power through more blade, or a hull that lets go of the water.'
      : cl.peak < cl.redline * 0.7 ? 'It never got near its revs: the propeller is too much for this engine. Less pitch, or shorter gearing.' : '';
    notes.push({ rank: 4, clue: true, cls: why ? 'warn' : 'ok', text: `${nm}: peak ${cl.peak.toLocaleString()} rpm of ${cl.redline.toLocaleString()} · at the redline ${Math.round(cl.lim * 100)}% of the run · propeller slip ${Math.round(cl.slip * 100)}% · propeller out of the water ${Math.round(cl.air * 100)}%.${why ? ' ' + why : ''}`, btn: null, dest: null });
  }
  const R0 = s.race.result;
  if (k === 0 && R0.winner === 1 && cl && b.finished && !b.status && !b.foul) { const o = runClues(s, 1), ob = s.race.boats[1]; if (o && ob.finished) {
    const kw = (x) => x.spec.engineKw * (1 + 0.85 * x.spec.boostBar), pw = kw(ob) / kw(b), lb = (x) => x.spec.hullMass + x.spec.engineMass + x.spec.driverMass + (x.spec.ballast || 0), ms = lb(b) / lb(ob), late = (b.rt || 0) - (ob.rt || 0), pc = (x) => Math.round(x * 100) + '%';
    const why = late > 0.1 && late > R0.marginS * 0.6 ? `left the line ${late.toFixed(2)} s sooner, and that is most of the gap` : Math.abs(pw - 1) < 0.12 && cl.slip - o.slip > 0.05 ? `has much the same power as you, but a propeller that suits it better: it slipped ${pc(o.slip)} and yours slipped ${pc(cl.slip)}` : Math.abs(pw - 1) < 0.12 && Math.abs(cl.peak / cl.redline - o.peak / o.redline) > 0.12 ? `has much the same power as you, but turned ${pc(o.peak / o.redline)} of its redline and you turned ${pc(cl.peak / cl.redline)}. The propeller decides that` : pw > 1.12 ? `has ${pc(pw - 1)} more power than you${cl.slip - o.slip > 0.05 ? ', and its propeller slips less' : ''}` : ms > 1.1 ? `is ${pc(1 - 1 / ms)} lighter than you` : cl.slip - o.slip > 0.03 ? `put more of its power into the water: it slipped ${pc(o.slip)} and yours slipped ${pc(cl.slip)}` : (() => { // nothing on the instruments stands out: name what is different between the two boats
      const A = b.spec, Z = ob.spec, cm = (x) => Math.round(x * 100), d = [];
      if (Math.abs(Z.propDiameter - A.propDiameter) > 0.012 || Math.abs(Z.propPitch - A.propPitch) > 0.025) d.push(`the propeller is ${cm(Z.propDiameter)} cm across with ${cm(Z.propPitch)} of pitch, and yours is ${cm(A.propDiameter)} with ${cm(A.propPitch)}`);
      if (Math.abs(Z.enginePos - A.enginePos) > 0.05) d.push(`the engine sits further ${Z.enginePos < A.enginePos ? 'back' : 'forward'}`);
      return d.length ? `has much the same power as you. What is different: ${d.join('; ')}` : ''; })();
    if (why) notes.push({ rank: 2, cls: 'warn', text: `${s.cfg.mode === 'test' ? 'Why the baseline is ahead: it' : `Why they won: ${s.cfg.labels[1]}`} ${why}.`, btn: 'OPEN TUNE & DYNO →', dest: 'workshop:tune' }); } }
  if (s.cfg.team) for (const n of notes) { n.btn = null; n.dest = null; n.text = n.text.replace(/\s+(Add|More|Less|Fit|Try|Lower|Raise|Move|Use|Shorten|Lengthen|Mend|Reduce|Take)\b[^.]*\.(?=\s|$)/g, ''); } /* it is the team's boat: there is nothing of yours to mend or tune */
  return notes.sort((a, b2) => a.rank - b2.rank);
}

/** A1: Compute and FREEZE a single immutable result record ONCE at original finish. */
function freezeRunResult(s) {
  if (s.frozenResult) return s.frozenResult;
  const R = s.race.result, B = R.boats, w = R.winner;
  const state = s.ctxApp.state;
  const isTest = s.cfg.mode === 'test';
  const isSpec = s.cfg.mode === 'spectator';
  const isClose = w >= 0 && R.marginS > 0 && R.marginS <= 0.25 && B[0].et && B[1].et;
  const isDeadHeat = w < 0 && B[0].et && B[1].et && Math.abs(B[0].et - B[1].et) < 0.001;

  if (isTest && !s.noted && !s.replaying) { s.noted = true; C.raceNote(state.c, Object.assign(C.noteOf(s.race), { k: 'test', opp: 'self', oname: 'the baseline' })); } /* the shops hear about test passes too */
  // Test comparison computed ONCE BEFORE inserting into state.testRuns
  let prevBest = null, prevRun = null, dBest = null, dPrev = null, dBase = null, run = null, firstBase = false;
  let isNewBest = false, isTie = false, basisLabel = '';
  if (isTest) {
    const eligible = state.testRuns.filter(x => x.d === s.race.distance && Number.isFinite(x.et) && (!x.boatUid || x.boatUid === s.cfg.boatUid) && x.condKey === s.cfg.condKey); /* another day is other water */
    if (eligible.length) {
      prevBest = Math.min(...eligible.map(x => x.et));
      prevRun = eligible[0].et;
    }
    if (B[0].et && prevBest !== null) {
      dBest = B[0].et - prevBest;
      isNewBest = dBest < -0.0005;
      isTie = Math.abs(dBest) < 0.0005;
    }
    if (B[0].et && prevRun !== null) dPrev = B[0].et - prevRun;
    if (s.cfg.base && B[0].et && B[1].et) dBase = B[0].et - B[1].et;
    if (s.cfg.solo && B[0].et) { const p = BL.baselineOf(state.c); if (p && p.et && p.d === s.race.distance && p.day === state.c.day) dBase = B[0].et - p.et; } /* she is not in the other lane, but her time on this same water still stands */
    basisLabel = eligible.length
      ? `${s.race.distance} m · today's best (${prevBest.toFixed(3)} s) · same water · rolling last ${Math.min(6, eligible.length)}`
      : `${s.race.distance} m · first recorded run · same water`;

    // Record ONCE into state.testRuns with full tune snapshot AND split times
    if (B[0].et && !s.loggedTest) {
      s.loggedTest = true;
      const tSnap = { ...(s.cfg.tuneSnap || state.c.tune) };
      const splits = s.race.marks.map((m, i) => ({ m, t: B[0].splits[i] ? +B[0].splits[i].t.toFixed(3) : null })).filter(x => x.t !== null);
      if (!splits.some(x => x.m === s.race.distance)) splits.push({ m: s.race.distance, t: +B[0].et.toFixed(3) });
      run = { id: `${state.c.day}-${Date.now().toString(36)}`, snap: s.cfg.snap,
        et: B[0].et, trap: B[0].trap * 3.6, d: s.race.distance,
        boatUid: s.cfg.boatUid, condKey: s.cfg.condKey,
        set: `prop ${tSnap.propDiameter}×${tSnap.propPitch} · gear ${tSnap.gearRatio}`,
        splits,
        tune: tSnap,
      };
      { const cl = runClues(s, 0); if (cl) Object.assign(run, { peak: cl.peak, lim: cl.lim, slip: cl.slip }); }
      if (s.cfg.clock) run.at = s.cfg.clock.at;
      state.testRuns.unshift(run);
      if (!BL.baselineOf(state.c)) { firstBase = BL.pin(state.c, run); s.ctxApp.save(); } /* with nothing pinned, the first finished run is the baseline; after that only the player changes it */
      state.testRuns.length = Math.min(6, state.testRuns.length); s.ctxApp.save();
    }
  }

  // Career ledger & repair estimates kept strictly separate (mockups never alter career bills in test/spec)
  const spentEntry = s.cfg.mode === 'player' && s.cfg.rival ? s.cfg.rival.entry : 0;
  const spentWage = s.cfg.mode === 'player' && !s.cfg.team ? C.DRIVERS[state.c.driver].wage : 0;
  const purseWon = s.cfg.mode === 'player' && w === 0 && s.cfg.rival ? C.purseFor(state.c, Math.max(0, state.c.beaten.findIndex(x => !x))) : 0;
  const estEngRepair = !s.cfg.team && B[0].dmg > 0.02 ? C.engineRepairCost(Object.assign({}, state.c, { engDmg: { [state.c.engine]: B[0].dmg } })) : 0;

  // ---- the real books: this race is settled into the career once, here, and the career is saved
  let ledger = null;
  if (!s.settled && !s.replaying && !s.cfg.isFixture) {
    s.settled = true; const c = state.c, m0 = c.money;
    if (s.cfg.works) { const R = F.played(c, s.race, s.cfg.works.set), W = c.works, lines = []; if (R) { lines.push(`${{ H: 'Heat', S: 'Semi-final', F: 'Final' }[R.rd]}: ${R.w === 0 ? 'won' : 'lost'} (${R.why}).`); const more = F.toMine(c); lines.push(more ? `Next for you: ${{ H: 'another heat', S: 'the semi-final', F: 'the final' }[more.rd]}.` : `Your round is over: ${F.PLACES[(W.last && W.last.placed.you) || 'X']}. ${W.last && W.last.take.you ? `Salary ${W.last.take.you.sal.toLocaleString()} and ${W.last.take.you.cut.toLocaleString()} of the purse.` : ''}`); if (!more && W.last) W.last.seen = true; } ledger = { delta: c.money - m0, lines }; }
    else if (s.cfg.trial) { const n = F.trialRun(c, s.race); ledger = { delta: 0, lines: [n && n.et ? `${(n.et + Math.max(0, n.rt)).toFixed(3)} s from the light: ${n.et.toFixed(3)} on the water and ${n.rt.toFixed(3)} of reaction.` : 'This run does not count. That is a second and a half on your score.', `${c.works.inv.runs.length} of 3 runs done. The boat ahead is not what you are measured against.`] }; }
    else if (s.cfg.champMine && c.champ.cur) {
      const r = CH.runNext(c, s.race), d = C.DRIVERS[c.driver], lines = []; s.heatResolved = true;
      if (r && r.rec) {
        lines.push(`${CH.ROUND_NAMES[r.rec.rd]} v ${CH.nameOf(c, r.rec.b)}: ${r.rec.w === 0 ? 'through' : 'beaten'} (${r.rec.why})`); if (d.wage) lines.push(`${d.name}'s fee -${d.wage.toLocaleString()}`); lines.push(`Fuel -${CH.running(c).fuel.toLocaleString()}`);
        const water = C.wreckWater(s.race.boats[0]); if (water) lines.push(`The engine went into the river turning: +${(water * 100).toFixed(0)}% wear.`);
        const dm = c.engDmg[c.engine] || 0; if (dm >= 1) lines.push(...['The engine is scrap until rebuilt.', C.whyBlown(s.race.boats[0])].filter(Boolean)); else if (dm > 0.02) lines.push(`Engine wear ${(dm * 100).toFixed(0)}%: it carries into your next race today unless you mend it.`); if (c.hullBroken) lines.push('The hull is wrecked.');
        const nx2 = CH.nextRace(c); lines.push(nx2 ? (nx2.a === CH.YOU || nx2.b === CH.YOU ? `Next for you: ${CH.ROUND_NAMES[nx2.rd].toLowerCase()}.` : 'The meeting goes on.') : 'That was the last race of the meeting.');
      }
      ledger = { delta: c.money - m0, lines };
    } else if (s.cfg.mode === 'player' && s.cfg.rival) {
      const sum = C.settle(c, s.cfg.daily ? -1 : s.cfg.rivalIdx, s.race, s.cfg.bet || 0, s.cfg.daily || undefined);
      if (s.cfg.daily && s.cfg.daily.cup) C.cupAfter(c, s.cfg.daily, w === 0, sum, (a, b2, dist, seed) => runHeadless({ specs: [a, b2], distance: dist, chop: 1, seed }).result);
      ledger = { delta: sum.delta, lines: sum.lines };
    } else if (s.cfg.card) {
      const sum = C.settleCard(c, s.race, s.cfg.card.pick, s.cfg.card.stake, s.cfg.card.pays); ledger = { delta: sum.delta, lines: sum.lines }; s.ctxApp.toast(sum.lines[0]);
    }
    if (ledger) s.ctxApp.save();
  }

  if (s.cfg.quick && !s.replaying && !s.quickTold) { s.quickTold = true; s.quickSay = s.cfg.quick.done(w, R, s.race); }
  if (s.cfg.free) ledger = { delta: 0, lines: ['A free-build run: nothing is booked, nothing is spent, and nothing wears.'] };
  if (s.cfg.freeOpts && s.cfg.freeOpts.challenge) { const ch = s.cfg.freeOpts.challenge, me = B[0], them = B[1], t = (x) => (x.et ? x.et.toFixed(3) + ' s' : String(x.status || 'did not finish'));
    ledger = { delta: 0, lines: [`A challenge from ${ch.by}. On their own run they did ${ch.et ? ch.et.toFixed(3) + ' s' : ch.status || 'not finish'}; today, beside you, their boat did ${t(them)}.`, me.et && ch.et ? (me.et < ch.et ? `Your time beats theirs by ${(ch.et - me.et).toFixed(3)} s.` : `Their time stands by ${(me.et - ch.et).toFixed(3)} s.`) : 'No two times to compare.', 'Send your run back with the link under SHARE & SEED.'] }; }
  if (s.cfg.online) {
    ledger = { delta: 0, lines: [s.cfg.online.watch ? 'A replay from the online river. The judge has already settled it: nothing changes here.' : 'A practice start on this week\'s water. Only your launch is recorded, and nothing is sent until you send it.'] };
    if (s.cfg.online.onResult && !s.replaying && !s.onlineTold) { s.onlineTold = true; try { s.cfg.online.onResult(s.race); } catch (e) { /* the online screen's business */ } }
  }
  s.frozenResult = Object.freeze({
    ledger, free: !!s.cfg.free, solo: !!s.cfg.solo,
    mode: s.cfg.mode,
    roundName: s.cfg.roundName,
    winner: w,
    marginS: R.marginS,
    marginM: R.marginM,
    reason: R.reason,
    isClose,
    isDeadHeat,
    labels: [...s.cfg.labels],
    boatNames: [...(s.cfg.boatNames || s.cfg.labels)],
    distance: s.race.distance,
    marks: [...s.race.marks],
    seed: s.race.seed,
    chop: s.race.opts.chop,
    launchTick: s.launchTick,
    finTick: s.finTick,
    finW: s.finW,
    hash: stateHash(s.race),
    river: s.race.boats.map((b) => Math.round(b.waterAboard)), day: s.race.drivers.map((d) => d.day),
    boats: B.map((b, k) => ({
      name: b.name, rt: b.rt, foul: b.foul, et: b.et, trap: b.trap,
      maxRpm: b.maxRpm, maxPitch: b.maxPitch, dmg: b.dmg, status: b.status, heat: b.heat || null,
      splits: b.splits.map(sp => sp ? { t: sp.t, v: sp.v } : null),
      struct: b.struct ? { blades: b.struct.blades, bladesLeft: b.struct.bladesLeft, bladePk: b.struct.pk ? b.struct.pk.blade : 0 } : null,
      notes: s.cfg.solo && k ? [] : buildBoatNotes(s, k).map((n) => (s.cfg.quick ? { ...n, btn: null } : n)), clues: s.cfg.solo && k ? null : runClues(s, k),
    })),
    logs: [s.logs[0].map(p => ({ ...p })), s.logs[1].map(p => ({ ...p }))],
    prevBest, prevRun, dBest, dPrev, dBase, run, firstBase, baseWords: s.cfg.base ? BL.words(s.cfg.base) : '', isNewBest, isTie, basisLabel,
    spentEntry, spentWage, purseWon, estEngRepair,
    isFinal: !!s.cfg.isFinal,
    isSpec, isTest, at: s.cfg.clock ? s.cfg.clock.at : null,
    advancing: w >= 0 && !s.cfg.free ? s.cfg.labels[w] : null,
  });
  if (!s.replaying && !s.memoTold) { s.memoTold = true; try { remember(s, R, B, w); } catch (e) { /* the result stands whether or not it is remembered */ } }
  if (s.cfg.shake && !s.replaying && !s.shook) { s.shook = judge(B[0], state.c); s.ctxApp.save(); }
  if (s.cfg.clock && !s.replaying && !s.timed) { s.timed = true; if (s.cfg.clock.free) setFree(after(s.cfg.clock.at)); else passCareer(state, s.ctxApp.save); } /* the run is over and on its slip: half an hour has gone. A run left early never comes here, and nor does a replay. */
  return s.frozenResult;
}

/** What is kept after a run. A garage run goes on the bench's list of runs. A career race you drove goes in the boat's book: whether she
 *  finished (for the finish rate) and, if you lost, who beat you, by how much and where (for the unfinished business on the ladder). */
function remember(s, R, B, w) {
  const F = s.cfg.freeOpts, cl = runClues(s, 0);
  if (s.cfg.free) {
    if (F && F.back === 'garage' && !F.challenge) garageNoteRun({ name: F.a.name, pitch: F.a.propPitch, gear: F.a.gearRatio || 1, rt: B[0].rt, et: B[0].et || 0, trap: B[0].trap ? B[0].trap * 3.6 : 0, status: B[0].status || '', won: w === 0, foul: !!B[0].foul, equal: !!F.equal, solo: !!F.solo, d: F.distance, chop: F.chop, wind: F.wind || 0, opp: F.solo ? 'nobody' : F.b.name, lim: cl ? cl.lim : null, slip: cl ? cl.slip : null, peak: cl ? cl.peak : null, spec: JSON.parse(JSON.stringify(F.a)), splits: s.race.marks.map((m, i) => ({ m, t: B[0].splits[i] ? +B[0].splits[i].t.toFixed(3) : null })).filter((x) => x.t !== null), at: s.cfg.clock ? s.cfg.clock.at : undefined });
    return;
  }
  if (s.cfg.online || s.cfg.team || s.cfg.mode !== 'player') return;
  const c = s.ctxApp.state.c, bk = c.book; if (!bk) return;
  (bk.recent = bk.recent || []).unshift(B[0].et ? 1 : 0); if (bk.recent.length > 20) bk.recent.length = 20;
  if (w === 1) { (bk.lost = bk.lost || []).unshift({ day: s.day0 || c.day, to: s.cfg.labels[1], boat: (s.cfg.boatNames || [])[1] || '', at: s.cfg.roundName || '', by: R.marginS || 0, why: reasonText({ reason: R.reason, boats: B, labels: s.cfg.labels }), d: s.race.distance }); if (bk.lost.length > 12) bk.lost.length = 12; }
}

/** A3: Resolve a live championship heat at most ONCE across Back to Bracket, Watch Next, and Replay. */
/** Once the light is green a race that means something has been run: a day, an entry, a bet or a place rests on it. */
const counts = (s) => !!s && !s.settled && !s.replaying && !s.race.result && (!!s.cfg.quick || !s.cfg.isFixture && !s.cfg.isHistorical && !s.cfg.free && !s.cfg.online && s.cfg.mode !== 'test' && !!(s.cfg.rival || s.cfg.champMine || s.cfg.works || s.cfg.trial || s.cfg.card))
  && (s.race.phase === 'running' || s.race.boats[0].launched);
/** The rest of the race at once, from where it stands: the same steps the picture would have taken, so the same result. */
function finishNow(s) {
  let guard = 240 * (s.race.limit + 30);
  while (!s.race.result && guard-- > 0) {
    if (s.cfg.mode === 'player' && !s.race.boats[0].launched) s.press = true; /* still sitting on the line: the driver goes now */
    stepRun(s.race, s.press); s.press = false; recordFinishes(s);
    if (s.race.tick % 8 === 0 && !s.race.result) for (let k = 0; k < 2; k++) { const b = s.race.boats[k]; if (b.launched) s.logs[k].push({ x: b.bowX, v: b.vx, rpm: b.rpm / b.spec.redline, th: b.th / DEG, imm: b.tele.imm || 0 }); }
    for (const e of s.race.events) { if (e.type === 'launch' && e.boat === 0) s.launchTick = s.race.tick - 1; else if (e.type === 'result' && !s.slipOpen) { s.origRace = s.race; freezeRunResult(s); openSlip(); } }
    s.race.events.length = 0;
  }
}
/** Closing or reloading the page after you have gone does not take the race back. Before you go, it does. */
document.addEventListener('visibilitychange', () => { const a = document.hidden && cur && raf ? audioOf(cur) : null; if (a) a.update({ paused: true, boats: [] }); }); // nothing is drawn in a hidden tab, so nothing would tell the engines to stop. The next frame starts them again
addEventListener('pagehide', () => { if (counts(cur) && !(cur.cfg.quick && cur.cfg.quick.live) && cur.race.boats[0].launched) { try { finishNow(cur); } catch (e) { console.error('race', e); } } });
function resolveChampHeat(s) {
  if (!s || s.heatResolved || s.cfg.isHistorical || s.cfg.isFixture) return;
  if (s.cfg.champNx && s.ctxApp.state.c.champ.cur && s.frozenResult) {
    s.heatResolved = true;
    CH.runNext(s.ctxApp.state.c, s.origRace || s.race);
  }
}

export function launchLiveRace(host, ctxApp, mode = 'spectator', opts = {}) {
  stopRaceLoop(); mutedNow = isMuted();
  clearParticles();
  const cfg = buildRaceConfig(ctxApp, mode, opts);
  const day0 = ctxApp.state.c.day; /* the day the race is run on: settling it moves the calendar */
  if (!cfg || cfg.walkover) { if (opts.works || opts.trial) { ctxApp.go('race', { mainTab: 'works' }); return; } ctxApp.toast(cfg ? cfg.walkover : 'Nothing is due to race.'); ctxApp.go('race'); return; }
  cfg.novice = cfg.quick ? !!cfg.quick.first : cfg.mode === 'player' && !cfg.free && !cfg.online && (ctxApp.state.c.wins + ctxApp.state.c.losses) < 2; /* the first two races say how the start works */
  cfg.driverName = cfg.driverName || String((C.DRIVERS[ctxApp.state.c.driver] || {}).name || 'Your driver').split(' ').pop();
  if (cfg.raceOpts.wx === undefined && cfg.mode !== 'test' && (cfg.works || cfg.trial || cfg.booked || (!cfg.isFixture && !cfg.isHistorical))) todaysWater(ctxApp.state), cfg.raceOpts.wx = ctxApp.state.actualWx; /* a race run today is under today's sky */
  if (clockOn() && (cfg.mode === 'test' || (cfg.freeOpts && !cfg.freeOpts.challenge))) { /* the test clock (clock.js): the light and the sky of the time it is. The boats never see either. */
    const st = ctxApp.state, free = !!cfg.freeOpts, at = free ? freeAt() : careerAt(st); cfg.clock = { free, at };
    cfg.raceOpts.hour = at.hour; cfg.raceOpts.wx = envOf(waterById(st.fish.water), at.day, st.fish.seed).weather;
  }
  const race = makeRun(cfg.raceOpts);
  const isPortrait = window.innerWidth < 860 && window.innerHeight > window.innerWidth;
  cur = {
    cfg, race, origRace: null, ctxApp, day0, res: raceFine(W, H),
    cam: new RaceCam(), camMode: 0, wait: 0, dark: 1,
    zoomMode: isPortrait ? 'zoom' : 'wide',
    paused: false, slow: 1, tele: false, forces: false,
    press: false, logs: [[], []], finishes: [],
    launchTick: null, finTick: null, finW: null, replaying: false,
    frozenResult: null, heatResolved: false, loggedTest: false,
    treeGlow: new Float32Array(12),
    slipOpen: false, slipTab: 'summary', peek: false,
    msg: '', msgUntil: 0,
  };
  cur.cd = { creak: 0, slam: 0 };
  { const a = audioOf(cur); if (a) { a.stopPreview(); a.resume(); a.setMuted(mutedNow); a.event('stage'); } } /* a race is always started by a tap or a key, which is what lets a browser play sound */
  renderRaceShell(host);
  host.classList.add('on');
  ctxApp.notifyReview('raceLive');

  if (opts.instantResults) {
    const ff = fastForwardToResult(cfg);
    cur.race = ff.race;
    cur.origRace = ff.race;
    cur.logs = ff.logs;
    cur.launchTick = ff.launchTick;
    cur.finTick = ff.finTick;
    cur.finW = ff.finW;
    recordFinishes(cur);
    freezeRunResult(cur);
    openSlip();
    ctxApp.notifyReview('results');
  }

  lastNow = performance.now();
  acc = 0;
  raf = requestAnimationFrame(loop);
}

export function toggleRaceFlag(what) {
  if (!cur) return;
  if (what === 'tele') {
    cur.tele = !cur.tele;
    document.getElementById('rTele')?.classList.toggle('on', cur.tele);
    document.getElementById('rtTele')?.classList.toggle('on', cur.tele);
  } else if (what === 'forces') {
    cur.forces = !cur.forces;
    document.getElementById('rtForces')?.classList.toggle('on', cur.forces);
  }
}

/** Why the race went the way it did, in the same words on every part of the slip. A jumped start is a foul wherever the winner is named. */
const reasonText = (fr) => (/red light/i.test(fr.reason || '') ? 'foul: ' + (fr.boats.filter((b) => b.foul).length > 1 ? 'both boats' : (fr.labels[fr.boats.findIndex((b) => b.foul)] || 'a boat')) + ' left before green' : String(fr.reason || ''));
function recordFinishes(s) {
  for (let k = 0; k < 2; k++) {
    const b = s.race.boats[k];
    if (b.finished && !s.finishes.some(f => f.k === k)) {
      if (s.finTick === null) { s.finTick = s.race.tick; s.finW = k; }
      const place = s.finishes.length + 1;
      const tg = Math.max(0, s.race.t - s.race.tree.green);
      const et = b.et || tg;
      s.finishes.push({ k, place, name: s.cfg.labels[k], et, v: b.vx * 3.6, status: b.status, foul: !!b.foul });
    }
  }
}

function renderRaceShell(host) {
  const s = cur;
  const showTip = s.cfg.mode !== 'test' && s.cfg.novice; /* the first races only: what to do at the lights. Who is racing is on the strip at the top */
  host.innerHTML = `
  <div class="race-live-wrap ${s.zoomMode === 'zoom' ? 'race-zoom' : ''}" id="rWrap">
    <div class="race-hud-top">
      <div class="race-strip" id="rStrip"></div>
      <div class="race-tools">
        <button class="ghost" id="rtZoom">${s.zoomMode === 'zoom' ? 'ZOOM' : 'WIDE'}</button>
        <button class="ghost" id="rtTele">TELE <span class="kbd">[T]</span></button>
        <button class="ghost" id="rtForces">FORCES <span class="kbd">[V]</span></button>
        <button class="ghost" id="rtCam">CAM: BOTH</button>
        <button class="ghost" id="rtSlow">×1</button>
        <button class="ghost" id="rtPause">PAUSE</button>
        <button class="ghost" id="rtSound">${mutedNow ? 'SOUND OFF' : 'SOUND ON'}</button>
        <button class="ghost" id="rtExit">EXIT</button>
      </div>
    </div>

    <div class="race-canvas-box" id="rBox">
      <div class="race-stage">
        <canvas id="raceCanvas" width="${W * s.res}" height="${H * s.res}"></canvas>
        <div class="race-overlay" id="rOverlay">
          <div class="boat-tag b0" id="tag0"></div>
          <div class="boat-tag b1" id="tag1"></div>
          <div class="edge-ind b0 left" id="eL0" style="display:none"></div>
          <div class="edge-ind b0 right" id="eR0" style="display:none"></div>
          <div class="edge-ind b1 left" id="eL1" style="display:none"></div>
          <div class="edge-ind b1 right" id="eR1" style="display:none"></div>
        </div>
      </div>

      ${showTip ? `<div class="matchup-card" id="rMatchup" data-rest="${esc(s.cfg.team ? 'The boat does the rest' : s.cfg.driverName + ' drives the rest')}"><div class="yel sec-txt">Wait for green, then tap once. ${s.cfg.team ? 'The boat does what it was set up to do' : esc(s.cfg.driverName) + ' drives the rest'}. Go before green and the race is theirs.</div></div>` : ''}

      <div class="race-toast-fin" id="rFinToast"></div>
      <div class="race-msg" id="rMsg"></div>
      <div class="replay-badge" id="rReplayBadge" style="display:none">REPLAY · ×0.15</div>
      <pre class="race-tele" id="rTele"></pre>
    </div>

    <div class="race-bot-bar">
      <div class="race-tools-mob" id="rMobTools">
        <button class="ghost" data-mt="rtZoom">${s.zoomMode === 'zoom' ? 'ZOOM' : 'WIDE'}</button>
        <button class="ghost" data-mt="rtTele">TELE</button>
        <button class="ghost" data-mt="rtForces">FORCE</button>
        <button class="ghost" data-mt="rtCam">CAM</button>
        <button class="ghost" data-mt="rtSlow">×1</button>
        <button class="ghost" data-mt="rtPause">PAUSE</button>
        <button class="ghost" data-mt="rtSound">${mutedNow ? 'MUTED' : 'SOUND'}</button>
        <button class="ghost" data-mt="rtExit">EXIT</button>
      </div>
      <div class="launch-dock ${s.cfg.mode === 'spectator' ? 'hidden' : ''}" id="rLaunchDock">
        <button class="pk" id="btnLaunch">TAP <span class="kbd">/ SPACE </span>TO LAUNCH</button>
      </div>
    </div>

    <div class="slip-overlay" id="rSlip"><div class="slip-card" id="rSlipCard"></div></div>
  </div>`;

  const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  bind('rtZoom', () => {
    s.zoomMode = s.zoomMode === 'zoom' ? 'wide' : 'zoom';
    document.getElementById('rWrap')?.classList.toggle('race-zoom', s.zoomMode === 'zoom');
    const lbl = s.zoomMode === 'zoom' ? 'ZOOM' : 'WIDE';
    document.getElementById('rtZoom').textContent = lbl;
    const mz = host.querySelector('[data-mt="rtZoom"]'); if (mz) mz.textContent = lbl;
  });
  bind('rtTele', () => toggleRaceFlag('tele'));
  bind('rtForces', () => toggleRaceFlag('forces'));
  bind('rtCam', () => {
    s.camMode = (s.camMode + 1) % (s.cfg.solo ? 2 : 3);
    document.getElementById('rtCam').textContent = ['CAM: BOTH', 'CAM: P1', 'CAM: P2'][s.camMode];
    const mc = host.querySelector('[data-mt="rtCam"]'); if (mc) mc.textContent = ['BOTH', 'P1', 'P2'][s.camMode];
  });
  bind('rtSlow', () => {
    if (s.cfg.quick && s.cfg.quick.live && !s.cfg.quick.live.done) return; /* nobody can slow the river for two */
    s.slow = s.slow === 1 ? 0.25 : s.slow === 0.25 ? 0.1 : 1;
    document.getElementById('rtSlow').textContent = `×${s.slow}`;
    const ms = host.querySelector('[data-mt="rtSlow"]'); if (ms) { ms.textContent = `×${s.slow}`; ms.classList.toggle('on', s.slow !== 1); } document.getElementById('rtSlow').classList.toggle('on', s.slow !== 1); /* lit while time is slow */
  });
  bind('rtPause', () => {
    if (s.cfg.quick && s.cfg.quick.live && !s.cfg.quick.live.done) return;
    s.paused = !s.paused;
    document.getElementById('rtPause').classList.toggle('on', s.paused);
    const mp = host.querySelector('[data-mt="rtPause"]'); if (mp) mp.classList.toggle('on', s.paused);
  });
  bind('rtSound', () => { mutedNow = !mutedNow; setMute(mutedNow); const a = audioOf(s); if (a) { a.resume(); a.setMuted(mutedNow); } document.getElementById('rtSound').textContent = mutedNow ? 'SOUND OFF' : 'SOUND ON'; const ms = host.querySelector('[data-mt="rtSound"]'); if (ms) ms.textContent = mutedNow ? 'MUTED' : 'SOUND'; });
  bind('rtExit', () => { if (s.cfg.quick && s.cfg.quick.live && !s.cfg.quick.live.done) { s.cfg.quick.live.quit(); exitRace(s.cfg.quick.page); return; } if (s.cfg.online) { exitRace('online'); return; } if (s.cfg.quick && !counts(s)) { exitRace(s.cfg.quick.page); return; } if (s.cfg.free && !s.cfg.quick) { freeBack(s); return; } if (counts(s)) { finishNow(s); s.ctxApp.toast('The light had gone green, so the race counts. Here is how it ended.'); return; } resolveChampHeat(s); exitRace(s.cfg.mode === 'test' ? 'workshop' : 'race'); });
  host.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => document.getElementById(b.dataset.mt)?.click());
  const lBtn = document.getElementById('btnLaunch');
  if (lBtn) lBtn.onpointerdown = (e) => { e.preventDefault(); s.press = true; s.finger = true; s.deaf = Infinity; };
  /* the button goes as soon as it is touched, and what slides into its place would be pressed by the same finger coming up: that is how a launch used to switch on the slow motion. So the place is kept until the finger is gone, and the first moment after that is deaf */
  { const wrap = document.getElementById('rWrap'), up = () => { if (!s.finger) return; s.deaf = performance.now() + 400; setTimeout(() => { s.finger = false; }, 400); };
    if (wrap) { for (const k of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) wrap.addEventListener(k, up, true); wrap.addEventListener('click', (e) => { if (e.isTrusted && performance.now() < (s.deaf || 0)) { e.stopPropagation(); e.preventDefault(); } }, true); } }
  const cv = document.getElementById('raceCanvas');
  if (cv && s.cfg.mode !== 'spectator') {
    cv.onpointerdown = () => { if (!s.slipOpen && s.race && !s.race.boats[0].launched) s.press = true; };
  }
}

/** Leaving a free-build run: back to the garage if it was started there, else to the free-build sheet. */
function freeBack(s) { const a = s.ctxApp, g = s.cfg.freeOpts && s.cfg.freeOpts.back === 'garage'; exitRace(g ? 'garage' : 'pier'); if (!g) a.openFreebuild(); }
function exitRace(target) {
  if (cur && cur.cfg && cur.cfg.online) target = 'online';
  stopRaceLoop();
  document.getElementById('vRaceLive')?.classList.remove('on');
  if (cur && cur.ctxApp) cur.ctxApp.go(target, cur.cfg.team ? { mainTab: 'works', works: 'now' } : {});
}

/** How large the picture lies on this screen (scale), and how much of its width can be seen (vis). */
function fitScreen(s, r) {
  if (!r.width || !r.height) return 1; const cover = s.zoomMode === 'zoom' || (window.innerHeight <= 460 && window.innerWidth >= 500);
  s.scale = cover ? Math.max(r.width / W, r.height / H) : Math.min(r.width / W, r.height / H); s.vis = Math.min(W, r.width / s.scale); return s.scale;
}

function updateOverlay(s) {
  const cv = document.getElementById('raceCanvas'), ov = document.getElementById('rOverlay');
  if (!cv || !ov) return;
  const r = cv.getBoundingClientRect(), scale = fitScreen(s, r);
  const dw = W * scale, dh = H * scale;
  { const look = s.res > 2 || (s.res > 1 && scale * (window.devicePixelRatio || 1) < s.res) ? 'auto' : ''; if (cv.style.imageRendering !== look) cv.style.imageRendering = look; } /* shown smaller than it is drawn: average the pixels instead of dropping some */
  const ox = (r.width - dw) / 2, oy = (r.height - dh) / 2;
  { const size = r.width + 'x' + r.height; if (s.ovSize !== size) { s.ovSize = size; ov.style.left = '0px'; ov.style.top = '0px'; ov.style.width = r.width + 'px'; ov.style.height = r.height + 'px'; } const dh2 = Math.min(r.height, dh); s.msgTop = Math.round((r.height - dh2) / 2 + dh2 * 0.36); }

  const laneY = [214, 162];
  const vx = [0, 1].map(k => ox + s.cam.at(s.race.boats[k].x, laneY[k])[0] * scale);
  const close = Math.abs(vx[0] - vx[1]) < 95;

  for (let k = 0; k < 2; k++) {
    const b = s.race.boats[k];
    const px = vx[k];
    const py = oy + (s.cam.at(b.x, laneY[k], b.y)[1] + (s.cam.z > 1.12 ? 26 : -24)) * scale - (close && k === 1 && s.cam.z <= 1.12 ? 16 : 0) /* close in, the names go under the boats, clear of the engines */;
    const tag = document.getElementById('tag' + k);
    const eL = document.getElementById('eL' + k), eR = document.getElementById('eR' + k);
    if (s.cfg.solo && k) { for (const e of [tag, eL, eR]) if (e) e.style.display = 'none'; continue; }
    const offL = px < 10, offR = px > r.width - 10, gone = b.launched || !!s.race.result; /* once she is away the names come off the river: the strip at the top has them */
    if (tag) {
      if (offL || offR || gone) tag.style.display = 'none';
      else {
        tag.style.display = 'block';
        tag.style.left = Math.max(48, Math.min(r.width - 48, px)) + 'px';
        tag.style.top = Math.max(22, Math.min(r.height - 16, py)) + 'px';
        tag.textContent = `[${k + 1}] ${(s.cfg.tags || s.cfg.labels)[k]} · ${(b.vx * 3.6).toFixed(0)} km/h`;
      }
    }
    const other = s.race.boats[1 - k], gap = Math.abs(b.x - other.x).toFixed(0);
    if (eL) { eL.style.display = offL ? 'block' : 'none'; eL.style.top = (k === 0 ? 60 : 42) + '%'; eL.textContent = `◀ ${gone ? '' : (s.cfg.tags || s.cfg.labels)[k] + ' · '}${gap}m`; }
    if (eR) { eR.style.display = offR ? 'block' : 'none'; eR.style.top = (k === 0 ? 60 : 42) + '%'; eR.textContent = `${gone ? '' : (s.cfg.tags || s.cfg.labels)[k] + ' · '}${gap}m ▶`; }
  }

  // B4: Immediate finish banner + trailing boat "XX m to go" while still running!
  const ft = document.getElementById('rFinToast');
  if (ft && s.finishes.length) {
    const lines = s.finishes.map((f, i) => `
      <div class="fin-banner ${i === 1 ? 'second' : ''}">
        ${s.cfg.mode === 'test' ? `${esc(s.cfg.tags[f.k].toUpperCase())} · ${f.et.toFixed(3)} s @ ${f.v.toFixed(0)} km/h</div>` : `${s.cfg.solo ? (f.foul ? 'LEFT BEFORE GREEN' : 'FINISH') : f.foul ? 'FOUL · LEFT BEFORE GREEN' : f.place === 1 ? (s.replaying ? 'CROSSES 1ST' : 'FINISH 1ST') : (s.finishes[0] && s.finishes[0].foul ? 'TAKES THE RACE' : '2ND')} · ${esc(f.name.toUpperCase())} · ${f.foul && !s.cfg.solo ? (f.place === 1 ? 'first' : 'second') + ' over the line, ' : ''}${f.et.toFixed(3)} s @ ${f.v.toFixed(0)} km/h${f.place === 2 && !f.foul && !s.finishes[0].foul && s.race.result && s.race.result.marginS > 0 ? ` · ${s.race.result.marginS.toFixed(3)} s behind` : ''}</div>`}`); // each time is counted from that boat's own launch, so the second home can have the quicker one: the gap at the line is what decided it
    if (s.finishes.length === 1 && !s.race.result) {
      const tk = 1 - s.finishes[0].k;
      const tb = s.race.boats[tk];
      const rem = Math.max(0, Math.round(s.race.distance - tb.bowX));
      if (!tb.crashed && !tb.blown) {
        lines.push(`<div class="fin-banner second">${esc(s.cfg.boatNames[tk])} · ${rem} m to go</div>`);
      }
    }
    const said = lines.join(''); if (s.finSaid !== said || !ft.firstChild) { s.finSaid = said; ft.innerHTML = said; } /* written when it changes, not with every picture */
  }
}

/** The engine's temperature under the rev bar, in a race that has heat (src/heat.js): the metal, from 60 °C to where it seizes, with its hot line marked. */
function heatBar(b) {
  const h = b.ht; if (!h) return '';
  const top = h.hot + 60, w = Math.max(0, Math.min(100, (h.Tm - 60) / (top - 60) * 100)), at = (h.hot - 60) / (top - 60) * 100, cls = h.x >= 1 ? 'crit' : h.x > 0 ? 'hot' : h.Tm > h.hot - 12 ? 'warm' : '';
  return `<div class="rs-heat ${cls}"><div class="rs-heat-bar"><i style="width:${w.toFixed(1)}%"></i><u style="left:${at.toFixed(1)}%"></u></div><span>${b.blown && h.x > 0 ? 'COOKED' : h.lost > 0.02 ? 'BOILING' : Math.round(h.Tm) + ' °C'}</span></div>`;
}
function updateHud(s) {
  const r = s.race, tg = Math.max(0, r.t - r.tree.green);
  const strip = document.getElementById('rStrip'), at = performance.now();
  if (strip && (!(at - s.stripAt < 80) || r.result)) { s.stripAt = at; // twelve times a second is as fast as anybody reads, and it is the dearest thing on the page after the river
    const row = (k, col) => {
      const b = r.boats[k];
      const pct = Math.max(0, Math.min(100, (b.bowX / r.distance) * 100));
      const rp = Math.max(0, Math.min(100, (b.rpm / Math.max(1, b.spec.redline * 1.1)) * 100));
      return `<div class="rs-lane">
        <span class="rs-dot" style="background:${col}"></span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${b.waterAboard > 5 ? `<b class="cy">${Math.round(b.waterAboard)} kg<span class="rs-wet"> wet</span></b> ` : ''}${esc((s.cfg.tags || s.cfg.labels)[k])}</span>
        <span style="text-align:right;font-weight:700">${(b.vx * 3.6).toFixed(0)}<small class="mut">km/h</small></span>
        <div class="rs-prog"><i style="width:${pct}%;background:${col}"></i></div>
        <span class="rs-rt mut" style="text-align:right">${b.launched ? (b.foul ? 'RED' : 'RT ' + b.rt.toFixed(2)) : 'STG'}</span>
        <div class="rs-rpm"><i class="${b.rpm > b.spec.redline ? 'red' : ''}" style="width:${rp}%"></i></div>${heatBar(b)}
      </div>`;
    };
    strip.innerHTML = `<div class="rs-hdr"><span>${esc(s.cfg.title)}</span><span>${r.distance} m · ${tg.toFixed(2)} s</span></div>${row(0, '#ff2e93')}${s.cfg.solo ? '' : row(1, '#19e3ff')}${s.cfg.mode === 'test' ? `<div class="cy" style="font-size:10.5px;margin-top:3px;white-space:normal">${esc(s.cfg.labels[1])}</div>` : ''}`;
  }
  const ld = document.getElementById('rLaunchDock');
  if (ld && s.cfg.mode !== 'spectator') { const gone = r.boats[0].launched || !!r.result; ld.style.visibility = gone ? 'hidden' : ''; ld.classList.toggle('hidden', gone && !s.finger); }
  const mc = document.getElementById('rMatchup');
  if (mc) mc.style.display = r.phase === 'staging' || r.phase === 'tree' ? 'flex' : 'none';
  const rb = document.getElementById('rReplayBadge');
  if (rb) rb.style.display = s.replaying && !s.slipOpen ? 'block' : 'none';
  const msg = document.getElementById('rMsg');
  if (msg) {
    if (s.msgTop !== undefined && s.msgWas !== s.msgTop) { s.msgWas = s.msgTop; msg.style.top = s.msgTop + 'px'; }
    if (performance.now() < s.msgUntil) msg.textContent = s.msg;
    else if (r.phase === 'staging') msg.textContent = s.replaying ? 'REPLAY' : s.cfg.mode === 'spectator' ? 'STAGING' : 'HOLD FOR GREEN';
    else msg.textContent = '';
  }
  if (s.tele) {
    const te = document.getElementById('rTele');
    if (te) {
      const a = r.boats[0], b = r.boats[1];
      te.textContent = `P1 ${s.cfg.labels[0].slice(0, 14).padEnd(14)} | P2 ${s.cfg.labels[1].slice(0, 14)}\n`
        + `SPD ${(a.vx * 3.6).toFixed(1).padStart(5)} km/h     | ${(b.vx * 3.6).toFixed(1).padStart(5)} km/h\n`
        + `RPM ${String(Math.round(a.rpm)).padStart(5)} / ${a.spec.redline}   | ${String(Math.round(b.rpm)).padStart(5)} / ${b.spec.redline}\n`
        + `BST ${a.boost.toFixed(2).padStart(4)} bar         | ${b.boost.toFixed(2).padStart(4)} bar\n`
        + `PRM ${Math.round((a.tele.imm || 0) * 100).toString().padStart(3)}% in water    | ${Math.round((b.tele.imm || 0) * 100).toString().padStart(3)}%\n`
        + `DMG ${Math.round(a.dmg * 100).toString().padStart(3)}%             | ${Math.round(b.dmg * 100).toString().padStart(3)}%\n`
        + `SIM ${r.tick} ticks · hash ${stateHash(r)}`;
      if (s.cfg.solo) te.textContent = te.textContent.split('\n').map((l) => l.split('|')[0]).join('\n');
    }
  }
}

function drawResultCharts(cv, fr) {
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const Wc = Math.max(260, Math.round(cv.clientWidth || 560)), Hc = 200;
  cv.style.height = Hc + 'px';
  cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = '10.5px ui-monospace, Menlo, Consolas, monospace';
  const top = Math.max(160, Math.ceil(fr.logs.flat().reduce((m, p) => Math.max(m, p.v * 3.6), 0) / 20) * 20); // a fast boat used to run off the top
  const rows = [
    ['SPEED km/h', p => p.v * 3.6, 0, top],
    ['RPM / REDLINE', p => p.rpm, 0, 1.25],
    ['PITCH deg', p => p.th, -10, 26],
    ['PROP IMM %', p => p.imm * 100, 0, 105],
  ];
  const rh = 44, gap = 6, L = 34, pw = Wc - L - 8;
  rows.forEach(([lbl, fn, lo, hi], i) => {
    const y0 = i * (rh + gap);
    ctx.fillStyle = '#090c14'; ctx.fillRect(0, y0, Wc, rh);
    ctx.strokeStyle = '#1d2232'; ctx.beginPath(); ctx.moveTo(L, y0 + rh / 2); ctx.lineTo(L + pw, y0 + rh / 2); ctx.stroke();
    for (const k of [1, 0]) {
      ctx.strokeStyle = k === 0 ? '#ff2e93' : '#19e3ff'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (const p of fr.logs[k]) {
        const x = L + (p.x / fr.distance) * pw;
        const y = y0 + rh - 4 - Math.max(0, Math.min(1, (fn(p) - lo) / (hi - lo))) * (rh - 16);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#cfd6e6'; ctx.fillText(lbl, L + 4, y0 + 11);
    ctx.fillStyle = '#8b92a8'; ctx.textAlign = 'right'; ctx.fillText(String(hi), L - 4, y0 + 11); ctx.textAlign = 'left';
  });
}

/** Strictly renders from immutable s.frozenResult — never recomputes deltas or logs! */
function openSlip() {
  const s = cur; if (!s) return;
  const fr = s.frozenResult || freezeRunResult(s);
  s.slipOpen = true; s.slipDue = false;
  const ov = document.getElementById('rSlip'), card = document.getElementById('rSlipCard');
  if (!ov || !card) return;
  const B = fr.boats, w = fr.winner;
  const isSpec = fr.isSpec, isTest = fr.isTest;
  const won = w === 0;
  const state = s.ctxApp.state;
  const lastParam = ([...PARAMS, ...SCREWS].find(p => p[0] === state.lastTunedKey) || ['', state.lastTunedKey])[1].split(' (')[0];
  const prefix = s.replaying ? 'REPLAY · ' : '';

  let verdict, verdictCls, subText;
  if (isTest) {
    verdict = `${prefix}TEST RUN · ${B[0].et ? B[0].et.toFixed(3) + ' s' : esc(B[0].status)}`;
    verdictCls = !B[0].et ? 'bad' : fr.isNewBest ? 'good' : fr.isTie ? 'cy' : fr.dBest !== null && fr.dBest > 0.0005 ? 'ora' : 'cy';
    subText = `Trap ${B[0].trap ? (B[0].trap * 3.6).toFixed(1) + ' km/h' : '—'} · ${esc(fr.basisLabel)}`;
  } else if (s.cfg.trial) { // measured against the sheet, not against the boat in the other lane
    verdict = `${prefix}${B[0].foul ? 'JUMPED THE LIGHT' : B[0].et ? (B[0].et + Math.max(0, B[0].rt || 0)).toFixed(3) + ' s' : 'NO TIME'}`; verdictCls = B[0].et && !B[0].foul ? 'cy' : 'bad'; subText = `${esc(F.pack(s.ctxApp.state.c.works.inv ? s.ctxApp.state.c.works.inv.team : "chao").name)} · from the green light to the line`;
  } else if (fr.solo) {
    verdict = `${prefix}${B[0].et ? B[0].et.toFixed(3) + ' s' : esc(B[0].status || 'NO TIME')}`; verdictCls = B[0].et ? 'cy' : 'bad';
    subText = `Alone on the river${B[0].trap ? ` · trap ${(B[0].trap * 3.6).toFixed(1)} km/h` : ''}${B[0].foul ? ' · you left before green' : ''}`;
  } else if (fr.isDeadHeat) {
    verdict = `${prefix}DEAD HEAT`;
    verdictCls = 'yel';
    subText = 'Unresolved finish — ruling pending.';
  } else if (w < 0) {
    verdict = `${prefix}NO RESULT`;
    verdictCls = 'mut';
    subText = esc(reasonText(fr));
  } else if (isSpec) {
    verdict = `${prefix}${esc(fr.labels[w].toUpperCase())} WINS`;
    verdictCls = 'cy';
    subText = `${esc(fr.roundName)} · ${esc(reasonText(fr))}${fr.marginS ? ` · ${fr.marginS.toFixed(3)} s` : ''}${fr.advancing ? ` · ${esc(fr.advancing)} advances` : ''}`;
  } else {
    verdict = `${prefix}${won ? 'VICTORY' : 'DEFEAT'}`;
    verdictCls = won ? 'good' : 'pk';
    subText = `${esc(reasonText(fr))}${fr.marginS ? ` · ${fr.marginS.toFixed(3)} s` : ''} · river coasts live behind this slip`;
  }

  const replayLabel = fr.isClose ? 'PHOTO FINISH' : 'FINISH REPLAY';
  const fmtDelta = (d) => d === null ? 'FIRST RUN' : Math.abs(d) < 0.0005 ? 'TIE (0.000 s)' : `${d > 0 ? '+' : ''}${d.toFixed(3)} s`;

  let body = '';
  const pinned = isTest ? BL.baselineOf(state.c) : null;
  if (s.slipTab !== 'share') {
    if (isTest) {
      body = `
      <div class="panel" style="background:#080c12;border-left:4px solid ${!B[0].et ? 'var(--bad)' : fr.isNewBest ? 'var(--good)' : fr.dBest !== null && fr.dBest > 0.0005 ? 'var(--ora)' : 'var(--cyan)'};padding:8px 10px">
        <div class="row-between" style="flex-wrap:wrap;gap:6px;margin-bottom:5px">
          <b>${!B[0].et ? 'DID NOT FINISH' : fr.isNewBest ? 'NEW BEST ET' : fr.isTie ? 'TIED BEST ET' : fr.prevBest === null ? 'FIRST RECORDED RUN' : 'ET COMPARISON'}</b>
          <span class="tag ${fr.isNewBest ? 'good' : fr.isTie ? 'cy' : fr.dBest !== null && fr.dBest > 0.0005 ? 'ora' : 'cy'}">${B[0].et ? B[0].et.toFixed(3) + ' s' : esc(B[0].status)}</span>
        </div>
        <div class="kpi-line">
          <div class="kpi-box"><small>vs Best</small><b class="${fr.isNewBest ? 'good' : fr.dBest !== null && fr.dBest > 0.0005 ? 'ora' : ''}">${fmtDelta(fr.dBest)}</b></div>
          <div class="kpi-box"><small>vs Previous</small><b class="${fr.dPrev !== null && fr.dPrev < -0.0005 ? 'good' : ''}">${fmtDelta(fr.dPrev)}</b></div>
          <div class="kpi-box"><small>vs Baseline</small><b class="${fr.dBase !== null && fr.dBase < -0.0005 ? 'good' : fr.dBase !== null && fr.dBase > 0.0005 ? 'ora' : ''}">${fr.firstBase ? 'THIS RUN' : fr.dBase === null ? '—' : fmtDelta(fr.dBase)}</b></div>
        </div>
        <div class="mut sec-txt" style="margin-top:5px">${fr.solo ? 'You had the river to yourself. The clock starts when you do' : fr.baseWords ? 'The baseline left when you did' : 'Both boats left together'}, so your reaction (${B[0].foul ? 'before green' : (B[0].rt ?? 0).toFixed(3) + ' s'}) ${fr.solo ? 'is not in the time. No wear on the boat' : 'gave neither a start. No wear on either boat'}, and nothing is charged.</div>
        <div class="row-between" style="flex-wrap:wrap;gap:6px;margin-top:6px"><span class="sec-txt">${pinned && fr.run && pinned.run === fr.run.id ? `<b class="cy">This run is your baseline.</b> It stays until you pin another.` : fr.baseWords ? `<b class="cy">Baseline:</b> ${esc(fr.baseWords)}${B[1].et ? `, ${B[1].et.toFixed(3)} s today` : `, ${esc(B[1].status || 'did not finish')} today`}. ${esc((B[1].notes[0] || { cls: '' }).cls === 'crit' ? B[1].notes[0].text : '')}` : ''}</span>${fr.run && !(pinned && pinned.run === fr.run.id) ? '<button class="sm alt" id="slPin">PIN THIS RUN AS BASELINE</button>' : ''}</div>
      </div>
      <div class="panel" style="background:#080b12;border-left:3px solid var(--yel);padding:7px 9px">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <div><b>${replayLabel}</b> · Exact seed &amp; launch tick (${fr.launchTick ?? '—'})</div>
          <button class="sm alt" id="slSlowReplay">SLO-MO FINISH</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px">
        <div class="mut sec-lbl">Primary Diagnosis (Your Boat)</div>
        ${B[0].notes.filter((n, i) => i < 2 || n.clue).map(n => `<div class="mech-note ${n.cls}"><span>${esc(n.text)}</span>${n.btn ? `<button class="sm ghost" data-jump="${n.dest}">${n.btn}</button>` : ''}</div>`).join('')}
      </div>`;
    } else if (isSpec) {
      // A3: Spectator slip — NO shortcut into player's own workshop; observations explicitly labeled per boat!
      body = `
      <div class="gaz"><small>${esc(fr.roundName)}</small>${fr.solo ? `${esc(fr.boatNames[0])}, alone on the river` : w >= 0 ? `${esc(fr.labels[w])} (${esc(fr.boatNames[w])}) wins${fr.marginS ? ' by ' + fr.marginS.toFixed(3) + ' s' : ': ' + esc(reasonText(fr))}.` : esc(reasonText(fr))}</div>
      <div class="panel" style="background:#080b12;border-left:3px solid var(--yel);padding:7px 9px">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <div><b>${replayLabel}</b> · ${fr.solo ? 'The last of the run again, slowly' : fr.isClose ? `Close margin <b class="yel">${fr.marginS.toFixed(3)} s</b>` : (fr.marginS ? `Final margin ${fr.marginS.toFixed(3)} s` : `No time margin · ${esc(reasonText(fr))}`)}</div>
          <button class="sm alt" id="slSlowReplay">SLO-MO FINISH</button>
        </div>
      </div>
      <div class="grid-2" style="gap:6px">
        ${(fr.solo ? [0] : [0, 1]).map(k => `<div class="panel" style="padding:7px 9px;background:#080b12;border-left:3px solid ${k === 0 ? 'var(--pink)' : 'var(--cyan)'}">
          <div style="font-weight:700;font-size:12px">${esc(fr.boatNames[k])}${fr.solo ? '' : ` <span class="mut">(${esc(fr.labels[k])})</span>`}</div>
          <div class="mut sec-txt">${B[k].et ? B[k].et.toFixed(3) + ' s @ ' + (B[k].trap * 3.6).toFixed(1) + ' km/h' : esc(B[k].status)} · RT ${B[k].foul ? 'RED' : (B[k].rt ?? 0).toFixed(3)} s${fr.river[k] > 5 ? ` · ${fr.river[k]} kg of river aboard` : ''}</div>
          <div style="margin-top:4px;font-size:11.5px">${esc(B[k].notes[0].text)}</div>${B[k].notes.filter((n, i) => i > 0 && n.clue).map((n) => `<div class="mut" style="margin-top:3px;font-size:10.5px">${esc(n.text)}</div>`).join('')}
        </div>`).join('')}
      </div>`;
    } else {
      // Career driver slip: separate actual expenditure from estimated repair costs
      const netCash = fr.ledger ? fr.ledger.delta : fr.purseWon - fr.spentEntry - fr.spentWage;
      body = `${s.quickSay ? `<div class="panel" id="slQuick" style="padding:8px 10px;border-color:#ffe14a66"><b class="yel">${esc(s.quickSay.head)}</b><div class="sec-txt" style="line-height:1.5">${s.quickSay.lines.map((x) => esc(x)).join('<br>')}</div></div>` : fr.free && !(s.cfg.freeOpts && s.cfg.freeOpts.challenge) && !s.cfg.online ? '<div class="mut sec-txt">A free-build run: nothing is booked, nothing is spent, and nothing wears.</div>' : `
      <div class="panel" style="padding:8px 10px;border-color:#ffe14a66">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <b>${s.cfg.trial ? 'YOUR RUN' : 'RACE LEDGER (ACTUAL)'}</b>
          ${s.cfg.trial ? '' : `<b class="${netCash >= 0 ? 'good' : 'bad'}">${netCash >= 0 ? '+' : ''}${baht(netCash)}</b>`}
        </div>
        <div class="sec-txt" style="line-height:1.5">${fr.ledger ? fr.ledger.lines.map((x) => esc(x)).join('<br>') : `Purse +${baht(fr.purseWon)} · Entry -${baht(fr.spentEntry)} · Driver fee -${baht(fr.spentWage)}`}</div>
        <div style="margin-top:5px;padding-top:5px;border-top:1px solid #ffffff16;font-size:11.5px">
          ${fr.free || s.cfg.trial ? '' : `<span class="ora">Carried wear:</span> Engine ${Math.round(B[0].dmg * 100)}%`}
          ${fr.estEngRepair && !fr.free ? `· Est. rebuild <b>${baht(fr.estEngRepair)}</b> <small class="mut">(mend it in the workshop)</small>` : ''}
        </div>
      </div>`}
      <div class="panel" style="background:#080b12;border-left:3px solid var(--yel);padding:7px 9px">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <div><b>${replayLabel}</b> · ${fr.solo ? 'The last of the run again, slowly' : fr.marginS ? `Margin <b class="yel">${fr.marginS.toFixed(3)} s</b>` : `No time margin · <b class="yel">${esc(reasonText(fr))}</b>`}</div>
          <button class="sm alt" id="slSlowReplay">SLO-MO FINISH</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px">
        <div class="mut sec-lbl">Mechanic's Notes</div>
        ${B[0].notes.map(n => `<div class="mech-note ${n.cls}"><span>${esc(n.text)}</span>${n.btn ? `<button class="sm ghost" data-jump="${n.dest}">${n.btn}</button>` : ''}</div>`).join('')}
      </div>`;
    }
    // the summary and the time slip are one page: side by side where there is room, one under the other where there is not
    body = `<div class="slip-two"><div class="slip-col">${body}</div><div class="slip-col">
      <table class="tbl">
        <tr><th>Time Slip</th><th class="r pk">${esc(fr.boatNames[0])}</th>${fr.solo ? '' : `<th class="r cy">${esc(fr.boatNames[1])}</th>`}</tr>
        ${slipRows(fr).map(([l, a, b]) => { const t = / ET$/.test(l) ? 'b' : 'span'; return `<tr><td class="mut">${l}</td><td class="r pk"><${t}>${esc(a)}</${t}></td>${fr.solo ? '' : `<td class="r cy"><${t}>${esc(b)}</${t}></td>`}</tr>`; }).join('')}
      </table>
      <canvas id="slChart" style="width:100%;display:block;border:1px solid var(--line);background:#090c14"></canvas></div></div>`;
  } else {
    body = `
      <div class="panel" style="padding:8px">
        <div class="mut sec-txt" style="margin-bottom:4px">Deterministic replay fingerprint (frozen at original finish):</div>
        <div style="font-size:11.5px;color:var(--cyan);word-break:break-all">seed=${fr.seed} · dist=${fr.distance}m · chop=${fr.chop} · launchTick=${fr.launchTick === null ? '-' : fr.launchTick} · hash=${fr.hash}</div>
        <div style="display:flex;gap:6px;margin-top:8px">
          ${isSpec ? '<span class="mut sec-txt">A challenge link is made from a race you drove.</span>' : `<input type="text" id="slHandle" maxlength="24" placeholder="your name" value="${esc(getHandle())}" style="width:9em"><input type="text" id="slLink" readonly value="" style="flex:1;min-width:0"><button class="sm alt" id="slCopy">COPY LINK</button>`}
        </div>
        ${isSpec ? '' : '<div class="mut sec-txt" style="margin-top:4px">A challenge link: your boat, this river and your reaction. Whoever opens it races their boat against yours, simulated again in the far lane.</div>'}
      </div>`;
  }

  // what COMPARE has to offer: you against the boat you just raced, and then your own runs
  const comparable = () => {
    if (isSpec) return null; const F = s.cfg.freeOpts, specs = s.cfg.raceOpts.specs, wind = s.cfg.raceOpts.wind || 0;
    if (isTest) { const list = testSlips(state.testRuns, pinned); if (!fr.run) return null; if (s.cfg.base) list.push(Object.assign(raceSlips(fr, { specs, wind })[1], { tag: 'BASELINE TODAY', opp: false, name: s.cfg.base.spec.name, parts: s.cfg.base.parts, driver: s.cfg.base.driver, water: fr.run.condKey, chop: 1, wind: 0 })); return list.length > 1 ? { list, a: undefined, b: fr.run.id } : null; }
    const bench = F && F.back === 'garage' && !F.challenge ? garageSlips() : [], mine = bench.find((x) => x.d === fr.distance && (x.et || 0) === (B[0].et || 0) && x.name === F.a.name) || null, [me, them] = raceSlips(fr, { specs, wind, mine, closed: !F || !!F.challenge, team: !!s.cfg.team });
    if (fr.solo) { const others = bench.filter((x) => x !== mine); return others.length ? { list: [me, ...others], a: undefined, b: me.id } : null; }
    return { list: [me, them, ...bench.filter((x) => x !== mine)], a: me.id, b: them.id };
  };
  let foot = '';
  if (s.cfg.quick) {
    foot = `<button class="pk" id="slQuickGo">${esc(s.quickSay ? s.quickSay.next : 'BACK')} →</button><button class="ghost" id="slQuickMenu">MAIN MENU</button>`;
  } else if (s.cfg.online) {
    foot = `<button class="pk" id="slBackRace">BACK TO ONLINE</button>${s.cfg.online.test ? '<button class="alt" id="slOnAgain">LAUNCH AGAIN</button>' : ''}`;
  } else if (s.cfg.freeOpts) {
    foot = `<button class="pk" id="slFreeBack">BACK TO ${s.cfg.freeOpts.back === 'garage' ? 'THE GARAGE' : 'FREE-BUILD'}</button><button class="alt" id="slFreeAgain">RUN AGAIN</button>${s.cfg.freeOpts.challenge ? '' : '<button class="ghost" id="slCopyTune">COPY TUNE</button>'}`;
  } else if (s.cfg.team) {
    foot = `<button class="pk" id="slBackRace">BACK TO THE FACTORY LEAGUE</button>${s.cfg.trial && s.ctxApp.state.c.works.inv && s.ctxApp.state.c.works.inv.runs.length < 3 ? '<button class="alt" id="slTrialNext">NEXT RUN →</button>' : ''}`;
  } else if (isSpec) {
    foot = fr.isFinal && !s.cfg.isHistorical
      ? `<button class="yel" id="slViewMeet" style="background:var(--yel);color:var(--ink)">VIEW MEETING RESULTS →</button><button class="ghost" id="slBackBrk">BACK TO BRACKET</button>`
      : `<button class="alt" id="slNextSpec">WATCH NEXT RACE →</button><button class="ghost" id="slBackBrk">BACK TO BRACKET</button>`;
  } else if (isTest) {
    foot = `<button class="pk" id="slBackTune">RETURN TO ${esc(lastParam.toUpperCase())} →</button><button class="alt" id="slTestAgain">RUN AGAIN</button><button class="ghost" id="slCopyTune">COPY TUNE</button>`;
  } else {
    foot = `<button class="pk" id="slBackRace">BACK TO RACING</button><button class="alt" id="slGoShop">WORKSHOP</button>`;
  }
  foot += `<button class="ghost" id="slCopySlip">COPY SLIP</button>${!s.cfg.quick && comparable() ? '<button class="ghost" id="slCompare">COMPARE</button>' : ''}`;

  card.className = 'slip-card' + (s.slipTab !== 'share' ? ' wide' : '') + (isTest ? (fr.dBest !== null && fr.dBest > 0.0005 ? '' : ' win') : (won || isSpec || (fr.solo && B[0].et) ? ' win' : ''));
  card.innerHTML = `
    <div class="slip-hdr">
      <div>
        <h2 class="slip-verdict ${verdictCls}">${verdict}</h2>
        <div class="mut sec-txt">${subText}</div>
        ${fr.at ? `<div class="sec-txt cy" id="slAt">${s.cfg.clock.free ? 'Free-build day ' + fr.at.day : 'Day ' + fr.at.day + ', ' + esc(fmtDate(fr.at.day).full)} · ${hm(fr.at.hour)} <span class="mut">· it is now ${after(fr.at).day > fr.at.day ? stamp(after(fr.at)).toLowerCase() : hm(after(fr.at).hour)}</span></div>` : ''}
      </div>
      <button class="sm ghost" id="slPeek">${s.peek ? 'SHOW SLIP' : 'PEEK RIVER'}</button>
    </div>
    <div class="slip-tabs">
      <div class="seg">
        <button class="seg-btn ${s.slipTab !== 'share' ? 'on' : ''}" data-stab="summary">THE RACE</button>
        <button class="seg-btn ${s.slipTab === 'share' ? 'on' : ''}" data-stab="share">SHARE &amp; SEED</button>
      </div>
    </div>
    <div class="slip-body">${verdictHtml(s.shook)}${body}</div>
    <div class="slip-foot">${foot}</div>`;

  ov.classList.add('on');
  ov.classList.toggle('peek', s.peek);

  card.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { s.slipTab = b.dataset.stab; openSlip(); });
  card.querySelector('#slPeek').onclick = () => { s.peek = !s.peek; openSlip(); };
  card.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => {
    resolveChampHeat(s);
    const [, wt] = b.dataset.jump.split(':');
    state.wsTab = wt; state.wsFocusSlider = wt === 'tune' ? 'propPitch' : null;
    exitRace('workshop');
  });
  const pb = card.querySelector('#slPin'); if (pb) pb.onclick = () => { if (BL.pin(state.c, fr.run)) { s.ctxApp.save(); s.ctxApp.toast('Pinned: this run is the baseline until you pin another.'); openSlip(); } };
  const cp = card.querySelector('#slCopy');
  const ln = card.querySelector('#slLink'), hn = card.querySelector('#slHandle');
  if (ln) { const upd = () => { try { ln.value = challengeLink(s.origRace || s.race, hn ? hn.value : ''); } catch (e) { ln.value = ''; } }; upd();
    if (hn) { hn.oninput = () => { setHandle(cleanHandle(hn.value)); upd(); }; hn.onkeydown = (e) => e.stopPropagation(); }
    if (cp) cp.onclick = () => { upd(); ln.select(); const done = () => { cp.textContent = 'COPIED'; }; if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ln.value).then(done, () => { if (document.execCommand('copy')) done(); }); else if (document.execCommand('copy')) done(); else s.ctxApp.toast('Select the link and copy it.'); }; }
  const sr = card.querySelector('#slSlowReplay');
  if (sr) sr.onclick = () => {
    // A1: Deterministic replay uses EXACT launchTick; NEVER wipes s.frozenResult or logs!
    const o = { ...s.cfg.raceOpts, specs: JSON.parse(JSON.stringify(s.cfg.raceOpts.specs)) };
    if (o.playerRT === undefined && fr.launchTick !== null && fr.launchTick !== undefined) {
      o.playerLaunchTick = fr.launchTick;
    }
    if (s.origRace && s.origRace.opts.foeLaunchTick !== undefined) o.foeLaunchTick = s.origRace.opts.foeLaunchTick;
    const r = makeRun(o);
    const from = Math.max(0, (fr.finTick || 0) - 144);
    let guard = 240 * (r.limit + 30);
    while (!r.result && r.tick < from && guard-- > 0) { stepRun(r, false); r.events.length = 0; }
    r.hideTree = true;
    clearParticles();
    s.replaying = true;
    s.slipOpen = false;
    s.peek = false;
    ov.classList.remove('on', 'peek');
    s.race = r;
    s.slow = 0.15;
    s.camMode = (fr.finW !== null && fr.finW !== undefined) ? fr.finW + 1 : 0;
    s.cam = new RaceCam(); s.cam.gone = 9; /* already under way */ s.cam.photo = true; s.wait = s.dark = 0;
    s.finishes = [];
    s.msg = fr.isClose ? 'PHOTO FINISH' : 'FINISH REPLAY';
    s.msgUntil = performance.now() + 2600;
    const slBtn = document.getElementById('rtSlow'); if (slBtn) slBtn.textContent = '×0.15';
  };
  const b1 = card.querySelector('#slNextSpec');
  if (b1) b1.onclick = () => { resolveChampHeat(s); launchLiveRace(document.getElementById('vRaceLive'), s.ctxApp, 'spectator'); };
  const bMeet = card.querySelector('#slViewMeet');
  if (bMeet) bMeet.onclick = () => { resolveChampHeat(s); exitRace('race'); };
  const b2 = card.querySelector('#slBackBrk');
  if (b2) b2.onclick = () => { resolveChampHeat(s); exitRace('race'); };
  const b3 = card.querySelector('#slBackTune');
  if (b3) b3.onclick = () => { state.wsTab = 'tune'; state.wsFocusSlider = state.lastTunedKey; exitRace('workshop'); };
  const b4 = card.querySelector('#slTestAgain');
  if (b4) b4.onclick = () => s.ctxApp.startRace('test', s.cfg.shake ? { shake: true } : {});
  const bCt = card.querySelector('#slCopyTune'); if (bCt) bCt.onclick = () => { const F = s.cfg.freeOpts, sn = s.cfg.snap, me = B[0]; copyText(tuneText({ name: F ? F.a.name : sn.spec.name, spec: F ? F.a : sn.spec, parts: F ? null : sn.parts, driver: F ? null : sn.driver, et: me.et, d: fr.distance, trap: me.trap ? me.trap * 3.6 : 0, status: me.et ? '' : me.status || 'did not finish', at: fr.at }), s.ctxApp); };
  const bCm = card.querySelector('#slCompare'); if (bCm) bCm.onclick = () => { const q = comparable(); if (q) openCompare(s.ctxApp, q.list, q.a, q.b); };
  card.querySelector('#slCopySlip').onclick = () => copyText(slipText(fr, card.querySelector('.slip-verdict').textContent, s.cfg.raceOpts.wind || 0), s.ctxApp, 'Slip copied.');
  const bTn = card.querySelector('#slTrialNext'); if (bTn) bTn.onclick = () => launchLiveRace(document.getElementById('vRaceLive'), s.ctxApp, 'player', { trial: true });
  const b5 = card.querySelector('#slBackRace');
  if (b5) b5.onclick = () => { resolveChampHeat(s); exitRace('race'); };
  const bQg = card.querySelector('#slQuickGo'); if (bQg) bQg.onclick = () => exitRace(s.cfg.quick.page);
  const bQm = card.querySelector('#slQuickMenu'); if (bQm) bQm.onclick = () => exitRace('menu');
  const bFb = card.querySelector('#slFreeBack'); if (bFb) bFb.onclick = () => freeBack(s);
  const bFa = card.querySelector('#slFreeAgain'); if (bFa) bFa.onclick = () => launchLiveRace(document.getElementById('vRaceLive'), s.ctxApp, 'player', { free: Object.assign({}, s.cfg.freeOpts, s.cfg.freeOpts.challenge ? {} : { seed: (s.cfg.freeOpts.seed * 31 + 7919) >>> 0 }) });
  const bOn = card.querySelector('#slOnAgain');
  if (bOn) bOn.onclick = () => launchLiveRace(document.getElementById('vRaceLive'), s.ctxApp, 'player', { online: s.cfg.online });
  const b6 = card.querySelector('#slGoShop');
  if (b6) b6.onclick = () => { resolveChampHeat(s); exitRace('workshop'); };

  if (s.slipTab !== 'share') drawResultCharts(document.getElementById('slChart'), fr);
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  const s = cur; if (!s) return;
  const cv = document.getElementById('raceCanvas');
  if (!cv || !cv.isConnected) { raf = null; return; }
  const dtReal = Math.max(0, Math.min(0.1, (now - lastNow) / 1000 || 0.016));
  lastNow = now;
  const au = audioOf(s);

  s.after = s.race.result ? (s.after || 0) + (s.paused ? 0 : dtReal) : 0; // over the line: a second in slow motion, then back up to speed. The race is decided, and the boats run on, throttle shut, and lie there idling
  if (s.slipDue && s.after >= 1.3) openSlip();
  const live = s.cfg.quick && s.cfg.quick.live && !s.replaying && !s.race.result ? s.cfg.quick.live : null; /* somebody on another device is in this race: the clock is theirs too (mockups/phone/duel.js) */
  if (live) { const r = live.follow(s.race); if (r) s.race = r; if (live.over) { exitRace(s.cfg.quick.page); return; } }
  const effSlow = s.race.result ? 0.35 + (s.slow - 0.35) * Math.max(0, Math.min(1, (s.after - 1) / 2)) : s.slow;
  const holding = s.wait >= 0 && s.race.tick === 0 && !s.race.boats.every((b, k) => (s.cfg.solo && k) || engineReady(b)) && !(live && live.due(s.race) > 0) && (s.wait += dtReal) < 1.5; /* the curtain stays down for the moment it takes to put the two engines together, and no longer */ if (!holding) s.wait = -1;
  if (!s.paused && !holding) {
    acc = live ? Math.max(0, live.due(s.race)) * DT + DT / 2 : acc + dtReal * effSlow;
    let n = 0;
    while (acc >= DT && n < (live ? 240 : 24)) {
      stepRun(s.race, s.press); s.press = false;
      recordFinishes(s); raceTick(au, s.race, s.cd);
      if (s.race.tick % 8 === 0 && !s.race.result && !s.replaying) {
        for (let k = 0; k < 2; k++) {
          const b = s.race.boats[k];
          if (b.launched) s.logs[k].push({ x: b.bowX, v: b.vx, rpm: b.rpm / b.spec.redline, th: b.th / DEG, imm: b.tele.imm || 0 });
        }
      }
      for (const e of s.race.events) {
        raceEvent(au, s.race, e);
        if (e.type === 'launch' && e.boat === 0 && !s.replaying) { s.launchTick = s.race.tick - 1; if (live) live.went(s.launchTick); }
        else if (e.type === 'green') { s.msg = 'GO!'; s.msgUntil = now + 500; }
        else if (e.type === 'blow') { burst(s.race, e.boat, 35, 3); s.msg = e.heat ? s.race.boats[e.boat].status : 'ENGINE BLOWN'; s.msgUntil = now + 1200; }
        else if (e.type === 'crash') { burst(s.race, e.boat, 80, 0); s.msg = 'WRECKED!'; s.msgUntil = now + 1200; }
        else if (e.type === 'result' && !s.slipOpen) {
          if (!s.replaying) { s.origRace = s.race; freezeRunResult(s); }
          else { s.race.hideTree = false; s.slow = 1; const sb = document.getElementById('rtSlow'); if (sb) sb.textContent = '×1'; }
          s.slipDue = true; /* the books are done; the slip itself waits a moment, so that the finish is seen */
        }
      }
      s.race.events.length = 0;
      acc -= DT; n++; if (live && s.race.result) { acc = 0; break; }
    }
    stepParticles(s.race, dtReal * effSlow);
  }

  if (!s.scale) fitScreen(s, cv.getBoundingClientRect()); /* the first picture is already the right size */
  s.cam.step(s.race, dtReal, { slow: effSlow, paused: s.paused || holding, vis: s.vis || W, scale: s.scale || 1, only: s.camMode, solo: s.cfg.solo });

  const wantTree = !s.race.hideTree;
  s.race.hideTree = true;
  if (felt(dtReal) && s.res > 2) { s.res--; cv.width = W * s.res; cv.height = H * s.res; }
  const g = cv.getContext('2d'); s.cam.frame(g, s.res); /* giving a canvas its size clears this, so it is set for every frame */
  drawFrame(g, s.race, s.cam, now / 1000, s.ctxApp.scenery, s.forces, s.race.opts.hour ?? 17.6);
  s.race.hideTree = !wantTree; g.setTransform(s.res, 0, 0, s.res, 0, 0);
  if (s.dark > 0) { if (!holding) s.dark -= dtReal / 0.45; g.fillStyle = `rgba(6,8,14,${Math.max(0, Math.min(1, s.dark)).toFixed(3)})`; g.fillRect(0, 0, W, H); }
  if (wantTree) drawPrettyTree(g, s.race, now / 1000, s.race.opts.hour ?? 17.6, s.treeGlow, dtReal);
  if (au) au.update(raceFrame(s.race, { x: s.cam.ear, ppm: s.cam.ppm }, W / 2, effSlow, s.paused)); // the engines are heard behind the time slip too
  updateOverlay(s);
  updateHud(s);
}

addEventListener('keydown', (e) => {
  if (!cur || !document.getElementById('vRaceLive')?.classList.contains('on')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' && !cur.slipOpen && cur.cfg.mode !== 'spectator') { e.preventDefault(); cur.press = true; }
  else if (k === 't') toggleRaceFlag('tele');
  else if (k === 'v') toggleRaceFlag('forces');
});
