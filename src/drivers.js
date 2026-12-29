// LONG/TAIL drivers: the people who race on the river, generated from a seed and then left to live. A world is a plain object that
// saves as JSON; stepSeason(world) moves it on one season. Drivers age, win, wreck, fall out, change crews, go broke, retire, turn
// mechanic, and new ones arrive with a boat somebody left them.
//
// WHAT THIS IS AND IS NOT. The season here is a ledger, not the race simulation: each of a season's eight meetings is settled by one
// seeded draw per driver from their talent, their boat's worth and their habits. No boat is run through src/sim.js, no result is
// fixed in advance, and nobody is helped from behind. The rates (how often a reckless driver wrecks, what a wreck costs, when people
// retire) are invented for a lively river, and tools/drivercheck.mjs reports what they produce. They are not measurements of anything.
//
// Everything random comes from src/rng.js by named seeds, so the same seed gives the same river, season after season.

import { RNG, hash32 } from './rng.js';
import { person, agedName, boatName, shopName, B_PETITION } from './names.js';

export const PREFS = {
  na: { name: 'Naturally aspirated purist', say: 'A turbo is a confession.' },
  diesel: { name: 'Diesel obsessive', say: 'Torque does not lie, and it does not hurry.' },
  boost: { name: 'Boost addict', say: 'If the gauge has more numbers, we are not finished.' },
  scrap: { name: 'Scrapyard improviser', say: 'It was a water pump. Now it is a supercharger.' },
  banshee: { name: 'Two-stroke diesel or nothing', say: 'If you can still hear yourself, it is not running yet.' },
};
/** What a driver believes in. Whoever has the Diesel Skillets believes what the boat believes, for as long as they have it: nothing is written down, so nobody else's story moves. */
export const engOf = (d) => (d.boat === B_PETITION ? 'banshee' : d.eng);
export const TEMPERS = ['placid', 'sulky', 'cheerful', 'vengeful', 'theatrical', 'stoic', 'superstitious', 'explosive', 'gloomy', 'smug'];
const FATE_RETIRED = ['runs a noodle boat by the temple pier', 'sells batteries and opinions', 'teaches at the Temple School', 'fishes, and will not discuss it', 'keeps ducks', 'judges the start lights, strictly',
  'drives the ferry, slowly, on purpose', 'grows durian inland and misses the smell of two-stroke', 'commentates through a megaphone nobody asked for', 'mends nets and reputations', 'opened a karaoke raft', 'sells grilled squid at the finish line'];
const FATE_BROKE = ['works the ferry to pay the prop man', 'sells lottery tickets on the pier', 'washes other people\'s boats', 'went inland to the rice harvest', 'drives a tuk-tuk in town', 'is hiding from a gearbox dealer',
  'guards the ice house at night', 'sold the engine, then the hull, then the trailer', 'carries crates at the floating market', 'moved in with a cousin upriver'];
/** A championship season is eight weekly meetings and a week's rest: 63 days, a little under six seasons to a calendar year.
 *  People age by the calendar (w.day, 365 days to a year). Contracts, sackings and money go by the season. */
export const SEASON_DAYS = 63, YEAR = 365;
export const TARGET = 36, MEETINGS = 8, POINTS = [10, 7, 5, 4, 3, 2, 1, 1], PRIZE = [3000, 1800, 1200, 800, 500, 300];

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000, r10 = (x) => Math.round(x / 10) * 10;

// The used-name set is saved as numbers (hashes), so a river many seasons old does not carry every name it ever used as text.
const usedSet = (w) => ({ has: (k) => w._used.has(hash32(k)), add: (k) => { const h = hash32(k); if (!w._used.has(h)) { w._used.add(h); w.used.push(h); } } });
const live = (w) => { if (!w._used) Object.defineProperty(w, '_used', { value: new Set(w.used), enumerable: false, writable: true }); return w; };

