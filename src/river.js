// LONG/TAIL: one river. This joins the generated drivers (src/drivers.js) to the career and the championship, under three rules.
//
// 1. ONE SET OF RESULTS. Anybody in the championship, or driving your boat, has a record made only of races that were really run:
//    it is read off the championship's own counters (each crew's `st`, your `you`) and the season tables it keeps (`hist`). Nothing
//    here decides a race or a title. Those drivers are marked `real` and src/drivers.js makes no draw for them. Only the back-river
//    (people outside the championship, who supply its newcomers) lives on the cheap ledger, and it cannot award a championship.
// 2. AGE BY THE CALENDAR. The river's day is the career's day; a year is 365 of them. Contracts, sackings and money go by the
//    championship season, which is about a sixth of a year.
// 3. THE FOUNDING GENERATION. The fifteen crews and the drivers you can hire are driver records like anybody else, with the
//    skill, weight, nerve, boats and habits they always had. They age, retire, go broke, are sacked and turn mechanic by the same
//    rules, and their records are never thrown away.
//
// sync(c) is the only thing a caller needs: it is safe to call as often as you like (it reads counters and acts on what is new).
// What happens in a winter (who retires, who is sacked, who buys the boat) is drawn from named seeds, so a career replays exactly.
// The odds are invented, like the rest of src/drivers.js. When a seat changes hands the new driver's skill, weight and nerve are
// what the championship races with from then on (c.champ.seat, read by src/champ.js seatOf).

import * as C from './career.js';
import * as CH from './champ.js';
import * as D from './drivers.js';
import { RNG, hash32 } from './rng.js';
import { person, boatName } from './names.js';
import { shopById } from './shopdata.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000;
// The founding crews: how old the driver is, who owns the boat, and what happens to the crew's name when the seat changes.
// kind: 'self' (the crew is the driver: a new owner gives it a new name), 'family' (a relative takes over), 'firm' (it hires).
const FOUND = {
  daeng: [61, 'f', 'placid', 'self', 0.9], temple: [17, 'm', 'cheerful', 'firm', 0.7], pickup: [41, 'm', 'stoic', 'family', 0.9], marine: [44, 'm', 'smug', 'firm', 0.3], chai: [38, 'm', 'explosive', 'self', 0.8],
  fon: [27, 'f', 'theatrical', 'self', 0.6], six: [29, 'm', 'stoic', 'family', 0.95], death: [47, 'm', 'vengeful', 'self', 0.5], monsoon: [34, 'f', 'superstitious', 'family', 0.9], lucky: [31, 'm', 'gloomy', 'firm', 0.2],
  scrap: [55, 'm', 'cheerful', 'self', 0.8], wichai: [58, 'm', 'theatrical', 'self', 0.4], mill: [52, 'm', 'stoic', 'firm', 0.8], ferry: [66, 'm', 'placid', 'firm', 0.85], gecko: [19, 'm', 'explosive', 'self', 0.5],
};
const BASE = JSON.parse(JSON.stringify(C.DRIVERS)); // the hired hands as the game wrote them, before any river aged them
const HIRE = { lek: [58, 'm', 'placid', 0.95], somchai: [33, 'm', 'explosive', 0.3], ploy: [22, 'f', 'cheerful', 0.5], bua: [71, 'f', 'stoic', 0.8], kid: [16, 'm', 'theatrical', 0.4],
  noi: [36, 'm', 'cheerful', 0.6], prasert: [57, 'm', 'placid', 0.85], monk: [18, 'm', 'placid', 0.9], twins: [24, 'f', 'cheerful', 0.6], ghost: [39, 'm', 'vengeful', 0.2], anan: [45, 'm', 'smug', 0.4] };
for (const k of Object.keys(BASE)) if (!HIRE[k]) HIRE[k] = [30, 'm', 'stoic', 0.5]; // anybody added to the hire list later still gets a record
// What is known of the founding crews from before the book. Written, not generated.
const BIO = {
  daeng: 'Sold duck eggs from this boat for thirty years before anybody thought to time it. Has never fallen in. Says the ducks know the way.',
  temple: 'Left at the temple school at nine. The abbot allows racing because the roof needs mending. The engine was a donation, and so was most of the advice.',
  pickup: 'Eldest of the brothers who cut a pickup in half behind their father\'s garage. The front half is the boat\'s engine. The back half is still a pickup, more or less.',
  marine: 'Sales manager of the dealership, and its works driver because nobody else may scratch the stock. Has sold a boat to a man during a race.',
  chai: 'Drove a ten-wheel truck to Nong Khai and back for twelve years, and took the turbo with him when he left. Eats before, during and after.',
  fon: 'Owns a salon in Bang Sai and a hull that weighs less than her dryer chairs. Raced the first season for a bet and kept the trophy on the till.',
  six: 'The third of six, and the one who can drive. First and Second keep the books, Fourth and Fifth turn the spanners, Sixth is still at school and watching closely.',
  death: 'Was a dentist. Nobody knows what he did to be struck off and nobody has asked twice. Builds an engine a season and uses up most of it.',
  monsoon: 'Raised on a rice barge in the wet years. Eldest of three sisters who only bring the boat out when the flags are standing straight.',
  lucky: 'The quickest hands on the river, on a wage, for an owner who bets the wage. Has been promised a share of the winnings four seasons running.',
  scrap: 'Night watchman at the Nakhon yard. Knows what every wreck in it came off, and which of them still turns over.',
  wichai: 'Lectures in fluid mechanics two days a week. Has published on propeller cavitation and has personally demonstrated most of it.',
  mill: 'Foreman of the night shift. The union voted to race the mill\'s spare engine and voted him to drive it. He abstained.',
  ferry: 'Took the cross-river ferry over and back for thirty years without a mark on it. Retired on a Friday and was racing by the Sunday.',
  gecko: 'Second-year engineering student. The engine came out of a motorbike his landlord thinks was stolen. His partner does the sums and will not get in the boat.',
};
const KIN_WORDS = { six: ['Fourth Brother', 'Fifth Brother', 'Sixth Brother', 'Second Brother', 'First Brother', 'Nephew'], pickup: ['Younger Brother', 'Middle Brother', 'Cousin', 'Nephew'], monsoon: ['Younger Sister', 'Middle Sister', 'Cousin', 'Niece'] };
/** The chance in a year that somebody of this age stops. Invented, then set against tools/founderlife.mjs so that most of the
 *  founding crews are still in their boats after three years: almost nobody before fifty-eight, about one in eight a year at sixty-six. */
const RET = (age) => (age >= 58 ? 0.03 + 0.012 * (age - 58) : 0.003);
const ZERO = () => ({ races: 0, wins: 0, mw: 0, finals: 0, titles: 0, red: 0, blown: 0, wrecks: 0, dnf: 0 }), KEYS = Object.keys(ZERO());
const prefOf = (def) => (def.id === 'scrap' ? 'scrap' : def.traits.diesel ? 'diesel' : def.parts[2] !== 'none' ? 'boost' : 'na');

const say = (c, w, t, mine) => { w.news.push({ s: w.season, t }); if (w.news.length > 200) w.news.splice(0, w.news.length - 200); const ch = c.champ; if (ch && Array.isArray(ch.news)) { ch.news.push(t); if (ch.news.length > 40) ch.news.splice(0, ch.news.length - 40); } if (mine) { w.tell.push(t); c.log.push(`Day ${c.day}. ${t}`); } };
const note = (d, w, t) => { d.hist.notes.push(`S${w.season}: ${t}`); if (d.hist.notes.length > 24) d.hist.notes.splice(0, d.hist.notes.length - 24); };
/** The spell a driver is serving now: what they have done in this boat is kept apart from what they did elsewhere. */
const stint = (d) => { const e = d.hist.employers[d.hist.employers.length - 1]; return e && e.to === null && e.cid ? e : {}; };
const drv = (w, id) => w.drivers.find((d) => d.id === id);
const crew = (w, id) => w.teams.find((t) => t.id === id);
/** The river's id for the driver a career key names: the ones you could always hire keep their old keys in the save. */
export const driverId = (key) => (HIRE[key] ? 'h_' + key : key);
/** What a back-river driver is worth in the real boat: the ledger's 0-to-1 skill, put on the scale the founding crews are written in. */
const driveOf = (d) => d.drive || (d.drive = { mass: d.mass, skill: r2(0.42 + 0.52 * D.skillOf(d)), reck: d.pers.reck });
/** The five numbers a boat's seat is filled with (src/drivers.js seatIn). */
export const seatNums = (d) => { const x = driveOf(d); return [x.mass, r2(x.skill), r2(x.reck), r2(d.talent.cons), r2(d.talent.symp)]; };

