// The fishing career around the water: the save, the law, licences, the market, the journal, remembered fish, and the weekly match.
import { hash32, RNG } from '../../src/rng.js';
import { WATERS, waterById, envOf, dateOf } from './world.js';
import { makePop, stepPop, takeFish, speciesIn } from './pop.js';
import { drawSwim, stageOf, individual } from './fish.js';
import { createSession, step, pilot } from './swim.js';
import { kitOf, BAITS, LINES, HOOKS } from './tackle.js';
import { weightG, BEH } from './catalogue.js';
export const SAVE_KEY = 'longtail-fishing', VERSION = 1;
export function newGame(seed) {
  return { v: VERSION, seed, day: 1, hour: 6, money: 600, water: 'cp-mill-reach',
    owned: { rod: ['pole', 'light'], reel: ['small'], line: ['n1', 'n4'], hook: ['h26', 'h12'], float: ['f05', 'f2'], weight: ['w10'], net: false, traps: [] },
    bait: { bran: 12, worm: 12, bloodworm: 12, live: 0 }, kit: { rod: 'light', reel: 'small', line: 'n4', hook: 'h12', float: 'f2', weight: 'w10', bait: 'worm', rig: 'float', depthSet: 1.5 },
    licences: {}, tickets: {}, traps: {}, at: {}, pops: {}, known: {}, taken: {}, keepnet: [], journal: { species: {}, log: [] }, records: {}, matches: [], stats: { caught: 0, released: 0, sold: 0, recaptures: 0 } };
}
/** Old saves are brought forward here, one version at a time. Nothing is ever thrown away. */
export function migrate(g) { if (!g || typeof g !== 'object') return null; if (!g.owned || !g.journal || !g.kit || !g.bait || !g.stats) return null; if (!g.v) g.v = 1; if (!g.matches) g.matches = []; if (!g.records) g.records = {}; if (!g.taken) g.taken = {}; if (!g.known) g.known = {}; if (!g.tickets) g.tickets = {}; if (!g.traps) g.traps = {}; if (!g.owned.traps) g.owned.traps = []; if (!g.at) g.at = {}; if (!waterById(g.water)) g.water = 'cp-mill-reach'; return g; }
/** The catalogue grew or changed since this save was made: count each water's fish afresh, so the new kinds are in it. Remembered fish, the journal and the records are untouched. */
export function syncCatalogue(g, rows) { const key = rows.length + ':' + WATERS.length + ':' + hash32(rows.map((r) => r.id).join()); if (g.cat !== key) { g.pops = {}; g.cat = key; } }
/** Go to another water: the fare, and the hours on the road. */
export function travel(g, id) { const w = waterById(id), from = waterById(g.water); if (!w || !w.open || id === g.water) return false; const fare = Math.max(w.fare, from.fare), hours = Math.max(w.hours, from.hours); if (g.money < fare) return false; g.money -= fare; g.water = id; if (hours >= 8 || g.hour + hours > 23.5) return 'night'; g.hour += hours; return true; } // a long journey is the night bus: the caller turns the day over
/** A pay pond's day ticket: bought once a day. Returns what was charged, or -1 if it cannot be afforded. */
export function dayTicket(g) { const w = waterById(g.water); if (!w.fee || g.tickets[w.id] === g.day) return 0; if (g.money < w.fee) return -1; g.money -= w.fee; g.tickets[w.id] = g.day; return w.fee; }