export const ageOf = (w, d) => Math.floor((w.day - d.born) / YEAR);
/** Put a name on the river's used list by hand (the founding crews bring their own names). */
export const claim = (w, key) => usedSet(live(w)).add(key);
/** One number for how good a driver is, 0 to 1: reaction first, then steadiness, nerve and care for the machine. */
export const skillOf = (d) => clamp(0.35 * clamp((0.42 - d.talent.rt) / 0.23) + 0.25 * d.talent.cons + 0.2 * d.talent.nerve + 0.2 * d.talent.symp);
/** What they will ask for a race day: talent squared, a little for every win, more if they think a lot of themselves. */
export const wageOf = (d) => r10(120 + 900 * skillOf(d) ** 2 + Math.min(600, 25 * d.hist.wins) + 250 * d.pers.amb);
export const teamOf = (w, d) => (d.team ? w.teams.find((t) => t.id === d.team) : null);
export const nameOf = (w, id) => { const d = w.drivers.find((x) => x.id === id); return d ? d.shown : w.names[id] || 'somebody long gone'; };
/** The same driver in the shape the career's driver table uses (src/career.js DRIVERS), for when the game hires from this river. */
export const toHire = (d) => ({ name: d.shown, wage: wageOf(d), driverMass: d.mass, skill: r2(skillOf(d)), reckless: r2(d.pers.reck), rt: d.talent.rt, steady: d.talent.cons, care: d.talent.symp, note: `${PREFS[engOf(d)].name}. ${d.pers.temper}.` });

const say = (w, t) => { w.news.push({ s: w.season, t }); if (w.news.length > 160) w.news.splice(0, w.news.length - 160); };
const note = (d, w, t) => { d.hist.notes.push(`S${w.season}: ${t}`); if (d.hist.notes.length > 14) d.hist.notes.splice(0, d.hist.notes.length - 14); };

function makeTeam(w, r) {
  const id = 't' + w.nextId++, U = usedSet(w), name = shopName(w.seed, id, U);
  const t = { id, name, boat: boatName(w.seed, id, U, 'race'), pref: r.pick(['na', 'diesel', 'diesel', 'boost', 'boost', 'scrap']), budget: r2(r.range(0.3, 0.95)), patience: r2(r.next()), seats: r.chance(0.3) ? 1 : 2, mech: [], founded: w.season, folded: null, anger: 0, titles: 0 };
  w.teams.push(t); return t;
}
const openTeams = (w) => w.teams.filter((t) => !t.folded);
const seatsFree = (w, t) => t.seats - w.drivers.filter((d) => d.status === 'racing' && d.team === t.id).length;

/**
 * One new driver. opts: { age, owner (true: has a boat of their own), inherit (true: the boat was left to them), rookie }.
 * Identity, talent, personality, engineering preference and economics are drawn here; history starts empty unless the caller fills it.
 */
