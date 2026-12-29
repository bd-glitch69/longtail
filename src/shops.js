// LONG/TAIL: the shops, what they think of people, and what they will do about it. c.trade in the save.
//
// THREE THINGS ARE KEPT APART. What a shop thinks of a DRIVER (rel, keyed 'who|shop': who is 'you' or a driver in the river's book) goes with the driver.
// A DEAL belongs to a CREW ('you' or a championship crew), with dates, terms and a ledger of every baht the shop has paid. The BOAT keeps its builder and serial.
// So a driver can leave with their name made, the crew keeps its bargain, and a hull sold on carries its history and nobody's endorsement.
//
// Evidence comes only from races and test passes that were run (career.js raceNote, and the championship's own placings). Nothing here changes a race: a shop pays bills
// and lends or gives real parts, which src/sim.js treats like any others. Every draw is from a named seed and a day, so asking twice changes nothing.
// The weights, limits and percentages are invented.
import * as C from './career.js';
import * as CH from './champ.js';
import * as RV from './river.js';
import { SHOPS, SPECIALS, shopById, yardOf, KIND_WORDS } from './shopdata.js';

const YOU = 'you', clamp = (x, a, b) => Math.max(a, Math.min(b, x)), r2 = (x) => Math.round(x * 100) / 100, baht = (n) => Math.round(n).toLocaleString() + ' ฿';
export const LEVELS = ['a stranger', 'knows you', 'trusts you', 'one of its own'], LEVEL_AT = [0, 2, 5, 9];
export const FORM_HALF = 45; // days for recent form to fade by half. Roots (agreements kept) do not fade.
const partOf = (kind, id) => C.TABLES[kind][id] || {}, KINDS4 = { hull: ['hull'], engine: ['engine'], prop: ['prop'], machine: ['shaft', 'gearbox'] };
/** The shop that made a part, when anybody knows. */
export function makerOf(kind, id) { const r = partOf(kind, id); if (r.shop) return r.shop; if (kind === 'hull') { const y = yardOf(id); return y ? y.id : null; } const s = SPECIALS.find((x) => x.kind === kind && x.id === id); return s ? s.shop : null; }

export function newTrade(c) {
  const fresh = c.day <= 1 && !c.wins && !c.losses;
  return { v: 1, since: c.day, day: c.day - 1, fresh, seed: (c.champ.seed ^ 0x5a17) >>> 0, n: 1, shops: Object.fromEntries(SHOPS.map((s, i) => [s.id, { serial: 40 + ((c.champ.seed >>> (i % 12)) % 400), demand: 0, fame: 0, built: [], paid: 0 }])), rel: {}, deals: [], offers: [], letters: [], ledger: [], orders: [], meets: [], hulls: {}, said: {}, news: [], res: [] };
}
const live = (T, crew) => T.deals.filter((d) => d.crew === crew && d.status === 'on');
export const dealsOf = (c, crew = YOU) => (c.trade ? live(c.trade, crew) : []);
const relKey = (who, shop) => who + '|' + shop, blank = () => ({ form: 0, roots: 0, day: 0, kept: 0, broken: 0, ev: [] });
export const relOf = (c, who, shop) => (c.trade && c.trade.rel[relKey(who, shop)]) || null;
const formAt = (R, day) => R.form * Math.pow(0.5, Math.max(0, day - R.day) / FORM_HALF);
export const trust = (c, who, shop, day = c.day) => { const R = relOf(c, who, shop); return R ? r2(formAt(R, day) + R.roots) : 0; };
export const levelOf = (t) => (t >= LEVEL_AT[3] ? 3 : t >= LEVEL_AT[2] ? 2 : t >= LEVEL_AT[1] ? 1 : 0);
function learn(T, who, shop, day, gain, txt) { const k = relKey(who, shop), R = T.rel[k] || (T.rel[k] = blank()); R.form = Math.max(0, formAt(R, day) + (gain > 0 ? gain / (1 + formAt(R, day) / 6) : gain)); R.day = day; if (txt) { R.ev.push({ d: day, t: txt, v: r2(gain) }); if (R.ev.length > (who === YOU ? 10 : 3)) R.ev.shift(); } }
function root(T, who, shop, day, v, txt) { const k = relKey(who, shop), R = T.rel[k] || (T.rel[k] = blank()); R.roots = Math.max(0, r2(R.roots + v)); if (v > 0) R.kept++; else R.broken++; R.ev.push({ d: day, t: txt, v }); if (R.ev.length > 10) R.ev.shift(); }
const tell = (c, t) => { c.trade.tell = c.trade.tell || []; c.trade.tell.push(t); }, log = (c, t) => c.log.push(`Day ${c.day}. ${t}`);
const news = (c, day, t) => { c.trade.news.push({ d: day, t }); if (c.trade.news.length > 60) c.trade.news.shift(); if (c.champ.news) { c.champ.news.push(t); if (c.champ.news.length > 40) c.champ.news.shift(); } };
export function letter(c, L) { const T = c.trade; T.letters.unshift(Object.assign({ id: 'L' + T.n++, day: c.day, read: false }, L)); if (T.letters.length > 40) T.letters.length = 40; tell(c, `A letter from ${L.from}.`); }
/** Who a crew's driver is, as the shops know them. You are known as yourself, whoever is at your tiller. */
const whoIs = (c, crew) => (crew === YOU ? YOU : (c.river.seat || {})[crew]);
export const crewName = (c, crew) => (crew === YOU ? 'you' : CH.nameOf(c, crew));
const usesShop = (c, t, crew, shop) => KINDS4[shop.kind].some((k) => makerOf(k, t[k]) === shop.id) || live(c.trade, crew).some((d) => d.shop === shop.id);

// ---------------------------------------------------------------- evidence
/** What one of your races was worth to somebody watching: pace against what you were up against, whether it came home, and what was learned. */
export function weigh(n, times) {
  const h = n.kw && n.okw ? clamp(Math.log(n.okw / n.kw), -1, 1.2) : 0, gap = n.et && n.oet ? n.et - n.oet : 9, o = { pace: 0, rely: 0, tech: 0 };
  if (n.k === 'test') { o.tech = n.et ? 0.3 : 0; o.rely = n.et ? 0.05 : -0.1; return o; }
  o.pace = n.won ? (h < -0.3 ? 0.5 : 1 + 1.2 * Math.max(0, h)) : n.et ? Math.max(0, 0.7 + h - 0.6 * gap) : 0; o.pace *= Math.pow(0.5, times);
  o.rely = n.foul ? -0.2 : n.et ? 0.4 * Math.pow(0.7, times) : n.wreck ? -0.4 : n.blown || n.broke ? -0.25 : 0; return o;
}
const describe = (n) => { const more = n.kw && n.okw ? n.okw / n.kw : 1, eq = more > 1.25 ? ` with ${Math.round((1 - 1 / more) * 100)}% less power` : more < 0.75 ? ' with far more power' : '';
  return n.k === 'test' ? (n.et ? `a clean test pass, ${n.et.toFixed(2)} s over ${n.d} m` : 'a test pass that did not finish') : n.won ? `beat ${n.oname}${eq}` : n.wreck ? `wrecked against ${n.oname}` : n.blown ? `blew the engine against ${n.oname}` : n.broke ? `broke something against ${n.oname}` : n.foul ? `jumped the light against ${n.oname}` : `lost to ${n.oname}${n.et && n.oet ? ` by ${Math.max(0, n.et - n.oet).toFixed(2)} s` : ''}${eq}`; };