// ---------------------------------------------------------------- the law and the licences
// Game licences. Mildly unreal on purpose: Thailand has no such ladder. What is real is kept real: protected fish go back, and the closed season's rules.
export const LICENCES = [
  { id: 'predator', name: 'Predator permit', price: 400, days: 365, note: 'Snakeheads, featherbacks, wallago and the big catfishes may be kept, sold and entered in the records.' },
  { id: 'specimen', name: 'Specimen permit', price: 1500, days: 365, note: 'Fish that grow past twenty kilos may be weighed for the records and kept.' },
  { id: 'heritage', name: 'Heritage angler\'s card', price: 5000, days: 365, need: 12, note: 'The great protected fish may be weighed, photographed and entered in the records. They still go back, every one.' },
];
export const holds = (g, lic) => lic === 'none' || (g.licences[lic] || 0) >= g.day;
/** What may be done with this fish, here, today, taken this way. */
export function ruling(g, sp, env, how) {
  const why = []; let mustRelease = false, certified = true; const water = waterById(g.water);
  if (water.stocked) return { mustRelease: true, certified: true, pond: true, why: ['The pond\'s rule: every fish goes back.'] };
  if (sp.protected) { mustRelease = true; why.push('Protected: it goes back.'); }
  if (!holds(g, sp.licence)) { mustRelease = true; certified = false; why.push(`No ${LICENCES.find((l) => l.id === sp.licence).name.toLowerCase()}: it goes back, and it cannot stand as a record.`); }
  if (!sp.native && !mustRelease) why.push('An introduced fish. The fisheries station pays 15 baht for each one you do not put back.');
  return { mustRelease, certified, why };
}
/** Is this way of fishing allowed today? The closed season bans the big nets; rod and line and a small lift net stay legal. */
export const methodAllowed = (method, env) => method === 'castnet' || method === 'gillnet' ? !env.closed : true;

// ---------------------------------------------------------------- days, water, fish
export function popOf(g, water, rows) { if (!g.pops[water.id]) g.pops[water.id] = makePop(water, rows, g.seed); return g.pops[water.id]; }
export function envNow(g) { return envOf(waterById(g.water), g.day, g.seed); }
export function nextDay(g, rows, byId) { g.day++; g.hour = 6; for (const id in g.pops) stepPop(g.pops[id], waterById(id), byId, envOf(waterById(id), g.day, g.seed)); const wk = Math.floor((g.day - 1) / 7); for (const u in g.taken) if (g.taken[u] < wk - 1) delete g.taken[u]; if (rows && rows.length) ordersOf(g, rows); /* the week's orders exist whether or not the market has been looked at */ }
/** Start fishing: who is in the swim, and the session. who names the angler, so that each competitor has their own stretch of the same water. */
export const swimOf = (g, water) => water.swims[(g.at && g.at[water.id]) || 0] || water.swims[0];
export function openSession(g, rows, byId, kitIds, who, hour, ensure) {
  const water = waterById(g.water), env = envNow(g), pop = popOf(g, water, rows), mine = who === 'you', swim = mine && !ensure ? swimOf(g, water) : water.swims[0]; // a match is fished from the pegs at the first swim
  const fish = drawSwim({ seed: hash32(g.seed, who), water, pop, byId, env, day: g.day, known: mine ? g.known : {}, taken: mine ? g.taken : {}, size: 60, ensure, swim });
  const have = new Set(fish.map((f) => f.uid)), late = drawSwim({ seed: hash32(g.seed, who, 'late'), water, pop, byId, env, day: g.day, known: {}, taken: mine ? g.taken : {}, size: 90, swim }).filter((f) => !have.has(f.uid)); // fish that are elsewhere in the water now and come into the swim during the day
  const r = new RNG(hash32('traffic', g.seed, g.day, water.id)), traffic = [], gap = water.boats === undefined ? 4 : water.boats; if (gap > 0) for (let t = r.next() * 900; t < 6 * 3600; t += (400 + r.next() * 1500) * 4 / gap) traffic.push({ t, loud: 0.3 + 0.7 * r.next() }); // longtails going by
  return createSession({ seed: hash32(g.seed, g.day, who, Math.round(hour * 60)), water, swim, env, hour, byId, fish, kit: kitOf(kitIds), traffic, late });
}