export function makeDriver(w, r, opts = {}) {
  live(w); const id = 'd' + w.nextId++, U = usedSet(w), age = opts.age || r.int(16, 24), p = person(w.seed, id, age, U);
  const gift = clamp(r.next() * 0.75 + r.next() * 0.35 - 0.05); // most are ordinary; a few are not
  const reck = r2(clamp(r.next() * 0.9 + (age < 23 ? 0.15 : 0) - (age > 50 ? 0.15 : 0)));
  const d = {
    id, sex: p.sex, given: p.given, family: p.family, nick: p.nick, shown: p.shown, was: [], home: p.home, born: w.day - age * YEAR - r.int(0, YEAR - 1), /* the day they were born, on the river's calendar */ mass: Math.round(r.range(44, 92)),
    talent: { rt: r3(clamp(0.42 - 0.23 * clamp(gift + r.range(-0.15, 0.15)), 0.17, 0.45)), cons: r2(clamp(0.2 + 0.6 * gift + r.range(-0.2, 0.25))), symp: r2(clamp(r.next() * 0.8 + (1 - reck) * 0.25)), nerve: r2(clamp(0.25 + 0.5 * r.next() + 0.3 * reck)) },
    pers: { reck, amb: r2(r.next()), loyal: r2(r.next()), temper: r.pick(TEMPERS) },
    eng: r.pick(['na', 'na', 'diesel', 'diesel', 'diesel', 'boost', 'boost', 'boost', 'scrap', 'scrap']),
    econ: { money: Math.round(opts.owner ? r.range(2500, 16000) : r.range(300, 5000)), wage: 0, risk: r2(clamp(0.55 * reck + 0.45 * r.next())) },
    hist: { seasons: 0, starts: 0, wins: 0, wrecks: 0, titles: 0, best: 0, rivals: [], employers: [], notes: [] },
    status: 'racing', team: null, boat: null, fate: '', from: w.season, out: null, outDay: null, bad: 0,
  };
  if (opts.owner) {
    if (opts.inherit) { const r5 = new RNG(hash32(w.seed, id, 'kin')); d.boat = boatName(w.seed, id, U, 'inherit'); const kin = /^((?:The )?[A-Z][A-Za-z-]*(?: [A-Z][A-Za-z-]*)?)'s /.exec(d.boat), k = kin ? kin[1].toLowerCase() : ''; /* the boat's own name says who left it, when it does */
      d.heir = k ? (k.startsWith('the ') ? k : (/^[aeiou]/.test(k) ? 'an ' : 'a ') + k) : r5.pick(['a grandfather', 'a grandmother', 'an uncle', 'an auntie', 'a great-uncle', 'a father-in-law', 'a godfather', 'a cousin who left for the city', 'a neighbour who owed the family money']); }
    else d.boat = boatName(w.seed, id, U, 'race', d.shown);
  }
  d.econ.wage = wageOf(d); w.drivers.push(d); return d;
}
function join(w, d, t) { d.team = t.id; d.boat = null; d.hist.employers.push({ team: t.name, from: w.season, to: null }); if (d.hist.employers.length > 8) d.hist.employers.shift(); }
function leave(w, d) { const e = d.hist.employers[d.hist.employers.length - 1]; if (e && e.to === null) e.to = w.season; d.team = null; }
function rivals(a, b) { for (const [x, y] of [[a, b], [b, a]]) { if (!x.hist.rivals.includes(y.id)) { x.hist.rivals.push(y.id); if (x.hist.rivals.length > 3) x.hist.rivals.shift(); } } }
function becomeMechanic(w, d, r, why) {
  const ts = openTeams(w).filter((t) => t.mech.length < 3); if (!ts.length) return false; /* a shop has room for three pairs of hands */ const last = d.hist.employers.length ? ts.find((t) => t.name === d.hist.employers[d.hist.employers.length - 1].team) : null;
  const t = last || ts.filter((x) => x.pref === d.eng)[0] || r.pick(ts); if (d.team) leave(w, d); d.status = 'mechanic'; d.team = t.id; d.out = w.season; d.outDay = w.day; d.boat = null; t.mech.push(d.id);
  d.fate = `spanners for ${t.name}`; note(d, w, `${why}; now a mechanic at ${t.name}.`); say(w, `${d.shown} ${why} and now holds the spanners at ${t.name}.`); return true;
}