function founder(c, w, id, shown, age, sex, temper, loyal, mass, skill, reck, wage, eng, extra, steady, care) {
  const p = person(w.seed, id, age, null), r = new RNG(hash32(w.seed, 'founder', id)), nick = shown.replace(/"/g, '').split(' ').pop();
  const d = {
    id, sex, given: p.given, family: p.family, nick, shown, was: [], home: p.home, born: w.day - age * D.YEAR - r.int(0, D.YEAR - 1), mass,
    talent: { rt: r3(0.42 - 0.2 * skill), cons: steady, symp: care, nerve: r2(clamp(0.35 + 0.6 * reck)) },
    pers: { reck, amb: r2(r.range(0.2, 0.9)), loyal, temper }, eng, econ: { money: Math.round(2000 + wage * 12 + r.range(0, 4000)), wage, risk: r2(clamp(0.6 * reck + 0.4 * r.next())) },
    hist: { seasons: 0, starts: 0, wins: 0, wrecks: 0, titles: 0, best: 0, meets: 0, blown: 0, fouls: 0, rivals: [], employers: [], notes: [] },
    status: 'racing', team: null, boat: null, fate: '', from: w.season, out: null, outDay: null, bad: 0,
    real: true, keep: true, founder: true, fixedName: true, drive: { mass, skill, reck },
  };
  Object.assign(d, extra); D.claim(w, 's:' + shown); D.claim(w, 'p:' + p.given + ' ' + p.family); w.drivers.push(d); return d;
}

/** The drivers the game always offered for hire: each gets a record, once (a name added to the list later gets one on the next load). */
function hands(c, w) { for (const [key, [age, sex, temper, loyal]] of Object.entries(HIRE)) { const h = BASE[key]; if (!drv(w, 'h_' + key)) founder(c, w, 'h_' + key, h.name, age, sex, temper, loyal, h.driverMass, h.skill, h.reckless, h.wage, key === 'somchai' || key === 'kid' || key === 'ghost' ? 'boost' : key === 'bua' || key === 'prasert' ? 'diesel' : 'na', { key, hire: true, past: h.note }, h.steady === undefined ? 0.7 : h.steady, h.care === undefined ? 0.5 : h.care); } }
/** Start the river for a career, at whatever point the career has reached. The founding crews' records are what the championship has already counted. */
function found(c) {
  const ch = CH.ensure(c), w = D.newWorld(ch.seed, { bare: true, day: c.day, season: ch.s });
  Object.assign(w, { joined: true, seat: {}, seen: {}, acc: {}, pairs: {}, meet: '', market: [], tell: [], mine: null, kin: null, hist0: ch.hist.length });
  for (const def of CH.TEAMS) {
    const [age, sex, temper, kind, loyal] = FOUND[def.id], t = CH.teamOf(ch, def.id), own = kind !== 'firm';
    w.teams.push({ id: def.id, name: def.team, boat: def.boat, pref: prefOf(def), budget: 0.5, patience: r2(clamp(def.traits.thrift * 0.6 + 0.2)), seats: 1, mech: [], founded: 0, folded: null, anger: 0, titles: t.st.titles || 0, champ: true, kind, name0: def.team });
    D.claim(w, 't:' + def.team); D.claim(w, 'b:' + def.boat);
    const d = founder(c, w, 'f_' + def.id, def.driver, age, sex, temper, loyal, def.drv[0], def.drv[1], def.drv[2], def.wage, prefOf(def), { team: def.id, own, crewId: def.id, past: BIO[def.id] }, def.drv[3], def.drv[4]);
    d.hist.employers.push({ team: def.team, cid: def.id, from: 0, to: null, own, starts: t.st.races, wins: t.st.wins, wrecks: t.st.wrecks, meets: t.st.mw, titles: t.st.titles }); w.seat[def.id] = d.id;
    for (const k of KEYS) { /* a career already under way: what has been raced so far is theirs */ } d.hist.starts = t.st.races; d.hist.wins = t.st.wins; d.hist.wrecks = t.st.wrecks; d.hist.blown = t.st.blown; d.hist.fouls = t.st.red; d.hist.meets = t.st.mw; d.hist.titles = t.st.titles;
    w.seen[def.id] = Object.fromEntries(KEYS.map((k) => [k, t.st[k] || 0])); w.acc[def.id] = ZERO();
    if (own) d.econ.money = Math.round(t.money);
  }
  hands(c, w);
  for (const e of ch.hist) { const d = drv(w, w.seat[e.champ]); w.champs.push({ s: e.s, id: e.champ === CH.YOU ? 'you' : d ? d.id : '', name: e.champ === CH.YOU ? 'You' : d ? d.shown : e.champ, pts: e.table[0][1], boat: e.champ === CH.YOU ? c.name : CH.teamDef(e.champ).boat }); }
  D.populate(w, 4, 22); // the back-river: four small shops and twenty-two drivers with pasts, outside the championship
  w.seen.you = Object.fromEntries(KEYS.map((k) => [k, ch.you[k] || 0])); w.seen.cw = c.wins | 0; w.seen.cl = c.losses | 0; w.acc.you = ZERO();
  const mine = drv(w, driverId(c.driver)) || drv(w, 'h_lek'); w.mine = mine.id; mine.hist.employers.push({ team: `${c.name} (your boat)`, cid: 'you', from: w.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 });
  // Races your boat ran before the book was opened: nobody wrote down who drove, so they are kept against the boat and given to no one.
  w.loose = { you: { starts: (c.wins | 0) + (c.losses | 0), wins: c.wins | 0, titles: ch.you.titles | 0 } }; w.legacy = w.loose.you.starts > 0; w.yours = {};
  w.seen.lad = JSON.parse(JSON.stringify(c.lad || {}));
  w.news.length = 0; w.news.push({ s: w.season, t: `The book is opened on day ${c.day}: fifteen crews in the championship, ${Object.keys(HIRE).length} drivers for hire, and ${w.drivers.length - 15 - Object.keys(HIRE).length} more on the back-river.` });
  market(c, w); return w;
}

/** Who is offered to you this season: the old hands who are still about, a free pair of family hands, and three from the back-river. */
function market(c, w) {
  const r = new RNG(hash32(w.seed, 'market', w.season)), pool = w.drivers.filter((d) => d.status === 'racing' && !d.real && !d.founder).sort((a, b) => D.skillOf(b) - D.skillOf(a));
  const pick = []; if (pool.length) { pick.push(pool[r.int(0, Math.min(2, pool.length - 1))]); const mid = pool[Math.floor(pool.length / 2) + r.int(-2, 2)], low = pool[pool.length - 1 - r.int(0, 2)]; for (const x of [mid, low]) if (x && !pick.includes(x)) pick.push(x); }
  const lek = drv(w, 'h_lek');
  if (lek.status !== 'racing' && (!w.kin || drv(w, w.kin).status !== 'racing')) { // the family always has somebody who will drive for nothing
    const k = D.makeDriver(w, new RNG(hash32(w.seed, 'kin', w.season)), { age: r.int(16, 22) }); Object.assign(k, { real: true, keep: true, kinOf: lek.shown, freeHand: true, past: `Family: ${lek.shown}'s ${k.sex === 'f' ? 'niece' : 'nephew'}. Drives for nothing.` }); k.econ.wage = 0; driveOf(k); k.drive.skill = Math.min(k.drive.skill, 0.6); w.kin = k.id;
    say(c, w, `${k.shown}, ${lek.shown}'s ${k.sex === 'f' ? 'niece' : 'nephew'}, will drive the family boat for nothing.`, true);
  }
  w.market = pick.map((d) => d.id);
}
/** The same driver as the career's driver table wants it. */
function hireRec(w, d) { const dr = driveOf(d); return { name: d.shown, wage: d.freeHand ? 0 : d.hire ? d.econ.wage : D.wageOf(d), driverMass: dr.mass, skill: r2(dr.skill), reckless: r2(dr.reck), steady: r2(d.talent.cons), care: r2(d.talent.symp), note: d.past || `${D.PREFS[D.engOf(d)].name}. ${d.pers.temper}. ${D.ageOf(w, d)}, from ${d.home}.`, age: D.ageOf(w, d) }; }
/** Make the career's driver table agree with the river: the old keys stay (marked gone when they have stopped), the rest come and go. */
export function attach(c) {
  const w = c.river; if (!w) return;
  for (const key of Object.keys(HIRE)) { const d = drv(w, 'h_' + key), rec = C.DRIVERS[key]; if (!d) continue; rec.skill = r2(d.drive.skill); rec.age = D.ageOf(w, d); rec.gone = d.status !== 'racing' && c.driver !== key; }
  const want = new Set([...w.market, ...(w.kin ? [w.kin] : [])].filter((id) => { const d = drv(w, id); return d && d.status === 'racing'; })); if (!HIRE[c.driver]) want.add(c.driver);
  for (const k of Object.keys(C.DRIVERS)) if (C.DRIVERS[k].river && !want.has(k)) delete C.DRIVERS[k];
  for (const id of want) { const d = drv(w, id); if (d) C.DRIVERS[id] = Object.assign(hireRec(w, d), { river: true }); }
  if (!C.DRIVERS[c.driver]) c.driver = 'lek';
  if (C.DRIVERS[c.driver].river) c.hired = Object.assign({ id: c.driver }, C.DRIVERS[c.driver]); else delete c.hired;
}

function release(c, w, d) { const e = d.hist.employers[d.hist.employers.length - 1]; if (e && e.to === null) e.to = w.season; d.team = null; }
/** Somebody who has left a real seat and is still able: back to the back-river with a boat of their own, the spanners, or the pier. */
function afterSeat(c, w, d, r, why) {
  if (d.hire || d.freeHand) return; d.real = false;
  if (d.econ.money > 4000 && r.chance(0.6)) { d.boat = boatName(w.seed, d.id + 'a' + w.season, { has: () => false, add: (k) => D.claim(w, k) }, 'race', d.shown); d.econ.money -= 3000; note(d, w, `${why}; bought "${d.boat}" and races the back-river.`); }
  else if (d.talent.symp > 0.5 && r.chance(0.7)) { const ts = w.teams.filter((t) => !t.folded && t.mech.length < 3), t = ts.length ? r.pick(ts) : null; if (t) { d.status = 'mechanic'; d.team = t.id; t.mech.push(d.id); d.out = w.season; d.outDay = w.day; d.fate = `spanners for ${t.name}`; note(d, w, `${why}; now a mechanic at ${t.name}.`); return; } }
  if (!d.boat) { d.status = 'broke'; d.out = w.season; d.outDay = w.day; d.fate = r.pick(['works the ferry to pay the prop man', 'sells lottery tickets on the pier', 'washes other people\'s boats', 'drives a tuk-tuk in town', 'carries crates at the floating market']); note(d, w, `${why}. Now ${d.fate}.`); }
}
function retire(c, w, d, r, why, t) {
  d.out = w.season; d.outDay = w.day; d.real = true; // a real record is never handed to the ledger
  if (t && d.talent.symp > 0.45 && t.mech.length < 3 && r.chance(0.6)) { d.status = 'mechanic'; d.team = t.id; t.mech.push(d.id); d.fate = `spanners for ${t.name}`; note(d, w, `${why}; stayed on as mechanic.`); return `${d.sex === 'f' ? 'She' : 'He'} is staying on with the spanners.`; }
  d.status = 'retired'; d.team = null; d.fate = r.pick(['runs a noodle boat by the temple pier', 'sells batteries and opinions', 'fishes, and will not discuss it', 'keeps ducks', 'judges the start lights, strictly', 'drives the ferry, slowly, on purpose', 'commentates through a megaphone nobody asked for', 'opened a karaoke raft']);
  note(d, w, `${why}.`); return `${d.sex === 'f' ? 'She' : 'He'} now ${d.fate}.`;
}

// ---------------------------------------------------------------- the boats' own book
// Every championship boat has a record that follows the boat, not the crew: who has owned it, who has driven it, what it has won and
// wrecked (the championship's own counts), what was spent mending it, and what was changed on it. It goes with the boat when it is sold.
const PARTS = ['hull', 'engine', 'turbo', 'shaft', 'gearbox', 'prop'];
const partName = (k, id) => (C.TABLES[k][id] || {}).name || id;
const owned = (B, w, c, who, how, price) => { const last = B.owners[B.owners.length - 1]; if (last && last.to === null) last.to = { s: w.season, day: c.day }; B.owners.push({ who, from: { s: w.season, day: c.day }, to: null, how, price: price || 0 }); if (B.owners.length > 16) B.owners.splice(1, 1); };
const modNote = (B, w, c, t) => { B.mods.push({ s: w.season, day: c.day, t }); if (B.mods.length > 40) B.mods.splice(0, B.mods.length - 40); };
/** The record of the boat a crew races now (made the first time it is asked for: what happened before the book is not known). */
function boatRec(c, w, id) {
  w.boats = w.boats || {}; w.crewBoat = w.crewBoat || {}; w.shed = w.shed || {}; w.fit = w.fit || {};
  let B = w.boats[w.crewBoat[id]]; if (B) return B;
  const t = crew(w, id), ct = CH.teamOf(c.champ, id), st = ct.st, f = drv(w, 'f_' + id), key = 'b_' + id + '_' + Object.keys(w.boats).length;
  B = w.boats[key] = { key, name: t.boat, was: [], at: id, hull: ct.hull, opened: { s: w.season, day: c.day }, owners: [{ who: t.name0 || t.name, from: null, to: null, how: 'had it when the book was opened', price: 0 }], drivers: [{ who: f ? f.shown : t.name, s: 0 }],
    starts: st.races || 0, wins: st.wins || 0, wrecks: st.wrecks || 0, blown: st.blown || 0, meets: st.mw || 0, titles: st.titles || 0, mend: Math.round(st.mend || 0), mods: [], sales: [] };
  if (t.name !== (t.name0 || t.name)) owned(B, w, c, t.name, 'taken on before the boats\' book was kept');
  { const cur = drv(w, w.seat[id]); if (cur && f && cur.id !== f.id) B.drivers.push({ who: cur.shown, s: w.season }); }
  w.crewBoat[id] = key; w.fit[id] = PARTS.map((k) => ct[k]); w.seenMend = w.seenMend || {}; w.seenMend[id] = st.mend || 0; return B;
}
/** A crew's boat record, or the record of a secondhand hull in your shed (by hull kind). */
export const boatBook = (c, id) => (c.river ? boatRec(c, c.river, id) : null);
export const shedBook = (c, hull) => { const w = c.river; return w && w.shed && w.boats ? w.boats[w.shed[hull]] || null : null; };
export const bookByKey = (c, key) => (c.river && c.river.boats ? c.river.boats[key] || null : null);
// Your shed can hold several hulls of one model. One of each model is the one in use (its wear is the career's own wear figure for
// that model, and its record, if it has one, is w.shed[model]); the others wait in c.spares, each with its own wear and record.
const useNow = (c, type) => ({ type, key: (c.river.shed || {})[type] || null, wearHull: (c.wearHull || {})[type] || 0, wearSkin: (c.wearSkin || {})[type] || 0, broken: c.hull === type && !!c.hullBroken });
function putInUse(c, s) { const w = c.river; c.wearHull = c.wearHull || {}; c.wearSkin = c.wearSkin || {}; c.wearHull[s.type] = s.wearHull || 0; c.wearSkin[s.type] = s.wearSkin || 0; if (c.hull === s.type) c.hullBroken = !!s.broken; else if (s.broken) c.wearHull[s.type] = 1; if (s.key) w.shed[s.type] = s.key; else delete w.shed[s.type]; if (!c.owned.hull.includes(s.type)) c.owned.hull.push(s.type); }
/** Every hull that has a record or a twin: { hull (model), B (its record, or null for one of your own), spare (index in c.spares, or -1 if it is the one in use), fitted }. */
export function shedBooks(c) {
  const w = c.river; if (!w || !w.boats) return []; const sp = Array.isArray(c.spares) ? c.spares : [], out = [];
  for (const type of c.owned.hull) { const key = (w.shed || {})[type]; if (key || sp.some((s) => s.type === type)) out.push({ hull: type, B: w.boats[key] || null, spare: -1, fitted: c.hull === type }); }
  sp.forEach((s, i) => out.push({ hull: s.type, B: w.boats[s.key] || null, spare: i, fitted: false }));
  return out;
}
/** Take a waiting hull into use in place of its twin (which waits instead). If that model is on your boat now, the boat changes hulls where it sits. */
export function swapHull(c, idx) {
  const sp = c.spares || [], s = sp[idx]; if (!s) return { ok: false, say: 'That hull is not in the shed.' }; if (c.champ && c.champ.cur) return { ok: false, say: 'Not in the middle of a meeting.' };
  const cur = useNow(c, s.type); sp[idx] = cur; putInUse(c, s); const B = c.river.boats[s.key];
  return { ok: true, say: `${B ? '"' + B.name + '"' : 'Your own ' + partName('hull', s.type)} is now the ${partName('hull', s.type)} you use${c.hull === s.type ? ', and it is on your boat' : ''}.` };
}
/** The record as lines to read. */
export function boatLines(B) {
  const span = (o) => (o.from ? `S${o.from.s}` : 'before the book') + (o.to ? `–S${o.to.s}` : ' on'), L = [];
  L.push(`Owners: ${B.owners.map((o) => `${o.who} (${span(o)}; ${o.how}${o.price ? ', ' + o.price.toLocaleString() + ' baht' : ''})`).join(' → ')}`);
  L.push(`Drivers: ${B.drivers.map((x) => x.who + (x.s ? ` from S${x.s}` : '')).join(', ')}`);
  L.push(`As raced: ${B.starts} starts, ${B.wins} wins, ${B.meets} meetings won${B.titles ? `, ${B.titles} title${B.titles > 1 ? 's' : ''}` : ''}; ${B.wrecks} wrecks, ${B.blown} engines blown; ${B.mend.toLocaleString()} baht spent mending it`);
  if (B.was.length) L.push(`Once called ${B.was.map((n) => '"' + n + '"').join(', ')}`);
  if (B.built) { const s = shopById[B.built.shop]; if (s) L.splice(0, 0, `Built by ${s.name}, ${s.place}${B.built.no ? `: No. ${B.built.no}, day ${B.built.day}` : '. Its number is not known: it was built before the yard\'s book'}${B.built.painter ? `; original finish by ${B.built.painter}` : ''}`); }
  if (B.wore && B.wore.length) L.push(`Has worn the lettering of ${B.wore.map((x) => (shopById[x.shop] || {}).name || x.shop).join(', ')}. Old paint: it is not an agreement with anybody`);
  for (const m of B.mods.slice(-8)) L.push(`S${m.s}: ${m.t}`);
  return L;
}
const condOf = (t, k, id) => (k === 'engine' ? 1 - Math.min(1, (t.engDmg || {})[id] || 0) : k === 'hull' ? 1 - 0.5 * Math.min(1, ((t.wearHull || {})[id] || 0)) - (t.hullBroken ? 0.3 : 0) : k === 'shaft' ? 1 - 0.5 * Math.min(1, (t.wearShaft || {})[id] || 0) : k === 'prop' ? 1 - 0.5 * Math.min(1, (t.wearProp || {})[id] || 0) : 1);
const r100 = (x) => Math.ceil(x / 100) * 100;
/**
 * What a crew would take for the boat it races, as it floats: hull, engine, turbo, shaft, gearbox and prop. Nothing here is drawn:
 * the figure comes from what the parts cost new, their condition, what the boat has won, how attached the owner is and whether the
 * crew is in debt. The multipliers are invented. `blocked` says why no sale can happen today.
 */
export function appraise(c, id) {
  const w = c.river, ch = c.champ, ct = CH.teamOf(ch, id), t = crew(w, id), B = boatRec(c, w, id), d = drv(w, w.seat[id]), ownerDrives = d && d.own && t.kind !== 'firm';
  const parts = PARTS.map((k) => ({ k, id: ct[k], name: partName(k, ct[k]), price: (C.TABLES[k][ct[k]] || {}).price || 0, cond: condOf(ct, k, ct[k]), dup: c.owned[k].includes(ct[k]) }));
  const worth = Math.round(parts.reduce((n, p) => n + p.price * 0.6 * p.cond, 0) + Object.keys(C.EXTRAS).reduce((n, x) => n + (ct[x] ? C.EXTRAS[x].price * 0.6 : 0), 0)), fame = Math.min(0.5, 0.03 * B.meets + 0.15 * B.titles), founderOwns = B.owners.length === 1;
  const attach = (ownerDrives ? 0.15 + 0.3 * d.pers.loyal : 0.1) + (founderOwns ? 0.15 : 0), debt = ct.money < 0 ? -0.25 : 0;
  const reserve = Math.max(2000, r100(worth * (1.25 + attach + fame + debt)));
  const lent = (ct.loans || {})['hull:' + ct.hull], blocked = ch.cur ? 'A meeting is under way. Nobody sells a boat in the middle of a meeting.' : lent ? `The hull is on loan from ${(shopById[lent] || {}).name || 'a yard'}. It is not theirs to sell.` : '';
  const extras = Object.keys(C.EXTRAS).filter((x) => ct[x]).map((x) => ({ x, name: C.EXTRAS[x].name, price: C.EXTRAS[x].price, dup: !!c[x] }));
  return { id, B, parts, extras, worth, reserve, blocked, owner: t.name, boat: t.boat, why: [fame ? 'it has won things' : '', founderOwns ? 'it has never been sold' : '', ownerDrives && d.pers.loyal > 0.6 ? 'the owner is fond of it' : '', debt ? 'the crew is in debt and would take less' : ''].filter(Boolean) };
}
/** Offer a crew money for its boat. Returns { ok, say }. On a yes the boat is in your shed, its record with it, and the crew starts again from a plain hull with your money. */
export function buyBoat(c, id, offer) {
  const A = appraise(c, id), w = c.river, ch = c.champ, ct = CH.teamOf(ch, id), t = crew(w, id), B = A.B; offer = Math.floor(+offer || 0);
  if (A.blocked) return { ok: false, say: A.blocked };
  if (offer <= 0) return { ok: false, say: 'Name a figure.' };
  if (offer > c.money) return { ok: false, say: `You do not have ${offer.toLocaleString()} baht.` };
  if (offer < A.reserve) return { ok: false, say: offer < A.reserve * 0.6 ? `${t.name} does not answer. The parts alone are worth about ${r100(A.worth).toLocaleString()} baht to a scrap man.` : `${t.name}: "Not for that. Come back with nearer ${(Math.ceil(A.reserve / 1000) * 1000).toLocaleString()}."` };
  // as she floats: what she is painted like and how she was set up are written down before anything is unbolted
  const sp0 = CH.teamSpec(c, id), asBought = { parts: Object.fromEntries(PARTS.map((k) => [k, ct[k]])), tune: Object.assign({}, ct.tune), extras: A.extras.map((e) => e.x), kw: Math.round(sp0.engineKw * (1 + 0.85 * sp0.boostBar)) };
  B.livery = Object.fromEntries(['hull', 'stripe', 'trim', 'engine'].filter((k) => sp0.livery && sp0.livery[k]).map((k) => [k, sp0.livery[k]])); B.asBought = asBought;
  c.money -= offer; ct.money += offer; let back = 0; const got = [], dups = []; c.spares = Array.isArray(c.spares) ? c.spares : []; let waiting = false;
  for (const e of A.extras) { if (e.dup) { back += Math.round(e.price * 0.4 / 10) * 10; dups.push(e.name); } else { c[e.x] = true; got.push(e.name); } ct[e.x] = false; }
  for (const p of A.parts) {
    if (p.dup && p.k === 'hull') { c.spares.push({ type: p.id, key: B.key, wearHull: ct.hullBroken ? 1 : (ct.wearHull || {})[p.id] || 0, wearSkin: (ct.wearSkin || {})[p.id] || 0, broken: !!ct.hullBroken }); got.push(p.name); waiting = true; }
    else if (p.dup) { const v = Math.round(p.price * 0.4 * p.cond / 10) * 10; back += v; if (p.price) dups.push(p.name); }
    else { c.owned[p.k].push(p.id); got.push(p.name); if (p.k === 'engine') c.engDmg[p.id] = Math.min(1, ct.engDmg[p.id] || 0); if (p.k === 'hull') { c.wearHull = c.wearHull || {}; c.wearSkin = c.wearSkin || {}; c.wearHull[p.id] = ct.hullBroken ? 1 : (ct.wearHull || {})[p.id] || 0; c.wearSkin[p.id] = (ct.wearSkin || {})[p.id] || 0; } if (p.k === 'shaft') { c.wearShaft = c.wearShaft || {}; c.wearShaft[p.id] = (ct.wearShaft || {})[p.id] || 0; } if (p.k === 'prop') { c.wearProp = c.wearProp || {}; c.wearProp[p.id] = (ct.wearProp || {})[p.id] || 0; } }
    ct.owned[p.k] = ct.owned[p.k].filter((x) => x !== p.id); if (p.k === 'engine') delete ct.engDmg[p.id];
  }
  c.money += back;
  // the crew starts again: whatever it has left in its own shed, or the plainest parts there are
  for (const k of PARTS) { if (!ct.owned[k].includes(C.STARTER[k])) ct.owned[k].unshift(C.STARTER[k]); ct[k] = ct.owned[k].slice().sort((a, b) => ((C.TABLES[k][b] || {}).price || 0) - ((C.TABLES[k][a] || {}).price || 0))[0]; }
  ct.hullBroken = false; C.clampTune(ct);
  owned(B, w, c, 'You', `bought from ${t.name}`, offer); B.sales.push({ s: w.season, day: c.day, from: t.name, fromId: id, to: 'You', price: offer }); B.at = 'you'; if (!waiting) w.shed[A.parts[0].id] = B.key; if (A.extras.length) modNote(B, w, c, `came with: ${A.extras.map((e) => e.name).join(', ')}`);
  const old = t.boat, nu = boatName(w.seed, id + 'm' + c.day, { has: () => false, add: (k) => D.claim(w, k) }, 'race', t.name); t.boat = nu; delete w.crewBoat[id];
  const N = boatRec(c, w, id); N.starts = N.wins = N.wrecks = N.blown = N.meets = N.titles = N.mend = 0; N.owners = [{ who: t.name, from: { s: w.season, day: c.day }, to: null, how: `put together after "${old}" was sold`, price: 0 }]; N.drivers = [{ who: (drv(w, w.seat[id]) || {}).shown || t.name, s: w.season }];
  writeSeat(c, w, id);
  const line = `${t.name} has sold "${old}" to you for ${offer.toLocaleString()} baht, and will race "${nu}" (${partName('hull', ct.hull)}, ${partName('engine', ct.engine)}) until the money is spent.`;
  say(c, w, line, false); c.log.push(`Day ${c.day}. You bought "${old}" from ${t.name} for ${offer.toLocaleString()} baht${back ? `; parts you already had went to the scrap man for ${back.toLocaleString()}` : ''}. It is in the shed with its history.`); c.log.push(`   RIVER GAZETTE: "${old.toUpperCase()} CHANGES HANDS FOR ${offer.toLocaleString()} BAHT"`);
  return { ok: true, asBought, waiting, key: B.key, say: `"${old}" is yours. In the shed: ${got.join(', ')}.${waiting ? ' You already have a hull of that model, so this one waits beside it: swap it in from the logbook.' : ''}${dups.length ? ` You already had the ${dups.join(' and the ')}: sold to the scrap man for ${back.toLocaleString()} baht.` : ''}`, got, back };
}
/** Where one of your second-hand hulls is: in use (spare -1) or waiting (its index in c.spares). */
const findHull = (c, key) => { const w = c.river, sp = c.spares || [], i = sp.findIndex((s) => s.key === key); if (i >= 0) return { type: sp[i].type, spare: i, s: sp[i] }; const type = Object.keys(w.shed || {}).find((t) => w.shed[t] === key); return type ? { type, spare: -1, s: useNow(c, type) } : null; };
/** Who would want a hull that has only ever been yours: the crew with money whose own hull cost the least, if this one cost more. */
const wouldBuy = (c, hull) => { const t = c.champ.teams.filter((x) => (C.HULLS[x.hull] || {}).price < (C.HULLS[hull] || {}).price && x.money > 3000 && !(x.loans && x.loans['hull:' + x.hull])).sort((a, b) => Math.min(b.money, 40000) - Math.min(a.money, 40000) || C.HULLS[a.hull].price - C.HULLS[b.hull].price || (a.id < b.id ? -1 : 1))[0]; return t ? t.id : null; };
/** What the crew that sold you a hull would pay to have it back, bare. Invented: half the hull's price for its condition, more for what it has won, and never more than 60% of what the crew has. */
export function backOffer(c, key) {
  const w = c.river, B = w.boats && w.boats[key], at = B && findHull(c, key); if (!at) return null; const hull = at.type, sale = B.sales.slice().reverse().find((s) => s.fromId), id = sale ? sale.fromId : wouldBuy(c, hull), t = id && crew(w, id), ct = id && CH.teamOf(c.champ, id); if (!t) return null;
  const cond = 1 - 0.5 * Math.min(1, at.s.wearHull || 0) - (at.s.broken ? 0.3 : 0), fame = Math.min(0.5, 0.03 * B.meets + 0.15 * B.titles), want = Math.round(((C.HULLS[hull] || {}).price || 0) * 0.5 * cond * (1 + fame) / 10) * 10, price = Math.max(0, Math.min(want, Math.floor(ct.money * 0.6 / 10) * 10));
  const blocked = c.champ.cur ? 'A meeting is under way.' : at.spare < 0 && c.hull === hull ? 'It is fitted to your boat. Fit another hull first, or swap its twin in.' : price < 100 ? `${t.name} has no money for it.` : '';
  return { id, to: t.name, price, want, blocked, B, hull, at, first: !sale };
}
/** Sell a second-hand hull back, bare, to the crew it came from. They put their own machinery in it and it races under its old name again. */
export function sellBack(c, key) {
  const O = backOffer(c, key); if (!O) return { ok: false, say: 'Nobody is asking after that hull.' }; if (O.blocked) return { ok: false, say: O.blocked };
  const w = c.river, B = O.B, id = O.id, hull = O.hull, t = crew(w, id), ct = CH.teamOf(c.champ, id), stop = boatRec(c, w, id), stopName = t.boat, sp = c.spares || [];
  c.money += O.price; ct.money -= O.price;
  if (O.at.spare >= 0) sp.splice(O.at.spare, 1);
  else { delete w.shed[hull]; const i = sp.findIndex((s) => s.type === hull); if (i >= 0) putInUse(c, sp.splice(i, 1)[0]); else { c.owned.hull = c.owned.hull.filter((x) => x !== hull); delete (c.wearHull || {})[hull]; delete (c.wearSkin || {})[hull]; } }
  if (!ct.owned.hull.includes(hull)) ct.owned.hull.push(hull); ct.wearHull = ct.wearHull || {}; ct.wearSkin = ct.wearSkin || {}; ct.wearHull[hull] = O.at.s.broken ? 0 : O.at.s.wearHull || 0; ct.wearSkin[hull] = O.at.s.wearSkin || 0;
  ct.hull = hull; ct.hullBroken = false; C.clampTune(ct);
  stop.at = 'laid up'; { const last = stop.owners[stop.owners.length - 1]; if (last) last.to = { s: w.season, day: c.day }; }
  owned(B, w, c, t.name, O.first ? 'bought from you as a bare hull' : 'bought back from you as a bare hull', O.price); B.sales.push({ s: w.season, day: c.day, from: 'You', to: t.name, toId: id, price: O.price }); B.at = id; B.hull = hull; modNote(B, w, c, `${O.first ? 'sold' : 'came home'} without its machinery; ${t.name} fitted the ${partName('engine', ct.engine)} from "${stopName}"`);
  B.drivers.push({ who: (drv(w, w.seat[id]) || {}).shown || t.name, s: w.season }); w.crewBoat[id] = B.key; w.fit[id] = PARTS.map((k) => ct[k]); t.boat = B.name; writeSeat(c, w, id);
  say(c, w, `${t.name} has bought "${B.name}" ${O.first ? '' : 'back '}from you for ${O.price.toLocaleString()} baht, as a bare hull. "${stopName}" is laid up.`, false);
  c.log.push(`Day ${c.day}. You sold the bare hull of "${B.name}" ${O.first ? '' : 'back '}to ${t.name} for ${O.price.toLocaleString()} baht.`); c.log.push(`   RIVER GAZETTE: "${B.name.toUpperCase()} GOES ${O.first ? 'TO ' + t.name.toUpperCase() : 'HOME'} WITHOUT ITS ENGINE"`);
  return { ok: true, say: `${t.name} paid ${O.price.toLocaleString()} baht and took the hull away.` };
}

/** Tell the championship who has a crew's seat, who owns the boat and what it is called. Written only once something has changed. */
function writeSeat(c, w, id) {
  const ch = c.champ, def = CH.teamDef(id), t = crew(w, id), d = drv(w, w.seat[id]); if (!d) return; const dr = driveOf(d);
  ch.seat = ch.seat || {}; ch.seat[id] = { driver: d.shown, team: t.name, owner: t.name, boat: t.boat, drv: seatNums(d), wage: d.founder && d.crewId === id ? def.wage : d.econ.wage, did: d.id };
}
/** Put somebody new in a championship boat. The crew's parts, money and habits stay; the driver's weight, skill and nerve are theirs. */
function seatNew(c, w, id, old, r, why) {
  const ch = c.champ, def = CH.teamDef(id), t = crew(w, id), ct = CH.teamOf(ch, id), firm = t.kind === 'firm', broke = /broke/.test(why);
  const pool = w.drivers.filter((d) => d.status === 'racing' && !d.real).sort((a, b) => D.skillOf(b) - D.skillOf(a)); let n = null, how = '';
  if (!firm && !broke && r.chance(0.6)) { // a relative, or somebody the boat was left to
    n = D.makeDriver(w, r, { age: r.int(16, 26) }); n.heir = old.shown; n.keep = true;
    if (t.kind === 'family') { const word = r.pick(KIN_WORDS[id] || ['Cousin']), s = `${word} ${n.nick}`; n.was.push(n.shown); n.shown = s; n.fixedName = true; n.family = old.family; D.claim(w, 's:' + s); how = `${n.shown} takes the tiller`; }
    else how = `${n.shown} (${D.ageOf(w, n)}), of ${n.home}, has been left "${def.boat}"`;
  } else if (broke) { n = pool.slice().sort((a, b) => b.econ.money - a.econ.money)[0]; how = n ? `${n.shown} has bought "${def.boat}" for what was owed on it` : ''; }
  else { n = pool.length ? pool[r.int(0, Math.min(2, pool.length - 1))] : null; how = n ? `${firm ? t.name0 + ' has hired' : '"' + def.boat + '" goes to'} ${n.shown}` : ''; }
  if (!n) { n = D.makeDriver(w, r, { age: r.int(17, 30) }); how = `${n.shown} of ${n.home} has the boat`; }
  if (n.team) { const bt = w.teams.find((x) => x.id === n.team); release(c, w, n); if (bt) note(n, w, `left ${bt.name} for the championship.`); }
  if (n.boat) { note(n, w, `sold "${n.boat}" to go racing in the championship.`); n.boat = null; }
  n.real = true; n.keep = true; n.team = id; n.own = !firm; driveOf(n); n.hist.employers.push({ team: firm ? t.name0 : `"${def.boat}"`, cid: id, from: w.season, to: null, own: !firm, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 }); if (n.hist.employers.length > 14) n.hist.employers.splice(0, 1); w.seat[id] = n.id;
  if (t.kind === 'self') t.name = n.shown; // the crew was the driver: it is the new owner's crew now
  if (broke) { ct.money = Math.max(4000, Math.round(n.econ.money)); n.econ.money = ct.money; }
  const wage = firm ? Math.min(D.wageOf(n), Math.max(300, def.wage * 2 + 300)) : 0; n.econ.wage = wage;
  { const B = boatRec(c, w, id); B.drivers.push({ who: n.shown, s: w.season }); if (B.drivers.length > 12) B.drivers.shift(); if (t.kind === 'self' || broke) owned(B, w, c, t.name, broke ? `bought for what was owed on it when ${old.shown} went broke` : n.heir ? `left to them by ${old.shown}` : `taken on from ${old.shown}`); }
  writeSeat(c, w, id);
  note(n, w, `took over "${def.boat}" from ${old.shown}.`); return how;
}

/** A driver takes a factory seat (src/factory.js). The crew they leave keeps its boat, its money and its debts, and finds somebody else by the same rules as any winter. */
export function leaveSeat(c, did, why) {
  const w = c.river, d = drv(w, did), id = Object.keys(w.seat).find((k) => w.seat[k] === did), r = new RNG(hash32(w.seed, 'works', did, c.day)); if (!d) return '';
  if (id) { const t = crew(w, id), was = t.name; release(c, w, d); d.own = false; const how = seatNew(c, w, id, d, r, why); say(c, w, `${d.shown} has left ${was === d.shown ? `"${t.boat}"` : was}: ${why}. ${how}.`, false); }
  else { if (d.team) release(c, w, d); if (d.boat) { note(d, w, `laid up "${d.boat}": ${why}.`); d.boat = null; } }
  d.real = true; d.keep = true; d.own = false; d.status = 'racing'; driveOf(d); return id || '';
}
/** ...and one who has lost it goes back to the river: a boat of their own, the spanners, or the pier. */
export function comeBack(c, did, why) { const w = c.river, d = drv(w, did); if (!d || d.status !== 'racing') return; d.boat = null; afterSeat(c, w, d, new RNG(hash32(w.seed, 'back', did, c.day)), why); }
export function stopRacing(c, did, why) { const w = c.river, d = drv(w, did); return d ? retire(c, w, d, new RNG(hash32(w.seed, 'stop', did, c.day)), why, null) : ''; }
export { drv, driveOf, note };
/** The winter after a real season: e is the championship's own record of it (the table as it finished). */
function winter(c, w, e, days) {
  const ch = c.champ, yr = days / D.YEAR, rank = new Map(e.table.map(([id], i) => [id, i + 1]));
  // Your boat may have had more than one driver in a season. The season is whoever drove the most of its races; the others are noted.
  const drove = Object.entries(w.yours || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]), main = drove.length ? drv(w, drove[0][0]) : drv(w, w.mine);
  const top = e.table[0], champ = top[0] === CH.YOU ? main : drv(w, w.seat[top[0]]);
  w.champs.push({ s: e.s, id: champ ? champ.id : '', name: top[0] === CH.YOU ? `You, with ${champ ? champ.shown : 'your driver'} driving` : champ ? champ.shown : top[0], pts: top[1], boat: top[0] === CH.YOU ? c.name : CH.teamDef(top[0]).boat });
  if (top[0] === CH.YOU && champ) { champ.hist.titles++; const e2 = champ.hist.employers.slice().reverse().find((x) => x.cid === 'you'); if (e2) e2.titles++; note(champ, w, `champion of the river, driving "${c.name}"${drove.length > 1 ? ` (${drove[0][1]} of its ${drove.reduce((n, x) => n + x[1], 0)} races)` : ''}.`);
    for (const [id, n] of drove.slice(1)) { const o = drv(w, id); if (o) note(o, w, `drove ${n} races for the champion boat, "${c.name}". The title is ${champ.shown}'s.`); } } else if (champ) note(champ, w, 'champion of the river.');
  for (const def of CH.TEAMS) {
    const id = def.id, d = drv(w, w.seat[id]), t = crew(w, id), ct = CH.teamOf(ch, id), a = w.acc[id] || ZERO(), place = rank.get(id) || 16, r = new RNG(hash32(w.seed, 'winter', e.s, id)); if (!d) continue;
    d.hist.seasons++; if (!d.hist.best || place < d.hist.best) d.hist.best = place; d.bad = place >= 13 ? d.bad + 1 : 0; if (d.own) d.econ.money = Math.round(ct.money);
    const age = D.ageOf(w, d), dr = d.drive, sk0 = dr.skill;
    dr.skill = r3(clamp(dr.skill + yr * (age < 26 ? 0.02 : age > 42 ? -0.004 * (age - 41) : 0), 0.3, 0.98)); d.talent.rt = r3(clamp(d.talent.rt + yr * (age < 26 ? -0.004 : age > 40 ? 0.005 : 0), 0.16, 0.5)); d.talent.nerve = r2(clamp(d.talent.nerve - 0.02 * a.wrecks * (1 - d.pers.reck)));
    const pRet = yr * RET(age) + (a.wrecks >= 8 && d.talent.nerve < 0.3 ? 0.04 : 0); /* a season of wrecks can end a nervous driver early, rarely */
    let why = '', line = '';
    if (r.chance(pRet)) { why = `retired at ${age}`; release(c, w, d); const then = retire(c, w, d, r, why, t), how = seatNew(c, w, id, d, r, why); line = `${d.shown} has ${why} after ${d.hist.starts} starts and ${d.hist.wins} wins. ${then} ${how}.`; }
    d.debt = d.own && ct.money < -20000 ? (d.debt || 0) + 1 : 0; d.warn = !d.own && (a.wrecks + Math.floor(a.blown / 2)) >= 9 + Math.round(6 * t.patience) ? (d.warn || 0) + 1 : 0; const fault = a.wrecks + Math.floor(a.blown / 2); /* a blown engine is half the crew's doing */
    if (line) { /* already gone */ }
    else if (d.own && d.debt >= 3) { /* three winters running in deep debt */ why = 'went broke'; release(c, w, d); const how = seatNew(c, w, id, d, r, why); afterSeat(c, w, d, r, `went broke and lost "${def.boat}"`); line = `${d.shown} is broke, and "${def.boat}" has gone to pay for itself. ${how}.`; }
    else if (!d.own && (d.warn >= 2 || d.bad >= 5)) { /* a firm sacks after two bad seasons running, not one */ why = d.warn >= 2 ? `sacked after ${a.wrecks} wrecks and ${a.blown} blown engines` : 'sacked for finishing at the bottom'; release(c, w, d); const how = seatNew(c, w, id, d, r, why); afterSeat(c, w, d, r, `${why} by ${t.name0}`); line = `${t.name0} has ${why.replace('sacked', 'sacked ' + d.shown)}. ${how}.`; }
    else if (Math.abs(dr.skill - sk0) > 0 || (ch.seat && ch.seat[id])) writeSeat(c, w, id);
    if (line) say(c, w, line, false);
    w.acc[id] = ZERO();
  }
  // your own driver, and the old hands waiting to be hired: they age and stop like anybody
  for (const d of w.drivers.filter((x) => (x.hire || x.freeHand || x.id === w.mine) && x.status === 'racing' && !w.teams.some((t) => t.champ && w.seat[t.id] === x.id))) {
    const age = D.ageOf(w, d), r = new RNG(hash32(w.seed, 'winter', e.s, d.id)), dr = driveOf(d), mine = d.id === w.mine; if (mine || (w.yours || {})[d.id]) { d.hist.seasons++; const p = rank.get(CH.YOU); if (d === main && p && (!d.hist.best || p < d.hist.best)) d.hist.best = p; }
    dr.skill = r3(clamp(dr.skill + yr * (age < 26 ? 0.02 : age > 42 ? -0.004 * (age - 41) : 0), 0.3, 0.98));
    if (r.chance(yr * RET(age))) { if (mine) release(c, w, d); const then = retire(c, w, d, r, `retired at ${age}`, null); say(c, w, `${d.shown} has retired at ${age}${mine ? ', and has handed back your tiller' : ''}. ${then}`, mine); if (mine) w.mine = null; }
  }
  w.acc.you = ZERO(); w.yours = {};
}