function absorb(c) {
  const T = c.trade, q = Array.isArray(c.evq) ? c.evq.splice(0) : [];
  for (const n of q) {
    const same = T.res.filter((x) => x.o === n.opp && x.k === n.k && n.day - x.d < 28).length, today = T.res.filter((x) => x.k === 'test' && x.d === n.day).length; if (n.k === 'test' && today >= 3) { runDeals(c, n); continue; }
    const w = weigh(n, n.k === 'test' ? 0 : same), txt = describe(n) + (same && n.k !== 'test' ? ` (${same + 1} times this month: it counts for less)` : ''); T.res.push({ d: n.day, k: n.k, o: n.opp, p: r2(w.pace), w: n.won ? 1 : 0, t: txt }); if (T.res.length > 60) T.res.shift();
    for (const s of SHOPS) { const near = KINDS4[s.kind].some((k) => makerOf(k, n[k]) === s.id) || live(T, YOU).some((d) => d.shop === s.id) ? 1 : 0.4; learn(T, YOU, s.id, n.day, near * (s.eye.pace * w.pace + s.eye.rely * w.rely + s.eye.tech * w.tech), txt); }
    if (n.won) for (const k of ['hull', 'engine', 'prop', 'shaft']) { const m = makerOf(k, n[k]); if (m && (n.k === 'champ' && n.rd === 'F' || n.k === 'cup')) fame(c, m, n.day, 0.3); const r = partOf(k, n[k]); if (r.custom && r.shop && !r.thanked && n.day - r.day >= 45) { r.thanked = true; if (c.custom[k] && c.custom[k][n[k]]) c.custom[k][n[k]].thanked = true; const s = shopById[r.shop]; learn(T, YOU, s.id, n.day, 1, `won with ${r.name}, made ${n.day - r.day} days before`); letter(c, { shop: s.id, from: s.who, subject: 'That was mine', text: `Somebody told me you beat ${n.oname}. I asked what was on the boat. "${r.name}," they said.\n\nI made that ${n.day - r.day} days ago. I remember the morning. Carry on.` }); } }
    runDeals(c, n);
  }
}
function fame(c, shop, day, v) { const S = c.trade.shops[shop]; S.demand = Math.min(1, S.demand + v); S.fame++; }
/** The other crews' evidence: the championship's own placings, once per meeting. */
const PLACE = { W: 2.2, F: 1.5, SF: 0.9, QF: 0.5, PW: 0.4, PF: 0.3, PSF: 0.2, PQF: 0.1 };
function meetings(c) {
  const T = c.trade, ch = c.champ;
  for (const m of ch.done) { const key = `${m.s}:${m.k}`; if (!m.placed || T.meets.includes(key)) continue; T.meets.push(key); if (T.meets.length > 24) T.meets.shift(); if (T.skip && T.skip.includes(key)) continue;
    const order = ch.teams.map((t) => t.id).sort((a, b) => CH.powerOf(CH.teamOf(ch, b)) - CH.powerOf(CH.teamOf(ch, a)));
    for (const t of ch.teams) { const p = m.placed[t.id], v = PLACE[p] || 0; if (!v) continue; const under = order.indexOf(t.id) / 14, who = whoIs(c, t.id); for (const s of SHOPS) learn(T, who, s.id, c.day, (usesShop(c, t, t.id, s) ? 1 : 0.25) * s.eye.pace * v * (1 + 0.5 * under), v >= 0.9 ? `${CH.PLACE_WORDS[p]} at ${m.info.place}` : ''); }
    const win = ch.teams.find((t) => m.placed[t.id] === 'W'); if (win) { for (const k of ['hull', 'engine', 'prop', 'shaft']) { const mk = makerOf(k, win[k]); if (mk) fame(c, mk, c.day, 0.3); } }
  }
  // what the shops pay for the crews they back: a share of what was really spent on mending since we last looked, with a limit
  T.mend = T.mend || {}; for (const t of ch.teams) { const spent = Math.max(0, (t.st.mend || 0) - (T.mend[t.id] === undefined ? t.st.mend || 0 : T.mend[t.id])); T.mend[t.id] = t.st.mend || 0; if (!spent) continue; for (const d of live(T, t.id)) { const share = Math.min(Math.round(spent * d.pct), d.cap - d.given); if (share > 0) { t.money += share; book(c, d, 'mend', spent, share); } } }
}
function book(c, d, tag, price, share) { const T = c.trade; d.given += share; T.shops[d.shop].paid += share; if (d.crew === YOU) { T.ledger.push({ d: c.day, shop: d.shop, tag, price, share, deal: d.id }); if (T.ledger.length > 60) T.ledger.shift(); } }

// ---------------------------------------------------------------- the till (career.js quote)
const covers = (d, tag, price) => { if (d.kind === 'tune') return tag === 'tune' && d.left > 0 ? price : 0; if (!d.pct || !d.tags) return 0; const ok = d.tags.some((t) => (t.startsWith('buy:') ? tag.startsWith(t) && (d.kind !== 'discount' || makerOf(tag.split(':')[1], tag.split(':')[2]) === d.shop) : t === tag)); return ok ? Math.max(0, Math.min(Math.round(price * d.pct / 10) * 10, d.cap - d.given)) : 0; };
C.setTradeHook({
  quote(c, tag, price) { const T = c.trade; if (!T) return null; let best = null; const [a, k] = tag.split(':');
    if (a === 'mend' && k) { const part = k === 'engine' || k === 'shaft' || k === 'prop' ? k : 'hull', on = C.onLoan(c, part, c[part]); if (on) { const d = live(T, YOU).find((x) => x.part && x.part[0] === part && x.part[1] === c[part]) || live(T, YOU).find((x) => x.shop === on); if (d) best = { share: Math.round(price * 0.5 / 10) * 10, who: shopById[on].name, deal: d.id }; } }
    for (const d of live(T, YOU)) { const s = covers(d, tag, price); if (s > (best ? best.share : 0)) best = { share: s, who: shopById[d.shop].name, deal: d.id }; } return best; },
  paid(c, q) { const d = c.trade.deals.find((x) => x.id === q.deal); if (!d) return; if (d.kind === 'tune') d.left--; book(c, d, q.tag, q.price, q.share); if (d.kind === 'tune' && d.left <= 0) close(c, d, 'kept', c.day, `used the tunes ${shopById[d.shop].name} paid for`); },
});

