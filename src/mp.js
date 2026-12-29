// LONG/TAIL online: the rules of the five classes. Shared by the page and by the server, so both judge a boat the same way.
// The server is the judge: it rebuilds every boat from what was sent and runs every race itself. Nothing here touches the simulation.
import { loadOf, loadOnto } from './hullwork.js';
import * as C from './career.js';
import { PARAMS, PRESETS, cleanLivery } from './presets.js';
import { cleanMods } from './engine-mods.js';
import { RNG, hash32 } from './rng.js';

/** The judge's rules. 2: engine heat (src/heat.js) is in every race. 3: and a hand-made exhaust has its say in it. A judge that finds its kept boats under older rules brings them up to these. */
export const RULES = 5; // 4: boats are put on the line dry (src/sim.js START). 5: drivers have steadiness and care
/** A boat as the online river races her: with the cooling her own engine and pieces give her, worked out here and never taken from what was sent. */
export const heated = (spec) => C.heatSpec(spec, true, spec.engineId);
export const EVENTS = {
  open: { name: 'Open Unlimited', tag: 'Anything the sliders allow. Absolute mechanical degeneracy.', kind: 'open', dist: 200 },
  budget: { name: 'Budget Class', tag: 'Everyone gets 15,000 baht of parts. Not one baht more.', kind: 'parts', cap: 15000, dist: 200 },
  onemake: { name: 'One-Make', tag: 'The same boat for everybody. The setup is yours.', kind: 'parts', fixed: true, dist: 200 },
  scrap: { name: 'Scrapyard Sunday', tag: 'One bin of parts, the same for all, new every week.', kind: 'parts', bin: true, dist: 100 },
  endure: { name: 'Endurance Cup', tag: 'Five races on one engine. The damage comes with you.', kind: 'parts', cap: 30000, dist: 200, legs: 5 },
};
export const PIERS = ['Wat Tha Mai', 'Baan Suan', 'Bang Pakong', 'Khlong Toei', 'Nonthaburi', 'Ayutthaya', 'Pak Kret', 'Samut Prakan', 'Nakhon Sawan', 'Tha Chin'];
export const ONE_MAKE = { hull: 'racer', engine: 'pickup', turbo: 'small', shaft: 'pipe', gearbox: 'chain', prop: 'alloy', extras: ['limiter'] };
export const WEEK_MS = 6048e5, weekOf = (ms) => Math.floor((ms + 3 * 864e5) / WEEK_MS), weekEnds = (w) => (w + 1) * WEEK_MS - 3 * 864e5; /* weeks turn over at midnight UTC between Sunday and Monday */
const pick = (rng, list, n) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
/** This week's parts bin for Scrapyard Sunday: the same for everyone, drawn from the week number. */
export function bin(week) { const rng = new RNG(hash32('scrapyard', week)), keys = (k) => Object.keys(C.TABLES[k]);
  return { hull: pick(rng, keys('hull'), 3), engine: pick(rng, keys('engine'), 3), turbo: ['none', ...pick(rng, keys('turbo').filter((k) => k !== 'none'), 2)], shaft: pick(rng, keys('shaft'), 2), gearbox: pick(rng, keys('gearbox'), 2), prop: pick(rng, keys('prop'), 3), extras: pick(rng, Object.keys(C.EXTRAS), 3) }; }