/** A new river: ten shops with boats, and thirty-six drivers of every age, each with a past made up to fit them. */
export function newWorld(seed, opts = {}) {
  const w = live({ v: 2, seed: seed >>> 0, season: opts.season || 0, day: opts.day || 1, nextId: 1, drivers: [], teams: [], used: [], names: {}, news: [], champs: [], gone: 0 });
  if (!opts.bare) populate(w, opts.shops === undefined ? 10 : opts.shops, opts.drivers === undefined ? TARGET : opts.drivers);
  say(w, `The river opens with ${w.drivers.length} drivers and ${w.teams.length} shops with boats.`);
  return w;
}
/** Shops and drivers of every age, each with a past made up to fit them. Used for a whole river, or for the back-river around the real championship. */
export function populate(w, shops, drivers) {
  live(w); const r = new RNG(hash32(w.seed, 'founding', w.nextId)), first = w.drivers.length;
  for (let i = 0; i < shops; i++) makeTeam(w, r);
  for (let i = 0; i < drivers; i++) {
    const age = r.chance(0.15) ? r.int(16, 21) : r.chance(0.2) ? r.int(46, 61) : r.int(22, 45), owner = r.chance(0.45), d = makeDriver(w, r, { age, owner, inherit: owner && r.chance(0.5) });
    const yrs = Math.max(0, Math.min(age - 16, Math.round(r.range(0.3, 1) * (age - 17)))), sk = skillOf(d); // a past that fits: years on the water, and what they would have done with them
    { const ss = Math.round(yrs * YEAR / SEASON_DAYS); d.hist.seasons = ss; d.hist.starts = ss * MEETINGS; } /* years on the water, counted in seasons */ d.hist.wins = Math.round(d.hist.starts * 0.03 * sk * sk * r.range(0.3, 1.6)); d.hist.wrecks = Math.round(d.hist.starts * (0.02 + 0.14 * d.pers.reck * (1 - 0.7 * d.talent.symp)) * r.range(0.5, 1.3));
    d.hist.titles = d.hist.wins > 25 && r.chance(0.5) ? r.int(1, 3) : 0; d.from = w.season - d.hist.seasons; d.econ.money += Math.round(d.hist.wins * r.range(100, 500));
    const past = Math.min(3, Math.floor(yrs / 6 * r.next() * 2)), U = usedSet(w); for (let k = 0; k < past; k++) d.hist.employers.push({ team: shopName(w.seed, d.id + 'x' + k, U), from: d.from + k * 12, to: d.from + k * 12 + r.int(3, 11), shut: true });
    d.econ.wage = wageOf(d);
  }
  const made = w.drivers.slice(first), hired = made.filter((d) => !d.boat).sort((a, b) => skillOf(b) - skillOf(a));
  for (const d of hired) { const t = openTeams(w).filter((x) => seatsFree(w, x) > 0).sort((a, b) => b.budget - a.budget)[0]; if (t) join(w, d, t); else { d.boat = boatName(w.seed, d.id, usedSet(w), 'race', d.shown); } }
  for (const d of made) if (d.hist.seasons > 2 && r.chance(0.55)) { const o = r.pick(made.filter((x) => x !== d && x.hist.seasons > 2 && Math.abs(x.born - d.born) < 12 * YEAR)); if (o) rivals(d, o); }
}
/** A saved world, made ready to step again. */
export function loadWorld(o) { return o && o.v === 2 && Array.isArray(o.drivers) && Array.isArray(o.used) ? live(o) : null; }

/** What a driver's boat is worth this season, 0 to 1: the shop's money and mechanics, or their own pocket. */
function boatWorth(w, d) {
  const t = teamOf(w, d); if (t) return clamp(t.budget + 0.03 * Math.min(3, t.mech.length) + (d.eng === t.pref ? 0.05 : -0.03));
  return clamp(0.15 + Math.min(0.55, d.econ.money / 40000) + (d.eng === 'scrap' ? 0.06 : 0));
}