// ---------------------------------------------------------------- deals
/** What each kind of offer is, in words anybody can read before saying yes. Six lines, always the same six. */
export function terms(c, o) {
  const s = shopById[o.shop], L = {}, part = o.part ? partOf(o.part[0], o.part[1]).name : '';
  L.benefit = o.kind === 'discount' ? `${s.name} pays ${Math.round(o.pct * 100)}% of ${o.words}, up to ${baht(o.cap)} in all.` : o.kind === 'tune' ? `Your next ${o.left} visits to the prop man are paid for.` : o.kind === 'proptest' ? 'Two propellers made for the boat as she is set up today. The quicker one is yours.' : o.kind === 'loan' ? `The ${part}, to race.` : `The ${part}. It is a gift.`;
  L.lasts = o.days ? `${o.days} days from the day you say yes.` : 'Once.';
  L.asks = o.kind === 'discount' ? `Its lettering on your boat, and at least ${o.need} races.` : o.kind === 'tune' ? 'Nothing. Its lettering on your boat while it lasts.' : o.kind === 'proptest' ? `${o.need} clean TEST RUNS from the workshop on each propeller, over the same distance. Races do not count, and nor does a run that does not finish.` : o.kind === 'loan' ? `At least ${o.need} races with it fitted.` : 'That you do not sell it inside 90 days.';
  L.owner = o.kind === 'loan' ? `It stays on the books of ${s.name}. You cannot sell it. They pay half of every repair to it; whatever is still broken when it goes back is yours to pay, up to ${baht(o.excess)}.` : o.kind === 'proptest' ? 'Both are theirs until the test is done. Then one is yours and the other goes back.' : o.kind === 'gift' ? 'Yours.' : 'Nothing changes hands.';
  L.ends = `The offer stands until day ${o.until}.${o.days ? ' After that the deal runs its days and stops by itself.' : ''}`;
  L.leave = o.kind === 'loan' || o.kind === 'proptest' ? 'You can hand it back any day. Before the races are done, they will remember it. A wreck or a run you called off is not a broken promise.' : o.kind === 'discount' ? 'You can end it any day, and the lettering comes off. Too few races is a broken promise unless the boat was broken.' : 'You can say no. Nobody minds.';
  return L;
}
const clash = (c, o) => { const T = c.trade, out = []; if (o.only) for (const d of live(T, YOU)) if (d.shop !== o.shop && shopById[d.shop].kind === shopById[o.shop].kind && (d.only || d.kind === 'loan')) out.push(d); return out; };
export const conflicts = (c, o) => clash(c, o).map((d) => `${shopById[d.shop].name}: ${dealTitle(d)}`);
export const dealTitle = (d) => ({ discount: `${Math.round((d.pct || 0) * 100)}% of ${d.words}`, tune: `${d.left} free tune${d.left === 1 ? '' : 's'}`, proptest: 'a propeller test', loan: `${d.part ? partOf(d.part[0], d.part[1]).name : 'a part'} on loan`, gift: `${d.part ? partOf(d.part[0], d.part[1]).name : 'a part'}, given`, backing: `pays ${Math.round((d.pct || 0) * 100)}% of the crew's repairs` }[d.kind]);
const DISCOUNT = { hull: [['mend:hull', 'buy:hull:'], 'hull repairs and its own hulls', 0.2, 12000], engine: [['mend:engine', 'buy:engine:'], 'engine repairs and its own engines', 0.3, 12000], prop: [['mend:prop', 'buy:prop:'], 'propeller repairs and its own propellers', 0.35, 6000], machine: [['mend:shaft', 'buy:shaft:', 'buy:gearbox:'], 'shaft repairs and its own shafts and boxes', 0.35, 9000] };
/** What a shop would offer you today, from what it needs and how well it knows you. Null: nothing yet. */
function draft(c, s, day) {
  const T = c.trade, t = trust(c, YOU, s.id, day), r = CH.stream(T.seed, 'need', s.id, Math.floor((day + s.id.length * 5) / 28)), want = r(), o = { shop: s.id, crew: YOU, given: 0 };
  const own = (k, lvl) => s.makes.filter((id) => /^x/.test(id) && C.TABLES[k][id] && partOf(k, id).need <= lvl && !c.owned[k].includes(id) && !T.orders.some((x) => x.id === id && !x.done)).sort((a, b) => partOf(k, b).price - partOf(k, a).price);
  const kind = s.kind === 'machine' ? 'shaft' : s.kind;
  if (s.kind === 'prop' && t >= (want < 0.5 ? 1.6 : 3.5) && !T.deals.some((d) => d.kind === 'proptest' && d.shop === s.id && day - d.from < 120)) return Object.assign(o, { kind: 'proptest', days: 14, need: 3 });
  if (t >= 9 && want < 0.6 && s.kind !== 'prop') { const g = own(kind, 2)[0]; if (g && !T.deals.some((d) => d.kind === 'gift' && d.shop === s.id && day - d.from < 240)) return Object.assign(o, { kind: 'gift', part: [kind, g], days: 90, need: 0 }); }
  if (t >= 5 && s.kind !== 'prop') { const g = own(kind, 2)[0]; if (g) return Object.assign(o, { kind: 'loan', part: [kind, g], days: 63, need: 6, excess: 8000, only: s.kind === 'hull' }); }
  if (s.kind === 'prop' && t >= 1.2 && want >= 0.5) return Object.assign(o, { kind: 'tune', left: t >= 5 ? 4 : 2, days: 60, need: 0 });
  if (t >= 2) { const [tags, words, pct, cap] = DISCOUNT[s.kind]; return Object.assign(o, { kind: 'discount', tags, words, pct: r2(pct + (t >= 5 ? 0.1 : 0)), cap: t >= 5 ? cap * 2 : cap, days: 60, need: 4 }); }
  return null;
}
/** The letter that goes with an offer. It says what they saw: the evidence is the reason. */
function offerText(c, s, o) {
  const T = c.trade, R = relOf(c, YOU, s.id), ev = R ? R.ev.filter((e) => e.v > 0).slice().sort((a, b) => b.v - a.v)[0] : null, last = T.res.filter((x) => x.k !== 'test').slice(-1)[0], saw = ev ? `You ${ev.t}. I noticed.` : 'I have been watching.';
  const part = o.part ? partOf(o.part[0], o.part[1]).name : '';
  if (o.kind === 'proptest') return `${last && !last.w ? `I saw the last one. You ${last.t}. That was not your engine and it was not you. It was what was on the end of the shaft.` : saw}\n\nI have two propellers I want tried on a boat that is set up like yours. Give me three clean passes on each, same distance, and you keep the quicker one. I take the other home.\n\nThere is only the one pair, and I have marked them for you until day ${o.until}.`;
  if (o.kind === 'tune') return `${saw}\n\nNext time you want your pitch changed, do not pay the man. Tell him it is on my bill. That is good for ${o.left} visits. Put my name on the boat while it lasts.`;
  if (o.kind === 'loan') return `${saw}\n\nThe ${part} is standing in my shed doing nothing, and you are out there every week. Take it for the season. It is still mine. Race it, bring it back, and tell me what it did.`;
  if (o.kind === 'gift') return `${saw}\n\nI have ${R.kept ? `asked you for ${R.kept} thing${R.kept > 1 ? 's' : ''} and had ${R.kept > 1 ? 'every one' : 'it'}` : 'made up my mind about you'}. So the ${part} is yours. Not lent. Do not sell it this season, or I will hear about it.`;
  return `${saw}\n\nSend the bills for ${o.words} to me and I will pay ${Math.round(o.pct * 100)}% of them. I want my name on the boat and I want it seen: four races in sixty days is not much to ask.`;
}
const slots = (s, S) => (s.kind === 'hull' ? 2 : 3) + Math.min(2, Math.floor(S.fame / 4)); // small shops: a first big win or two pays for another place, and never more than two
/** What to say before a part made by a shop is sold. '' for anything out of the catalogue. */
export function sellWarning(c, kind, id) {
  const p = partOf(kind, id), g = live(c.trade, YOU).find((d) => d.kind === 'gift' && d.part[0] === kind && d.part[1] === id); if (!p || !(p.special || g)) return '';
  const m = SPECIALS.find((x) => x.kind === kind && x.id === id), s = shopById[g ? g.shop : m ? m.shop : ''];
  return `${s ? s.name + ' made this' : 'This was made for you'}. No other shop sells one.${g ? ` It was a gift, and ${s.name} asked you to keep it until day ${g.to}: selling it now goes down as a broken promise.` : ''}`;
}
export const placesOf = (c, id) => { const T = c.trade, s = shopById[id]; return { all: slots(s, T.shops[id]), used: T.deals.filter((d) => d.shop === id && d.status === 'on' && !(d.crew === YOU && d.kind === 'gift')).length + T.offers.filter((o) => o.shop === id && o.status === 'open').length }; };
/** Once a week each shop looks at who it might help, with the places it has free. */
function consider(c, s, day) {
  const T = c.trade, S = T.shops[s.id], P = placesOf(c, s.id); if (P.used >= P.all) return; const rnd = CH.stream(T.seed, 'look', s.id, day);
  const mine = live(T, YOU).some((d) => d.shop === s.id && d.kind !== 'gift') || T.offers.some((o) => o.shop === s.id && o.status === 'open') || T.offers.some((o) => o.shop === s.id && o.status === 'declined' && day - o.day < 21), away = !!c.stored;
  const list = c.champ.teams.filter((t) => !T.deals.some((d) => d.crew === t.id && d.status === 'on' && d.shop === s.id) && live(T, t.id).filter((d) => shopById[d.shop].kind === s.kind).length < 1).map((t) => ({ id: t.id, v: trust(c, whoIs(c, t.id), s.id, day) * (0.85 + 0.3 * rnd()) }));
  if (!mine && !away) list.push({ id: YOU, v: trust(c, YOU, s.id, day) * (0.85 + 0.3 * rnd()) + 0.4 }); list.sort((a, b) => b.v - a.v);
  for (const x of list) { if (x.v < 1.2) return;
    if (x.id === YOU) { const o = draft(c, s, day); if (!o) continue; o.id = 'D' + T.n++; o.day = day; o.until = day + 10; o.status = 'open'; const R = relOf(c, YOU, s.id); o.why = R.ev.filter((e) => e.v > 0).slice(-4).map((e) => ({ d: e.d, t: e.t })); T.offers.push(o); if (T.offers.length > 40) T.offers.shift(); if (!T.first) T.first = { day, shop: s.id, kind: o.kind }; letter(c, { shop: s.id, from: s.who, subject: { proptest: 'Two propellers', tune: 'The next one is on me', loan: 'It is doing nothing in my shed', gift: 'It is yours', discount: 'Send me the bill' }[o.kind], text: offerText(c, s, o), offer: o.id }); return; }
    if (x.v < 1.6) continue; back(c, s, x.id, day, false); return; }
}
function back(c, s, crew, day, opening) { const T = c.trade, who = whoIs(c, crew), d = { id: 'D' + T.n++, shop: s.id, crew, who, kind: 'backing', from: day, opening: !!opening, to: day + 63, status: 'on', pct: 0.25, cap: 9000, given: 0, runs: 0, need: 0, why: opening ? 'was backing them when you arrived' : ((relOf(c, who, s.id) || { ev: [] }).ev.slice(-1)[0] || {}).t || 'steady work' }; T.deals.push(d); if (!opening) news(c, day, `${s.name} is backing ${CH.nameOf(c, crew)}: ${d.why}.`); }
const addOwned = (c, k, id) => { if (!c.owned[k].includes(id)) c.owned[k].push(id); };
/** Take a part back off your boat and out of your shed. If it is fitted, the best of what is left goes on in its place. */
function takeBack(c, k, id) { c.owned[k] = c.owned[k].filter((x) => x !== id); if (c.loans) delete c.loans[k + ':' + id]; if (!c.owned[k].length) c.owned[k].push(C.STARTER[k]);
  if (c[k] === id) { if (k === 'hull') c.hullBroken = false; c[k] = c.owned[k].slice().sort((a, b) => (partOf(k, b).price || 0) - (partOf(k, a).price || 0))[0]; C.clampTune(c); } for (const w of ['wearHull', 'wearSkin', 'wearShaft', 'wearProp', 'engDmg']) if (c[w]) delete c[w][id]; }
