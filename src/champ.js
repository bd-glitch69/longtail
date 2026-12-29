// LONG/TAIL: the river championship. Sixteen teams, a season of meetings, every race run in the real race simulation.
// A rival team is the same kind of record as the player's career (hull, engine, parts owned, tune, wear, money), so it buys,
// mends and wears through the same functions as the player does (career.js buy / priceOf / sell / buildSpec and the same repair prices).
// Nothing here rolls a result: a race is createRace + stepRace, headless. Randomness is only where the game already has it
// (reaction times, the water) plus the teams' own shopping whims, all from named seeds, so a world replays exactly.
import * as C from './career.js';
import './shopdata.js'; // the shops' own designs must be in the parts tables before a saved championship is checked: a crew may be racing one
import { hash32 } from './rng.js';
import { B_PETITION } from './names.js';
import { runHeadless, spread, START } from './sim.js';
import { seatIn } from './drivers.js';
import { TUNES } from './champtunes.js';
import { SLOTS, choices, costOf } from './engine-mods.js';
import { heatWord } from './heat.js';

export const MEETINGS = 8, DISTS = [200, 100, 300, 200, 400, 300, 200, 300], ENTRY = 1000;
export const POINTS = { W: 20, F: 15, SF: 10, QF: 6, PW: 5, PF: 4, PSF: 3, PQF: 2, OUT: 0 };
export const PRIZE = { W: 20000, F: 10000, SF: 5000, QF: 2500, PW: 3000, PF: 2000, PSF: 1000, PQF: 500, OUT: 0 };
export const TITLE_MONEY = [60000, 30000, 15000];
export const PLACE_WORDS = { W: 'won the meeting', F: 'lost the final', SF: 'semi-final', QF: 'quarter-final', PW: 'won the plate', PF: 'plate final', PSF: 'plate semi', PQF: 'out in two', OUT: 'did not race' };
const ROUNDS = [['R1', 8, 'First round'], ['QF', 4, 'Quarter-finals'], ['PQ', 4, 'Plate, first round'], ['SF', 2, 'Semi-finals'], ['PS', 2, 'Plate semi-finals'], ['PF', 1, 'Plate final'], ['F', 1, 'FINAL']];
export const ROUND_NAMES = Object.fromEntries(ROUNDS.map((r) => [r[0], r[2]]));
const ORDER = [1, 16, 8, 9, 5, 12, 4, 13, 3, 14, 6, 11, 7, 10, 2, 15];
const J = (x) => JSON.parse(JSON.stringify(x)), r10 = (x) => Math.ceil(x / 10) * 10, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** A named random stream: the same names always give the same numbers. */
export function stream(...names) { let h = hash32('champ', ...names) >>> 0; return () => { h = (h + 0x6D2B79F5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- the fifteen rival teams. love = what the crew values when it shops (not a performance bonus: it only steers what they buy).
// risk: how hurt an engine they will still race, and how far past the redline they let it rev before re-propping.
// thrift: how much cash they keep back. sense: how well they judge a part's worth for the money. backer: outside money per meeting.
const T = (id, team, driver, boat, creed, say, parts, extras, drv, wage, money, traits, look) => ({ id, team, driver, boat, creed, say, parts, extras, drv, wage, money, traits, look });
export const TEAMS = [
  T('daeng', 'Auntie Daeng', 'Auntie Daeng', 'The Duck Boat', 'Careful and cheap. Finishes every race she starts.', "'Slow down, dear, you will frighten the ducks.'", ['sampan', 'pump', 'none', 'tube', 'direct', 'brass'], [], [64, 0.45, 0.1, 0.9, 0.9], 0, 6000, { risk: 0.05, thrift: 0.9, sense: 0.7, backer: 0, love: { power: 0.3, light: 0.3, strong: 1, rough: 0.5, drag: 0.4 } }, 0),
  T('temple', 'The Temple School', 'Novice Sak', 'Merit Maker', 'No money, good hands. Buys second-hand and makes it work.', "'We race for merit. And the purse. Mostly the purse.'", ['skiff', 'twin', 'none', 'tube', 'direct', 'brass'], [], [55, 0.62, 0.3, 0.6, 0.85], 0, 5000, { risk: 0.3, thrift: 0.6, sense: 0.95, backer: 500, love: { power: 0.7, light: 0.8, strong: 0.6, rough: 0.3, drag: 0.8 } }, 1),
  T('pickup', 'The Pickup Brothers', 'Elder Brother Dam', 'Isuzu Dreams', 'Diesel torque and nothing fancy.', "'Our pickup did 400,000 km before we cut it in half.'", ['sampan', 'pickup', 'none', 'pipe', 'direct', 'alloy'], [], [82, 0.6, 0.5, 0.55, 0.6], 0, 9000, { risk: 0.5, thrift: 0.4, sense: 0.6, backer: 0, diesel: true, love: { power: 0.9, light: 0.2, strong: 0.8, rough: 0.5, drag: 0.3 } }, 2),
  T('marine', 'Bang Pakong Marine', 'Khun Preecha', 'Bang Pakong Bullet', 'A boat dealer with a showroom budget and a salesman\'s eye for engineering.', "'We sell boats. Yours looks like it needs replacing.'", ['fibre', 'four', 'none', 'sleeve', 'direct', 'alloy'], ['limiter'], [76, 0.7, 0.4, 0.6, 0.15], 600, 40000, { risk: 0.4, thrift: 0.2, sense: 0.15, backer: 7000, love: { power: 0.7, light: 0.7, strong: 0.5, rough: 0.4, drag: 0.7 } }, 3),
  T('chai', 'Big Chai', 'Big Chai', 'Chao Phraya Thunder', 'Boost. Then more boost.', "'Hear that? That is the turbo. You will hear it from behind.'", ['racer', 'truck', 'big', 'pipe', 'direct', 'tug'], [], [98, 0.7, 0.6, 0.5, 0.3], 0, 15000, { risk: 0.65, thrift: 0.2, sense: 0.5, backer: 0, diesel: true, love: { power: 1.3, light: 0.1, strong: 0.7, rough: 0.3, drag: 0.3 } }, 4),
  T('fon', 'Miss Fon', 'Miss Fon', 'Pink Mosquito', 'The lightest hull she can find and the hands to hold it down.', "'Try to keep up. I have a salon appointment at six.'", ['needle', 'four', 'none', 'faired', 'direct', 'cleaver'], ['limiter', 'strip'], [50, 0.86, 0.45, 0.8, 0.7], 0, 20000, { risk: 0.45, thrift: 0.5, sense: 0.8, backer: 1500, love: { power: 0.5, light: 1.5, strong: 0.4, rough: 0.2, drag: 1 } }, 5),
  T('six', 'The Six Brothers', 'Third Brother Kiet', 'Six Brothers Six', 'A proper racing outfit: one of everything good, looked after.', "'Six brothers, six cylinders, six trophies. You are number seven.'", ['racer', 'six', 'small', 'faired', 'direct', 'cleaver'], ['limiter'], [68, 0.9, 0.5, 0.85, 0.85], 900, 30000, { risk: 0.4, thrift: 0.6, sense: 0.85, backer: 2000, love: { power: 0.9, light: 0.8, strong: 0.8, rough: 0.5, drag: 0.8 } }, 6),
  T('death', 'Doctor Death', 'Doctor Death', 'Nong Tai (Little Death)', 'Horsepower is the answer. He has not read the question.', "'My boats rarely finish. Neither do the people who race them.'", ['stub', 'v8', 'rice', 'carbon', 'direct', 'cleaver'], ['forged'], [70, 0.9, 0.95, 0.35, 0.05], 0, 90000, { risk: 0.95, thrift: 0.05, sense: 0.45, backer: 9000, love: { power: 1.6, light: 0.6, strong: 0.25, rough: 0, drag: 0.5 } }, 7),
  T('monsoon', 'The Monsoon Sisters', 'Elder Sister Lamai', 'Rain Dog', 'Long heavy hulls for the days nobody else finishes.', "'Pray for wind. We do.'", ['storm', 'v6', 'none', 'sleeve', 'direct', 'alloy'], [], [58, 0.78, 0.25, 0.75, 0.7], 0, 14000, { risk: 0.25, thrift: 0.6, sense: 0.75, backer: 0, love: { power: 0.6, light: 0.1, strong: 0.9, rough: 1.6, drag: 0.5 } }, { hull: '#2a4d69', stripe: '#e6f1f5', trim: '#f2a65a', engine: '#30343c', helmet: '#f2a65a', hairStyle: 'braids', hairLen: 0.9, hairCol: '#1a1016', hairWild: 0.4, noHelmet: true, vest: 'on', scarf: 'on' }),
  T('lucky', 'Lucky 9 Batteries', 'Ai Tong', 'Lucky Nine', 'The best driver on the river, employed by a man who cannot keep a baht in his pocket.', "'Double or nothing. Always double.'", ['canoe', 'rally', 'twin', 'sleeve', 'direct', 'cleaver'], [], [57, 0.96, 0.6, 0.85, 0.45], 1500, 4000, { risk: 0.7, thrift: 0, sense: 0.3, backer: 2500, love: { power: 1.1, light: 0.9, strong: 0.2, rough: 0.2, drag: 0.6 } }, { hull: '#ffd23a', stripe: '#16161c', trim: '#e8452c', engine: '#16161c', helmet: '#ffd23a', hairStyle: 'ponytail', hairLen: 0.8, hairCol: '#16161c', hairWild: 0.5, top: 'football', hat: 'open', goggles: 'on' }),
  T('scrap', 'Nakhon Scrap', 'Uncle Boonmee', 'Ninety Baht', 'Everything on the boat came off something else. Waits for the scrapyard\'s cheap days.', "'Built it myself. Mostly.'", ['dugout', 'kei', 'leaf', 'tube', 'direct', 'weedless'], [], [60, 0.66, 0.4, 0.5, 0.9], 0, 3000, { risk: 0.5, thrift: 0.3, sense: 0.9, deals: true, backer: 0, love: { power: 0.8, light: 0.8, strong: 0.5, rough: 0.3, drag: 0.6 } }, { hull: '#7a5230', stripe: '#b6ff1a', trim: '#8d99a6', engine: '#8d99a6', helmet: '#b6ff1a', hairStyle: 'none', noHelmet: true, skin: '#a8703f', top: 'singlet', goggles: 'on' }),
  T('wichai', 'Professor Wichai', 'Professor Wichai', 'Hypothesis Four', 'Buys whatever is newest. Occasionally it is the right thing.', "'In theory it has already won.'", ['raft', 'two6', 'nitrous', 'bamboo', 'bike', 'mini'], [], [66, 0.55, 0.6, 0.2, 0.4], 0, 30000, { risk: 0.6, thrift: 0.1, sense: 0.05, backer: 3500, love: { power: 0.8, light: 0.8, strong: 0.3, rough: 0.3, drag: 0.8 } }, { hull: '#f2f2f2', stripe: '#8a5cff', trim: '#19e3ff', engine: '#8a5cff', helmet: '#f2f2f2', hairStyle: 'mane', hairLen: 0.9, hairCol: '#e6e6ee', hairWild: 1, noHelmet: true, top: 'work', goggles: 'on' }),
  T('mill', 'Rice Mill Union', 'Foreman Prasit', 'Paddy Wagon', 'A mill engine in a rice barge. Arrives eventually, every time.', "'We have a shift to get back to.'", ['barge', 'bus', 'none', 'pipe', 'chain', 'tug'], [], [88, 0.55, 0.15, 0.9, 0.65], 0, 12000, { risk: 0.15, thrift: 0.8, sense: 0.6, backer: 1500, diesel: true, love: { power: 0.6, light: 0.3, strong: 1.2, rough: 0.8, drag: 0.4 } }, { hull: '#8c6d3f', stripe: '#f2e8c9', trim: '#3d6b35', engine: '#3d6b35', helmet: '#f2e8c9', hairStyle: 'none', top: 'work', hat: 'straw' }),
  T('ferry', 'The Ferry Pensioners', 'Captain Somsak', 'Last Crossing', 'Thirty years of ferries. Has never bent a boat and does not mean to start.', "'There is no hurry. There is never any hurry.'", ['ferry', 'tractor', 'small', 'pipe', 'chain', 'tug'], [], [84, 0.88, 0.05, 0.97, 0.95], 0, 10000, { risk: 0.1, thrift: 0.85, sense: 0.7, backer: 800, diesel: true, love: { power: 0.4, light: 0.2, strong: 1.3, rough: 1.1, drag: 0.5 } }, { hull: '#f2f2f2', stripe: '#1f4e8c', trim: '#e8452c', engine: '#1f4e8c', helmet: '#f2f2f2', hairStyle: 'none', hairCol: '#b9b9c2', hat: 'bucket', vest: 'on' }),
  T('gecko', 'Young Gecko Racing', 'The Gecko', 'Tokay', 'Two students, a superbike engine and an aluminium dart. Fast in a straight line on flat water.', "'It only has to last three hundred metres.'", ['dart', 'moto', 'none', 'sleeve', 'direct', 'mini'], [], [46, 0.72, 0.78, 0.3, 0.25], 0, 8000, { risk: 0.75, thrift: 0.1, sense: 0.55, backer: 0, love: { power: 0.9, light: 1.3, strong: 0.2, rough: 0, drag: 0.9 } }, { hull: '#b6ff1a', stripe: '#16161c', trim: '#ff2e93', engine: '#c9d2dc', helmet: '#b6ff1a', hairStyle: 'mohawk', hairLen: 0.7, hairCol: '#b6ff1a', hairWild: 0.7, noHelmet: true, top: 'race', goggles: 'on' }),
];
export const YOU = 'you';
export const teamDef = (id) => TEAMS.find((t) => t.id === id);

function newTeam(d) {
  const [hull, engine, turbo, shaft, gearbox, prop] = d.parts, t = { id: d.id, name: d.boat, money: d.money, day: 1, hull, engine, turbo, shaft, gearbox, prop, driver: 'lek', owned: { hull: [hull], engine: [engine], turbo: [turbo], shaft: [shaft], gearbox: [gearbox], prop: [prop] },
    engDmg: {}, hullBroken: false, wearHull: {}, wearSkin: {}, wearShaft: {}, wearProp: {}, tune: Object.assign({ shaftAngle: 9, enginePos: 0.24, propDiameter: 0.27, propPitch: 0.22, gearRatio: 1, shaftLength: 3.0 }, TUNES[d.id] || {}), log: [], need: {},
    st: { races: 0, wins: 0, mw: 0, finals: 0, titles: 0, red: 0, blown: 0, wrecks: 0, breaks: 0, dnf: 0, earn: 0, mend: 0, bought: 0, best: {} } };
  for (const x of d.extras) t[x] = true; C.clampTune(t); return t;
}
const emptyStats = () => ({ races: 0, wins: 0, mw: 0, finals: 0, titles: 0, red: 0, blown: 0, wrecks: 0, breaks: 0, dnf: 0, earn: 0, mend: 0, bought: 0, best: {} });
export function newChamp(seed, day) {
  const order = [...TEAMS.map((t) => t.id)].sort((a, b) => kwOf0(teamDef(b)) - kwOf0(teamDef(a))); order.push(YOU); // the first seeding is by plain engine power; you start last
  return { v: 1, seed: seed >>> 0, s: 1, k: 0, due: (Math.floor(day / 7) + 1) * 7, teams: TEAMS.map(newTeam), you: emptyStats(), pts: {}, places: {}, seedOrder: order, done: [], cur: null, hist: [], rec: {}, news: [] };
}
const kwOf0 = (d) => C.ENGINES[d.parts[1]].engineKw * (1 + 0.85 * C.TURBOS[d.parts[2]].boostBar);
/** Give a career its championship (older saves get one on loading). */
const sound = (ch) => ch && ch.v === 1 && Array.isArray(ch.teams) && ch.teams.length === TEAMS.length && Array.isArray(ch.seedOrder) && ch.seedOrder.length === 16 && Array.isArray(ch.done) && Array.isArray(ch.hist) && Array.isArray(ch.news) && ch.you && ch.pts && ch.places && ch.rec
  && ch.teams.every((t, i) => t && t.id === TEAMS[i].id && t.tune && t.owned && t.st && t.engDmg && Array.isArray(t.log) && C.KINDS.every((k) => C.TABLES[k][t[k]] && Array.isArray(t.owned[k]) && t.owned[k].every((x) => C.TABLES[k][x])));
export function ensure(c, seed) { if (!sound(c.champ)) c.champ = newChamp(seed === undefined ? ((Date.now() & 0xfffffff) ^ (c.day * 7919)) : seed, c.day); return c.champ; }
export const teamOf = (ch, id) => ch.teams.find((t) => t.id === id);
/** Who is in a crew's seat. It is the crew's founding driver (TEAMS) until somebody else takes the boat: src/river.js writes
 *  c.champ.seat[id] = { driver, team, drv: [mass, skill, reckless, steady, care], wage } when a driver retires, is sacked or sells up. The crew's
 *  parts, money, habits and paint stay the crew's. With no seat written, everything is exactly as the founding table has it. */
export const seatOf = (c, id) => { const d = teamDef(id), s = c && c.champ && c.champ.seat && c.champ.seat[id]; return s ? Object.assign({}, d, { team: s.team || d.team, driver: s.driver, drv: s.drv, wage: s.wage, boat: s.boat || d.boat, owner: s.owner || s.team || d.team }, s.driver !== d.driver ? { say: `"${d.boat}" was ${d.driver}'s boat.` } : {}) : d; };
export const nameOf = (c, id) => (id === YOU ? 'You' : seatOf(c, id).team);
export const boatOf = (c, id) => (id === YOU ? c.name : seatOf(c, id).boat);
export const statsOf = (c, id) => (id === YOU ? c.champ.you : teamOf(c.champ, id).st);

/** The spec a team's boat races with: built by the same function as the player's, with the team's own driver in the seat. */
let MARKS = null; export function setMarksHook(f) { MARKS = f; }
export function teamSpec(c, id) {
  if (id === YOU) return C.buildSpec(c);
  const t = teamOf(c.champ, id), d = seatOf(c, id), sp = C.buildSpec(c.heat ? { ...t, heat: true } : t); // with engine heat on, a crew races the cooling its own engine has (src/heat.js)
  sp.name = d.boat; seatIn(sp, d.drv);
  sp.livery = typeof d.look === 'number' ? J(C.RIVALS[d.look].spec.livery) : J(d.look); if (MARKS && c.trade) sp.livery.marks = MARKS(c, id); return sp;
}
export const powerOf = (t) => Math.round(C.engineOf(t).engineKw * (1 + 0.85 * C.TURBOS[t.turbo].boostBar * (t.intercooler ? 1.12 : 1)));
export const canStart = (c, id) => { const t = id === YOU ? c : teamOf(c.champ, id); return !t.stored && !t.hullBroken && (t.engDmg[t.engine] || 0) < 1 && (!c.structural || C.STRUCT_PARTS.every((p) => C.structWear(t, p) < 1)); };

/** Reaction at the tree for a driver the game starts: the same rule the race itself uses for the far lane. */
export function reaction(sp, rnd) {
  let rt = Math.max(0.12, 0.13 + (1 - sp.skill) * 0.3 + spread(-0.03 + rnd() * 0.15, sp.steady) - (sp.reckless > 0.8 ? 0.05 : 0));
  const guess = rnd(), early = 0.02 + rnd() * 0.18; if (sp.reckless > 0.8 && guess < 0.08) rt = -early; return +rt.toFixed(4);
}

// ---- standings
export function standings(c) {
  const ch = c.champ, ids = ch.seedOrder;
  return ids.map((id, i) => ({ id, pts: ch.pts[id] || 0, wins: (ch.places[id] || []).filter((p) => p === 'W').length, best: Math.min(99, ...(ch.places[id] || []).map((p) => Object.keys(POINTS).indexOf(p))), seed0: i }))
    .sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.best - b.best || a.seed0 - b.seed0);
}
export function meetingInfo(ch, k = ch.k, s = ch.s) {
  const r = stream(ch.seed, 'water', s, k), chop = +(0.3 + r() * r() * 2.6).toFixed(1), wind = Math.round((r() - 0.35) * 12), hour = [6.4, 9.5, 12, 15, 17.6, 17.6, 18.9, 21, 23.5][Math.floor(r() * 9)];
  const place = ['Wat Tha Mai', 'Bang Pakong bridge', 'the Rice Mill reach', 'Ko Kret bend', 'the Floating Market', 'Bang Sai locks', 'Lantern Pier', 'the Royal Barge basin'][k % 8];
  return { k, s, dist: DISTS[k % DISTS.length], chop, wind, hour, place, words: (chop < 0.7 ? 'glassy' : chop < 1.3 ? 'a light chop' : chop < 2 ? 'choppy' : 'rough') + (wind >= 1 ? `, ${wind} m/s headwind` : wind <= -1 ? `, ${-wind} m/s tailwind` : ', still air') };
}

// ---- a meeting
/** Open the next meeting. enter: whether you put your boat in. Teams pay their entry and are paid by their backers here. */
export function openMeeting(c, enter) {
  const ch = c.champ, info = meetingInfo(ch), seeds = standings(c).map((x) => x.id);
  for (const m of ch.done) for (const r of m.races) delete r.sp; // only the latest meeting keeps what is needed to replay its races
  const rank = Object.fromEntries(seeds.map((id, i) => [id, i]));
  for (const t of ch.teams) { t.day = ch.due; const pay = sponsorPay(ch, t.id, rank[t.id]); const run = running(t).meeting; t.money += pay + DAY_JOB - ENTRY - run; t.st.earn += pay; t.st.run = (t.st.run || 0) + run; manage(c, t, rank[t.id]); }
  let fee = 0, sp = 0, run = 0; if (enter) { sp = sponsorPay(ch, YOU, rank[YOU]); fee = ENTRY; run = running(c).meeting; c.money += sp - fee - run; ch.you.earn += sp; ch.you.run = (ch.you.run || 0) + run; }
  ch.cur = { s: ch.s, k: ch.k, info, seeds, enter: !!enter, races: [], fee, sp, run, money0: c.money, placed: {} };
  if (c.day < ch.due) c.day = ch.due;
  return ch.cur;
}
/** Backers pay per meeting: a flat appearance sum, more the higher a team stands, plus any private money behind it. */
export const sponsorPay = (ch, id, rank) => 500 + 300 * (15 - rank) + (id === YOU ? 0 : teamDef(id).traits.backer);
/** Between meetings a rival crew works for its living as you can: six days on the ferry at the same 800 baht. */
export const DAY_JOB = 6 * 800;
/** What a boat costs to run, from what is fitted to it. Each meeting: upkeep (oil, plugs, bearings, belts: a share of what the machinery cost, more the nearer the block is worked to its
 *  strength), hands and haulage (by the hull's length and the weight to be carried), and a mechanic (by the power to be looked after). Each race: fuel for the run and the warming-up, taken
 *  as 28 seconds at full power; a petrol engine at 2 bar of boost or more burns bought-in race fuel. The rates are invented; what they follow is the boat. The same sum for every team and for you. */
export function running(t) {
  const e = C.ENGINES[t.engine], tb = C.TURBOS[t.turbo], h = C.HULLS[t.hull], kw = powerOf(t), stress = (1 + 0.85 * tb.boostBar) / (e.strength + (t.forged ? 0.8 : 0));
  const upkeep = r10(e.price * 0.01 * stress + tb.price * 0.012 + C.GEARBOXES[t.gearbox].price * 0.006 + (h.price + C.SHAFTS[t.shaft].price + C.PROPS[t.prop].price) * 0.003);
  const haul = r10(50 + 20 * h.hullLength + 0.3 * (h.hullMass + e.engineMass)), mech = r10(2 * kw), raceFuel = !e.diesel && tb.boostBar >= 2;
  const fuel = r10(kw * 28 / 3600 * (e.diesel ? 0.25 * 35 : raceFuel ? 0.6 * 90 : 0.32 * 45));
  return { upkeep, haul, mech, meeting: upkeep + haul + mech, fuel, raceFuel };
}

/** Who meets whom in a round, from the results so far. Returns [[a, b], ...] or null if an earlier round is unfinished. */
function pairs(m, code) {
  const get = (rc) => m.races.filter((r) => r.rd === rc), win = (r) => (r.w === 0 ? r.a : r.b), lose = (r) => (r.w === 0 ? r.b : r.a), two = (list) => { const out = []; for (let i = 0; i + 1 < list.length; i += 2) out.push([list[i], list[i + 1]]); return out; };
  if (code === 'R1') return two(ORDER.map((s) => m.seeds[s - 1]));
  const from = { QF: ['R1', win, 8], PQ: ['R1', lose, 8], SF: ['QF', win, 4], PS: ['PQ', win, 4], PF: ['PS', win, 2], F: ['SF', win, 2] }[code], prev = get(from[0]);
  return prev.length < from[2] ? null : two(prev.map(from[1]));
}
/** The next race to be run, or null when the meeting is over. */
export function nextRace(c) {
  const m = c.champ.cur; if (!m) return null;
  for (const [code] of ROUNDS) { const have = m.races.filter((r) => r.rd === code).length, ps = pairs(m, code); if (!ps) return null; if (have < ps.length) { let [a, b] = ps[have]; if (b === YOU) [a, b] = [b, a]; return { rd: code, i: have, a, b, n: m.races.length, mine: a === YOU && m.enter }; } }
  return null;
}
/** Everything the race needs. The same options give the same race, on any device, watched or not. */
export function raceOpts(c, nx) {
  const ch = c.champ, m = ch.cur, rnd = stream(ch.seed, 'rt', m.s, m.k, nx.n), sa = teamSpec(c, nx.a), sb = teamSpec(c, nx.b), rtA = reaction(sa, rnd), rtB = reaction(sb, rnd);
  return { specs: [sa, sb], distance: m.info.dist, chop: m.info.chop, wind: m.info.wind, seed: hash32('champ', ch.seed, 'race', m.s, m.k, nx.n) >>> 0, structural: !!c.structural, playerRT: nx.mine ? undefined : rtA, aiRT: rtB, hour: m.info.hour };
}
/** Before a race each crew may mend what it can afford and thinks it must (the player does this in the workshop). */
function preRace(c, id) { if (id !== YOU) service(c, teamOf(c.champ, id), false); }

/** Both crews mend what they can before the next race. The shell calls this before it puts your race on the water, so that what the other crew fixes is on the boat you meet. */
export function readyRace(c) { const nx = nextRace(c); if (nx) { preRace(c, nx.a); preRace(c, nx.b); } return nx; }
/** Run the next race headless (or book the one you just drove) and write it into the meeting. */
export function runNext(c, played) {
  const ch = c.champ, m = ch.cur, nx = nextRace(c); if (!nx) return null;
  if (!played) { preRace(c, nx.a); preRace(c, nx.b); }
  const okA = (nx.a !== YOU || m.enter) && canStart(c, nx.a), okB = (nx.b !== YOU || m.enter) && canStart(c, nx.b);
  const rec = { rd: nx.rd, a: nx.a, b: nx.b, w: -1, why: '' };
  if (!okA || !okB) { rec.w = okA ? 0 : okB ? 1 : (m.seeds.indexOf(nx.a) < m.seeds.indexOf(nx.b) ? 0 : 1); rec.why = okA || okB ? 'walkover' : 'neither boat could start'; rec.wo = true; ch.tally = tallyAdd(ch.tally, 'walkovers'); if (!((nx.a === YOU || nx.b === YOU) && !m.enter)) ch.tally = tallyAdd(ch.tally, 'walkovers, boat not fit'); }
  else {
    let race, opts;
    if (played) { race = played; opts = played.opts; } else { if (nx.mine) return { needPlayer: true, nx, opts: raceOpts(c, nx) }; opts = raceOpts(c, nx); race = runHeadless(opts).race; }
    const res = race.result; rec.w = res.winner >= 0 ? res.winner : (m.seeds.indexOf(nx.a) < m.seeds.indexOf(nx.b) ? 0 : 1); rec.why = res.winner >= 0 ? res.reason : 'no result: the higher seed goes through';
    rec.sp = [opts.specs[0], opts.specs[1]]; rec.o = { seed: opts.seed, rt: [res.boats[0].rt, opts.aiRT], st: !!opts.structural, v: START }; if (played) rec.o.me = true; if (nx.a === YOU) C.raceNote(c, Object.assign(C.noteOf(race), { k: 'champ', opp: nx.b, oname: nameOf(c, nx.b), rd: nx.rd, margin: +(res.marginS || 0).toFixed(3) }));
    rec.x = res.boats.map((b) => [b.et ? +b.et.toFixed(3) : 0, b.trap ? +(b.trap * 3.6).toFixed(1) : 0, b.rt === null ? 0 : +b.rt.toFixed(3), b.foul ? 1 : 0, b.status]); rec.m = +(res.marginS || 0).toFixed(3);
    [nx.a, nx.b].forEach((id, i) => book(c, id, race.boats[i], res.boats[i], res.winner === i, m.info.dist, played && i === 0 ? played : null));
    { const W = res.boats[rec.w], Lz = res.boats[1 - rec.w]; ch.tally = tallyAdd(ch.tally, 'decided: ' + (Lz.foul ? 'red light' : !Lz.et ? 'the loser did not finish' : !W.et ? 'neither finished' : W.et <= Lz.et ? 'the quicker boat won' : 'the slower boat won on reaction')); }
  }
  { // an upset: a boat seeded at least six places lower puts a higher seed out of the main draw
    const sw = m.seeds.indexOf(rec.w === 0 ? nx.a : nx.b), sl = m.seeds.indexOf(rec.w === 0 ? nx.b : nx.a), main = ['R1', 'QF', 'SF', 'F'].includes(nx.rd);
    if (main && sw - sl >= 6 && !(rec.wo && (nx.a === YOU || nx.b === YOU))) { rec.up = 1; const lo = rec.w === 0 ? 1 : 0, how = rec.wo ? 'who could not start' : rec.x && rec.x[lo][3] ? 'who jumped the lights' : rec.x && !rec.x[lo][0] ? `who did not finish (${String(rec.x[lo][4]).toLowerCase()})` : 'on the water';
      ch.news.push(`S${m.s} M${m.k + 1} UPSET: ${nameOf(c, rec.w === 0 ? nx.a : nx.b)} (seeded ${sw + 1}) put out ${nameOf(c, rec.w === 0 ? nx.b : nx.a)} (seeded ${sl + 1}), ${how}.`); ch.tally = tallyAdd(ch.tally, 'upsets'); if (rec.x && rec.x[lo][0] && !rec.x[lo][3] && !rec.wo) ch.tally = tallyAdd(ch.tally, 'upsets on the water'); } }
  m.races.push(rec); return { rec, nx };
}
/** What a race did to a boat is carried forward (the same booking as a ladder race), and the crew learns from the run. */
function book(c, id, boat, rb, won, dist, played) {
  const ch = c.champ, t = id === YOU ? c : teamOf(ch, id), st = statsOf(c, id);
  { const water = C.wreckWater(boat); t.engDmg[t.engine] = boat.blown ? 1 : Math.min(0.99, boat.dmg + water); if (water) { st.wet = (st.wet || 0) + 1; ch.tally = tallyAdd(ch.tally, 'engines in the river'); } } if (boat.crashed) t.hullBroken = true;
  const s = rb.struct; if (s) { const w3 = (x) => +Math.min(0.99, x).toFixed(3); for (const k of ['wearHull', 'wearSkin', 'wearShaft', 'wearProp']) t[k] = t[k] || {};
    t.wearHull[t.hull] = s.broke >= 0 ? 1 : w3(s.hull); t.wearSkin[t.hull] = s.holed ? 1 : w3(s.skin); t.wearShaft[t.shaft] = s.drive === 0 ? 1 : w3(s.shaft); t.wearProp[t.prop] = s.bladesLeft < s.blades ? 1 : w3(s.prop); st.breaks += s.fails.length;
    for (const f of s.fails) ch.tally = tallyAdd(ch.tally, f.part + ' ' + f.cause); }
  { const fuel = running(t).fuel; t.money -= fuel; st.run = (st.run || 0) + fuel; }
  st.races++; if (won) st.wins++; if (rb.foul) st.red++; if (boat.blown) { st.blown++; ch.tally = tallyAdd(ch.tally, 'engine blown'); } if (rb.heat && rb.heat.over > 0) { const cooked = /COOKED|SEIZED/.test(String(rb.status)); if (cooked) st.cooked = (st.cooked || 0) + 1; ch.tally = tallyAdd(ch.tally, cooked ? 'engine cooked' : 'engine past its hot line'); } if (boat.crashed) { st.wrecks++; ch.tally = tallyAdd(ch.tally, 'wreck: ' + String(boat.status).toLowerCase()); } if (!rb.et) st.dnf++;
  ch.tally = tallyAdd(ch.tally, 'starts'); if (rb.foul) ch.tally = tallyAdd(ch.tally, 'red lights'); if (rb.et) ch.tally = tallyAdd(ch.tally, 'finishes');
  if (rb.et && !rb.foul) { const et = +rb.et.toFixed(3); if (!st.best[dist] || et < st.best[dist]) st.best[dist] = et; const R = ch.rec[dist]; if (!R || et < R.et) ch.rec[dist] = { et, id, s: ch.s, trap: +(rb.trap * 3.6).toFixed(1) }; }
  if (id === YOU) { const d = C.DRIVERS[c.driver] || C.DRIVERS.lek; c.money -= d.wage; c.xp = c.xp || {}; c.xp[c.driver] = (c.xp[c.driver] || 0) + 1; if (won) c.wins++; else c.losses++; }
  else { t.money -= seatOf(c, id).wage; learn(t, teamDef(id), boat, rb, ch); }
}
const tallyAdd = (o, k) => { o = o || {}; o[k] = (o[k] || 0) + 1; return o; };

/** A crew reads its own run and adjusts the boat, as a mechanic would: from the revs it reached and from what went wrong. No test of the future. */
function learn(t, d, boat, rb, ch) {
  const e = C.ENGINES[t.engine], pr = C.PROPS[t.prop], g = C.GEARBOXES[t.gearbox], rev = rb.maxRpm / e.redline, hi = 0.985 + 0.25 * Math.max(0, d.traits.risk - 0.5), tu = t.tune; t.need = t.need || {};
  if (boat.launched && rev > hi) { if (tu.propPitch < pr.pMax - 0.005) tu.propPitch = +Math.min(pr.pMax, tu.propPitch * 1.07).toFixed(3); else if (tu.gearRatio > g.gMin + 0.01) tu.gearRatio = +Math.max(g.gMin, tu.gearRatio * 0.93).toFixed(2); else t.need.prop = (t.need.prop || 0) + 1; }
  else if (boat.launched && rev < 0.84 && !boat.crashed && !boat.blown && rb.et) { if (tu.propPitch > 0.1) tu.propPitch = +Math.max(0.08, tu.propPitch * 0.93).toFixed(3); else if (tu.gearRatio < g.gMax - 0.01) tu.gearRatio = +Math.min(g.gMax, tu.gearRatio * 1.08).toFixed(2); else t.need.gear = (t.need.gear || 0) + 1; }
  const s = String(boat.status || '');
  if (boat.crashed && /BLOWN OVER|FLIPPED/.test(s)) { tu.enginePos = +Math.min(0.4, tu.enginePos + 0.03 * (1.2 - d.traits.risk)).toFixed(3); t.need.hull = (t.need.hull || 0) + 1; }
  else if (boat.crashed) { tu.enginePos = +Math.max(0.08, tu.enginePos - 0.02).toFixed(3); t.need.hull = (t.need.hull || 0) + 1; }
  t.fl = boat.crashed ? (t.fl || 0) + 1 : Math.max(0, (t.fl || 0) - 0.34); // three wrecks without three clean runs between them: even a reckless crew gives in and shifts the weight
  if (t.fl >= 3) { tu.enginePos = +Math.min(0.42, tu.enginePos + 0.05).toFixed(3); t.fl = 1; note(t, 'Three wrecks: moved the engine forward.'); }
  if (boat.blown) { t.need.engine = (t.need.engine || 0) + 1; postMortem(t, d, boat, rb, ch); } else if (boat.dmg > 0.3) t.need.engine = (t.need.engine || 0) + 0.34;
  if (rb.heat && rb.heat.over > 0) { const h = rb.heat, cooked = /COOKED|SEIZED/.test(s); t.need.cool = (t.need.cool || 0) + (cooked ? 2 : h.dmg > 0.02 || h.over > 0.5 ? 1 : 0.34); // the gauge is read after every run: a little over is a note in the book, a cooked engine is not forgotten
    if (cooked) note(t, `Cooked the engine: ${Math.round(h.peak)} C against a hot line of ${h.hot}.`); }
  if (rb.struct) for (const f of rb.struct.fails) t.need[f.part === 'hull' ? 'hull' : f.part] = (t.need[f.part === 'hull' ? 'hull' : f.part] || 0) + 2;
  C.clampTune(t);
}

/** How much more the engine pulls at full boost than its block holds: over 1 it is being hurt (src/sim.js does the same sum, tick by tick). 1.05 takes minutes to matter. */
const strainOf = (t, over) => { const s = C.buildSpec(over ? { ...t, ...over } : t); return (1 + 0.85 * (s.boostBar || 0)) / s.strength; }, TOO_MUCH = 1.05;
/** What a crew that cannot read a broken engine puts it down to. */
const EXCUSES = ['the petrol', 'the spark plugs', 'the humidity', 'bad luck', 'the last mechanic', 'a pigeon', 'the river', 'the oil, which was new'];
/** A dead engine is opened up, and what killed it is there for anybody to see: every crew is told the true cause. Whether they believe it is up to how good a judge they are (traits.sense), and they are asked again at the next bang.
 *  Until 25 December nobody was told, and every crew bought a rev limiter whatever had happened, which does nothing about too much turbo. */
function postMortem(t, d, boat, rb, ch) {
  const cooked = /COOKED|SEIZED/.test(String(boat.status || '')); if (cooked) { t.blame = 'heat'; return; } // that has its own book (need.cool)
  const from = [['boost', boat.dmgBoost || 0], ['revs', boat.dmgRev || 0], ['wear', boat.dmgWear || 0]].sort((a, b) => b[1] - a[1])[0], why = from[1] > 0.2 ? from[0] : 'wear', at = `S${ch.s} M${ch.k + 1}: `;
  if (why === 'boost') {
    const over = Math.round((strainOf(t) - 1) * 100), nth = t.st.blown, r = stream(ch.seed, 'postmortem', ch.s, ch.k, t.id, nth); note(t, `${at}blew the engine. The mechanic says: ${over}% more shove than the block holds.`);
    if (r() < d.traits.sense) { t.blame = 'boost'; t.wiser = ch.s; note(t, `${at}believed the mechanic.`); }
    else { t.blame = 'revs'; note(t, `${at}blamed ${EXCUSES[Math.floor(r() * EXCUSES.length)]}.`); }
  } else { t.blame = why; note(t, why === 'revs' ? `${at}blew the engine. The mechanic says: over the red line.` : `${at}blew the engine. The mechanic says: it was worn out before the start.`); }
}
/** Has this crew learned what too much boost does? A good judge has it for life. A poor one has a new theory by next season. */
const wiser = (t, d, ch) => t.wiser !== undefined && (d.traits.sense >= 0.3 || t.wiser === ch.s);
/** A crew that believed its mechanic: make the block strong enough if the tin runs to it, or run less boost. The reckless will pay for a stronger block, and never for less boost. */
function easeOff(c, t, d) {
  const ch = c.champ; if (!wiser(t, d, ch) || t.turbo === 'none' || strainOf(t) <= TOO_MUCH) return; const at = `S${ch.s} M${ch.k + 1}: `, room = t.money - Math.round(d.traits.thrift * 20000);
  const fix = [['studs'], ['forged'], ['studs', 'forged']].map((l) => l.filter((x) => !t[x])).filter((l) => l.length).map((l) => ({ l, price: l.reduce((s, x) => s + C.EXTRAS[x].price, 0), q: strainOf(t, Object.fromEntries(l.map((x) => [x, true]))) })).filter((f) => f.q <= TOO_MUCH && f.price <= room).sort((a, b) => a.price - b.price)[0];
  if (fix) { t.money -= fix.price; t.st.bought += fix.price; for (const x of fix.l) t[x] = true; C.clampTune(t); ch.spend = tallyAdd(ch.spend, 'purchases'); ch.spend.bahtBought = (ch.spend.bahtBought || 0) + fix.price; note(t, `${at}made the block stronger (${fix.price.toLocaleString()}).`); ch.news.push(`${at}${d.team} has read the wreckage, and paid for a stronger block.`); return; }
  if (d.traits.risk > 0.8) return;
  const softer = [...new Set(['none', ...t.owned.turbo])].filter((x) => C.TURBOS[x].boostBar < C.TURBOS[t.turbo].boostBar).sort((x, y) => C.TURBOS[y].boostBar - C.TURBOS[x].boostBar), pick = softer.find((x) => strainOf(t, { turbo: x }) <= TOO_MUCH) || softer[softer.length - 1]; if (!pick) return;
  const old = t.turbo; if (!t.owned.turbo.includes(pick)) t.owned.turbo.push(pick); refit(t, 'turbo', pick); note(t, `${at}${pick === 'none' ? 'took the ' + C.TURBOS[old].name + ' off' : 'turned down to the ' + C.TURBOS[pick].name}: the block will not hold more.`);
  ch.news.push(`${at}${d.team} has read the wreckage, and ${pick === 'none' ? 'taken the turbo off' : 'turned the boost down'}.`);
}

// ---- money: mending, the boatyard's credit, and shopping
const creditLine = (d) => 20000 + 6 * d.traits.backer; // the boatyard lets a crew owe this much against its backers' money
const note = (t, line) => { t.log.push(line); if (t.log.length > 10) t.log.splice(0, t.log.length - 10); };
/** Mend one thing at the same price the player pays. A crew may run into debt as far as the boatyard's credit goes. */
function mend(c, t, what, d) {
  const cost = what === 'engine' ? C.engineRepairCost(t) : what === 'hull' ? C.hullRepairCost(t) : C.structRepairCost(t, what === 'hullwear' ? 'hull' : what); if (!cost) return true;
  if (t.money - cost < -creditLine(d)) return false;
  t.money -= cost; t.st.mend += cost; const ch = c.champ; ch.spend = tallyAdd(ch.spend, 'mending'); ch.spend.baht = (ch.spend.baht || 0) + cost;
  if (what === 'engine') t.engDmg[t.engine] = 0; else if (what === 'hull') { t.hullBroken = false; t.wearHull[t.hull] = 0; t.wearSkin[t.hull] = 0; } else if (what === 'hullwear') { t.wearHull[t.hull] = 0; t.wearSkin[t.hull] = 0; } else if (what === 'shaft') t.wearShaft[t.shaft] = 0; else t.wearProp[t.prop] = 0;
  note(t, `S${ch.s} M${ch.k + 1}: paid ${cost.toLocaleString()} to mend the ${what === 'hullwear' ? 'hull' : what}.`); return true;
}
/** What a crew mends, and when it would rather race the thing hurt. full: between meetings (a careful crew mends everything). */
/** How hard a boat's engine leans on its drive shaft: peak engine torque at the prop shaft over what the shaft's core carries in shear, from catalogue figures a crew can read.
 *  Measured over 7,662 starts: under 1 a shaft almost never goes, between 1 and 2 about one start in eight, over 4 every time. */
export function shaftLoad(t, over) {
  const x = over ? { ...t, ...over } : t, e = C.ENGINES[x.engine], sh = C.SHAFTS[x.shaft], g = C.GEARBOXES[x.gearbox], gear = Math.max(g.gMin, Math.min(g.gMax, t.tune.gearRatio));
  return powerOf(x) * 1000 / (e.peakTorqueRpm * Math.PI / 30) * gear / (Math.PI / 16 * sh.coreD ** 3 * sh.coreS * 0.58);
}
/** A crew that sees its shaft cannot take its engine: fit a stronger one from the shed, else run less boost (or none) until it can buy one. A reckless crew looks at the same sum and races anyway. */
function spareShaft(c, t, d) {
  const lim = 1 + d.traits.risk, load = shaftLoad(t); if (load <= lim) return;
  if (d.traits.risk > 0.8) { if (t.gamble !== t.shaft + t.engine + t.turbo) { t.gamble = t.shaft + t.engine + t.turbo; note(t, `S${c.champ.s} M${c.champ.k + 1}: the ${C.SHAFTS[t.shaft].name.toLowerCase()} will not take this engine for long. Racing it anyway.`); } return; }
  const better = t.owned.shaft.filter((x) => x !== t.shaft && ((t.wearShaft || {})[x] || 0) < 1 && shaftLoad(t, { shaft: x }) < load).sort((x, y) => shaftLoad(t, { shaft: x }) - shaftLoad(t, { shaft: y }))[0];
  if (better) { const old = t.shaft; refit(t, 'shaft', better); note(t, `S${c.champ.s} M${c.champ.k + 1}: the ${C.SHAFTS[old].name.toLowerCase()} would not take the engine: fitted the ${C.SHAFTS[better].name}.`); if (shaftLoad(t) <= lim) return; }
  const softer = [...new Set(['none', ...t.owned.turbo])].filter((x) => C.TURBOS[x].boostBar < C.TURBOS[t.turbo].boostBar).sort((x, y) => C.TURBOS[y].boostBar - C.TURBOS[x].boostBar), pick = softer.find((x) => shaftLoad(t, { turbo: x }) <= lim) || softer[softer.length - 1];
  if (pick) { const old = t.turbo; if (!t.owned.turbo.includes(pick)) t.owned.turbo.push(pick); refit(t, 'turbo', pick); t.need.shaft = Math.max(t.need.shaft || 0, 2);
    note(t, `S${c.champ.s} M${c.champ.k + 1}: ${pick === 'none' ? 'took the ' + C.TURBOS[old].name + ' off' : 'turned down to the ' + C.TURBOS[pick].name}: the ${C.SHAFTS[t.shaft].name.toLowerCase()} will not take more.`);
    c.champ.news.push(`S${c.champ.s} M${c.champ.k + 1}: ${d.team} ${pick === 'none' ? 'will race without boost' : 'has turned the boost down'} to save the ${C.SHAFTS[t.shaft].name.toLowerCase()}.`); }
}
function service(c, t, full) {
  const d = teamDef(t.id), tol = full ? 0.04 + 0.3 * d.traits.risk : 0.15 + 0.55 * d.traits.risk, dmg = t.engDmg[t.engine] || 0;
  if (t.hullBroken) mend(c, t, 'hull', d);
  if (dmg >= 1 || dmg > tol) { if (!mend(c, t, 'engine', d) && dmg >= 1) { const spare = t.owned.engine.find((e) => e !== t.engine && (t.engDmg[e] || 0) < 1); if (spare) { refit(t, 'engine', spare); note(t, `Could not pay for the rebuild: refitted the old ${C.ENGINES[spare].name}.`); } } }
  if (c.structural) for (const p of ['hullwear', 'shaft', 'prop']) { const w = C.structWear(t, p === 'hullwear' ? 'hull' : p); if (w >= 1 || w > tol) mend(c, t, p, d); }
  if (c.structural) for (const [k, free] of [['shaft', 'tube'], ['prop', 'brass']]) if (C.structWear(t, k) >= 1) { // broken and no money to mend it: any other one in the shed, or the free one every boat starts with
    const wear = k === 'shaft' ? t.wearShaft : t.wearProp, spare = t.owned[k].filter((x) => x !== t[k] && (wear[x] || 0) < 1).sort((x, y) => C.TABLES[k][y].price - C.TABLES[k][x].price)[0] || (t[k] !== free && (wear[free] || 0) < 1 ? free : null);
    if (spare) { if (!t.owned[k].includes(spare)) t.owned[k].push(spare); refit(t, k, spare); note(t, `Could not pay to mend the ${k}: fitted the ${C.TABLES[k][spare].name}.`); } }
  if (c.structural) spareShaft(c, t, d);
  if ((t.engDmg[t.engine] || 0) >= 1) { // still no engine and no spare: buy the best one the tin and the boatyard's credit will run to
    const room = t.money + creditLine(d), pick = Object.keys(C.ENGINES).filter((e) => !t.owned.engine.includes(e) && C.priceOf(t, 'engine', e) <= room).sort((a, b) => C.ENGINES[b].engineKw - C.ENGINES[a].engineKw)[0];
    if (pick) { const price = C.priceOf(t, 'engine', pick); t.money -= price; t.st.bought += price; t.owned.engine.push(pick); refit(t, 'engine', pick); note(t, `S${c.champ.s} M${c.champ.k + 1}: engine beyond mending. Bought a ${C.ENGINES[pick].name} to keep racing.`); c.champ.news.push(`S${c.champ.s} M${c.champ.k + 1}: ${d.team} cannot pay for a rebuild and will race a ${C.ENGINES[pick].name}.`); } }
  if (!full) return;
  if (c.heat) coolDown(c, t, d);
  easeOff(c, t, d);
  if (t.money < -0.5 * creditLine(d) && !t.hullBroken && C.HULLS[t.hull].price > 20000) { // deep in debt with a hull it cannot afford to keep wrecking: sell it and go back to something cheap
    const back = t.owned.hull.filter((h) => h !== t.hull && C.HULLS[h].price <= 20000).sort((x, y) => C.HULLS[y].price - C.HULLS[x].price)[0] || (C.HULLS[d.parts[0]].price <= 20000 ? d.parts[0] : 'racer'), old = t.hull;
    if (!t.owned.hull.includes(back)) { const price = C.priceOf(t, 'hull', back); t.money -= price; t.st.bought += price; t.owned.hull.push(back); }
    refit(t, 'hull', back); C.sell(t, 'hull', old); trimLog(t); note(t, `S${c.champ.s} M${c.champ.k + 1}: sold the ${C.HULLS[old].name} to pay the boatyard.`); c.champ.news.push(`S${c.champ.s} M${c.champ.k + 1}: ${d.team} sold the ${C.HULLS[old].name} to pay debts and will race a ${C.HULLS[back].name.toLowerCase()}.`); }
  if (t.money < -0.5 * creditLine(d)) { // deep in debt: run less boost, or none, if that makes the boat much cheaper to turn up with
    const now = running(t), cost = (x) => { const r = running({ ...t, turbo: x }); return r.meeting + 3 * r.fuel; }, was = now.meeting + 3 * now.fuel;
    const pick = [...new Set(['none', ...t.owned.turbo])].filter((x) => x !== t.turbo).sort((x, y) => cost(x) - cost(y))[0];
    if (pick && cost(pick) < 0.75 * was) { const old = t.turbo; if (!t.owned.turbo.includes(pick)) t.owned.turbo.push(pick); refit(t, 'turbo', pick); note(t, `S${c.champ.s} M${c.champ.k + 1}: ${pick === 'none' ? 'took the ' + C.TURBOS[old].name + ' off' : 'went back to the ' + C.TURBOS[pick].name} to save money.`);
      c.champ.news.push(`S${c.champ.s} M${c.champ.k + 1}: ${d.team} cannot afford to run the ${C.TURBOS[old].name} and ${pick === 'none' ? 'will race without boost' : 'will race the ' + C.TURBOS[pick].name}.`); } }
  if (t.money < 0) for (const k of C.KINDS) for (const id of [...t.owned[k]]) if (k !== 'engine' && t.money < 0 && C.sellValue(t, k, id) > 0) { C.sell(t, k, id); trimLog(t); } // in debt: the spares go to the scrap man (not the spare engine)
}
const trimLog = (t) => { if (t.log.length > 10) t.log.splice(0, t.log.length - 10); };
/** Fit a part and re-prop by rule of thumb: pitch for the same boat speed at the new revs, scaled by the cube root of the power change. */
function refit(t, kind, id) {
  const kw0 = powerOf(t), rl0 = C.ENGINES[t.engine].redline; t[kind] = id; const kw1 = powerOf(t), rl1 = C.ENGINES[t.engine].redline;
  if (kind === 'engine' || kind === 'turbo') t.tune.propPitch = +(t.tune.propPitch * (rl0 / rl1) * Math.cbrt(kw1 / kw0)).toFixed(3);
  if (kind === 'prop') { const pr = C.PROPS[id]; t.tune.propDiameter = +clamp(t.tune.propDiameter, pr.dMin, pr.dMax).toFixed(2); }
  C.clampTune(t);
}
/** The prop man: the same 500-baht visit the player can pay for. Six pitches tried on the test water; he keeps the quickest that does not hurt the engine. */
function propMan(c, t, d) {
  const pr = C.PROPS[t.prop], was = t.tune.propPitch, r2 = (x) => Math.round(x * 100) / 100, lim = 0.08 + 0.25 * d.traits.risk;
  const run = () => { const sp = teamSpec(c, t.id); sp.startDamage = 0; const b = runHeadless({ specs: [sp, sp], distance: 200, chop: 1, seed: 5, playerRT: 0.2, aiRT: 0.2, structural: !!c.structural }).result.boats[0]; return b.et && b.dmg < lim ? b.et : 1e9; };
  let best = run(), keep = was; for (const q of [0, 1, 2, 3, 4, 5]) { const p = r2(0.14 + (pr.pMax - 0.14) * q / 5); if (Math.abs(p - was) < 0.012) continue; t.tune.propPitch = p; const e = run(); if (e < best) { best = e; keep = p; } }
  t.tune.propPitch = keep; t.money -= 500; c.champ.spend = tallyAdd(c.champ.spend, 'prop man');
}
/** How hard a boat's engine is asked against what its cooling holds all day (the engine builder's own line): over 1 is warm, over 2 is a sprint engine. */
const hotQ = (t, over) => heatWord(C.buildSpec({ ...t, ...over, heat: true })).q, SLOT_OF = Object.fromEntries(SLOTS.map((x) => [x.k, x])), COOL = SLOTS.filter((x) => x.group === 'cool').map((x) => x.k);
/** A crew that keeps cooking its engine and has not bought its way out turns the boost down, as it would for a shaft. The reckless do not. */
function coolDown(c, t, d) {
  if ((t.need.cool || 0) < 4 || d.traits.risk > 0.8 || t.turbo === 'none') return;
  const softer = [...new Set(['none', ...t.owned.turbo])].filter((x) => C.TURBOS[x].boostBar < C.TURBOS[t.turbo].boostBar).sort((x, y) => C.TURBOS[y].boostBar - C.TURBOS[x].boostBar), pick = softer.find((x) => hotQ(t, { turbo: x }) <= 1.3) || softer[softer.length - 1]; if (!pick) return;
  const old = t.turbo; if (!t.owned.turbo.includes(pick)) t.owned.turbo.push(pick); refit(t, 'turbo', pick); t.need.cool = 1;
  note(t, `S${c.champ.s} M${c.champ.k + 1}: ${pick === 'none' ? 'took the ' + C.TURBOS[old].name + ' off' : 'turned down to the ' + C.TURBOS[pick].name}: she will not stay cool with more.`);
  c.champ.news.push(`S${c.champ.s} M${c.champ.k + 1}: ${d.team} ${pick === 'none' ? 'will race without boost' : 'has turned the boost down'} after cooking the engine.`);
}
/** How much a crew wants a part, by its own lights (what it loves, what has just gone wrong), from the figures in the catalogue. */
function want(c, t, d, kind, id) {
  const L = d.traits.love, need = t.need || {}, mass = C.HULLS[t.hull].hullMass + C.ENGINES[t.engine].engineMass + d.drv[0];
  if (kind === 'engine') { const a = C.ENGINES[t.engine], b = C.ENGINES[id]; if ((d.traits.diesel && !b.diesel) || b.engineKw < a.engineKw) return 0; // nobody trades down on power
    return L.power * (b.engineKw - a.engineKw) / a.engineKw - L.light * (b.engineMass - a.engineMass) / mass + L.strong * 0.25 * (b.strength - a.strength) + (need.engine ? L.strong * 0.2 * (b.strength - a.strength) * need.engine : 0); }
  if (kind === 'turbo') { const a = C.TURBOS[t.turbo], b = C.TURBOS[id], e = C.ENGINES[t.engine], over = Math.max(0, (1 + 0.85 * b.boostBar) - (e.strength + (t.forged ? 0.8 : 0)) * 1.1);
    return L.power * 0.85 * (b.boostBar - a.boostBar) / (1 + 0.85 * a.boostBar) - L.strong * over * 0.8 - L.drag * 0.1 * (b.turboLag - a.turboLag); }
  if (kind === 'hull') { const a = C.HULLS[t.hull], b = C.HULLS[id]; return L.light * 1.5 * (a.hullMass - b.hullMass) / mass + L.rough * (b.hullLength - a.hullLength) / 8 + (need.hull ? (L.rough + 0.6 * (1 - d.traits.risk)) * Math.min(3, need.hull) * 0.08 * (b.hullLength - a.hullLength) : 0); }
  if (kind === 'shaft') { const a = C.SHAFTS[t.shaft], b = C.SHAFTS[id], cap = (s) => s.coreD ** 3 * s.coreS; return (c.structural && shaftLoad(t) > 1 ? (0.4 + L.strong) * 0.25 * Math.min(2, Math.log(shaftLoad(t))) * Math.max(0, Math.log(cap(b) / cap(a))) : 0) + L.drag * 0.8 * (a.shaftCd - b.shaftCd) + (need.shaft ? (0.4 + L.strong) * 0.3 * need.shaft * Math.log(cap(b) / cap(a)) : 0); }
  if (kind === 'prop') { const a = C.PROPS[t.prop], b = C.PROPS[id]; return (need.prop ? 0.25 * need.prop * (b.pMax - a.pMax) / a.pMax : 0.02 * (b.pMax - a.pMax)) + (need.prop && c.structural ? 0.1 * Math.log(b.propS / a.propS) : 0); }
  if (kind === 'gearbox') { const b = C.GEARBOXES[id], a = C.GEARBOXES[t.gearbox]; return need.gear ? 0.2 * need.gear * (b.gMax - a.gMax) : need.prop ? 0.15 * need.prop * (a.gMin - b.gMin) : 0; }
  if (kind === 'cool') { // id is 'slot:piece'. What it is worth is how much more the cooling would carry, to a crew that has been hot or can read the figures; and what it weighs
    const [k, v] = id.split(':'), m0 = C.modsOf(t) || {}, q0 = hotQ(t), q1 = hotQ(t, { mods: { ...(t.mods || {}), [t.engine]: { ...m0, [k]: v } } }), gain = Math.log(q0 / q1), tr = d.traits, care = Math.max(0, 1.15 - tr.risk); if (!(gain > 0)) return 0;
    const o = SLOT_OF[k].opts[v], kg = (o.fx && o.fx.kg) || 0;
    return gain * ((need.cool || 0) * 0.45 * (0.4 + L.strong) * care + 0.7 * tr.sense * care * Math.min(1.5, Math.max(0, q0 - 1.05))) - L.light * 1.5 * kg / mass + 0.04 * (1 - tr.sense) * (k === 'rad' || k === 'oil' ? 1 : 0.5); } // the last term: a poor judge likes the look of a big radiator whether or not he needs one
  if (kind === 'extra') { const e = C.ENGINES[t.engine], boost = C.TURBOS[t.turbo].boostBar;
    return id === 'limiter' ? (e.gov || d.traits.risk > 0.8 ? 0 : (0.25 + 0.3 * (need.engine || 0)) * L.strong) : id === 'forged' ? (0.1 + 0.3 * (need.engine || 0)) * (0.3 + L.strong) * (boost > 0 ? 1.5 : 0.6) : id === 'studs' ? (0.05 + 0.15 * (need.engine || 0)) * L.strong
      : id === 'intercooler' ? (boost > 0 ? 0.12 * boost * L.power : 0) : id === 'strip' ? 0.15 * L.light * 0.15 * C.HULLS[t.hull].hullMass / mass * 6 : id === 'dryice' ? 0.5 * L.light * 0.09 * e.engineMass / mass : id === 'flywheel' ? 0.03 * L.drag : 0; }
  return 0;
}
/** The crew of the Diesel Skillets wants one engine: the retired two-stroke diesel (career.js: BARN). They ask at the breakers' between meetings, and when one is there and the tin runs to it they buy it, second-hand,
 *  with something to spin a prop faster than it turns. They pay for it like anybody else and it wins them nothing by itself. Returns true when that was this month's shopping. */
const skillets = (d) => d.boat === B_PETITION;
/** Will this boat carry half a tonne of iron, and how does it like to be set up? Tried on the test water before a baht is spent: gearing, pitch, and how far forward the engine sits. Null if she only sinks. */
function carries(c, t, d, hull, gearbox) {
  const g = C.GEARBOXES[gearbox], pr = C.PROPS[t.prop], x = { ...t, engine: 'banshee', hull, gearbox, hullBroken: false }, lim = 0.08 + 0.25 * d.traits.risk; let best = null;
  for (const pos of [t.tune.enginePos, Math.min(0.4, t.tune.enginePos + 0.1)]) for (const ratio of [g.gMin, Math.min(g.gMax, g.gMin * 1.35)]) for (const q of [0.45, 0.7, 1]) {
    x.tune = { ...t.tune, enginePos: +pos.toFixed(3), gearRatio: +ratio.toFixed(2), propPitch: +(pr.pMax * q).toFixed(3) }; C.clampTune(x);
    const sp = C.buildSpec(c.heat ? { ...x, heat: true } : x); seatIn(sp, d.drv); sp.startDamage = 0;
    const b = runHeadless({ specs: [sp, sp], distance: 200, chop: 1, seed: 5, playerRT: 0.2, aiRT: 0.2, structural: !!c.structural }).result.boats[0]; if (b.et && b.dmg < lim && (!best || b.et < best.et)) best = { et: b.et, tune: x.tune, hull, gearbox };
  }
  return best;
}
function askTheBreakers(c, t, d) {
  const ch = c.champ, id = 'banshee', have = t.owned.engine.includes(id); if (!skillets(d) || t.engine === id || t.hullBroken || (have && (t.engDmg[id] || 0) >= 1)) return false;
  if (!have && stream(ch.seed, 'breakers', ch.s, ch.k, t.id)() > 0.45) return false;
  const price = have ? 0 : Math.round(C.ENGINES[id].price * 0.5 / 100) * 100, purse = t.money + (have ? 0 : 0.5 * creditLine(d)), cost = (kind, x) => (t.owned[kind].includes(x) ? 0 : C.priceOf(t, kind, x));
  const box = C.GEARBOXES[t.gearbox].gMin < 1 ? t.gearbox : ['step', 'chain'].find((g) => t.owned.gearbox.includes(g)) || (purse >= price + cost('gearbox', 'step') ? 'step' : 'chain'), fixed = price + cost('gearbox', box); if (purse < fixed) return false;
  let fit = null; for (const h of [...new Set([t.hull, 'racer', 'ferry'])]) if (!fit && purse >= fixed + cost('hull', h)) fit = carries(c, t, d, h, box); // the boat they have if she will carry it, or a plain big one that will
  if (!fit) return false;
  const paid = fixed + cost('hull', fit.hull), hull = fit.hull !== t.hull; t.money -= paid; t.st.bought += paid; if (!have) { t.owned.engine.push(id); t.engDmg[id] = 0.15; }
  for (const [k, x] of [['gearbox', box], ['hull', fit.hull]]) if (!t.owned[k].includes(x)) t.owned[k].push(x);
  t.engine = id; t.gearbox = box; t.hull = fit.hull; t.tune = fit.tune; C.clampTune(t); t.need = {}; t.fl = 0; if (paid) { ch.spend = tallyAdd(ch.spend, 'purchases'); ch.spend.bahtBought = (ch.spend.bahtBought || 0) + paid; }
  note(t, `S${ch.s} M${ch.k + 1}: ${have ? 'put the two-stroke diesel back in' : `bought a retired two-stroke diesel from the breakers (${price.toLocaleString()})`}${hull ? `, in the ${C.HULLS[t.hull].name.toLowerCase()}, which can carry it` : ''}.`);
  if (!have) ch.news.push(`S${ch.s} M${ch.k + 1}: ${d.team} has a two-stroke diesel in "${d.boat}". The neighbours have been informed.`); return true;
}
/** Between meetings: mend, then perhaps buy one thing. Money kept back depends on the crew. They judge by the catalogue and their own last races. */
function manage(c, t, rank) {
  const ch = c.champ, d = seatOf(c, t.id), tr = d.traits, rnd = stream(ch.seed, 'shop', ch.s, ch.k, t.id);
  service(c, t, true); if (askTheBreakers(c, t, d)) return;
  if ((t.need.engine || 0) >= 1 && t.blame !== 'boost' && !t.limiter && !C.ENGINES[t.engine].gov && tr.risk <= 0.8 && t.money + creditLine(d) >= C.EXTRAS.limiter.price) { t.money -= C.EXTRAS.limiter.price; t.limiter = true; t.st.bought += C.EXTRAS.limiter.price; t.need.engine = 0; note(t, `S${ch.s} M${ch.k + 1}: fitted a rev limiter after hurting the engine again.`); }
  const rc0 = running(t), run0 = rc0.meeting + 3 * rc0.fuel, reserve = Math.round(tr.thrift * 20000 + (tr.risk < 0.5 ? 4000 : 0) + tr.sense * run0), budget = t.money - reserve; if (budget < 1500) return;
  let best = null; const settled = skillets(d) && t.engine === 'banshee', consider = (kind, id, price) => { if (price > budget || (settled && (kind === 'engine' || kind === 'hull'))) return; let w = want(c, t, d, kind, id); if (w <= 0.02) return;
    if (c.structural && tr.risk <= 0.8 && (kind === 'engine' || kind === 'turbo') && shaftLoad(t, { [kind]: id }) > Math.max(1 + tr.risk, shaftLoad(t))) { if (price === 1) return; w *= 0.25; } // power the shaft will not carry: a careful crew leaves it in the shed, and is slow to buy it
    if ((kind === 'engine' || kind === 'turbo') && wiser(t, d, ch)) { const q = strainOf(t, { [kind]: id }); if (q > TOO_MUCH && q > strainOf(t)) return; } // once bitten
    if (c.heat && (kind === 'engine' || kind === 'turbo')) { const q = hotQ(t, { [kind]: id }); if (q > 1.3 && q > hotQ(t)) w *= 1 - Math.min(0.75, 0.6 * tr.sense * Math.max(0, 1.15 - tr.risk) * (q - 1.3)); } // power the cooling will not carry: a good judge who is not reckless thinks twice
    w *= 1 + (1 - tr.sense) * (rnd() * 3 - 1); // a poor judge is swayed by things that are not in the figures
    const rc = kind === 'extra' ? (id === 'forged' ? running({ ...t, forged: true }) : rc0) : kind === 'cool' ? rc0 : running({ ...t, [kind]: id }), dear = Math.max(1, price + 8 * tr.sense * (rc.meeting + 3 * rc.fuel - run0)); // a good judge counts a season of running it; a poor one looks at the ticket
    const score = w / Math.pow(dear / Math.max(10000, 0.3 * budget) + 0.15, 0.25 + 0.6 * tr.sense) * (tr.deals && kind !== 'cool' && C.priceOf(t, kind, id) < (kind === 'extra' ? 1e9 : C.TABLES[kind][id].price) ? 2 : 1); // a good judge wants value for the baht (what a baht means shrinks as the tin fills); a poor one wants the shiny thing
    if (!best || score > best.score) best = { kind, id, price, score }; };
  for (const k of C.KINDS) for (const id of Object.keys(C.TABLES[k])) if (!t.owned[k].includes(id)) consider(k, id, C.priceOf(t, k, id)); else if (id !== t[k]) consider(k, id, 1);
  for (const id of Object.keys(C.EXTRAS)) if (!t[id]) consider('extra', id, C.EXTRAS[id].price);
  if (c.heat && C.recipeId(t.engine)) { const r = C.recipeId(t.engine), m0 = C.modsOf(t) || {}, box = (t.modBox || {})[t.engine] || {}; for (const k of COOL) for (const v of choices(r, k, m0)) if (m0[k] !== v) consider('cool', k + ':' + v, box[k + ':' + v] ? 1 : costOf(r, k, v, C.ENGINES[t.engine].price)); }
  if (!best || best.score < 0.06 + 0.1 * tr.thrift) return;
  if (best.kind === 'cool') { const [k, v] = best.id.split(':'), was = t.money, nm = SLOT_OF[k].opts[v].name; if (!C.rebuild(t, { ...(C.modsOf(t) || {}), [k]: v })) return; t.log.pop(); trimLog(t);
    const paid = was - t.money; t.st.bought += paid; t.need = {}; ch.spend = tallyAdd(ch.spend, 'purchases'); ch.spend = tallyAdd(ch.spend, 'cooling bought'); ch.spend.bahtBought = (ch.spend.bahtBought || 0) + paid;
    note(t, `S${ch.s} M${ch.k + 1}: fitted ${/^tw/i.test(nm) ? '' : /^[aeiou]/i.test(nm) ? 'an ' : 'a '}${nm.toLowerCase()} (${paid.toLocaleString()}).`); if (paid >= 4000) ch.news.push(`S${ch.s} M${ch.k + 1}: ${d.team} has fitted ${/^tw/i.test(nm) ? '' : /^[aeiou]/i.test(nm) ? 'an ' : 'a '}${nm.toLowerCase()}.`); return; }
  const before = t.money, kw0 = powerOf(t), rl0 = C.ENGINES[t.engine].redline, old = best.kind === 'extra' ? null : t[best.kind];
  if (!C.buy(t, best.kind, best.id)) return; trimLog(t);
  if (best.kind !== 'extra') { t[best.kind] = old; refit(t, best.kind, best.id); } else if (best.id === 'intercooler') C.clampTune(t);
  const paid = before - t.money; t.st.bought += paid; t.need = {}; ch.spend = tallyAdd(ch.spend, 'purchases'); ch.spend.bahtBought = (ch.spend.bahtBought || 0) + paid;
  const nm = best.kind === 'extra' ? C.EXTRAS[best.id].name : C.TABLES[best.kind][best.id].name;
  if (paid > 0) { note(t, `S${ch.s} M${ch.k + 1}: bought ${nm} (${paid.toLocaleString()}).`); if (paid >= 20000) ch.news.push(`S${ch.s} M${ch.k + 1}: ${d.team} bought a ${nm}.`); }
  if (old && old !== t[best.kind] && best.kind !== 'engine' && tr.thrift > 0.3 && C.sellValue(t, best.kind, old) > 0) { C.sell(t, best.kind, old); trimLog(t); }
  if (paid > 0 && tr.sense >= 0.4 && ['engine', 'turbo', 'prop', 'gearbox'].includes(best.kind) && t.money >= 500) propMan(c, t, d);
  void kw0; void rl0;
}

// ---- the end of a meeting and of a season
function placing(m) {
  const P = {}, set = (id, p) => { if (!(id in P)) P[id] = p; }, by = (rc) => m.races.filter((r) => r.rd === rc), W = (r) => (r.w === 0 ? r.a : r.b), Lo = (r) => (r.w === 0 ? r.b : r.a);
  for (const r of by('F')) { set(W(r), 'W'); set(Lo(r), 'F'); } for (const r of by('SF')) set(Lo(r), 'SF'); for (const r of by('QF')) set(Lo(r), 'QF');
  for (const r of by('PF')) { set(W(r), 'PW'); set(Lo(r), 'PF'); } for (const r of by('PS')) set(Lo(r), 'PSF'); for (const r of by('PQ')) set(Lo(r), 'PQF');
  if (!m.enter) P[YOU] = 'OUT'; return P;
}
/** Close the meeting: points and prize money, then the next one is a week on. Returns what you won. */
export function finishMeeting(c) {
  const ch = c.champ, m = ch.cur; if (!m || nextRace(c)) return null;
  const P = placing(m); m.placed = P; let mine = { place: P[YOU], prize: 0, pts: 0 };
  for (const id of m.seeds) { const p = P[id] || 'OUT', st = statsOf(c, id); ch.pts[id] = (ch.pts[id] || 0) + POINTS[p]; (ch.places[id] = ch.places[id] || []).push(p);
    const t = id === YOU ? c : teamOf(ch, id); t.money += PRIZE[p]; st.earn += PRIZE[p]; if (p === 'W') st.mw++; if (p === 'W' || p === 'F') st.finals++; if (id === YOU) mine = { place: p, prize: PRIZE[p], pts: POINTS[p] }; }
  const win = m.seeds.find((id) => P[id] === 'W'), ru = m.seeds.find((id) => P[id] === 'F'), fin = m.races.find((r) => r.rd === 'F');
  ch.news.push(`S${ch.s} M${ch.k + 1} at ${m.info.place}: ${nameOf(c, win)} beat ${nameOf(c, ru)} in the final${fin && fin.why !== 'at the line' ? ' (' + fin.why + ')' : ''}.`); if (ch.news.length > 40) ch.news.splice(0, ch.news.length - 40);
  if (m.enter) c.log.push(`Day ${c.day}. Championship meeting ${ch.k + 1} at ${m.info.place}: ${PLACE_WORDS[mine.place]}. ${POINTS[mine.place]} points, prize ${PRIZE[mine.place].toLocaleString()} baht.`);
  mine.delta = c.money - m.money0 + m.sp - m.fee; m.mine = mine;
  ch.done.push(m); ch.cur = null; ch.k++; ch.due += 7; c.day = Math.max(c.day, m.info ? c.day : c.day) + 1;
  if (ch.k >= MEETINGS) rollover(c);
  C.saveCareer(c); return mine;
}
/** Season's end: the title, the money, the record book; then everything carries into the next season as it stands. */
function rollover(c) {
  const ch = c.champ, table = standings(c);
  table.slice(0, 3).forEach((row, i) => { const t = row.id === YOU ? c : teamOf(ch, row.id); t.money += TITLE_MONEY[i]; statsOf(c, row.id).earn += TITLE_MONEY[i]; });
  statsOf(c, table[0].id).titles++;
  ch.hist.push({ s: ch.s, champ: table[0].id, table: table.map((r) => [r.id, r.pts]), mw: ch.done.map((m) => m.seeds.find((id) => m.placed[id] === 'W')), water: ch.done.map((m) => m.info.chop),
    money: Object.fromEntries(ch.teams.map((t) => [t.id, Math.round(t.money)])), kw: Object.fromEntries(ch.teams.map((t) => [t.id, powerOf(t)])), boats: Object.fromEntries(ch.teams.map((t) => [t.id, [t.hull, t.engine, t.turbo]])) });
  ch.news.push(`${nameOf(c, table[0].id).toUpperCase()} ${table[0].id === YOU ? 'ARE' : 'IS'} CHAMPION OF THE RIVER, season ${ch.s}, with ${table[0].pts} points.`);
  if (table[0].id === YOU) { c.champion = true; c.log.push(`Champion of the River, season ${ch.s}.`); }
  ch.seedOrder = table.map((r) => r.id); ch.pts = {}; ch.places = {}; ch.done = ch.done.slice(-1); ch.s++; ch.k = 0; ch.due += 7; // a week's rest
}
/** Run a whole meeting with nobody watching (you are not in it unless your own races are supplied by drive). */
export function simMeeting(c, enter, drive) {
  openMeeting(c, enter);
  for (let guard = 0; guard < 40; guard++) { const r = runNext(c); if (!r) break; if (r.needPlayer) runNext(c, drive(r.opts)); }
  return finishMeeting(c);
}
// The ladder races the same boats: a ladder rival is its championship crew, as fitted and as worn today (career.js rivalAt).
C.setRivalHook((c, i) => { const id = C.LADDER_IDS[i]; if (!sound(c.champ)) return null; const t = teamOf(c.champ, id);
  return { spec: teamSpec(c, id), out: canStart(c, id) ? '' : t.hullBroken ? 'the hull is wrecked' : (t.engDmg[t.engine] || 0) >= 1 ? 'the engine is blown' : 'the boat is broken' }; });
