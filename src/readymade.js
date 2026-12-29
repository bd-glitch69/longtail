// What other people have built and want to sell: whole engines, exhausts that fit the engine you have, and used hulls. (Career only.) Every few days the stock turns over, drawn from the day number and
// nothing else, so it is the same whenever you look. They are sensible: put together by somebody who wanted them to last, out of the same pieces and pipes the workshop has, and priced below what the work
// would cost you to order. Now and then something comes out of a factory's back door that is none of those things.
//
// Nothing here decides a race: a bought engine is an ordinary engine with ordinary changes (src/engine-mods.js), and it can be taken apart, mended and sold like any other.
import * as C from './career.js';
import { RNG, hash32 } from './rng.js';
import { cleanMods, costOf, exhaustPlan, exhaustWeight as kgOf, modded, recipeOf, shape, whole, wild, words, writeExhaust } from './engine-mods.js';
import { like, make, read, write, DIALS } from './hullwork.js';

export const TURN = 4; // days a stock lasts
export const weekOf = (c) => Math.floor((Math.max(1, c.day) - 1) / TURN), daysLeft = (c) => TURN - (Math.max(1, c.day) - 1) % TURN;
const SELLERS = ['Old Boonmee at the ice pier', 'the Lat Phrao machine shop', 'a widow in Nonthaburi', 'Kittisak, who is getting married', 'the technical college', 'two cousins from Ang Thong', 'a mechanic at the bus depot', 'the back of Wat Tha Mai fair', 'a man called Jeep', 'the Samut Prakan breakers', 'Mae Noi\'s garage', 'somebody\'s brother-in-law'];
const WHY = ['Built for a boat that was never finished.', 'He says it was only raced on Sundays.', 'Taken out to make room for a bigger one.', 'She wants the shed back.', 'Comes with a tin of spare bolts.', 'Runs well. Smells of fish.', 'Sold because of the neighbours.', 'The paperwork is a drawing of the engine.'];
/** What sensible people build. Each is tried on the engine; what does not fit it falls away. */
const PLANS = [
  ['Fast road', { cam: 'road', exh: 'tubes', intake: 'long' }], ['Club racer', { cam: 'race', exh: 'tuned', rods: 'hbeam', intake: 'stacks' }], ['Built for boost', { pist: 'low', rods: 'hbeam', rad: 'big', pump: 'flow' }],
  ['Bored and balanced', { bore: 8, rods: 'hbeam', head: 'port', exh: 'tuned' }], ['Long-stroke', { stroke: 8, cam: 'tow', rods: 'iron', exh: 'tubes' }], ['Light', { mat: 'alloy', fly: 'none', rods: 'hbeam', cam: 'road' }],
  ['Distance engine', { rad: 'twin', pump: 'elec', oil: 'one', pist: 'slug', duct: 'tin' }], ['Top-end', { head: 'multi', cam: 'race', exh: 'mega', rods: 'hbeam', oil: 'one' }], ['Workhorse', { cam: 'tow', pist: 'slug', rods: 'iron', fly: 'barn' }], ['Methanol', { fuel: 'meth', rods: 'hbeam', cam: 'road', oil: 'one' }], ['Fettled', { head: 'port', spark: 'rail', exh: 'tubes', rad: 'big' }],
];
const r100 = (x) => Math.max(100, Math.round(x / 100) * 100), pick = (r, L) => L[Math.floor(r.next() * L.length)];
const pieces = (id, m, price, one) => Object.keys(m).reduce((n, k) => n + costOf(id, k, m[k], price, m, undefined, one), 0);

