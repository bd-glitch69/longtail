// The free-build garage, in the shell: fit any part in the game, move any number, paint it, save it, run it. No money, and nothing here touches the career.
// The rules for fitting a part are the old garage's (src/main.js: fitPart, fitExtra), kept the same so that a boat built on either screen is the same boat.
// The boat on the bench is kept in `longtail.v1`, the key the old garage uses, so the two screens share one bench.
import { createRace, buildBoat, torqueNA, holds, propLoad, DEG } from '../src/sim.js';
import { blank, DISTANCES, PRESETS, PARAMS, cleanLivery, liveryEditor, liveryInput, HAIR_NAMES, FANCIES, PATTERN_NAMES } from '../src/presets.js';
import { inferEngineId, inferTurboId } from '../src/audio-profiles.js';
import { buildSpec, cutOf, cutSpan, setCut, TABLES, EXTRAS, GEARBOXES, barn } from '../src/career.js';
import { EnginePic, wireEngine } from './enginepic.js';
import { drawDynoCanvas, setDynoLive, wireDyno } from './workshop.js';
import { KIND_TABS, TUNE_KEYS, catStrip, dynoPanel, loadLine, partHead, partRow, places, say, sayLine, showTune, tuneRow, wireTune } from './benchui.js';
import { mountBoats } from './boats.js';
import { OUT_H, OUT_W, Outing } from './outing.js';
import { cleanMods, recipeOf, shape } from '../src/engine-mods.js';
import { off, onto, loadOnto } from '../src/hullwork.js';
import { openHullShop } from './hullshop.js';
import { openIdleTape } from './idletape.js';
import { wireMute } from './volume.js';
import { builderHtml, hushBuilder, stopBuilder, wireBuilder } from './enginebuild.js';
import { esc } from './state.js';
import { copyText, fromBench, openCompare, runWith, tuneText } from './slips.js';
import { clockOn, freeAt, hm, setFree, stamp, until } from './clock.js';

const out = new Outing(), pic = new EnginePic();
const BENCH_KEY = 'longtail.v1', clone = (o) => JSON.parse(JSON.stringify(o));
const cleanName = (t) => String(t || '').replace(/[^A-Za-z0-9 _.,!?()\-\u0E00-\u0E7F]/g, '').slice(0, 24);
const S = { spec: null, opp: 'diesel', distance: 200, chop: 1, wind: 0, hour: 17.6, tab: 'tune', cat: 'hull', group: 'engine', last: 'propPitch', prev: null, mark: null, markOf: null, note: '', n: 0, rest: null, timer: 0, challenge: null, runs: [], equal: false };
const HOURS = [[6.4, 'Dawn'], [12, 'Midday'], [17.6, 'Sunset'], [19, 'Dusk'], [23, 'Night']];

function loadBench() {
  let sv = null; try { sv = JSON.parse(localStorage.getItem(BENCH_KEY) || 'null'); } catch (e) { sv = null; }
  S.spec = sv && sv.spec && sv.spec.livery ? Object.assign(clone(PRESETS[1]), sv.spec) : clone(PRESETS[1]);
  if (sv) { if (typeof sv.opp === 'string') S.opp = sv.opp; if (sv.distance) S.distance = +sv.distance; if (Number.isFinite(sv.chop)) S.chop = +sv.chop; if (Array.isArray(sv.runs)) S.runs = sv.runs.filter((r) => r && r.spec).slice(0, 12); S.equal = !!sv.equal; if (Number.isFinite(sv.wind)) S.wind = +sv.wind; if (HOURS.some((h) => h[0] === sv.hour)) S.hour = sv.hour; }
  fillGaps();
}
function saveBench() { let sv = {}; try { sv = JSON.parse(localStorage.getItem(BENCH_KEY) || '{}') || {}; } catch (e) { sv = {}; } Object.assign(sv, { spec: S.spec, opp: S.opp, distance: S.distance, chop: S.chop, wind: S.wind, runs: S.runs, equal: S.equal }); if (sv.hour === undefined || sv.hour >= 0) sv.hour = S.hour; /* the old garage's time-lapse setting is left as it is */ try { localStorage.setItem(BENCH_KEY, JSON.stringify(sv)); } catch (e) { /* the bench is lost on reload, nothing else */ } }
function fillGaps() { const s = S.spec; for (const [k] of PARAMS) if (s[k] === undefined) s[k] = blank(k); if (!s.turboId) s.turboId = inferTurboId(s); { const m = s.engineId ? cleanMods(s.engineId, s.mods) : null; if (m) s.mods = m; else delete s.mods; } cleanLivery(s.livery); }
const touched = () => { S.spec.name = S.spec.name.replace(/ \*$/, '') + ' *'; };