// ---------------------------------------------------------------- a catch: journal, memory, keepnet
/** Enter a catch. choice: 'release', 'keep' or 'bait'. Returns what was written, for the screen. */
export function enterCatch(g, c, byId, choice) {
  const sp = byId[c.f.sp], f = c.f, env = envNow(g), rule = ruling(g, sp, env, c.how), water = waterById(g.water); if (rule.mustRelease) choice = 'release';
  const before = g.known[f.uid], j = g.journal.species[sp.id] || (g.journal.species[sp.id] = { n: 0, first: g.day, best: null });
  const entry = { day: g.day, hour: Math.round(c.hour * 100) / 100, sp: sp.id, cm: Math.round(f.cm * 10) / 10, g: Math.round(f.g * 10) / 10, uid: f.uid, water: water.id, swim: swimOf(g, water).id, how: c.how, kit: c.kit, kept: choice, certified: rule.certified, again: before ? before.n : 0 };
  rodCatches(g); if (c.how !== 'trap') g.stats.rod++; /* counted before this catch goes in the log */
  j.n++; g.stats.caught++; let pb = false, record = false;
  if (!j.best || f.g > j.best.g) { j.best = { g: entry.g, cm: entry.cm, day: g.day, uid: f.uid, certified: rule.certified }; pb = j.n > 1; }
  if (rule.certified && (!g.records[sp.id] || f.g > g.records[sp.id].g)) { g.records[sp.id] = { g: entry.g, cm: entry.cm, day: g.day, by: 'you' }; record = true; }
  g.journal.log.unshift(entry); if (g.journal.log.length > 500) g.journal.log.length = 500;
  if (choice === 'release') { g.known[f.uid] = { sp: sp.id, cm: entry.cm, day: g.day, water: water.id, n: (before ? before.n : 0) + 1, first: before ? before.first : g.day, look: f.look }; g.stats.released++; if (before) g.stats.recaptures++; }
  else { delete g.known[f.uid]; g.taken[f.uid] = Math.floor((g.day - 1) / 7); { const p = g.pops[water.id]; if (p) takeFish(p, sp.id, stageOf(sp, f.cm)); } if (choice === 'bait') g.bait.live = (g.bait.live || 0) + 1; else g.keepnet.push({ sp: sp.id, g: entry.g, day: g.day }); }
  // The fisheries station pays for the first of each kind you can show them: a gameplay invention, and the reason to go looking for the ones nobody fishes for.
  if (g.orders) { const oc = g.orders.list.find((o) => o.type === 'count'); if (oc && !oc.done && oc.water === water.id && Math.floor((g.day - 1) / 7) + 1 === g.orders.week && !g.orders.seen.includes(sp.id)) g.orders.seen.push(sp.id); }
  const alien = !sp.native && !water.stocked && choice !== 'release' ? 15 : 0;                                    // an introduced fish taken out of wild water: the station pays a little for each (a game invention; the law's concern is with putting them in)
  const bounty = (j.n === 1 ? (sp.protected ? 400 : sp.tier === 'recorded' ? 60 : 40) : 0) + alien; g.money += bounty;
  const count = Object.keys(g.journal.species).length, mile = j.n === 1 ? MILESTONES.find((m) => m.n === count) : null; if (mile) g.money += mile.baht;
  return { entry, rule, pb, record, first: j.n === 1, again: entry.again, choice, bounty, count, mile };
}
/** Something to aim at across the whole catalogue: a name and a payment at each count of kinds in the journal. A game invention. */
export const MILESTONES = [[5, 'Beginner', 100], [10, 'Village angler', 250], [25, 'River hand', 600], [50, 'Naturalist', 1500], [100, 'Collector', 4000], [150, 'Field recorder', 6000], [250, 'Authority', 12000], [400, 'Curator', 25000], [600, 'Living catalogue', 50000], [840, 'Keeper of every fish', 100000]].map(([n, name, baht]) => ({ n, name, baht }));
export const rankOf = (count) => { let r = null; for (const m of MILESTONES) if (count >= m.n) r = m; return r; };
export const nextMile = (count) => MILESTONES.find((m) => m.n > count) || null;
/** The market: by the kilo, less for yesterday's fish. */
export function sellAll(g, byId) { let total = 0; for (const k of g.keepnet) total += byId[k.sp].priceKg * k.g / 1000 * (g.day - k.day > 0 ? 0.6 : 1); total = Math.round(total); g.money += total; g.stats.sold += total; g.keepnet = []; return total; }