/**
 * Bring the river up to date with the career. Call it after anything happens (the shell calls it whenever it saves).
 * Returns the lines the player should be told (a driver of theirs retiring, a family hand arriving), which are also in c.log.
 */
export function sync(c) {
  const ch = CH.ensure(c); C.knowDriver(c);
  if (!c.river || c.river.v !== 2 || !c.river.joined) c.river = found(c);
  const w = D.loadWorld(c.river); w.day = c.day; w.tell = w.tell || []; hands(c, w);
  // who is in your boat
  let mine = drv(w, w.mine); const now = drv(w, driverId(c.driver));
  if (now && now.status === 'racing' && (!mine || mine.id !== now.id)) {
    if (mine) { release(c, w, mine); if (!mine.hire && !mine.freeHand && mine.status === 'racing') { mine.real = false; mine.free = true; note(mine, w, `let go from "${c.name}"; looking for a seat.`); } } /* the back-river finds them a seat in the winter, or does not */
    if (now.team && !now.hire) { const bt = w.teams.find((x) => x.id === now.team); release(c, w, now); if (bt) note(now, w, `left ${bt.name} to drive "${c.name}".`); } if (now.boat) { note(now, w, `laid up "${now.boat}" to drive "${c.name}".`); now.boat = null; }
    now.real = true; now.keep = true; delete now.free; driveOf(now); now.hist.employers.push({ team: `${c.name} (your boat)`, cid: 'you', from: w.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 }); if (now.hist.employers.length > 14) now.hist.employers.splice(0, 1); w.mine = now.id; mine = now;
  }
  // 1. real results, read off the championship's own counters
  for (const def of CH.TEAMS) {
    const st = CH.teamOf(ch, def.id).st, seen = w.seen[def.id] || (w.seen[def.id] = ZERO()), a = w.acc[def.id] || (w.acc[def.id] = ZERO()), d = drv(w, w.seat[def.id]);
    const dl = {}; let any = false; for (const k of KEYS) { dl[k] = (st[k] || 0) - (seen[k] || 0); if (dl[k]) any = true; seen[k] = st[k] || 0; a[k] += dl[k]; }
    { // the boat's own book: what it did, what was spent on it, what was changed on it
      const B = boatRec(c, w, def.id), ct = CH.teamOf(ch, def.id), now = PARTS.map((k) => ct[k]), was = w.fit[def.id] || now; w.seenMend = w.seenMend || {};
      B.starts += dl.races; B.wins += dl.wins; B.wrecks += dl.wrecks; B.blown += dl.blown; B.meets += dl.mw; B.titles += dl.titles;
      const md = (st.mend || 0) - (w.seenMend[def.id] || 0); if (md > 0) B.mend += Math.round(md); w.seenMend[def.id] = st.mend || 0;
      PARTS.forEach((k, n) => { if (now[n] !== was[n]) modNote(B, w, c, k === 'hull' ? `the name went onto a different hull: ${partName(k, was[n])} to ${partName(k, now[n])}` : `${k}: ${partName(k, was[n])} to ${partName(k, now[n])}`); }); B.hull = ct.hull; w.fit[def.id] = now; }
    if (!any || !d) continue;
    d.hist.starts += dl.races; d.hist.wins += dl.wins; d.hist.wrecks += dl.wrecks; d.hist.blown = (d.hist.blown || 0) + dl.blown; d.hist.fouls = (d.hist.fouls || 0) + dl.red; d.hist.meets = (d.hist.meets || 0) + dl.mw; d.hist.titles += dl.titles;
    { const e = stint(d); e.starts += dl.races; e.wins += dl.wins; e.wrecks += dl.wrecks; e.meets += dl.mw; e.titles += dl.titles; }
    if (d.own) d.econ.money = Math.round(CH.teamOf(ch, def.id).money); else d.econ.money += dl.races * CH.seatOf(c, def.id).wage;
    if (dl.titles) crew(w, def.id).titles += dl.titles;
  }
  if (mine) { const cw = (c.wins | 0) - w.seen.cw, cl = (c.losses | 0) - w.seen.cl, y = ch.you, sy = w.seen.you, a = w.acc.you || (w.acc.you = ZERO());
    if (cw > 0 || cl > 0) { mine.hist.starts += Math.max(0, cw) + Math.max(0, cl); { w.yours = w.yours || {}; w.yours[mine.id] = (w.yours[mine.id] || 0) + Math.max(0, cw) + Math.max(0, cl); } mine.hist.wins += Math.max(0, cw); { const e = stint(mine); e.starts += Math.max(0, cw) + Math.max(0, cl); e.wins += Math.max(0, cw); } mine.econ.money += (Math.max(0, cw) + Math.max(0, cl)) * (C.DRIVERS[c.driver] ? C.DRIVERS[c.driver].wage : 0); }
    for (const k of ['wrecks', 'blown', 'red', 'mw']) { const dv = (y[k] || 0) - (sy[k] || 0); if (dv > 0) { if (k === 'wrecks') { mine.hist.wrecks += dv; stint(mine).wrecks += dv; } if (k === 'mw') stint(mine).meets += dv; if (k === 'blown') mine.hist.blown = (mine.hist.blown || 0) + dv; if (k === 'red') mine.hist.fouls = (mine.hist.fouls || 0) + dv; if (k === 'mw') mine.hist.meets = (mine.hist.meets || 0) + dv; a[k] += dv; } } }
  { // a secondhand hull in your shed: what you do with it goes in its book too, and so does its end
    w.shed = w.shed || {}; w.boats = w.boats || {}; const B = w.boats[w.shed[c.hull]], cw = Math.max(0, (c.wins | 0) - w.seen.cw), cl = Math.max(0, (c.losses | 0) - w.seen.cl), y = ch.you, sy = w.seen.you;
    if (B) { B.starts += cw + cl; B.wins += cw; B.wrecks += Math.max(0, (y.wrecks || 0) - (sy.wrecks || 0)); B.blown += Math.max(0, (y.blown || 0) - (sy.blown || 0)); B.meets += Math.max(0, (y.mw || 0) - (sy.mw || 0)); if (mine && B.drivers[B.drivers.length - 1].who !== mine.shown && cw + cl > 0) { B.drivers.push({ who: mine.shown, s: w.season }); if (B.drivers.length > 12) B.drivers.shift(); } }
    for (const [hull, key] of Object.entries(w.shed)) if (!c.owned.hull.includes(hull)) { const X = w.boats[key]; delete w.shed[hull]; if (X && X.at === 'you') { X.at = 'broken up'; owned(X, w, c, 'the scrap man', 'sold for scrap by you'); say(c, w, `"${X.name}" has been sold for scrap. ${X.starts} starts, ${X.wins} wins, and that is the end of it.`, false); } }
    if (Array.isArray(c.spares)) { c.spares = c.spares.filter((s) => s && C.HULLS[s.type]); for (let i = 0; i < c.spares.length; i++) if (!c.owned.hull.includes(c.spares[i].type)) { putInUse(c, c.spares.splice(i, 1)[0]); i--; } } /* the one in use was sold: its twin takes its place */ }
  w.seen.cw = c.wins | 0; w.seen.cl = c.losses | 0; w.seen.you = Object.fromEntries(KEYS.map((k) => [k, ch.you[k] || 0]));
  // ladder and undercard races are real races too. They go on the founder's own record while the founder still has the boat;
  // after that the ladder boat is nobody's in particular, and its races are kept against the boat.
  w.loose = w.loose || {}; w.seen.lad = w.seen.lad || {};
  for (const [i, L] of Object.entries(c.lad || {})) { const s0 = w.seen.lad[i] || [0, 0], ds = L[0] - s0[0], dw = L[1] - s0[1], def = CH.TEAMS.find((t) => t.look === +i); w.seen.lad[i] = [L[0], L[1]]; if (ds <= 0 || !def) continue;
    const f = drv(w, 'f_' + def.id); if (f && f.status === 'racing' && w.seat[def.id] === f.id) { const h = f.hist.ladder || (f.hist.ladder = { starts: 0, wins: 0 }); h.starts += ds; h.wins += dw; } else { const o = w.loose[def.id] || (w.loose[def.id] = { starts: 0, wins: 0 }); o.starts += ds; o.wins += dw; } }
  for (const d of w.drivers) if (d.founder && d.crewId && !d.bioSet) { d.past = BIO[d.crewId] || d.past; d.bioSet = true; }
  // 2. rivalries come from finals that were really raced
  for (const m of ch.done) { const key = `${m.s}:${m.k}`; if (!m.placed || (w.meets || (w.meets = [])).includes(key)) continue; w.meets.push(key); if (w.meets.length > 24) w.meets.shift();
    const ids = Object.keys(m.placed), W = ids.find((id) => m.placed[id] === 'W'), F = ids.find((id) => m.placed[id] === 'F'); if (!W || !F) continue;
    const a = W === CH.YOU ? mine : drv(w, w.seat[W]), b = F === CH.YOU ? mine : drv(w, w.seat[F]); if (!a || !b || a === b) continue;
    const pk = [a.id, b.id].sort().join('|'); w.pairs[pk] = (w.pairs[pk] || 0) + 1;
    if (w.pairs[pk] === 3) { for (const [x, y] of [[a, b], [b, a]]) if (!x.hist.rivals.includes(y.id)) { x.hist.rivals.push(y.id); if (x.hist.rivals.length > 4) x.hist.rivals.shift(); } say(c, w, `${a.shown} and ${b.shown} have now met in three finals. It is a rivalry.`, false); } }
  // 3. every season the championship has closed since we last looked: its winter, then the back-river's season on the ledger
  while (w.done === undefined ? (w.done = ch.hist.length, false) : w.done < ch.hist.length) {
    const e = ch.hist[w.done], days = Math.max(1, Math.min(4 * D.SEASON_DAYS, c.day - (w.lastWinter || c.day - D.SEASON_DAYS))); w.done++;
    winter(c, w, e, days);
    D.stepSeason(w, { days, keepDay: true, target: 22, shops: 4, backRiver: true }); w.season = ch.s; w.lastWinter = c.day;
    if (!drv(w, w.mine) || drv(w, w.mine).status !== 'racing') { const lek = drv(w, 'h_lek'); market(c, w); const next = lek.status === 'racing' ? 'lek' : w.kin; c.driver = next; const d = drv(w, driverId(next)); if (d) { d.hist.employers.push({ team: `${c.name} (your boat)`, cid: 'you', from: w.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 }); w.mine = d.id; say(c, w, `${d.shown} is driving "${c.name}" until you hire somebody.`, true); } }
    else market(c, w);
  }
  if (!w.lastWinter) w.lastWinter = c.day - Math.min(c.day - 1, Math.max(0, (ch.k | 0) * 7));
  attach(c);
  return w.tell.splice(0);
}
/** The driver who has a championship crew's seat, or yours. */
export const inSeat = (c, id) => { const w = c.river; return w ? drv(w, id === CH.YOU ? w.mine : w.seat[id]) : null; };