/** The water everyone in an event races on this week. */
export function conditions(ev, week) { const rng = new RNG(hash32('water', ev, week)); return { distance: EVENTS[ev].dist, chop: +(0.5 + rng.next() * 1.2).toFixed(1), wind: Math.round(rng.next() * 8 - 3), hour: +(6 + rng.next() * 15).toFixed(1) }; }
export const allowed = (ev, week) => { const E = EVENTS[ev]; if (E.kind !== 'parts') return null; if (E.fixed) return Object.fromEntries([...C.KINDS.map((k) => [k, [ONE_MAKE[k]]]), ['extras', ONE_MAKE.extras]]); if (E.bin) return bin(week); return Object.fromEntries([...C.KINDS.map((k) => [k, Object.keys(C.TABLES[k])]), ['extras', Object.keys(C.EXTRAS)]]); };
export const priceOf = (b) => C.KINDS.reduce((n, k) => n + ((C.TABLES[k][b[k]] || {}).price || 0), 0) + (b.extras || []).reduce((n, x) => n + ((C.EXTRAS[x] || {}).price || 0), 0);
const str = (s, n) => String(s == null ? '' : s).replace(/[^A-Za-z0-9 _.,!?()'\-\u0E00-\u0E7F]/g, '').trim().slice(0, n);
export const cleanName = (s) => str(s, 24) || 'Nameless';
const careerOf = (b, name, livery) => { const c = C.newCareer(); for (const k of C.KINDS) c[k] = b[k]; for (const x of Object.keys(C.EXTRAS)) c[x] = (b.extras || []).includes(x); c.driver = 'lek'; c.xp = {}; c.engDmg = {}; c.heat = true; /* the online river is judged with engine heat: every boat on the cooling its own engine has */
  c.tune = Object.assign({}, c.tune, C.oddsOf(b.tune), Object.fromEntries(Object.entries(b.tune || {}).filter(([k, v]) => k in c.tune && Number.isFinite(+v)).map(([k, v]) => [k, +v]))); c.tune.enginePos = Math.max(0.04, Math.min(0.8, c.tune.enginePos)); c.tune.shaftAngle = Math.max(2, Math.min(30, c.tune.shaftAngle)); C.clampTune(c);
  c.name = cleanName(name); c.livery = cleanLivery(Object.assign({}, c.livery, livery || {})); return c; };
/** Judge what a player sent. Returns { ok, why } or { ok, spec, build, cost }. The spec is always rebuilt here, never taken on trust (but for Open, where every number is clamped to its slider). */
export function judge(ev, sent, week) {
  const E = EVENTS[ev]; if (!E || !sent || typeof sent !== 'object') return { ok: false, why: 'No such event.' };
  if (E.kind === 'open') { const src = sent.spec || {}, spec = JSON.parse(JSON.stringify(PRESETS[1]));
    const mods = Object.prototype.hasOwnProperty.call(C.ENGINES, src.engineId) ? cleanMods(src.engineId, src.mods) : null, as = { engineId: src.engineId, mods }; if (mods) spec.mods = mods; /* a rebuilt engine may pass the end of a slider, but only as far as that engine really goes */
    for (const [k, , a, b] of PARAMS) { const v = +src[k], [lo, hi] = C.rangeFor(as, k, a, b); if (Number.isFinite(v)) spec[k] = Math.max(lo, Math.min(hi, v)); }
    spec.limiter = !!src.limiter; spec.diesel = !!src.diesel; spec.name = cleanName(src.name); spec.blurb = ''; spec.livery = cleanLivery(Object.assign({}, spec.livery, src.livery || {})); spec.startDamage = 0;
    for (const k of ['engineId', 'turboId', 'gearboxId', 'shaftId', 'propId', 'hullId']) if (typeof src[k] === 'string' && /^[a-z0-9]{1,16}$/.test(src[k])) spec[k] = src[k]; else delete spec[k];
    for (const k of ['hullMat', 'coreD', 'coreS', 'tubeD', 'tubeK', 'tubeS', 'tubeE', 'tubeRho', 'propBlades', 'propS', 'propTf', 'propInertia', 'freeboard', 'skinShare', 'ribGap', 'transom', 'rocker', 'noseRise', 'deadrise']) if (typeof src[k] === 'number' && Number.isFinite(src[k])) spec[k] = src[k]; else if (typeof src[k] === 'string' && /^[a-z]{1,12}$/.test(src[k])) spec[k] = src[k];
    for (const k of ['freeboard', 'skinShare', 'ribGap', 'transom', 'rocker', 'noseRise', 'deadrise']) if (typeof spec[k] !== 'number') delete spec[k];
    loadOnto(spec, src); if (Number.isFinite(+src.cutAt) && +src.cutAt > 0) spec.cutAt = Math.max(0.7, Math.min(1.2, +src.cutAt)); else delete spec.cutAt; delete spec.heat; heated(spec); return { ok: true, spec, cost: 0 }; }
  const b = sent.build || {}, A = allowed(ev, week);
  for (const k of C.KINDS) if (!A[k].includes(b[k])) return { ok: false, why: `That ${k} is not allowed in ${E.name}.` };
  const extras = [...new Set(Array.isArray(b.extras) ? b.extras : [])]; for (const x of extras) if (!A.extras.includes(x)) return { ok: false, why: `${(C.EXTRAS[x] || {}).name || 'That extra'} is not allowed in ${E.name}.` };
  if (E.fixed) for (const x of ONE_MAKE.extras) if (!extras.includes(x)) extras.push(x);
  const build = { ...Object.fromEntries(C.KINDS.map((k) => [k, b[k]])), extras, tune: b.tune || {} }, cost = priceOf(build);
  if (E.cap && cost > E.cap) return { ok: false, why: `That boat costs ${cost.toLocaleString()} baht. The limit is ${E.cap.toLocaleString()}.` };
  const c = careerOf(build, sent.name, sent.livery); build.tune = c.tune; const spec = C.buildSpec(c); spec.startDamage = 0; return { ok: true, spec, build, cost };
}
/** A legal boat for the house to enter, drawn from a seed. */
export function houseBuild(ev, week, i) { const E = EVENTS[ev], rng = new RNG(hash32('house', ev, week, i));
  if (E.kind === 'open') return { spec: PRESETS[i % PRESETS.length] };
  const A0 = allowed(ev, week), A = E.cap ? Object.fromEntries(Object.entries(A0).map(([k, l]) => [k, l.filter((id) => ((k === 'extras' ? C.EXTRAS[id] : C.TABLES[k][id]).price || 0) <= E.cap * 0.45)])) : A0; for (let n = 0; n < 400; n++) { const b = Object.fromEntries(C.KINDS.map((k) => [k, A[k][Math.floor(rng.next() * A[k].length)]])); b.extras = A.extras.filter(() => rng.next() < 0.3); if (E.fixed) b.extras = ONE_MAKE.extras.slice();
    const base = C.newCareer().tune; b.tune = { ...base, propPitch: 0.14 + rng.next() * 0.2, propDiameter: 0.2 + rng.next() * 0.12, gearRatio: 1 + rng.next() * 1.2, shaftAngle: 6 + rng.next() * 6, enginePos: 0.18 + rng.next() * 0.14 };
    if (!E.cap || priceOf(b) <= E.cap) return { build: b }; }
  return { build: { ...C.STARTER, extras: [], tune: C.newCareer().tune } }; }
export const HOUSE = [['Auntie Daeng', 'The Duck Boat'], ['The Temple School', 'Merit Maker'], ['The Pickup Brothers', 'Isuzu Dreams'], ['Big Chai', 'Thunder Junior'], ['Doctor Death', 'Second Opinion']];
export const pairSeed = (ev, week, a, b) => hash32('pair', ev, week, a, b);
export const rtClamp = (x) => { const v = +x; return Number.isFinite(v) ? Math.max(-0.5, Math.min(2, +v.toFixed(3))) : 0.4; };