// ---------------------------------------------------------------- orders: three things somebody wants this week
// A cook wants a weight of an eating fish, a dealer wants small live fish for tanks, the fisheries station wants kinds counted at one water. Drawn by seed, new every week. All of it gameplay.
export function ordersOf(g, rows) {
  const week = Math.floor((g.day - 1) / 7) + 1; if (g.orders && g.orders.week === week) return g.orders;
  const r = new RNG(hash32('orders', g.seed, week)), wild = WATERS.filter((w) => w.open && w.swims.length && !w.stocked && w.hours < 8 && !w.away), pick = (list) => list[Math.floor(r.next() * list.length)];
  const eat = rows.filter((x) => x.tier !== 'recorded' && !x.protected && x.licence === 'none' && x.commonCm >= 15 && wild.some((w) => speciesIn(w, [x]).length)), tank = rows.filter((x) => x.tier !== 'recorded' && x.maxCm < 15 && !x.protected && wild.some((w) => speciesIn(w, [x]).length));
  const a = pick(eat), kg = Math.max(0.5, Math.round(weightG(a, a.commonCm) / 1000 * (2 + r.next() * 3) * 2) / 2), b = pick(tank), n = 2 + Math.floor(r.next() * 4), w = pick(wild), kinds = 5 + Math.floor(r.next() * 5);
  g.orders = { week, seen: [], list: [
    { type: 'cook', sp: a.id, kg, pay: Math.round(a.priceKg * kg * 3 / 10) * 10 + 100, done: false, text: `The cook at the pier wants ${kg} kg of ${a.en.toLowerCase()}, fresh.` },
    { type: 'tank', sp: b.id, n, pay: 80 * n, done: false, text: `A dealer wants ${n} ${b.en.toLowerCase()} for tanks.` },
    { type: 'count', water: w.id, kinds, pay: 60 * kinds, done: false, text: `The fisheries station wants ${kinds} different kinds recorded at ${w.name} this week. Any way you can catch them.` }] };
  return g.orders;
}
/** What of an order is in hand. */
export function orderHave(g, o) { return o.type === 'cook' ? g.keepnet.filter((k) => k.sp === o.sp && k.day === g.day).reduce((t, k) => t + k.g, 0) / 1000 : o.type === 'tank' ? g.keepnet.filter((k) => k.sp === o.sp).length : (g.orders.seen || []).length; }
export function deliver(g, i) { const o = g.orders.list[i]; if (!o || o.done) return 0; const have = orderHave(g, o); if (have < (o.type === 'cook' ? o.kg : o.type === 'tank' ? o.n : o.kinds)) return 0;
  if (o.type === 'cook') { let need = o.kg * 1000; g.keepnet = g.keepnet.filter((k) => { if (k.sp === o.sp && k.day === g.day && need > 0) { need -= k.g; return false; } return true; }); }
  else if (o.type === 'tank') { let need = o.n; g.keepnet = g.keepnet.filter((k) => { if (k.sp === o.sp && need > 0) { need--; return false; } return true; }); }
  o.done = true; g.money += o.pay; g.stats.orders = (g.stats.orders || 0) + 1; return o.pay; }