/** Put a boat on the bench (from the free-build sheet). */
export function garageSetSpec(spec) { if (!spec) return; if (!S.spec) loadBench(); S.prev = clone(S.spec); S.note = ''; S.spec = Object.assign(clone(PRESETS[1]), clone(spec)); hushBuilder(); fillGaps(); saveBench(); }
/** The boat on the bench now. */
/** The river the bench is set to race on, which is also the one over the page. */
export const garageRiver = () => ({ chop: S.chop, wind: S.wind, distance: S.distance, hour: clockOn() ? freeAt().hour : S.hour });
export const garageBench = () => { if (!S.spec) loadBench(); return S.spec; };
/** The runs made from this bench, pinned ones first. Times are set against the first pinned run, when there is one on the same water. */
function runsHtml() {
  const head = `<h3><span>RUNS ON THIS BENCH</span><span class="h-acts"><button class="mini alt" id="gCompare" ${S.runs.length > 1 ? '' : 'disabled'} title="Two runs side by side">COMPARE SLIPS</button></span></h3>`;
  if (!S.runs.length) return `<div class="panel ws-runs">${head}<div class="mut sec-txt">Nothing run yet. RUN IT, and every run is listed here with its numbers. Pin one to keep it on the list and to measure the next ones against it. Each run remembers its set-up, to put back on the bench.</div></div>`;
  const rows = S.runs.slice().sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0)), ref = rows.find((r) => r.pin && r.et), pc = (v) => (v === null || v === undefined ? '–' : Math.round(v * 100) + '%');
  const same = (r) => ref && r.d === ref.d && r.chop === ref.chop && r.wind === ref.wind;
  return `<div class="panel ws-runs">${head}
    <table class="tbl runs"><tr><th></th><th>ET</th><th title="Against the pinned run, on the same water">vs pin</th><th>Trap</th><th></th><th class="wide">Pitch</th><th class="wide" title="Your reaction">RT</th><th class="wide" title="Share of the run at the redline">Redline</th><th class="wide" title="How much the propeller slipped">Slip</th><th class="grow">Boat</th><th></th></tr>
    ${rows.map((r) => { const d = same(r) && r !== ref && r.et ? r.et - ref.et : null, where = `${r.d} m · chop ${r.chop}${r.wind ? ' · wind ' + r.wind : ''}${r.equal ? ' · equal launch' : ''}`;
      return `<tr${r.pin ? ' class="me"' : ''} title="${esc(`${r.name}${r.solo ? ', alone' : ' v ' + (r.opp || '')} · ${where} · pitch ${(+r.pitch).toFixed(2)} m · reaction ${r.foul ? 'foul' : (+r.rt).toFixed(2) + ' s'} · at the redline ${pc(r.lim)} · slip ${pc(r.slip)}${r.at ? ' · ' + stamp(r.at) : ''}`)}">
      <td><button class="mini ${r.pin ? 'pk on' : 'ghost'}" data-rpin="${r.id}" title="${r.pin ? 'Unpin' : 'Keep this run, and measure the others against it'}">${r.pin ? 'PINNED' : 'PIN'}</button></td>
      <td><b>${r.et ? r.et.toFixed(3) : esc(r.status || 'DNF')}</b></td><td class="${d === null ? 'mut' : d < 0 ? 'good' : 'ora'}">${d === null ? '–' : (d > 0 ? '+' : '') + d.toFixed(3)}</td><td>${r.trap ? Math.round(r.trap) : '–'}</td>
      <td>${r.solo ? '<span class="mut" title="Nobody in the other lane">–</span>' : r.won ? '<b class="good">W</b>' : '<span class="mut">L</span>'}</td><td class="wide">${(+r.pitch).toFixed(2)}</td><td class="wide">${r.foul ? '<span class="bad">foul</span>' : (+r.rt).toFixed(2)}</td><td class="wide">${pc(r.lim)}</td><td class="wide">${pc(r.slip)}</td>
      <td class="grow mut"><span class="ws-ell">${r.d} m · ${esc(r.name)}${r.at ? ' · ' + hm(r.at.hour) : ''}</span></td>
      <td class="r"><button class="mini ghost" data-rback="${r.id}" title="Put this run's set-up back on the bench">PUT BACK</button><button class="mini ghost" data-rcopy="${r.id}" title="This run's set-up as text">COPY</button><button class="mini ghost" data-rdel="${r.id}" title="Forget this run">×</button></td></tr>`; }).join('')}</table>
    <div class="mut sec-txt runs-key">Rest on a row for all of its numbers. ET leaves your reaction out; W and L count it.</div></div>`;
}
export function stopGarageLoop() { cancelAnimationFrame(S.timer); S.timer = 0; stopBuilder(); stopEngine(); }
/** A finished garage run goes on the bench's list. Pinned runs stay; the rest are the last five. Each keeps the boat it was run with,
 *  so a pinned run is also a saved setup that can be put back on the bench. */
export function garageNoteRun(run) {
  if (!S.spec) loadBench(); run.id = Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); run.pin = false; S.runs.unshift(run);
  let loose = 0; S.runs = S.runs.filter((r) => r.pin || ++loose <= 5); saveBench();
}
/** The bench's runs as slips, newest first (slips.js). */
export const garageSlips = () => { if (!S.spec) loadBench(); return S.runs.map(fromBench); };
/** A challenge opened from a link: shown at the top of the garage until it is taken up or dismissed. */
export function garageSetChallenge(c) { S.challenge = c || null; }

// ---- the engine on the dyno, to listen to: the old garage's audition (src/main.js stepDynoAudition), the same arithmetic
const DY = { on: false, wot: false, pulling: false, pullT: 0, rpm: 850, boost: 0, thr: 0.08, boat: null, timer: 0, audio: null }, DY_PL = { thrust: 0, Q: 0, J: 0 };
function stopEngine(off) { if (!DY.on && !DY.timer) return; DY.on = false; DY.wot = false; DY.pulling = false; clearInterval(DY.timer); DY.timer = 0; setDynoLive(false); if (DY.audio) DY.audio.stopPreview(off === true ? { off: true } : null); } // off: she is switched off, and heard to stop
function startEngine(audio) {
  stopEngine(); DY.audio = audio || null; DY.on = true; DY.rpm = 850; DY.boost = 0; DY.thr = 0.08; DY.boat = buildBoat(S.spec, 0);
  if (DY.audio) { DY.audio.resume(); DY.audio.startPreview(S.spec, { crank: true }); }
  DY.timer = setInterval(stepEngine, 25);
}
function stepEngine() {
  const s = S.spec; if (!DY.on || !s) return; const b = DY.boat || (DY.boat = buildBoat(s, 0)), dt = 1 / 240; let lastLoad = 0, lastQ = 0, over = 0, lastCut = false;
  const river = !DY.pulling && !!out.boat; if (river) { const w = out.boat; DY.rpm = w.rpm; DY.thr = w.throttle; DY.boost = w.boost; lastCut = !!w.tele.cut; } // out on the water it is the simulation's engine; only the dyno pull is worked out here
  else for (let i = 0; i < 6; i++) {
    let thrT = 0.08, loaded = false, va = 0;
    if (DY.pulling) { DY.pullT += dt; if (DY.pullT < 0.45) { thrT = 0.08; loaded = true; } else if (DY.pullT < 4.2) { thrT = 1; loaded = true; va = Math.min(24, (DY.pullT - 0.45) * 6.5); } else if (DY.pullT < 5.4) { thrT = 0; } else { DY.pulling = false; const pl = document.getElementById('gPull'); if (pl) { pl.classList.remove('on'); pl.textContent = 'DYNO PULL'; } } }
    else if (DY.wot) thrT = 1;
    DY.thr += (thrT - DY.thr) * 0.14;
    const cut = !!(s.limiter && DY.rpm > cutOf(s)), thr = cut ? 0 : DY.thr, fric = b.Tpk * (0.05 + 0.09 * DY.rpm / s.redline);
    if (s.boostBar > 0) { const flow = DY.rpm * (0.35 + 0.65 * thr), tg = s.boostBar * Math.max(0, Math.min(1, (flow - s.spoolRpm * 0.55) / (s.spoolRpm * 0.6))) * thr, tau = tg > DY.boost ? Math.max(0.05, s.turboLag) : 0.2 * s.turboLag + 0.05; DY.boost += (tg - DY.boost) * dt / tau; } else DY.boost = 0;
    const tNA = torqueNA(b, DY.rpm), tGross = tNA * (1 + 0.85 * DY.boost) * thr; let Te = tGross - fric;
    if (DY.rpm < 850) Te += Math.min(b.Tpk * 0.6, (850 - DY.rpm) * 0.4);
    const qProp = loaded ? propLoad(s, DY.rpm, va, DY_PL).Q * 0.62 : 0;
    DY.rpm = Math.max(550, Math.min(s.redline * 1.15, DY.rpm + (Te - qProp) / Math.max(0.03, s.inertia) * dt * 60 / (Math.PI * 2)));
    lastLoad = Math.min(1.5, qProp / Math.max(1, tNA * (1 + 0.85 * DY.boost))); lastQ = Te; lastCut = cut; over = Math.max(0, tGross / Math.max(1, holds(b)));
  }
  if (DY.audio) DY.audio.updatePreview(river ? out.tel() : { rpm: DY.rpm, throttle: DY.thr, boost: s.boostBar > 0 ? DY.boost / s.boostBar : 0, load: lastLoad, torque: lastQ, speed: DY.pulling ? 18 : 0, immersion: DY.pulling ? 0.92 : 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: over, cut: lastCut, launched: DY.pulling, blown: false, stalled: false, crashed: false, slow: 1 }, s);
  setDynoLive(true, DY.rpm, DY.boost); const cv = document.getElementById('gDyno'); if (cv && cv.isConnected) drawDynoCanvas(cv, s); else stopEngine();
  const ro = document.getElementById('gRpm'); if (ro) ro.textContent = `${Math.round(DY.rpm)} rpm${DY.boost > 0.05 ? ' · ' + DY.boost.toFixed(2) + ' bar' : ''}${lastCut ? ' · LIMITER' : ''}`;
}