/** One season: eight meetings, then the winter, when everybody decides what to do with themselves. Returns the season's standings. */
export function stepSeason(w, opts = {}) {
  live(w); w.season++; const days = opts.days === undefined ? SEASON_DAYS : opts.days, yr = days / YEAR; if (!opts.keepDay) w.day += days; /* joined to a career, the career's calendar is the day */
  const target = opts.target === undefined ? TARGET : opts.target, age0 = new Map(w.drivers.map((d) => [d.id, Math.floor((w.day - days - d.born) / YEAR)]));
  // d.real: somebody whose results come from real races (src/river.js). They are not in this ledger at all: no draw is made for them.
  const r = new RNG(hash32(w.seed, 'season', w.season)), field = w.drivers.filter((d) => d.status === 'racing' && !d.real);
  const S = new Map(field.map((d) => [d.id, { d, pts: 0, wins: 0, wrecks: 0, worth: boatWorth(w, d), skill: skillOf(d), form: r.range(-0.14, 0.14) /* a good season or a bad one: the boat suits the water, or it does not */ }])), pairs = new Map();
  for (const t of openTeams(w)) t.anger = 0;

  for (let m = 1; m <= MEETINGS; m++) {
    const run = [];
    for (const d of field) {
      const s = S.get(d.id), t = teamOf(w, d); d.hist.starts++;
      if (t) d.econ.money += d.econ.wage; else d.econ.money -= Math.round(220 + 700 * s.worth); // a hired driver is paid to turn up; an owner pays to
      const pw = 0.02 + 0.16 * d.pers.reck * (1 - 0.7 * d.talent.symp) + (d.eng === 'boost' ? 0.03 : d.eng === 'scrap' ? 0.02 : d.eng === 'diesel' ? -0.01 : 0);
      if (r.chance(pw)) {
        s.wrecks++; d.hist.wrecks++; const bill = Math.round(500 + 3500 * s.worth * r.next());
        if (t) t.anger++; else d.econ.money -= bill;
        if (r.chance(0.18 * d.pers.reck) && field.length > 1) { const o = r.pick(field.filter((x) => x !== d)); S.get(o.id).hit = m; rivals(d, o); if (r.chance(0.5)) note(o, w, `collected by ${d.shown} at meeting ${m}.`); }
        continue;
      }
      run.push({ s, score: 0.55 * s.worth + 0.45 * s.skill + s.form + r.range(-1, 1) * (0.36 - 0.16 * d.talent.cons) + 0.03 * d.talent.nerve * r.next() });
    }
    const order = run.filter((x) => x.s.hit !== m).sort((a, b) => b.score - a.score);
    order.forEach((x, i) => { x.s.pts += POINTS[i] || 0; if (!x.s.d.team) x.s.d.econ.money += PRIZE[i] || 0; else if (i < 3) x.s.d.econ.money += Math.round((PRIZE[i] || 0) * 0.15); });
    if (order[0]) { order[0].s.wins++; order[0].s.d.hist.wins++; }
    if (order[1]) { const k = [order[0].s.d.id, order[1].s.d.id].sort().join('|'); pairs.set(k, (pairs.get(k) || 0) + 1); }
  }

  // ---- the table
  const table = [...S.values()].sort((a, b) => b.pts - a.pts || b.wins - a.wins || (a.d.id < b.d.id ? -1 : 1));
  table.forEach((s, i) => { s.place = i + 1; const d = s.d; d.hist.seasons++; if (!d.hist.best || s.place < d.hist.best) d.hist.best = s.place; d.bad = s.place > table.length * 0.75 ? d.bad + 1 : 0; });
  if (table[0] && !opts.backRiver) { const c = table[0].d, t = teamOf(w, c); c.hist.titles++; c.keep = true; if (t) t.titles++; w.champs.push({ s: w.season, id: c.id, name: c.shown, pts: table[0].pts, boat: t ? t.boat : c.boat }); if (w.champs.length > 60) w.champs.shift();
    say(w, `${c.shown.toUpperCase()} IS CHAMPION OF THE RIVER, season ${w.season}, on ${t ? t.boat : c.boat}: ${table[0].wins} wins, ${table[0].pts} points.`); note(c, w, 'champion of the river.'); }
  if (table[0] && opts.backRiver) { const c = table[0].d; c.hist.back = (c.hist.back || 0) + 1; say(w, `Back-river: ${c.shown} was the best of the boats outside the championship, on ${teamOf(w, c) ? teamOf(w, c).boat : c.boat}.`); }
  for (const [k, n] of pairs) if (n >= 3) { const [a, b] = k.split('|').map((id) => S.get(id).d); if (!a.hist.rivals.includes(b.id)) say(w, `${a.shown} and ${b.shown} finished first and second ${n} times. They no longer share a pier.`); rivals(a, b); }
  const worst = table.filter((s) => s.wrecks >= 3).sort((a, b) => b.wrecks - a.wrecks)[0]; if (worst) say(w, `${worst.d.shown} wrecked ${worst.wrecks} times in eight meetings${worst.d.team ? ', none of them on a boat they owned' : ''}.`);

  // ---- the winter. Mechanics and shops first, then everybody who raced.
  for (const d of w.drivers) if (d.status === 'mechanic' && !d.real && r.chance((ageOf(w, d) > 60 ? 0.15 + 0.03 * (ageOf(w, d) - 60) : 0.04) * yr)) { const t = teamOf(w, d); if (t) t.mech = t.mech.filter((x) => x !== d.id); d.status = 'retired'; d.team = null; d.outDay = w.day; d.fate = r.pick(FATE_RETIRED); note(d, w, 'put the spanners down.'); }
  for (const t of openTeams(w)) {
    if (t.champ) continue; /* a real championship crew: its money is the championship's own, and it does not fold here */
    t.budget = r2(clamp(t.budget + (0.55 - t.budget) * 0.1 + r.range(-0.08, 0.08) + /* good years and bad, drifting back towards an ordinary shop's money */ (table.some((s) => s.place <= 3 && s.d.team === t.id) ? 0.04 : 0) - 0.015 * t.anger, 0.15, 1));
    if (t.budget < 0.3 && r.chance(0.25 + 0.05 * t.anger)) {
      t.folded = w.season; say(w, `${t.name} has sold its boat, "${t.boat}". The shop says racing was bad for ${t.name.split(' ').slice(-1)[0].toLowerCase()}.`);
      for (const d of w.drivers) if (d.team === t.id) { if (d.status === 'mechanic') { d.status = 'retired'; d.team = null; d.out = w.season; d.outDay = w.day; d.fate = r.pick(FATE_RETIRED); } else { leave(w, d); d.free = true; note(d, w, `${t.name} folded.`); } }
      t.mech = [];
    }
  }
  const free = w.drivers.filter((d) => d.status === 'racing' && d.free);
  for (const s of table) {
    const d = s.d, age = ageOf(w, d), t = teamOf(w, d); if (d.status !== 'racing' || d.free) continue;
    // what the years and the wrecks do to them
    // the years do this, so it goes by the calendar: a season is about a sixth of a year
    d.talent.rt = r3(clamp(d.talent.rt + yr * (age < 27 ? -0.004 * r.next() : age > 34 ? 0.003 + 0.007 * r.next() : r.range(-0.002, 0.003)), 0.16, 0.5));
    d.talent.cons = r3(clamp(d.talent.cons + yr * (age < 32 ? 0.02 * r.next() : -0.005)));
    d.talent.symp = r3(clamp(d.talent.symp + yr * 0.012 * r.next()));
    d.talent.nerve = r2(clamp(d.talent.nerve - 0.04 * s.wrecks * (1 - d.pers.reck) + (s.wins ? 0.02 : 0)));
    // the winter away from the river: an owner works the ferry and the nets; everybody spends what they have on weddings, lottery tickets and cousins
    if (!t) d.econ.money += Math.round(r.range(3300, 6600)); d.econ.money -= Math.round(1500 + Math.max(0, d.econ.money - 15000) * r.range(0.25, 0.5));
    // retire?
    const pRet = yr * (0.02 + (age >= 38 ? 0.05 + 0.03 * (age - 38) : 0)) + (s.wrecks >= 3 && d.talent.nerve < 0.35 ? 0.12 : 0) + (s.place === 1 && age >= 30 && d.pers.amb < 0.3 ? 0.06 : 0); /* age by the year; a bad fright or a title by the season */
    if (r.chance(pRet)) {
      const why = s.place === 1 ? 'retired as champion' : s.wrecks >= 3 ? `retired after ${s.wrecks} wrecks in a season` : age < 32 ? `walked away from racing at ${age}` : `retired at ${age}`;
      if (!(d.talent.symp > 0.6 && r.chance(0.6) && becomeMechanic(w, d, r, why))) { if (t) leave(w, d); d.status = 'retired'; d.out = w.season; d.outDay = w.day; d.fate = r.pick(FATE_RETIRED); note(d, w, `${why}.`); say(w, `${d.shown} has ${why}${d.boat ? `, and "${d.boat}" is for sale` : ''}. ${d.sex === 'f' ? 'She' : 'He'} now ${d.fate}.`); }
      continue;
    }
    // broke? (only those who pay their own bills can be)
    if (!t && d.econ.money < 0) {
      const sold = d.boat; d.boat = null; d.econ.money = Math.round(r.range(0, 800)); note(d, w, `went broke and sold "${sold}".`);
      if (s.skill > 0.45 && r.chance(0.55)) { d.free = true; free.push(d); say(w, `${d.shown} is broke: "${sold}" went to the prop man. Looking for a seat.`); }
      else if (!(d.talent.symp > 0.55 && becomeMechanic(w, d, r, `went broke and sold "${sold}"`))) { d.status = 'broke'; d.out = w.season; d.outDay = w.day; d.fate = r.pick(FATE_BROKE); say(w, `${d.shown} is broke: "${sold}" went to the prop man. ${d.sex === 'f' ? 'She' : 'He'} ${d.fate}.`); }
      continue;
    }
    if (t) {
      // sacked for the wrecks, or for two bad seasons; or walks out because somebody richer asked
      if (s.wrecks >= 2 + Math.round(3 * t.patience) || d.bad >= 2 + Math.round(2 * t.patience)) { leave(w, d); d.free = true; d.sacked = t.name; free.push(d); note(d, w, `sacked by ${t.name}.`); say(w, `${t.name} has sacked ${d.shown}${s.wrecks >= 2 ? ` after ${s.wrecks} wrecks` : ', for being slow'}.${d.pers.temper === 'explosive' || d.pers.temper === 'vengeful' ? ' Words were said.' : ''}`); continue; }
      if (s.place <= table.length / 3 && d.pers.amb > d.pers.loyal + r.range(-0.1, 0.3)) {
        const up = openTeams(w).filter((x) => !x.champ && x.budget > t.budget + 0.08).sort((a, b) => b.budget - a.budget).find((x) => seatsFree(w, x) > 0 || table.some((o) => o.d.team === x.id && o.d.status === 'racing' && !o.d.free && o.place > s.place + 4));
        if (up) { if (seatsFree(w, up) <= 0) { const out = table.filter((o) => o.d.team === up.id && o.d.status === 'racing' && !o.d.free).sort((a, b) => b.place - a.place)[0].d; leave(w, out); out.free = true; out.sacked = up.name; free.push(out); note(out, w, `dropped by ${up.name} for ${d.shown}.`); rivals(out, d); }
          leave(w, d); join(w, d, up); note(d, w, `left ${t.name} for ${up.name}.`); say(w, `${d.shown} has left ${t.name} for ${up.name}, and more money.`); }
      }
    } else if (d.econ.money > 30000 && r.chance(0.2 * d.pers.amb)) { /* an owner doing well names a new boat */ const old = d.boat; d.boat = boatName(w.seed, d.id + 's' + w.season, usedSet(w), 'race', d.shown); d.econ.money -= 12000; note(d, w, `replaced "${old}" with "${d.boat}".`); }
    d.econ.wage = wageOf(d);
  }
  // shops come and go
  { const n = openTeams(w).filter((t) => !t.champ).length, min = opts.shops === undefined ? 8 : opts.shops; if (n < min || (n < min + 4 && r.chance(0.12))) { const t = makeTeam(w, r); say(w, `${t.name} has bought a boat, "${t.boat}", and wants a driver.`); } }
  // everyone without a seat, best first: a seat, a boat of their own, the spanners, or the pier
  for (const d of free.sort((a, b) => skillOf(b) - skillOf(a))) {
    delete d.free; const was = d.sacked; delete d.sacked;
    const t = openTeams(w).filter((x) => !x.champ && seatsFree(w, x) > 0 && x.name !== was).sort((a, b) => b.budget - a.budget)[0];
    if (t && r.chance(0.35 + 0.6 * skillOf(d))) { join(w, d, t); note(d, w, `signed for ${t.name}.`); say(w, `${d.shown} has a seat at ${t.name}.`); }
    else if (d.econ.money > 6000 && r.chance(0.5)) { d.boat = boatName(w.seed, d.id + 'o' + w.season, usedSet(w), 'race', d.shown); d.econ.money -= 5000; note(d, w, `bought "${d.boat}" and went it alone.`); say(w, `${d.shown} has no seat, so has bought a boat: "${d.boat}".`); }
    else if (!(d.talent.symp > 0.5 && r.chance(0.6) && becomeMechanic(w, d, r, 'found no seat'))) { d.status = 'broke'; d.out = w.season; d.outDay = w.day; d.fate = r.pick(FATE_BROKE); note(d, w, 'found no seat.'); }
    d.econ.wage = wageOf(d);
  }
  // the new idiots
  const racing = () => w.drivers.filter((d) => d.status === 'racing' && !d.real).length, want = clamp(target - racing() + r.int(0, 1), 0, 10);
  for (let i = 0; i < want; i++) {
    const late = r.chance(0.08), age = late ? r.int(45, 63) : r.int(15, 24), seat = openTeams(w).filter((x) => !x.champ && seatsFree(w, x) > 0).sort((a, b) => a.budget - b.budget)[0], owner = !seat || r.chance(0.65);
    const d = makeDriver(w, r, { age, owner, inherit: owner && r.chance(0.85), rookie: true });
    if (!owner) { join(w, d, seat); say(w, `New this season: ${d.shown} (${age}) of ${d.home}, apprenticed to ${seat.name}.`); }
    else say(w, `New this season: ${d.shown} (${age}) of ${d.home}, ${late ? 'who should know better, ' : ''}with ${d.heir ? `"${d.boat}", left by ${d.heir}` : `"${d.boat}"`}. ${PREFS[engOf(d)].name}.`);
  }
  // the river renames people as they age, and forgets the long gone
  for (const d of w.drivers) if ((d.status === 'racing' || d.status === 'mechanic') && !d.fixedName && age0.has(d.id)) { const a = ageOf(w, d), b = age0.get(d.id); if ([26, 42, 60].some((T) => b < T && a >= T)) { const n = agedName(w.seed, d.id, d.nick, d.shown, a, usedSet(w), d.sex); if (n !== d.shown) { d.was.push(d.shown); d.shown = n; } } }
  const keep = []; for (const d of w.drivers) { if (!d.keep && (d.status === 'retired' || d.status === 'broke') && d.outDay !== null && w.day - d.outDay > 8 * YEAR) { w.names[d.id] = d.shown; w.gone++; } /* d.keep: founders and champions stay on the books for good */ else keep.push(d); } w.drivers = keep;
  return table.map((s) => ({ id: s.d.id, name: s.d.shown, place: s.place, pts: s.pts, wins: s.wins, wrecks: s.wrecks }));
}

/** Counts for a header or a check. */
export function census(w) {
  const c = { season: w.season, day: w.day, racing: 0, mechanic: 0, retired: 0, broke: 0, owners: 0, hired: 0, teams: openTeams(w).length, forgotten: w.gone, names: w.used.length };
  for (const d of w.drivers) { c[d.status]++; if (d.status === 'racing') { if (d.team) c.hired++; else c.owners++; } }
  return c;
}

/** Put somebody in a boat: [weight, skill, nerve, steadiness, care for engines]. The race reads these five and nothing else about them. */
export const seatIn = (sp, v) => { [sp.driverMass, sp.skill, sp.reckless] = v; sp.steady = v[3] === undefined ? 0.7 : v[3]; sp.care = v[4] === undefined ? 0.5 : v[4]; return sp; };