// ---------------------------------------------------------------- traps: another way to meet fish
// Set one where you are, baited, and lift it on a later day. What is in it is drawn by seed from the water's numbers: fish of a size to get in, of kinds that go into holes.
// Gameplay rules, not law: how many go in, that a trap empties itself after three nights, and that traps may not be set in the closed season.
export const TRAPS = [
  { id: 'bottle', name: 'Bottle trap', price: 60, bait: 'bran', minCm: 0, maxCm: 9, n: [1, 6], note: 'A plastic bottle with the neck turned in and bran inside. For the smallest fish, the ones no hook will hold.' },
  { id: 'pot', name: 'Bamboo eel pot', price: 350, bait: 'worm', minCm: 9, maxCm: 60, n: [0, 3], note: 'A basket with a funnel mouth, worms inside. For eels, catfish, and whatever else crawls into a hole at night.' },
];
export function setTrap(g, id) { const t = TRAPS.find((x) => x.id === id), env = envNow(g), w = waterById(g.water); if (!t || !g.owned.traps.includes(id) || g.traps[id]) return 'no'; if (w.stocked) return 'Uncle Somchai does not allow traps.'; if (env.closed) return 'No traps in the closed season.'; if (!(g.bait[t.bait] > 0)) return 'It needs ' + BAITS.find((b) => b.id === t.bait).name.toLowerCase() + '.'; g.bait[t.bait]--; g.traps[id] = { water: g.water, day: g.day }; return ''; }
export function liftTrap(g, id, rows, byId) {
  const t = TRAPS.find((x) => x.id === id), at = g.traps[id]; if (!t || !at || at.water !== g.water || g.day <= at.day) return null; delete g.traps[id];
  const water = waterById(g.water), pop = popOf(g, water, rows), r = new RNG(hash32('trap', g.seed, id, at.day, water.id)), out = []; if (g.day - at.day > 3) return out; // left too long: they found their way out
  const w = [], who = []; let tot = 0; for (let k = 0; k < pop.ids.length; k++) { const sp = byId[pop.ids[k]]; if (!sp) continue; const holes = t.id === 'bottle' ? 1 : (sp.zone === 'bed' ? 1 : 0.15) * (0.3 + sp.cover) * (sp.active === 'night' ? 2 : 1);
    for (let st = 0; st < 2; st++) { const x = Math.sqrt(Math.max(0, pop.N[k * 3 + st])) * holes; w.push(x); who.push([sp, st]); tot += x; } }
  const want = t.n[0] + Math.floor(r.next() * (t.n[1] - t.n[0] + 1));
  for (let i = 0; i < 40 && out.length < want && tot > 0; i++) { let u = r.next() * tot, j = 0; while (j < w.length - 1 && u > w[j]) u -= w[j++]; const [sp, st] = who[j], uid = hash32('trapfish', g.seed, id, at.day, i); if (g.known[uid] || g.taken[uid]) continue; const f = individual(uid, sp, st); if (f.cm < t.minCm || f.cm > t.maxCm) continue; out.push({ f, how: 'trap', kit: { rig: 'trap', bait: t.bait }, hour: g.hour }); }
  return out;
}

// ---------------------------------------------------------------- the weekly match
export const ANGLERS = [ // skill is how quickly they see a bite and how well they play a fish; bold is how light a line they will risk. Neither is a bonus to any fish.
  { id: 'somsak', name: 'Uncle Somsak', skill: 0.85, bold: 0.3 }, { id: 'noi', name: 'Noi the ferryman', skill: 0.6, bold: 0.7 }, { id: 'ploy', name: 'Ploy', skill: 0.75, bold: 0.55 },
  { id: 'big', name: 'Big Chai', skill: 0.5, bold: 0.1 }, { id: 'granny', name: 'Granny Bua', skill: 0.9, bold: 0.45 }, { id: 'tum', name: 'Tum', skill: 0.35, bold: 0.9 },
];
export const MATCH = { hours: 1.5, start: 7, entry: 100, prizes: [1500, 700, 300] };
export const matchDay = (day) => (day - 1) % 7 === 6;                       // every seventh day
/** This week's match: the target fish rotates, drawn by seed from what lives in the water and may be kept. */
/** Fish you landed yourself, traps left out. A save from before this was counted is worked out once from its journal. */
export function rodCatches(g) { if (!Number.isFinite(g.stats.rod)) g.stats.rod = g.journal.log.filter((e) => e.how !== 'trap').length; return g.stats.rod; }
/** Whether the bank-side coaching shows: your own choice if you made one, otherwise until you have landed thirty fish yourself. */
export function tipsOn(g) { return g.tips === true || (g.tips !== false && rodCatches(g) < 30); }
export function matchOf(g, rows) { const week = Math.floor((g.day - 1) / 7) + 1, venues = WATERS.filter((w) => w.open && w.swims.length && !w.stocked && w.hours < 8 && !w.away), water = venues[hash32('venue', g.seed, week) % venues.length]; // the venue moves from water to water; the pay pond holds no matches
  const ok = speciesIn(water, rows).filter((s) => !s.protected && s.licence !== 'specimen' && s.tier !== 'recorded');
  const target = ok[hash32('match', g.seed, week) % ok.length]; return { week, day: week * 7, water: water.id, target: target.id, small: target.maxCm < 15 }; }