function engineAt(r) {
  const ids = Object.keys(C.ENGINES).filter((id) => recipeOf(id) && C.ENGINES[id].price <= 90000);
  for (let n = 0; n < 40; n++) { const id = pick(r, ids), e = C.ENGINES[id], p = pick(r, PLANS), m = cleanMods(id, p[1]); if (!m || Object.keys(m).length < 2) continue; const x = modded(e, id, m, false); if (x.strength < 1.15 || x.engineKw < e.engineKw * 0.9) continue;
    const wear = [0, 0, 0.08, 0.15, 0.25][Math.floor(r.next() * 5)], worth = e.price + 0.8 * pieces(id, m, e.price); return { kind: 'engine', base: id, mods: m, wear, plan: p[0], price: r100(worth * (0.82 + 0.25 * r.next()) * (1 - 0.8 * wear)), kw: x.engineKw, kg: x.engineMass, strength: x.strength, redline: x.redline }; }
  return null;
}
/** From a factory's test shed. Big, strong enough to start, and nobody's idea of sensible. */
function factoryAt(r) {
  const ids = Object.keys(C.ENGINES).filter((id) => recipeOf(id) && C.ENGINES[id].engineKw >= 140); let best = null;
  for (let n = 0; n < 60; n++) { const id = pick(r, ids), e = C.ENGINES[id], m = wild(id, () => r.next()); if (!m) continue; delete m.exh; const x = modded(e, id, m, false); if (x.strength < 1.05 || x.engineMass > 700 || x.engineKw < 420) continue; if (!best || x.engineKw / x.engineMass > best.kw / best.kg) best = { kind: 'engine', base: id, mods: m, wear: +(0.05 + 0.2 * r.next()).toFixed(2), plan: 'Works', works: true, price: r100((e.price + pieces(id, m, e.price, true)) * 0.8), kw: x.engineKw, kg: x.engineMass, strength: x.strength, redline: x.redline }; }
  return best;
}
const MADE = [['tubes', 'Long tubes'], ['tuned', 'Race pipes'], ['mega', 'Megaphones'], ['stub', 'Stubs']];
/** An exhaust for one engine as it now is: a shop's pattern with somebody's own ideas about where it should point. */
function pipesAt(r, rid, mods, price) {
  const m = { ...(mods || {}) }; delete m.exh; const w = whole(rid, m), [k, name] = pick(r, MADE), d = JSON.parse(JSON.stringify(exhaustPlan(k, w))), by = Math.round((r.next() - 0.5) * 8), up = Math.round((r.next() - 0.4) * 8);
  d.o.forEach((p) => { p.dir = (p.dir + by + 36) % 36; p.rise = Math.max(1, p.rise + up); }); for (const f of ['h', 'c', 't']) d['f' + f] = Math.floor(r.next() * 4); const metal = r.next() < 0.3 ? 1 : 0; d.mat = metal; d.h.forEach((p) => { p.mat = metal; });
  const v = (cleanMods(rid, { ...m, exh: writeExhaust(d) }) || {}).exh; return v ? { kind: 'exh', for: rid, code: v, name, price: r100(costOf(rid, 'exh', v, price, m) * (0.65 + 0.2 * r.next())), kg: kgOf(d, w) * w.pair } : null;
}
function hullAt(r) {
  const ids = Object.keys(C.HULLS), h = C.HULLS[pick(r, ids)], d = like('hull', { ...h, hullMat: h.mat }), add = (k, a, b) => { d[k] = Math.max(0, Math.min(DIALS.hull[k].max, d[k] + a + Math.floor(r.next() * (b - a + 1)))); };
  add('len', -2, 3); add('beam', -1, 2); add('side', -1, 3); add('skin', -2, 6); if (r.next() < 0.4) d.ribs = 2; const work = write('hull', d), p = make('hull', read('hull', work)), wear = [0, 0.1, 0.2, 0.35][Math.floor(r.next() * 4)]; return { kind: 'hull', work, wear, part: p, price: r100(p.price * (0.26 + 0.12 * r.next()) * (1 - 0.7 * wear)) };
}
/** Now and then the breakers have a tired old engine out of a working boat, which nobody sells new (career.js: BARN). As it came out, or with one thing somebody did to it years ago. */
const YARD = [null, null, null, { fly: 'barn' }, { rad: 'twin' }, { pist: 'slug' }, { exh: 'stub' }];
function yardAt(r) {
  const id = pick(r, Object.keys(C.barn('engine'))), e = C.ENGINES[id], m = cleanMods(id, pick(r, YARD)), x = modded(e, id, m, false), wear = [0.12, 0.2, 0.3, 0.4][Math.floor(r.next() * 4)];
  return { kind: 'engine', base: id, mods: m || {}, wear, yard: true, name: e.name, price: r100((e.price + 0.5 * pieces(id, m || {}, e.price)) * (0.52 + 0.18 * r.next()) * (1 - 0.6 * wear)), kw: x.engineKw, kg: x.engineMass, strength: x.strength, redline: x.redline };
}
/** Everything on offer to this career today. got: what of it you have already bought. */
export function stock(c) {
  const wk = weekOf(c), out = [], put = (x, i) => { if (!x) return; const r = new RNG(hash32('ready who', wk, i)); out.push(Object.assign(x, { key: wk + "." + i + (x.for ? "." + x.for : ""), who: pick(r, SELLERS), why: pick(r, WHY) })); };
  for (let i = 0; i < 4; i++) put(engineAt(new RNG(hash32('ready engine', wk, i))), i);
  { const r = new RNG(hash32('ready works', wk)); if (r.next() < 0.22) { const x = factoryAt(r); put(x, 9); if (x) { x.who = 'a gate at the back of a factory'; x.why = 'No paperwork, no questions, no guarantee. It was on a test bed last month.'; } } }
  { const r = new RNG(hash32('retired marine engine', wk)); if (r.next() < 0.3) { const x = yardAt(r); put(x, 12); x.who = pick(r, ['the Samut Prakan breakers', 'the scrapyard at Khlong Toei', 'a salvage barge off Paknam']); x.why = pick(r, ['Forty years in a tug. The tug has gone; this has not.', 'It ran a ferry until the neighbours wrote to the ministry.', 'Four men and a crane to move it, and all four are deaf.', 'Comes with the bolts it was sitting on. It leaks a little: that is how you know there is oil in it.']); } }
  const rid = C.recipeId(c.engine); if (rid) for (let i = 0; i < 3; i++) put(pipesAt(new RNG(hash32('ready pipes', wk, i, rid)), rid, C.modsOf(c), C.ENGINES[c.engine].price), 20 + i);
  for (let i = 0; i < 2; i++) put(hullAt(new RNG(hash32('ready hull', wk, i))), 40 + i);
  const got = (c.ready && c.ready.wk === wk && Array.isArray(c.ready.got) && c.ready.got) || []; return out.filter((x) => !got.includes(x.key));
}
export const nameOf = (x) => (x.yard ? x.name : x.kind === 'engine' ? `${x.plan} ${shape(x.base, x.mods)}` : x.kind === 'exh' ? `${x.name}, made by hand` : `Used ${x.part.name.replace(/^./, (q) => q.toLowerCase())}`).slice(0, 40);
export const insideOf = (x) => (x.kind === 'engine' ? (x.yard ? `${shape(x.base, x.mods)}, two-stroke diesel, blower built in. ` : '') + (words(x.base, x.mods).join(', ').replace(/^./, (q) => q.toUpperCase()) || 'As it came out of the boat.') : x.kind === 'hull' ? x.part.note.replace('Made to measure. ', '') : `${x.kg.toFixed(0)} kg. Fits the engine you have as it stands.`);
/** Put it on this boat (the real one, or a copy to look at). */
function put(c, x) {
  if (x.kind === 'exh') { const id = c.engine, m = cleanMods(x.for, { ...(C.modsOf(c) || {}), exh: x.code }); c.mods = { ...(c.mods || {}), [id]: m }; c.modBox = { ...(c.modBox || {}), [id]: { ...((c.modBox || {})[id] || {}), ['exh:' + m.exh]: 1 } }; return; }
  if (x.kind === 'hull') { const id = C.takeIn(c, 'hull', { ...x.part, name: nameOf(x), price: x.price }); c.wearHull = { ...(c.wearHull || {}), [id]: x.wear }; return; }
  const e = C.ENGINES[x.base], id = C.takeIn(c, 'engine', { ...JSON.parse(JSON.stringify(e)), name: nameOf(x), snd: x.base, note: `Bought from ${x.who}. ${x.why}` });
  c.mods = { ...(c.mods || {}), [id]: { ...x.mods } }; c.modBox = { ...(c.modBox || {}), [id]: Object.fromEntries(Object.entries(x.mods).map(([k, v]) => [k + ':' + v, 1])) }; c.engDmg = { ...(c.engDmg || {}), [id]: x.wear };
}
/** The boat with it on her, to look at and listen to. Nothing is bought. */
export function tryReady(c, x) { const n = Object.assign({}, c, { tune: { ...c.tune }, owned: Object.fromEntries(Object.entries(c.owned).map(([k, L]) => [k, L.slice()])), custom: Object.fromEntries(Object.entries(c.custom || {}).map(([k, o]) => [k, { ...o }])) }); put(n, x); return n; }
export const cantBuy = (c, x) => (x.kind === 'hull' && c.hullBroken ? 'Mend the wrecked hull before you take her off the slip.' : x.kind === 'exh' && C.onLoan(c, 'engine', c.engine) ? 'The engine on your boat is on loan. Its owners would like it back as it was.' : c.money < x.price ? `${(x.price - c.money).toLocaleString()} ฿ short` : '');
export function buyReady(c, key) {
  const x = stock(c).find((q) => q.key === key); if (!x || cantBuy(c, x)) return false; c.money -= x.price; put(c, x); C.clampTune(c);
  const wk = weekOf(c); c.ready = { wk, got: [...((c.ready && c.ready.wk === wk && c.ready.got) || []), x.key] }; c.log.push(`Bought from ${x.who} for ${x.price.toLocaleString()} baht: ${nameOf(x)}.`); return x;
}