// ---- fitting: the same arithmetic as the old garage
const PART_ID = { hull: 'hullId', engine: 'engineId', turbo: 'turboId', shaft: 'shaftId', gearbox: 'gearboxId', prop: 'propId' };
const OWNS = { hull: ['hullLength', 'hullMass', 'beam', 'hullMat', 'hullId'], shaft: ['shaftCd', 'coreD', 'coreS', 'tubeD', 'tubeK', 'tubeS', 'tubeE', 'tubeRho', 'shaftId'], prop: ['propBlades', 'propS', 'propTf', 'propInertia', 'propId'],
  engine: ['engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'limiter', 'strength', 'diesel', 'engineId', 'spoolRpm'], turbo: ['boostBar', 'turboLag', 'turboId'], gearbox: ['gearboxId'] };
/** The boat on the bench as a career would hold her: six parts, a driver and six settings. What has no part of its own is given the plainest one. */
function asCareer() {
  const s = S.spec, x = s.extras || {}, has = (k, d) => (TABLES[k][s[PART_ID[k]]] ? s[PART_ID[k]] : d);
  return Object.assign({ name: s.name, hull: has('hull', 'racer'), engine: inferEngineId(s), turbo: inferTurboId(s), shaft: has('shaft', 'tube'), gearbox: has('gearbox', 'direct'), prop: has('prop', 'brass'), driver: 'lek', xp: {}, engDmg: {}, livery: s.livery, limiter: !!s.limiter, mods: s.mods ? { [inferEngineId(s)]: s.mods } : {},
    tune: { enginePos: s.enginePos, shaftLength: s.shaftLength, shaftAngle: s.shaftAngle, propDiameter: s.propDiameter, propPitch: s.propPitch, gearRatio: s.gearRatio || 1 } }, x);
}
function fitPart(kind, id) {
  if (kind === 'engine') { delete S.spec.mods; hushBuilder(); } /* what was done to the old engine stays with the old engine */
  const s = off(S.spec, kind), c = asCareer(), r2 = (v) => +v.toFixed(2);
  const oldBox = GEARBOXES[c.gearbox].mass, hadBoost = s.boostBar > 0, oldProp = s.propInertia === undefined ? TABLES.prop[kind === 'prop' ? id : c.prop].inertia : s.propInertia; c[kind] = id;
  const b = buildSpec(c); for (const k of OWNS[kind]) if (b[k] !== undefined) s[k] = b[k];
  if (kind === 'turbo') { s.spoolRpm = s.mods ? b.spoolRpm : Math.round(TABLES.turbo[id].spool * s.redline / 100) * 100; s.engineMass += (s.boostBar > 0 ? 12 : 0) - (hadBoost ? 12 : 0); }   // a turbo weighs 12 kg, as in the career
  if (kind === 'gearbox') { const g = GEARBOXES[id]; s.gearRatio = Math.max(g.gMin, Math.min(g.gMax, s.gearRatio || 1)); s.engineMass += g.mass - oldBox; }
  if (kind === 'prop') s.inertia = r2(Math.max(0.05, s.inertia + TABLES.prop[id].inertia - oldProp));                                   // the propeller's own flywheel effect goes with it
  touched();
}
/** This boat with other work done to her engine. A number you had moved by hand keeps the same proportion to what the parts say, so rebuilding the engine does not throw your own changes away. */
const ENG_NUMS = { engineKw: 1, engineMass: 0, redline: 0, peakTorqueRpm: 0, inertia: 4, strength: 2 };
function withMods(m) {
  const s = clone(S.spec), id = inferEngineId(s), keep = S.spec, was = buildSpec(asCareer()); s.engineId = id; if (m) s.mods = m; else delete s.mods;
  let now; S.spec = s; try { now = buildSpec(asCareer()); } finally { S.spec = keep; }
  for (const [k, dp] of [...Object.entries(ENG_NUMS), ...(s.boostBar > 0 ? [['turboLag', 3], ['spoolRpm', 0]] : [])]) { let q = keep[k] / was[k]; if (!Number.isFinite(q) || Math.abs(q - 1) < 0.006) q = 1; s[k] = +(now[k] * q).toFixed(dp); }
  return s;
}
/** How far a slider goes: its own range, and further when a rebuilt engine is past the end of it. */
function span(k, v) { const [, , lo, hi] = PARAMS.find((p) => p[0] === k); return k in ENG_NUMS && S.spec.mods && v ? [v < lo ? +(v * 0.5).toPrecision(2) : lo, v > hi ? Math.ceil(v * 1.25) : hi] : [lo, hi]; }
const NUM_OF = { engine: ['engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'strength'], turbo: ['boostBar', 'turboLag', 'spoolRpm'], hull: ['hullLength', 'hullMass', 'beam'], shaft: ['shaftCd'] };
/** What the fitted parts themselves say a number should be, or null where the boat has no such part (the river's boats are built by hand). */
function stockOf() {
  const s = S.spec; let b = null; try { b = buildSpec(asCareer()); } catch (e) { b = null; }
  return (k) => { const kind = Object.keys(NUM_OF).find((q) => NUM_OF[q].includes(k)); if (!b || !kind || (kind === 'turbo' && s.turboId === 'none') || !TABLES[kind][s[PART_ID[kind]]] || !Number.isFinite(b[k])) return null; return +(+b[k]).toFixed(3); };
}
function fitExtra(id, on) {
  const s = S.spec, f = (k, m, d = 2) => { s[k] = +(on ? s[k] * m : s[k] / m).toFixed(d); };
  s.extras = Object.assign({}, s.extras, { [id]: on });
  if (id === 'forged') s.strength = +(s.strength + (on ? 0.8 : -0.8)).toFixed(2); else if (id === 'studs') s.strength = +(s.strength + (on ? 0.4 : -0.4)).toFixed(2);
  else if (id === 'intercooler') { f('boostBar', 1.12); f('turboLag', 0.75, 3); } else if (id === 'strip') f('hullMass', 0.85, 0); else if (id === 'dryice') f('engineMass', 0.91, 0); else if (id === 'flywheel') f('inertia', 0.6, 3);
  touched();
}
function rollDice() { // an arbitrary machine from the middle of the slider ranges
  const r = (a, b, d = 2) => +(a + Math.random() * (b - a)).toFixed(d), s = S.spec;
  Object.assign(s, { name: ['Mad Carp', 'Tuk-Tuk Missile', 'Uncle Lek Regrets', 'River Ghost', 'Durian Express', 'Som Tam Rocket', 'Diesel Skillets'][Math.floor(Math.random() * 7)], blurb: 'Rolled on the dice. Nobody has tested this.',
    hullLength: r(5.5, 11), hullMass: r(40, 140, 0), beam: r(0.8, 1.4), enginePos: r(0.05, 0.5), engineKw: r(60, 600, 0), engineMass: r(90, 280, 0), redline: Math.round(r(3000, 10000, 0) / 100) * 100, inertia: r(0.08, 0.6), strength: r(1.5, 4, 1),
    boostBar: Math.random() < 0.4 ? 0 : r(0.5, 3, 1), turboLag: r(0.3, 1.8, 1), limiter: Math.random() < 0.6, propPitch: r(0.2, 0.6), propDiameter: r(0.17, 0.32), shaftAngle: r(4, 16, 0), shaftLength: r(2.4, 4.5, 1), gearRatio: 1,
    driverMass: r(45, 110, 0), skill: r(0.2, 1), reckless: r(0.2, 1), steady: r(0.1, 1), care: r(0, 1), diesel: Math.random() < 0.4 });
  s.peakTorqueRpm = Math.round(s.redline * r(0.5, 0.8) / 100) * 100; s.spoolRpm = Math.round(s.redline * r(0.4, 0.65) / 100) * 100;
  delete s.hullId; delete s.shaftId; delete s.propId; delete s.gearboxId; delete s.engineId; delete s.mods; s.extras = {}; s.turboId = s.boostBar > 0 ? inferTurboId(Object.assign({}, s, { turboId: undefined })) : 'none';
  const cols = ['#ff2e93', '#19e3ff', '#ffe14a', '#ff7a1a', '#b6ff1a', '#f2f2f2', '#16161c', '#8a5cff', '#2e6fb5', '#e8452c'], any = (l) => l[Math.floor(Math.random() * l.length)], pick = () => any(cols);
  s.livery = cleanLivery({ hull: pick(), stripe: pick(), trim: pick(), engine: pick(), helmet: pick(), hairCol: pick(), hairStyle: Object.keys(HAIR_NAMES)[Math.floor(Math.random() * 6)], hairLen: 0.3 + Math.random() * 1.6, hairWild: Math.random(), noHelmet: Math.random() < 0.4, pattern: any(Object.keys(PATTERN_NAMES)), bow: Math.random() < 0.3 ? 'naga' : 'none', seat: any(FANCIES.seat), charm: any(FANCIES.charm), number: Math.random() < 0.5 ? String(1 + Math.floor(Math.random() * 99)) : '', garlands: Math.floor(Math.random() * 10) });
}

// ---- what the boat is, in numbers and in a picture
function describe(s) {
  let rest = null; try { rest = createRace({ specs: [s, s], distance: 100, seed: 1, chop: 0 }).boats[0]; if (rest.status) rest.th = Math.max(-0.5, Math.min(0.5, rest.th)); } catch (e) { rest = null; }
  const M = s.hullMass + s.engineMass + s.driverMass + (s.ballast || 0), kw = s.engineKw * (1 + 0.85 * s.boostBar), warn = [];
  if (rest) { if (rest.status) warn.push('at rest: ' + rest.status); if (rest.restPitch / DEG > 6) warn.push('sits very bow-high'); if (rest.restPitch / DEG < -3) warn.push('sits bow-down'); }
  return { rest, M, kw, warn, trim: rest ? rest.restPitch / DEG : null, cg: rest ? (rest.cgx + rest.L / 2) / rest.L * 100 : null, noSlip: s.propPitch * s.redline / 60 / (s.gearRatio || 1) * 3.6 };
}
function paintPreview() {
  const cv = document.getElementById('gPreview'), a = S.ctx; if (!cv || !cv.isConnected || !S.spec || !a) return;
  out.frame(cv, S.spec, { on: DY.on, rev: DY.wot, pull: DY.on && DY.pulling ? { rpm: DY.rpm, thr: DY.thr, boost: DY.boost } : null, chop: S.chop, wind: S.wind, hour: clockOn() ? freeAt().hour : S.hour, structural: a.state.c.structural, scenery: a.scenery, audio: DY.audio });
  pic.frame(document.getElementById('gEnginePic'), S.spec, { on: DY.on, rpm: DY.rpm, throttle: DY.thr, boost: DY.boost, blown: !DY.pulling && !!out.boat && (out.boat.blown || out.boat.stalled) });
  const l = document.getElementById('gWater'), t = out.words(DY.on && DY.pulling); if (l && l.said !== t) { l.said = t; l.innerHTML = t; }
}
/** The left column: the numbers that follow from the boat. Redrawn on every change without touching the controls. */
function paintHero() {
  const s = S.spec, d = describe(s); S.rest = d.rest;
  const k = document.getElementById('gKpis'); if (!k) return;
  k.innerHTML = [['Power', d.kw.toFixed(0) + ' kW'], ['Mass', d.M.toFixed(0) + ' kg'], ['kW/t', (d.kw / d.M * 1000).toFixed(0)], ['No-slip', d.noSlip.toFixed(0) + ' km/h']].map(([a, b]) => `<div class="kpi-box"><small>${a}</small><b>${b}</b></div>`).join('');
  { const t = document.getElementById('gTrim'), at = d.trim === null ? 'Could not be floated.' : `Sits at ${d.trim.toFixed(1)}° with the weight ${d.cg.toFixed(0)}% from the stern.`; t.innerHTML = esc(at) + d.warn.map((w) => ` <span class="ora">! ${esc(w)}.</span>`).join(''); t.title = [at, ...d.warn].join(' '); }
  document.getElementById('gDirty').textContent = / \*$/.test(s.name) ? 'NOT SAVED' : '';
  paintPreview(); drawDynoCanvas(document.getElementById('gDyno'), s);
  if (DY.on) { DY.boat = buildBoat(s, 0); if (DY.audio) DY.audio.updatePreview(null, s); } /* a part changed with the engine running: it is the new engine that is heard */
}

const GROUPS = [['engine', 'ENGINE', ['engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'strength']], ['turbo', 'TURBO', ['boostBar', 'turboLag', 'spoolRpm']], ['hull', 'HULL & DRAG', ['hullLength', 'hullMass', 'beam', 'shaftCd']], ['driver', 'DRIVER', ['driverMass', 'skill', 'reckless', 'steady', 'care']]];

/** LOAD BOAT: everything that can go on the bench, in one window. What was there can be had back. */
function openLoad(ctxApp, redraw) {
  ctxApp.openModal(`<div class="row-between"><h2>LOAD BOAT</h2><button class="sm ghost" id="ldClose">CLOSE</button></div><div id="ldList" class="bt big"></div>
    <div class="row-between" style="flex-wrap:wrap"><span class="mut sec-txt">You get a copy to work on. Saving is up to you.</span><button class="sm alt" id="ldDice" title="A machine nobody has thought about">ROLL THE DICE</button></div>`);
  const put = (spec, words) => { ctxApp.closeModal(); if (spec) { garageSetSpec(spec); S.note = words; saveBench(); } redraw(); };
  mountBoats(document.getElementById('ldList'), ctxApp, { river: true, fresh: true, pick: (key, name) => put(ctxApp.boatSpec(key), `Loaded ${name}.`) });
  document.getElementById('ldClose').onclick = ctxApp.closeModal;
  document.getElementById('ldDice').onclick = () => { const was = clone(S.spec); rollDice(); fillGaps(); S.markOf = null; S.prev = was; put(null); S.note = 'Rolled on the dice. Nobody has tested this.'; saveBench(); redraw(); };
}

function partsHtml() {
  const s = S.spec, k = S.cat, on = k === 'engine' ? inferEngineId(s) : k === 'turbo' ? s.turboId : k === 'extra' ? '' : s[PART_ID[k]], limited = (id) => (id === 'limiter' ? !!s.limiter : !!(s.extras && s.extras[id]));
  const L = Object.entries(k === 'extra' ? EXTRAS : { ...TABLES[k], ...barn(k) }).sort((a, b) => (k === 'extra' ? 0 : a[1].price - b[1].price)).map(([id, o]) => ({ id, o, on: k === 'extra' ? limited(id) : id === on }));
  if (k !== 'extra' && on && !L.some((x) => x.on) && TABLES[k][on]) L.unshift({ id: on, o: TABLES[k][on], on: true }); /* a shop's own part, on a boat from the career */
  const row = ({ id, o, on: f }) => partRow({ k, id, o, fitted: f, acts: k === 'extra' ? `<button class="sm ${f ? 'ghost' : 'alt'}" data-gx="${id}">${f ? 'TAKE OFF' : 'FIT'}</button>` : `<button class="sm ${f ? 'ghost' : 'alt'}" data-gfit="${id}" ${f ? 'disabled' : ''}>${f ? 'FITTED' : 'FIT'}</button>` }), A = L.filter((x) => x.on), B = L.filter((x) => !x.on);
  return `<div class="panel"><div class="part-tabs">${catStrip(KIND_TABS, k)}</div>
    ${partHead(0, 'ON THE BOAT', A.length)}${k === 'engine' && recipeOf(on) ? `<div class="eb-link"><span>${s.mods ? `<b class="yel">${esc(shape(on, s.mods))}</b> <span class="mut">rebuilt from the engine below</span>` : '<span class="mut">Any engine here comes apart: cylinders, cam, crank, pistons, pipes, fuel.</span>'}</span><button class="sm pk" id="gStripIt">OPEN THE ENGINE BUILDER</button></div>` : ''}${['hull', 'shaft', 'prop'].includes(k) ? `<div class="eb-link"><span class="mut">${s[k + 'Work'] ? '<b class="yel">Made to measure.</b> ' : ''}Any size, any thickness, any material.</span><button class="sm pk" id="gHullLink">OPEN THE HULL SHOP</button></div>` : ''}${A.map(row).join('') || `<div class="mut sec-txt" style="padding:6px">${k === 'extra' ? 'None fitted.' : 'Built by hand, not out of the catalogue. Fit one below and it takes over.'}</div>`}
    ${partHead(1, 'FREE TO FIT', B.length)}${B.map(row).join('')}</div>`;
}

export function renderGarage(host, ctxApp) {
  const { state, toast } = ctxApp; S.ctx = ctxApp; if (!S.spec) loadBench(); if (!['tune', 'parts', 'engine', 'numbers', 'look'].includes(S.tab)) S.tab = 'tune';
  const s = S.spec, lib = state.boats, noTurbo = s.turboId === 'none', ch = S.challenge; if (S.opp !== 'mirror' && S.opp !== 'none' && !ctxApp.boatSpec(S.opp)) S.opp = 'diesel'; /* the boat it was set against has been deleted */
  /* what the set-up's arrows go back to: this boat as she was put on the bench, or as you last saved her. After a reload, as she is saved */
  if (S.markOf !== s) { const name = s.name.replace(/ \*$/, ''), kept = S.markOf || name === s.name ? null : (lib.find((b) => b.name === name) || {}).spec || PRESETS.find((p) => p.name === name); S.mark = Object.fromEntries(TUNE_KEYS.map((k) => [k, kept && Number.isFinite(kept[k]) ? kept[k] : s[k]])); S.markOf = s; }
  const stock = S.tab === 'numbers' ? stockOf() : () => null;
  const row = (k) => tuneRow(k, { id: 'gs', min: Math.min(s[k], span(k, stock(k))[0]), max: Math.max(s[k], span(k, stock(k))[1]), value: s[k], last: S.last === k, stock: stock(k), back: TUNE_KEYS.includes(k) ? { v: S.mark[k], why: 'As she was when she came onto the bench, or was last saved' } : null, off: noTurbo && NUM_OF.turbo.includes(k) ? 'Fit a turbo first, under PARTS.' : '' });
  const bench = { id: inferEngineId(s), name: (TABLES.engine[inferEngineId(s)] || {}).name || 'engine', mods: s.mods || null, was: null, specWith: withMods, shop: null, heat: !!state.c.heat };
  const setup = `<div class="panel ws-tune"><h3><span>SET-UP</span><span class="h-acts"><button class="mini alt" id="gCopyTune" title="The whole set-up as text, to paste anywhere">COPY TUNE</button></span></h3>${TUNE_KEYS.map(row).join('')}${loadLine(s)}`;
  let body = '';
  if (S.tab === 'tune') body = `${setup}${sayLine('gs')}</div>${runsHtml()}`;
  else if (S.tab === 'parts') body = partsHtml();
  else if (S.tab === 'engine') body = recipeOf(bench.id) ? builderHtml(bench) : '<div class="panel mut">This engine does not come apart. Fit one from PARTS.</div>';
  else if (S.tab === 'numbers') { const G = GROUPS.find((x) => x[0] === S.group) || GROUPS[0], off = (keys) => (keys.includes('redline') && cutOf(s) !== s.redline) || keys.some((k) => { const v = stock(k), p = PARAMS.find((q) => q[0] === k); return v !== null && Math.abs(v - s[k]) > p[4] * 1.01; });
    body = `${setup}${sayLine('gs')}</div><div class="panel ws-tune"><div class="row-between g-groups">${`<div class="cat-strip">${GROUPS.map(([k, l, keys]) => `<button class="seg-btn ${G[0] === k ? 'on' : ''}" data-ggroup="${k}">${esc(l)}${off(keys) ? ' <span class="ora" title="Changed from what the parts say">●</span>' : ''}</button>`).join('')}</div>`}<button class="mini ghost" id="gStock" ${off(G[2]) ? '' : 'disabled'} title="Every number in this group as the fitted parts have it">AS THE PARTS HAVE IT</button></div>
      ${G[0] === 'turbo' && noTurbo ? '<div class="ora sec-txt">No turbo fitted. Fit one under PARTS first.</div>' : ''}${G[2].map(row).join('')}${G[0] === 'engine' ? tuneRow('cutAt', { id: 'gs', min: cutSpan(s)[0], max: cutSpan(s)[1], value: cutOf(s), last: S.last === 'cutAt', stock: s.redline, off: s.limiter ? '' : 'Fit a rev limiter first: PARTS, EXTRAS.' }) : ''}</div>`; }
  else body = `<div class="panel"><h3>LIVERY <small>looks only: none of it touches the race</small></h3><div id="gLivBox" class="livbox">${liveryEditor(s.livery)}</div></div>`;
  const oppOpts = `<option value="none" ${S.opp === 'none' ? 'selected' : ''}>Nobody: the river to yourself</option><optgroup label="Yours"><option value="mirror" ${S.opp === 'mirror' ? 'selected' : ''}>A copy of this boat</option><option value="career" ${S.opp === 'career' ? 'selected' : ''}>Your career boat: ${esc(state.c.name)}</option>${lib.slice().reverse().map((b) => `<option value="mine:${esc(b.name)}" ${S.opp === 'mine:' + b.name ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</optgroup><optgroup label="The river's boats">${PRESETS.map((p) => `<option value="${p.key}" ${S.opp === p.key ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`;
  const oldMain = host.querySelector('.ws-main'), place = `${S.tab}:${S.cat}:${S.group}`, keepAt = oldMain && oldMain.dataset.place === place ? oldMain.scrollTop : 0, hostAt = host.scrollTop;
  host.innerHTML = `<div class="ws-bg"><div class="ws-layout wb gar t-${S.tab}">
    <aside class="ws-hero">
      <div class="panel hot ws-boat">
        <div class="g-name"><input type="text" id="gName" maxlength="24" value="${esc(s.name.replace(/ \*$/, ''))}" aria-label="The boat's name" title="Her name: press to change it"><span class="ora sec-txt" id="gDirty"></span><button class="sm alt" id="gSave">SAVE</button><button class="sm" id="gLoad">LOAD BOAT</button></div>
        <canvas id="gPreview" class="ws-preview ws-river" width="${OUT_W}" height="${OUT_H}"></canvas><div class="sec-txt ws-water" id="gWater"></div>
        <div class="ws-kpis" id="gKpis"></div>
        <div class="mut sec-txt g-trim" id="gTrim"></div>
        <div class="cy sec-txt g-note"><span id="gNote">${esc(S.note)}</span>${S.prev ? ' <button class="mini ghost" id="gPrev" title="Put the boat that was on the bench before this one back">BRING BACK THE LAST ONE</button>' : ''}</div>
      </div>
      ${dynoPanel({ cv: 'gDyno', pic: 'gEnginePic', eng: 'gEng', rev: 'gRev', pull: 'gPull', rpm: 'gRpm' }, { on: DY.on, pulling: DY.pulling, extra: '<button class="sm ghost" id="gBench" title="The engine sound taken apart, in a page of its own">AUDIO BENCH ↗</button><button class="sm ghost" id="gTape" title="Five minutes of this engine ticking over, as a file">RECORD IDLE</button>' })}
    </aside>
    <div class="ws-main">
      ${ch ? `<div class="panel cyb"><h3>A CHALLENGE FROM ${esc(ch.by.toUpperCase())}</h3>
        <div>Beat "<b>${esc(ch.spec.name)}</b>" over ${ch.d} m (chop ${ch.chop}, headwind ${ch.wind} m/s). They ran ${ch.et ? '<b>' + ch.et.toFixed(3) + ' s</b>' : 'a ' + esc(ch.status || 'run that did not finish')} with a ${(+ch.rt).toFixed(3)} s reaction.</div>
        <div class="mut sec-txt" style="margin:3px 0 6px">Their boat is simulated again in the far lane from their parts, their driver and their reaction, on the same river.</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="pk" id="gChGo">ACCEPT WITH THIS BOAT</button><button class="sm alt" id="gChTake">PUT THEIR BOAT ON MY BENCH</button><button class="sm ghost" id="gChNo">DISMISS</button></div></div>` : ''}
      <div class="panel pkb g-run">
        <div class="g-r1"><label for="gOpp">RUN IT AGAINST</label><select id="gOpp">${oppOpts}</select><button class="pk" id="gRun">${S.equal ? 'RUN THE COMPARISON →' : 'RUN IT →'}</button></div>
        <div class="g-r2"><span class="g-set">${DISTANCES.map((d) => `<button class="mini ${S.distance === d ? 'pk on' : 'ghost'}" data-gd="${d}">${d} m</button>`).join('')}</span><span class="g-set">${[[0.3, 'GLASSY'], [1, 'LIGHT'], [1.6, 'CHOPPY'], [2.4, 'ROUGH']].map(([v, l]) => `<button class="mini ${S.chop === v ? 'pk on' : 'ghost'}" data-gc="${v}">${l}</button>`).join('')}</span></div>
        <div class="g-r2"><label title="Against you if positive, behind you if negative.">HEADWIND <input type="range" id="gWind" min="-10" max="20" step="1" value="${S.wind}"><output id="gWindV" class="yel">${S.wind} m/s</output></label>
          ${clockOn() ? `<label title="Free-build's own clock. Each finished run takes half an hour; nothing in your career moves.">CLOCK <select id="gClock"><option value="">${stamp(freeAt())}</option>${HOURS.map(([v, l]) => `<option value="${v}">Wait for ${l.toLowerCase()}</option>`).join('')}</select></label>` : `<label>TIME <select id="gHour">${HOURS.map(([v, l]) => `<option value="${v}" ${S.hour === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`}
          <label title="For comparing set-ups: both boats leave 0.300 s after green, on the same water every time. You watch; untick it to drive."><input type="checkbox" id="gEqual" ${S.equal ? 'checked' : ''}> COMPARISON PASS</label></div>
      </div>
      <div class="seg ws-tabs">${[['tune', 'SETUP &amp; RUNS'], ['parts', 'PARTS'], ['engine', 'ENGINE'], ['numbers', 'TUNE'], ['look', 'LIVERY']].map(([k, l]) => `<button class="seg-btn ${S.tab === k ? 'on' : ''}" data-gtab="${k}">${l}</button>`).join('')}<button class="seg-btn" id="gHullShop" title="A hull, a shaft and a propeller made to measure">HULL SHOP</button></div>
      ${body}
    </div></div></div>`;
  { const m = host.querySelector('.ws-main'); m.dataset.place = place; m.scrollTop = keepAt; host.scrollTop = hostAt; }

  const q = (x) => host.querySelector(x), all = (x) => host.querySelectorAll(x), redraw = () => renderGarage(host, ctxApp), changed = () => { saveBench(); paintHero(); const b = q('#gStock'); if (b && b.disabled && GROUPS.some((g) => g[0] === S.group && (g[2].includes(S.last) || (S.last === 'cutAt' && g[0] === 'engine')))) b.disabled = false; /* a moved number can be put back at once */ };
  const note = (t) => { S.note = t; const n = q('#gNote'); if (n) n.textContent = t; };
  all('[data-gtab]').forEach((b) => b.onclick = () => { S.tab = b.dataset.gtab; redraw(); });
  all('[data-ggroup]').forEach((b) => b.onclick = () => { S.group = b.dataset.ggroup; redraw(); });
  all('[data-cat]').forEach((b) => b.onclick = () => { S.cat = b.dataset.cat; redraw(); });
  if (S.tab === 'engine') wireBuilder(host, bench, { set: (m) => { S.spec = withMods(m); S.markOf = S.spec; touched(); saveBench(); redraw(); }, quiet: () => { if (DY.on) { stopEngine(); redraw(); } }, audio: () => ctxApp.getAudio(), app: ctxApp }, () => (DY.on ? { rpm: DY.rpm } : null), { engine: s.livery.engine }); else stopBuilder();
  { const go = () => openHullShop({ spec: S.spec, shop: null }, { app: ctxApp, quiet: () => { if (DY.on) stopEngine(); }, set: (w, pos, load) => { for (const [k, v] of Object.entries(w)) onto(S.spec, k, v); S.spec.enginePos = pos; loadOnto(S.spec, load); touched(); saveBench(); redraw(); } }); for (const b of all('#gHullShop, #gHullLink')) b.onclick = go; }
  if (q('#gStripIt')) q('#gStripIt').onclick = () => { S.tab = 'engine'; redraw(); };
  q('#gLoad').onclick = () => openLoad(ctxApp, redraw);
  if (q('#gPrev')) q('#gPrev').onclick = () => { const back = S.prev; S.prev = clone(S.spec); S.spec = back; fillGaps(); saveBench(); S.note = `${back.name.replace(/ \*$/, '')} is back on the bench.`; redraw(); };
  all('[data-gfit]').forEach((b) => b.onclick = () => { fitPart(S.cat, b.dataset.gfit); saveBench(); redraw(); });
  all('[data-gx]').forEach((b) => b.onclick = () => { const id = b.dataset.gx; if (id === 'limiter') { s.limiter = !s.limiter; touched(); } else fitExtra(id, !(s.extras && s.extras[id])); saveBench(); redraw(); });
  const setK = (k, v, exact) => { if (k === 'cutAt') { const x = setCut(s, v); S.last = k; touched(); showTune(host, k, x); say(host, 'gs', k); changed(); return; } const step = PARAMS.find((p) => p[0] === k)[4], [min, max] = span(k, stock(k)); s[k] = +Math.max(min, Math.min(max, v)).toFixed(exact ? 4 : places(step)); S.last = k; touched(); showTune(host, k, s[k]); say(host, 'gs', k); changed(); };
  wireTune(host, 'gs', (k) => (k === 'cutAt' ? cutOf(s) : s[k]), setK); if (q('#gsSay')) say(host, 'gs', q(`[data-tr="${S.last}"]`) ? S.last : TUNE_KEYS[4]);
  if (q('#gStock')) q('#gStock').onclick = () => { for (const k of GROUPS.find((x) => x[0] === S.group)[2]) { const v = stock(k); if (v !== null) setK(k, v); } if (S.group === 'engine') delete S.spec.cutAt; redraw(); };
  const lb = q('#gLivBox'); if (lb) { const ev = (e) => { const r = liveryInput(s.livery, e.target); if (r === 'rebuild') lb.innerHTML = liveryEditor(s.livery); if (r) { saveBench(); paintPreview(); } }; lb.addEventListener('input', ev); lb.addEventListener('click', (e) => { if (e.target.dataset.scheme !== undefined) ev(e); }); }
  q('#gName').oninput = (e) => { s.name = cleanName(e.target.value) || 'Nameless'; touched(); q('#gDirty').textContent = 'NOT SAVED'; saveBench(); };
  q('#gName').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); }; /* typing a name is not a launch */
  q('#gSave').onclick = () => {
    const name = cleanName(s.name.replace(/ \*$/, '')) || 'Nameless', i = lib.findIndex((b) => b.name === name);
    if (PRESETS.some((p) => p.name === name)) { note('That is one of the river\'s names. Give her a name of her own first.'); q('#gName').focus(); return; }
    s.name = name; const rec = { name, spec: clone(s) }; if (i >= 0) lib.splice(i, 1); lib.push(rec); /* the one you saved last is the newest on the list */
    saveBench(); ctxApp.save(); S.markOf = null; S.note = i >= 0 ? `Saved over "${name}".` : `Saved "${name}".`; redraw();
  };
  q('#gOpp').onchange = (e) => { S.opp = e.target.value; saveBench(); };
  all('[data-gd]').forEach((b) => b.onclick = () => { S.distance = +b.dataset.gd; saveBench(); redraw(); });
  all('[data-gc]').forEach((b) => b.onclick = () => { S.chop = +b.dataset.gc; saveBench(); redraw(); });
  q('#gRun').onclick = () => {
    const a = clone(s); a.name = a.name.replace(/ \*$/, '');
    const solo = S.opp === 'none', b = solo ? clone(a) : S.opp === 'mirror' ? Object.assign(clone(a), { name: a.name + ' (copy)' }) : ctxApp.boatSpec(S.opp) || clone(PRESETS[2]);
    S.n++; ctxApp.startRace('player', { free: { a, b, solo, distance: S.distance, chop: S.chop, wind: S.wind, hour: S.hour, seed: S.equal ? 7340 : (S.n * 7919 + (Date.now() & 0xffff)) >>> 0, equal: S.equal, back: 'garage' } });
  };
  q('#gEqual').onchange = (e) => { S.equal = e.target.checked; saveBench(); redraw(); };
  if (q('#gCopyTune')) q('#gCopyTune').onclick = () => { const r = runWith(garageSlips(), s); copyText(tuneText(r ? Object.assign(r, { name: s.name }) : { name: s.name, spec: s }), ctxApp); };
  if (q('#gCompare')) q('#gCompare').onclick = () => openCompare(ctxApp, garageSlips());
  all('[data-rcopy]').forEach((b) => b.onclick = () => { const r = garageSlips().find((x) => x.id === b.dataset.rcopy); if (r) copyText(tuneText(r), ctxApp); });
  all('[data-rpin]').forEach((b) => b.onclick = () => { const r = S.runs.find((x) => x.id === b.dataset.rpin); if (r) { r.pin = !r.pin; saveBench(); redraw(); } });
  all('[data-rback]').forEach((b) => b.onclick = () => { const r = S.runs.find((x) => x.id === b.dataset.rback); if (r) { S.prev = clone(S.spec); S.spec = clone(r.spec); hushBuilder(); fillGaps(); saveBench(); S.note = 'The set-up from that run is back on the bench.'; redraw(); } });
  all('[data-rdel]').forEach((b) => b.onclick = () => { S.runs = S.runs.filter((x) => x.id !== b.dataset.rdel); saveBench(); redraw(); });
  q('#gWind').oninput = (e) => { S.wind = +e.target.value; q('#gWindV').textContent = S.wind + ' m/s'; saveBench(); };
  if (q('#gClock')) q('#gClock').onchange = (e) => { if (e.target.value) setFree(until(freeAt(), +e.target.value)); redraw(); };
  if (q('#gHour')) q('#gHour').onchange = (e) => { S.hour = +e.target.value; saveBench(); };
  wireMute(q('#gEngSnd'), ctxApp); q('#gEng').onclick = () => { if (DY.on) stopEngine(true); else startEngine(ctxApp.getAudio()); redraw(); };
  { const rv = q('#gRev'), up = () => { DY.wot = false; }; rv.onpointerdown = (e) => { e.preventDefault(); DY.pulling = false; DY.wot = true; }; rv.onpointerup = rv.onpointerleave = rv.onpointercancel = up; }
  q('#gPull').onclick = (e) => { if (!DY.on) { startEngine(ctxApp.getAudio()); DY.pulling = true; DY.pullT = -0.9; redraw(); return; } /* started first, and given a moment to catch */ DY.pulling = !DY.pulling; DY.pullT = 0; DY.rpm = 900; DY.boost = 0; DY.wot = false; e.currentTarget.classList.toggle('on', DY.pulling); e.currentTarget.textContent = DY.pulling ? 'PULLING…' : 'DYNO PULL'; };
  q('#gTape').onclick = () => { stopEngine(); redraw(); openIdleTape(ctxApp, S.spec); };
  q('#gBench').onclick = () => { stopEngine(); try { localStorage.setItem('longtail.bench.spec', JSON.stringify(s)); } catch (e) { /* the bench opens on its own boat */ } window.open('../bench.html', '_blank'); redraw(); };
  if (ch) {
    q('#gChGo').onclick = () => { const a = clone(s); a.name = a.name.replace(/ \*$/, ''); ctxApp.startRace('player', { free: { a, b: clone(ch.spec), distance: ch.d, chop: ch.chop, wind: ch.wind, hour: S.hour, seed: ch.seed, aiRT: ch.rt, back: 'garage', challenge: ch } }); };
    q('#gChTake').onclick = () => { S.prev = clone(S.spec); S.spec = Object.assign(clone(PRESETS[1]), clone(ch.spec)); S.spec.blurb = 'Copied from ' + ch.by + "'s challenge."; fillGaps(); saveBench(); redraw(); };
    q('#gChNo').onclick = () => { S.challenge = null; try { history.replaceState(null, '', location.pathname); } catch (e) { /* fine */ } redraw(); };
  }
  wireEngine(host); wireDyno(q('#gDyno'), () => S.spec); paintHero(); cancelAnimationFrame(S.timer);
  const loop = () => { if (!document.getElementById('gPreview')) { S.timer = 0; return; } S.timer = requestAnimationFrame(loop); paintPreview(); }; S.timer = requestAnimationFrame(loop);
  void toast;
}