/** The tackle a competitor brings for a target: sized to the fish, lighter if they are bold. Chosen by the same reasoning a player would use. */
export function kitFor(sp, a) {
  if (sp.maxCm < 15) return { rod: 'pole', reel: null, line: 'n1', hook: 'h26', float: 'f05', weight: 'w10', bait: 'bloodworm', rig: 'float', depthSet: sp.zone === 'surface' ? 0.25 : 0.7 };
  const kg = weightG(sp, sp.commonCm) / 1000, want = Math.max(2, kg * 9 * (1.3 - 0.6 * a.bold)), line = LINES.filter((l) => !l.braid).find((l) => l.lb >= want) || LINES[9];
  const gape = sp.commonCm * 0.6 * BEH[sp.beh].gape, /* a hook the smaller fish of the kind can take */ hook = [...HOOKS].reverse().find((h) => h.w * 1.3 <= gape) || HOOKS[0]; let bait = BAITS[0], best = 0; for (const b of BAITS) { if (b.caught || b.lure) continue; let m = 0; for (const d of sp.diet) m = Math.max(m, b.eats[d] || 0); if (m > best && b.size <= gape * 1.5) { best = m; bait = b; } }
  const rod = line.lb <= 6 ? 'light' : line.lb <= 15 ? 'medium' : 'heavy', reel = line.lb <= 6 ? 'small' : line.lb <= 15 ? 'mid' : 'big';
  return { rod, reel, line: line.id, hook: hook.id, float: line.lb <= 6 ? 'f2' : 'f8', weight: line.lb <= 6 ? 'w10' : 'w30', bait: bait.id, rig: sp.zone === 'bed' ? 'bottom' : 'float', depthSet: sp.zone === 'surface' ? 0.4 : 1.6 };
}
/** The field: every competitor fishes their own session of the same water under the same rules. Advance them with stepField as your own clock runs. */
export function openField(g, rows, byId, m) { const sp = byId[m.target]; return ANGLERS.map((a) => ({ a, mem: { power: 0.35 + 0.4 * new RNG(hash32(a.id, g.day)).next() }, s: openSession(g, rows, byId, kitFor(sp, a), a.id, MATCH.start, m.target), best: 0, n: 0 })); }
export function stepField(field, m, steps) { for (const e of field) { for (let i = 0; i < steps; i++) step(e.s, pilot(e.s, e.mem, e.a.skill)); e.s.events.length = 0; e.best = 0; e.n = 0; for (const c of e.s.catches) if (c.f.sp === m.target) { e.n++; if (c.f.g > e.best) e.best = c.f.g; } } }
/** The result: heaviest single fish of the target species. Prizes paid, the table kept for ever, the match record updated. */
export function settleMatch(g, m, field, yours, byId) {
  const table = field.map((e) => ({ id: e.a.id, name: e.a.name, g: Math.round(e.best * 10) / 10, n: e.n })).concat([{ id: 'you', name: 'You', g: Math.round(yours.best * 10) / 10, n: yours.n }]).sort((x, y) => y.g - x.g || (x.id === 'you' ? 1 : -1));
  const place = table.findIndex((r) => r.id === 'you'), prize = table[place].g > 0 ? MATCH.prizes[place] || 0 : 0; g.money += prize;
  const top = table[0], key = 'match:' + m.target; if (top.g > 0 && (!g.records[key] || top.g > g.records[key].g)) g.records[key] = { g: top.g, day: g.day, by: top.name, week: m.week };
  const rec = { week: m.week, day: g.day, target: m.target, table, place: place + 1, prize }; g.matches.unshift(rec); return rec;
}