export function accept(c, id) {
  const T = c.trade, o = T.offers.find((x) => x.id === id); if (!o || o.status !== 'open') return { ok: false, say: 'That offer is not open any more.' }; if (c.day > o.until) return { ok: false, say: 'That offer has run out.' }; if (c.stored) return { ok: false, say: 'You are under contract to a factory. Private deals wait.' };
  const hit = clash(c, o); if (hit.length) return { ok: false, say: `That would clash with ${hit.map((d) => shopById[d.shop].name + ' (' + dealTitle(d) + ')').join(' and ')}. End that first.` };
  if (o.part && c.owned[o.part[0]].includes(o.part[1])) return { ok: false, say: 'You have one of those already.' };
  o.status = 'taken'; const d = Object.assign({}, o, { status: 'on', from: c.day, to: c.day + (o.days || 0), runs: 0, mech: 0, why: o.why.map((e) => e.t).slice(-2).join('; ') }); delete d.until; T.deals.push(d); const s = shopById[o.shop];
  if (o.kind === 'loan') { c.loans = c.loans || {}; c.loans[o.part[0] + ':' + o.part[1]] = o.shop; addOwned(c, ...o.part); }
  if (o.kind === 'gift') { addOwned(c, ...o.part); if (o.part[0] === 'hull') commission(c, o.part[1], s.id, 'given to you by the yard'); }
  if (o.kind === 'proptest') makePair(c, d, s);
  log(c, `Agreed with ${s.name}: ${dealTitle(d)}.`); return { ok: true, say: o.kind === 'proptest' ? `Two propellers are in your shed: ${d.pair.map((p) => partOf('prop', p.id).name).join(' and ')}. Fit one, do ${o.need} clean test runs, then the other.` : o.kind === 'loan' ? `The ${partOf(...o.part).name} is in your shed, on loan.` : o.kind === 'gift' ? `The ${partOf(...o.part).name} is yours.` : `Agreed. ${s.name} will pay its share at the till.`, deal: d };
}
export function decline(c, id) { const o = c.trade.offers.find((x) => x.id === id); if (!o || o.status !== 'open') return false; o.status = 'declined'; o.day = c.day; return true; }
/** Two real propellers cut round the boat as it is set up today: one steeper and one with more blade. Nobody knows which is quicker, and neither may be better than what you have. */
function makePair(c, d, s) {
  c.custom = c.custom || {}; c.custom.prop = c.custom.prop || {}; c.loans = c.loans || {}; const T = c.trade, b = C.PROPS[c.prop], P = c.tune.propPitch, D = c.tune.propDiameter, r = CH.stream(T.seed, 'pair', d.id), n = T.shops[s.id].serial++;
  const mk = (tag, name, p, blades, dm, tf, note) => { const id = `x_p${d.id}${tag}`.toLowerCase(), lo = +(p * 0.94).toFixed(2), rec = { name, blades, propS: Math.round(b.propS * 1.15 / 1e6) * 1e6, propTf: tf, dMin: +Math.max(0.12, dm * 0.92).toFixed(2), dMax: +(dm * 1.08).toFixed(2), pMin: lo, pMax: +Math.max(lo + 0.02, p * 1.08).toFixed(2), inertia: +Math.max(0.005, b.inertia * (blades / b.blades)).toFixed(3), price: 9000, note, shop: s.id, day: c.day, forTune: { propPitch: +p.toFixed(3), propDiameter: +dm.toFixed(3) }, snd: 'cleaver' }; c.custom.prop[id] = rec; addOwned(c, 'prop', id); c.loans['prop:' + id] = s.id; return { id, runs: [] }; };
  d.pair = [mk('a', `${s.who}'s No. ${n} Steep`, P * (1.06 + 0.08 * r()), b.blades, D, Math.max(0.045, b.propTf - 0.005), `Cut for this boat on day ${c.day}: more pitch, same size.`), mk('b', `${s.who}'s No. ${n} Broad`, P * (0.93 + 0.08 * r()), Math.min(6, b.blades + 1), D * (1 + 0.05 * r()), b.propTf, `Cut for this boat on day ${c.day}: another blade and a little more of it.`)]; C.knowParts(c);
}
/** A deal watches the races and passes that concern it. */
function runDeals(c, n) {
  for (const d of live(c.trade, YOU)) {
    if (d.kind === 'proptest') { if (n.k !== 'test' || !n.et || n.foul) continue; const p = d.pair.find((x) => x.id === n.prop); if (!p || p.runs.length >= d.need) continue; if (d.dist && d.dist !== n.d) { tell(c, `That run was over ${n.d} m; the propeller test is over ${d.dist} m. It does not count.`); continue; } d.dist = n.d; p.runs.push(n.et); if (d.pair.every((x) => x.runs.length >= d.need)) finishTest(c, d); continue; }
    if (n.k === 'test') continue; if (d.part && n[d.part[0]] !== d.part[1]) continue; d.runs++; if (n.wreck || n.blown || n.broke) d.mech++;
  }
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function finishTest(c, d) {
  const s = shopById[d.shop], [a, b] = d.pair, best = mean(a.runs) <= mean(b.runs) ? a : b, other = best === a ? b : a, nm = partOf('prop', best.id).name; delete c.loans['prop:' + best.id]; takeBack(c, 'prop', other.id); if (c.custom.prop) delete c.custom.prop[other.id]; d.kept = best.id;
  close(c, d, 'kept', c.day, `did every pass of the propeller test for ${s.name}`); letter(c, { shop: s.id, from: s.who, subject: 'You keep that one', text: `${nm} averaged ${mean(best.runs).toFixed(3)} s and the other one ${mean(other.runs).toFixed(3)}. Six clean passes, as asked.\n\nIt is yours. I have written down whose boat it is on.` });
}
function close(c, d, how, day, txt) {
  const T = c.trade; d.status = how; d.ended = day; if (d.kind === 'proptest' && how !== 'kept') for (const p of d.pair || []) { takeBack(c, 'prop', p.id); if (c.custom && c.custom.prop) delete c.custom.prop[p.id]; }
  if (d.kind === 'loan') { const [k, id] = d.part, fitted = c[k] === id; let bill = 0; if (k === 'hull') bill = fitted && c.hullBroken ? partOf(k, id).price * 0.3 : Math.max((c.wearHull || {})[id] || 0, (c.wearSkin || {})[id] || 0) * partOf(k, id).price * 0.25; else if (k === 'engine') bill = (c.engDmg[id] || 0) * partOf(k, id).price * 0.4; else bill = ((c.wearShaft || {})[id] || 0) * partOf(k, id).price * 0.5;
    bill = Math.min(d.excess, Math.round(bill / 10) * 10); if (bill > 0) { c.money -= bill; log(c, `${shopById[d.shop].name} took back the ${partOf(k, id).name} and charged ${bill.toLocaleString()} baht for what was still broken.`); } takeBack(c, k, id); d.bill = bill; }
  if (d.crew === YOU) { if (how === 'kept') root(T, YOU, d.shop, day, d.kind === 'loan' || d.kind === 'proptest' ? 1.6 : 0.8, txt || `kept to the agreement (${dealTitle(d)})`); else if (how === 'broken') root(T, YOU, d.shop, day, -2, txt || `did not keep to the agreement (${dealTitle(d)})`); else if (txt) T.rel[relKey(YOU, d.shop)] && T.rel[relKey(YOU, d.shop)].ev.push({ d: day, t: txt, v: 0 }); }
}
/** Hand it back, or call it off. */
export function endDeal(c, id) { const d = c.trade.deals.find((x) => x.id === id); if (!d || d.status !== 'on' || d.crew !== YOU) return { ok: false, say: 'There is no such deal.' }; if (c.champ.cur) return { ok: false, say: 'Not in the middle of a meeting.' }; const done = d.runs >= d.need && d.kind !== 'proptest', soft = done || d.kind === 'tune' || d.kind === 'gift'; close(c, d, soft ? 'ended' : 'broken', c.day, soft ? 'called it off, fairly' : `handed it back early (${dealTitle(d)})`); log(c, `Ended the agreement with ${shopById[d.shop].name}.`); return { ok: true, say: soft ? 'Ended, with no hard feelings.' : 'Ended. They will remember that it was early.' }; }
/** A factory contract puts private deals to sleep: loans go home, bills stop, and nobody holds it against you. */
export function standDown(c, team) { for (const d of live(c.trade, YOU)) close(c, d, 'ended', c.day, `left to drive for ${team}`); for (const o of c.trade.offers) if (o.status === 'open') o.status = 'lapsed'; }

// ---------------------------------------------------------------- building: commissions, serial numbers, finish
/** Write a new hull into the boats' book: who built it, when, its number and the paint it left the yard in. */
function commission(c, hull, shop, how, price) {
  const w = c.river, S = c.trade.shops[shop], no = ++S.serial, L = c.livery || {}, key = `b_y${shop}${no}`; w.boats = w.boats || {}; w.shed = w.shed || {};
  w.boats[key] = { key, name: c.name, was: [], at: 'you', hull, opened: { s: w.season, day: c.day }, owners: [{ who: 'You', from: { s: w.season, day: c.day }, to: null, how, price: price || 0 }], drivers: [{ who: (RV.inSeat(c, YOU) || { shown: 'your driver' }).shown, s: w.season }], starts: 0, wins: 0, wrecks: 0, blown: 0, meets: 0, titles: 0, mend: 0, mods: [], sales: [], livery: { hull: L.hull, stripe: L.stripe, trim: L.trim, engine: L.engine },
    built: { shop, no, day: c.day, finish: { hull: L.hull, stripe: L.stripe, trim: L.trim }, painter: 'you' } }; w.shed[hull] = key; S.built.push({ no, d: c.day, hull, who: YOU }); if (S.built.length > 30) S.built.shift(); c.trade.hulls[hull] = 1; return key;
}
function hullsBook(c) {
  const T = c.trade, w = c.river; for (const h of c.owned.hull) { if (T.hulls[h]) continue; T.hulls[h] = 1; if (T.booted && !(w.shed || {})[h] && !C.onLoan(c, 'hull', h)) { const y = makerOf('hull', h); if (y) commission(c, h, y, 'built for you', C.priceOf(c, 'hull', h)); } } for (const h of Object.keys(T.hulls)) if (!c.owned.hull.includes(h)) delete T.hulls[h];
  T.fleet = T.fleet || {}; for (const t of c.champ.teams) { const B = RV.boatBook(c, t.id), was = T.fleet[t.id]; if (!B || was === B.key + ':' + t.hull) continue; T.fleet[t.id] = B.key + ':' + t.hull; const y = makerOf('hull', t.hull); if (!y || (B.built && B.built.hull === t.hull) || (B.built && !B.built.hull && B.hull === t.hull && B.built.shop === y)) continue;
    if (!was) B.built = { shop: y, no: 0, day: 0, hull: t.hull }; else { const S = T.shops[y], no = ++S.serial, look = (CH.teamSpec(c, t.id) || {}).livery || {}; B.built = { shop: y, no, day: c.day, hull: t.hull, finish: { hull: look.hull, stripe: look.stripe, trim: look.trim } }; S.built.push({ no, d: c.day, hull: t.hull, who: t.id }); if (S.built.length > 30) S.built.shift(); } }
  // the lettering a hull has worn stays in its book after the deal, and after the hull is sold; it gives nobody anything
  const note = (B, crew) => { if (B) for (const d of live(T, crew)) { B.wore = B.wore || []; if (!B.wore.some((x) => x.shop === d.shop)) { B.wore.push({ shop: d.shop, d: c.day }); if (B.wore.length > 8) B.wore.shift(); } } };
  for (const t of c.champ.teams) note(RV.boatBook(c, t.id), t.id); note(RV.shedBook(c, c.hull), YOU);
}
/** Order something only that shop makes. Paid in full; a hull waits its turn on the slip, and a busy yard has a longer queue. */
export function designs(c, shop) { const s = shopById[shop], S = c.trade.shops[shop], lvl = levelOf(trust(c, YOU, shop)); return SPECIALS.filter((x) => x.shop === shop).map((x) => { const p = partOf(x.kind, x.id), price = Math.round(p.price * (1 + 0.2 * S.demand) / 100) * 100, days = x.kind === 'hull' ? 4 + Math.round(10 * S.demand) : 2, q = C.quote(c, `buy:${x.kind}:${x.id}`, price); return { kind: x.kind, id: x.id, p, price, q, days, lent: C.onLoan(c, x.kind, x.id), have: c.owned[x.kind].includes(x.id), onOrder: c.trade.orders.some((o) => o.id === x.id && !o.done), locked: lvl < p.need ? `They only make this for somebody ${s.who} ${p.need === 1 ? 'knows' : p.need === 2 ? 'trusts' : 'counts as family'}.` : '' }; }); }
export function order(c, shop, id) {
  const D = designs(c, shop).find((x) => x.id === id), T = c.trade; if (!D || D.have || D.onOrder) return { ok: false, say: 'You have one already, or it is on its way.' }; if (D.locked) return { ok: false, say: D.locked }; if (c.money < D.q.due) return { ok: false, say: `That is ${baht(D.q.due)}, and you have ${baht(c.money)}.` };
  c.money -= D.q.due; if (D.q.share) { const d = T.deals.find((x) => x.id === D.q.deal); if (d) book(c, d, D.q.tag, D.q.price, D.q.share); } T.orders.push({ n: T.n++, shop, kind: D.kind, id, paid: D.q.due, day: c.day, ready: c.day + D.days, done: false }); T.shops[shop].demand = Math.min(1, T.shops[shop].demand + 0.05); log(c, `Ordered the ${D.p.name} from ${shopById[shop].name} for ${D.q.due.toLocaleString()} baht${D.q.share ? ` (${D.q.who} paid ${D.q.share.toLocaleString()})` : ''}.`); return { ok: true, say: `Ordered. It will be ready on day ${c.day + D.days}.` };
}
function deliver(c) { for (const o of c.trade.orders) if (!o.done && c.day >= o.ready) { o.done = true; const s = shopById[o.shop]; addOwned(c, o.kind, o.id); const key = o.kind === 'hull' ? commission(c, o.id, o.shop, 'built to your order', o.paid) : ''; learn(c.trade, YOU, o.shop, c.day, 0.6, 'ordered and paid in full'); letter(c, { shop: o.shop, from: s.who, subject: 'It is ready', text: `The ${partOf(o.kind, o.id).name} is finished and it is in your shed.${key ? ` She is No. ${c.river.boats[key].built.no} in my book, and she went out in your colours.` : ''} Fit it from the workshop when you want it.` }); } c.trade.orders = c.trade.orders.filter((o) => !o.done || c.day - o.ready < 30); }

// ---------------------------------------------------------------- the only prototype
/** A few times a year a yard has one hull of a design nobody has raced, and two people in mind. Whoever it trusts more a fortnight later gets it for a season. */
function prototype(c, day) {
  const T = c.trade, P = T.proto;
  if (P) { if (day < P.day) return; T.proto = null; const s = shopById[P.shop], a = trust(c, P.a === YOU ? YOU : whoIs(c, P.a), P.shop, day), b = trust(c, P.b === YOU ? YOU : whoIs(c, P.b), P.shop, day), win = a >= b ? P.a : P.b, lose = win === P.a ? P.b : P.a, nm = partOf('hull', P.id).name, mine = win === YOU;
    if (mine && (c.stored || c.owned.hull.includes(P.id))) return; news(c, day, `${s.name} has given its only ${nm} to ${mine ? c.name : CH.nameOf(c, win)}. ${lose === YOU ? c.name : CH.nameOf(c, lose)} had asked for it too.`);
    if (mine) { const o = { id: 'D' + T.n++, shop: P.shop, crew: YOU, given: 0, kind: 'loan', part: ['hull', P.id], days: 63, need: 6, excess: 8000, proto: true, day, until: day + 10, status: 'open', why: [{ d: day, t: `chosen ahead of ${CH.nameOf(c, lose)}` }] }; T.offers.push(o); letter(c, { shop: P.shop, from: s.who, subject: 'I have decided', text: `You, not ${CH.nameOf(c, lose)}. There is only one ${nm} and I would like it back in one piece, though I would rather it won something.`, offer: o.id }); }
    else { const t = CH.teamOf(c.champ, win); if (!t.owned.hull.includes(P.id) && !c.champ.cur) { t.owned.hull.push(P.id); t.loans = t.loans || {}; t.loans['hull:' + P.id] = P.shop; t.preproto = t.hull; t.hull = P.id; t.hullBroken = false; C.clampTune(t); T.deals.push({ id: 'D' + T.n++, shop: P.shop, crew: win, who: whoIs(c, win), kind: 'loan', part: ['hull', P.id], from: day, to: day + 63, status: 'on', pct: 0, cap: 0, given: 0, runs: 0, need: 0, why: `chosen ahead of ${lose === YOU ? 'you' : CH.nameOf(c, lose)}` }); } if (lose === YOU) letter(c, { shop: P.shop, from: s.who, subject: 'Not this time', text: `I have given the ${nm} to ${CH.nameOf(c, win)}. It was close. ${((relOf(c, whoIs(c, win), P.shop) || { ev: [] }).ev.slice(-1)[0] || {}).t ? `They ${relOf(c, whoIs(c, win), P.shop).ev.slice(-1)[0].t}, and that settled it.` : ''} There will be another one.` }); }
    return; }
  if (day % 21 !== 0 || day - T.since < 40) return; const rnd = CH.stream(T.seed, 'proto', day), yards = SHOPS.filter((s) => s.kind === 'hull' && s.makes.some((m) => /^xh/.test(m))), s = yards[Math.floor(rnd() * yards.length)], ids = s.makes.filter((m) => /^xh/.test(m) && partOf('hull', m).need >= 1 && !c.owned.hull.includes(m) && !c.champ.teams.some((t) => t.owned.hull.includes(m)) && !T.orders.some((o) => o.id === m && !o.done)); if (!ids.length) return; const id = ids[Math.floor(rnd() * ids.length)];
  const list = c.champ.teams.filter((t) => !t.loans || !Object.keys(t.loans).length).map((t) => ({ id: t.id, v: trust(c, whoIs(c, t.id), s.id, day) })); if (!c.stored) list.push({ id: YOU, v: trust(c, YOU, s.id, day) }); list.sort((a, b) => b.v - a.v); if (list[1].v < 2 || list[0].v < 3) return;
  T.proto = { shop: s.id, id, a: list[0].id, b: list[1].id, day: day + 14 }; const nm = partOf('hull', id).name; news(c, day, `${s.name} has one ${nm} and two people in mind for it: ${[list[0], list[1]].map((x) => (x.id === YOU ? c.name : CH.nameOf(c, x.id))).join(' and ')}. ${s.who} will say on day ${day + 14}.`);
  if (list[0].id === YOU || list[1].id === YOU) letter(c, { shop: s.id, from: s.who, subject: 'One hull, two of you', text: `I have built one ${nm}. There will not be another this year. It is between you and ${CH.nameOf(c, list[0].id === YOU ? list[1].id : list[0].id)}.\n\nI will watch what you both do until day ${day + 14}, and then I will say.` });
}

// ---------------------------------------------------------------- the clock
export function ensure(c) {
  const T0 = c.trade; if (T0 && T0.v === 1 && T0.shops && T0.rel && Array.isArray(T0.deals)) { for (const s of SHOPS) if (!T0.shops[s.id]) T0.shops[s.id] = { serial: 40, demand: 0, fame: 0, built: [], paid: 0 }; return T0; }
  const T = c.trade = newTrade(c); c.evq = []; T.skip = c.champ.done.map((m) => `${m.s}:${m.k}`); // meetings held before the shops kept a book are nobody's evidence
  if (T.fresh) for (const s of SHOPS) { const rnd = CH.stream(T.seed, 'open', s.id), fits = c.champ.teams.filter((t) => !live(T, t.id).some((d) => shopById[d.shop].kind === s.kind)).map((t) => ({ id: t.id, v: rnd() + (KINDS4[s.kind].some((k) => makerOf(k, t[k]) === s.id) ? 2 : 0) })).sort((a, b) => b.v - a.v); if (fits[0]) back(c, s, fits[0].id, c.day, true); }
  return T;
}
/** Bring the shops up to date. Safe to call as often as you like. Returns lines to tell the player. */
export function sync(c) {
  if (!c.river || !c.champ) return []; const T = ensure(c); C.knowParts(c); hullsBook(c); T.booted = true; absorb(c); meetings(c);
  for (let day = T.day + 1; day <= c.day; day++) {
    T.day = day; for (const s of SHOPS) { const S = T.shops[s.id]; S.demand = S.demand < 0.01 ? 0 : S.demand * 0.97; }
    for (const o of T.offers) if (o.status === 'open' && day > o.until) { o.status = 'lapsed'; tell(c, `The offer from ${shopById[o.shop].name} has run out.`); }
    for (const d of T.deals) if (d.status === 'on' && day > d.to) { if (d.crew !== YOU) { if (d.kind === 'loan') { const t = CH.teamOf(c.champ, d.crew), id = d.part[1]; if (c.champ.cur) continue; if (t.owned.hull.includes(id)) { t.owned.hull = t.owned.hull.filter((x) => x !== id); if (!t.owned.hull.length) t.owned.hull.push(C.STARTER.hull); if (t.hull === id) { t.hull = t.owned.hull.includes(t.preproto) ? t.preproto : t.owned.hull.slice().sort((a, b) => C.HULLS[b].price - C.HULLS[a].price)[0]; t.hullBroken = false; C.clampTune(t); } } if (t.loans) delete t.loans['hull:' + id]; } d.status = 'ended'; d.ended = day; continue; } if (c.champ.cur) continue;
      const short = d.kind === 'proptest' || d.runs < d.need; if (d.kind === 'proptest' ? true : short) { const why = d.mech > 0; close(c, d, why ? 'ended' : 'broken', day, why ? 'could not finish what was agreed: the boat was broken, and that is not a broken promise' : ''); } else close(c, d, d.kind === 'tune' ? 'ended' : 'kept', day); tell(c, `The agreement with ${shopById[d.shop].name} is over: ${d.status === 'kept' ? 'kept' : d.status === 'broken' ? 'not kept, and they will remember' : 'finished'}.`); }
    SHOPS.forEach((s, i) => { if ((day + i * 3) % 7 === 0 && day > T.since) consider(c, s, day); }); prototype(c, day);
  }
  deliver(c); for (const d of live(T, YOU)) if (d.kind === 'gift' && !c.owned[d.part[0]].includes(d.part[1])) close(c, d, 'broken', c.day, `sold the ${partOf(...d.part).name} that was given`);
  if (c.loans) for (const [k, shop] of Object.entries(c.loans)) if (!live(T, YOU).some((d) => (d.part && d.part.join(':') === k) || (d.pair && d.pair.some((p) => 'prop:' + p.id === k)))) { void shop; const [kk, id] = k.split(':'); if (!c.champ.cur) takeBack(c, kk, id); }
  if (T.deals.length > 160) T.deals = T.deals.filter((d) => d.status === 'on' || d.crew === YOU || c.day - (d.ended || 0) < 200).slice(-160);
  if (T.pruned !== Math.floor(c.day / 30)) { T.pruned = Math.floor(c.day / 30); for (const [k, R] of Object.entries(T.rel)) if (!k.startsWith('you|') && !R.roots && formAt(R, c.day) < 0.05) delete T.rel[k]; }
  return (T.tell || []).splice(0);
}

// ---------------------------------------------------------------- reading it
/** The names a crew carries on its boat now, for the painter (src/render.js). */
export const marks = (c, crew = YOU) => dealsOf(c, crew).filter((d) => d.kind !== 'gift').slice(0, 3).map((d) => { const s = shopById[d.shop]; return { t: s.mark, bg: s.col[0], fg: s.col[1], at: { hull: 0.74, engine: 0.34, prop: 0.2, machine: 0.5 }[s.kind] }; });
CH.setMarksHook((c, id) => marks(c, id)); C.setMarksHook((c) => marks(c));
/** The people who would put your name forward: shops that count this driver as one of their own, or nearly. */
export const recommenders = (c, who, day = c.day) => SHOPS.filter((s) => trust(c, who, s.id, day) >= 7).map((s) => s.id);
/** Your recent results as a scout would add them up: 63 days of pace, with repeats already discounted. */
export const recentPace = (c, day = c.day) => (c.trade ? c.trade.res.filter((x) => x.k !== 'test' && day - x.d < 63).reduce((n, x) => n + x.p, 0) : 0);
/** What would get you the next thing: the prop maker nearest to paying for a tune, and the race that would do it. */
export function nextStep(c) {
  const T = c.trade; if (!T || c.stored) return null; const open = T.offers.filter((o) => o.status === 'open'); if (open.length) return { shop: open[0].shop, text: `${shopById[open[0].shop].name} is waiting for an answer until day ${open[0].until}.`, offer: open[0].id };
  const busy = new Set(live(T, YOU).map((d) => d.shop)), prop = SHOPS.filter((s) => s.kind === 'prop' && !busy.has(s.id)).map((s) => ({ s, t: trust(c, YOU, s.id) })).sort((a, b) => b.t - a.t)[0], i = c.beaten.findIndex((b) => !b), R = C.rivalAt(c, i < 0 ? C.RIVALS.length - 1 : i); if (!prop) return null; const { s, t } = prop;
  if (t >= 1.6) return { shop: s.id, text: `${s.who} at ${s.name} has seen enough. ${placesOf(c, s.id).used >= placesOf(c, s.id).all ? 'All their places are taken this month; one comes free when a deal ends.' : 'They look at who to help once a week.'}` };
  const kw = C.kwOf(C.buildSpec(c)), n = { k: 'ladder', won: true, et: 1, oet: 1.2, kw, okw: C.kwOf(R.spec) }, w = weigh(n, T.res.filter((x) => x.o === C.LADDER_IDS[i] && c.day - x.d < 28).length), gain = 0.4 * (s.eye.pace * w.pace + s.eye.rely * w.rely) / (1 + t / 6), times = Math.max(1, Math.ceil((1.6 - t) / Math.max(0.05, gain)));
  return { shop: s.id, text: times <= 1 ? `${s.who} at ${s.name}: "Beat ${R.name} and your next tune is on me."` : times <= 3 ? `${s.who} at ${s.name} would pay for a tune after about ${times} results like beating ${R.name}. Beating the same crew twice counts for half.` : `${s.who} at ${s.name} is watching. A win against more power than yours is worth the most.` };
}
export { SHOPS, shopById, KIND_WORDS };
