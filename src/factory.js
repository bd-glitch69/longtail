// LONG/TAIL: the Factory League. c.works in the save. Six works teams, two seats each, a reserve apiece, six rounds in a 63-day season on the career's own calendar.
//
// ONE RULE FOR EVERY RACE. A round is held on its day by running real races in src/sim.js (src/works-boats.js builds the boats). Every seed, wind and reaction comes from a name,
// a season and a round, so a round is the same whether anybody watches: watching is running the stored race again. The only thing that can change a round is you driving in it.
// The danger is the simulation's own. Before each race the driver reads the team's test sheet (how often each set-up failed to finish in that water, src/works-data.js), and takes
// the fast set-up, the safe one, or stands down. Nobody dies. A wreck can put a driver out for a round, and the reserve steps in.
//
// SEATS ARE FILLED FROM PEOPLE. Contracts have dates. When one runs out the driver has to be worth it, or test for it against people from the river, whose cases are made from races
// they really ran and from shops that trust them. The test is run in the same boat on the same water. Purses, salaries and the odds of injury and retirement are invented.
import * as C from './career.js';
import * as CH from './champ.js';
import * as D from './drivers.js';
import * as RV from './river.js';
import * as T from './shops.js';
import { RNG, hash32 } from './rng.js';
import { dunked, runHeadless, START } from './sim.js';
import { PACKAGES, worksSpec, DIST, CHOPS, WINDS } from './works-boats.js';
/** Which set of works boats this copy of the game carries. A round run with another set cannot be shown again: it would be a different race. */
export const BOATS = hash32(JSON.stringify(PACKAGES.map((p) => [p.id, p.base, p.marks.map((m) => [m.v, m.s])])));
import { shopById } from './shopdata.js';

export const YOU = 'you', SEASON = 63, ROUNDS = [5, 14, 24, 33, 43, 52], CALL = 54, TEST = 57, LAST = 61; // days of the season
export const POINTS = { W: 12, F: 8, SF: 5, H: 3, L: 1, X: 0 }, PRIZE = { W: 240000, F: 120000, SF: 60000, H: 30000, L: 15000, X: 8000 };
export const TITLE = [900000, 400000, 200000], BUILDERS = [1200000, 600000, 300000], PLACES = { W: 'won the round', F: 'lost the final', SF: 'semi-final', H: 'won a heat', L: 'out in the heats', X: 'did not finish' };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), r2 = (x) => Math.round(x * 100) / 100, P = Object.fromEntries(PACKAGES.map((p) => [p.id, p])), VENUES = ['the Royal Barge basin', 'Bang Pakong bridge', 'the Naval Reach', 'Songkhla lagoon', 'Nong Khai', 'Chao Phraya Long Mile'];
export const teams = PACKAGES, pack = (id) => P[id];
const Z = () => ({ st: 0, w: 0, wr: 0, bl: 0, ab: 0, pts: 0, rounds: 0, wins: 0, titles: 0, earn: 0, top: 0 });
export const person = (c, did) => (did === YOU ? null : RV.drv(c.river, did));
export const nameOf = (c, did) => (did === YOU ? 'You' : (person(c, did) || { shown: 'somebody' }).shown);
const was = (c, did) => (did === YOU ? 'You were' : nameOf(c, did) + ' was');
export const contractOf = (W, did) => W.ct[did] || null;
const stat = (W, did) => W.stat[did] || (W.stat[did] = Z()), driveOf = (c, did) => (did === YOU ? c.works.me.drv : RV.seatNums(person(c, did)));
const say = (c, t) => { const W = c.works; W.news.push({ d: c.works.day, t }); if (W.news.length > 60) W.news.shift(); }, tell = (c, t) => { (c.works.tell = c.works.tell || []).push(t); };
export const dayOf = (W, n) => W.start + n;
export const seated = (W) => PACKAGES.flatMap((p) => W.teams[p.id].seat.map((did, i) => ({ did, team: p.id, i })));

/** The league opens on the day the save first meets it. Nobody in it has a past: they are in their seats, and what they do from here is what there is to know. */
function open(c) {
  const seed = (c.champ.seed ^ 0xfac7) >>> 0, W = c.works = { v: 1, seed, s: 1, start: c.day <= 1 ? 1 : c.day, day: c.day - 1, k: 0, teams: {}, ct: {}, stat: {}, pts: {}, out: {}, hist: [], rounds: [], last: null, cur: null, rec: { et: null, top: null }, tests: [], vac: [], inv: null, offer: null, me: null, follow: null, news: [], opened: c.day };
  const r = new RNG(hash32(seed, 'open')), w = c.river;
  PACKAGES.forEach((p, n) => { const t = W.teams[p.id] = { m: 0, seat: [], res: '', pts: 0, wins: 0, titles: 0, money: Math.round(r.range(0.8, 2.4) * 1e6), made: 1, seasons: [] };
    for (let i = 0; i < 3; i++) { const d = D.makeDriver(w, new RNG(hash32(seed, 'driver', p.id, i)), { age: i === 2 ? r.int(18, 25) : r.int(21, 44) }), skill = r2(i === 2 ? r.range(0.72, 0.86) : r.range(0.8, 0.96)); d.real = d.keep = true; d.works = p.id; RV.driveOf(d); d.drive.skill = skill; d.past = `In ${i === 2 ? 'the reserve seat at' : 'a works seat at'} ${p.name} on the day this book was opened. What came before is not written down.`; d.hist.employers.push({ team: p.name + (i === 2 ? ' (reserve)' : ''), cid: 'w:' + p.id, from: w.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 });
      if (i < 2) t.seat.push(d.id); else t.res = d.id; W.ct[d.id] = { team: p.id, res: i === 2, from: 1, to: i === 2 ? 1 : 1 + ((n + i) % 2), sal: i === 2 ? 4000 : Math.round((6000 + 26000 * (skill - 0.8) / 0.16) / 500) * 500, share: i === 2 ? 0.08 : r2(0.12 + 0.12 * (skill - 0.8) / 0.16) }; } });
  say(c, `The Factory League: six teams, twelve boats and ${DIST} metres. First round on day ${dayOf(W, ROUNDS[0])}.`); return W;
}

// ---------------------------------------------------------------- the machinery and the water
/** The test sheet read between its columns: how often a set-up failed to finish, and its time, in this water. */
export function sheetAt(team, m, set, chop, wind) {
  const S = P[team].marks[m][set === 'f' ? 'fast' : 'safe'], at = (A, x) => { let i = 0; while (i < A.length - 2 && x > A[i + 1]) i++; return [i, clamp((x - A[i]) / (A[i + 1] - A[i]), 0, 1)]; }, [i, u] = at(WINDS, wind), [j, v] = at(CHOPS, chop), mix = (f) => { let n = 0, k = 0; for (const [a, wa] of [[i, 1 - u], [i + 1, u]]) for (const [b, wb] of [[j, 1 - v], [j + 1, v]]) { const x = f(S[a][b]); if (x !== null) { n += x * wa * wb; k += wa * wb; } } return k ? n / k : 99; };
  return { bad: r2(mix((x) => x[0] / x[1])), et: r2(mix((x) => (x[2] < 90 ? x[2] : null))) };
}
/** What a driver of this nerve does with that sheet: the quicker set-up on balance, or neither. */
export function choose(team, m, reck, chop, wind, dmg = 0) {
  const f = sheetAt(team, m, 'f', chop, wind), s = sheetAt(team, m, 's', chop, wind), cost = (x) => x.et + x.bad * (13 - 9 * reck), best = cost(f) <= cost(s) ? ['f', f] : ['s', s], limit = 0.3 + 0.45 * reck; if (dmg > 0.85) return 'x'; return best[1].bad > limit ? (s.bad <= limit ? 's' : f.bad <= limit ? 'f' : 'x') : best[0];
}
export function water(W, k = W.k, s = W.s) { const r = CH.stream(W.seed, 'water', s, k), chop = +(0.3 + r() * r() * 2.4).toFixed(1), wind = Math.round((r() - 0.4) * 10), hour = [9.5, 12, 15, 17.6, 17.6, 18.9, 21][Math.floor(r() * 7)]; return { chop, wind, hour, place: VENUES[k % 6], words: (chop < 0.7 ? 'glassy' : chop < 1.3 ? 'a light chop' : chop < 2 ? 'choppy' : 'rough') + (wind >= 1 ? `, ${wind} m/s headwind` : wind <= -1 ? `, ${-wind} m/s tailwind` : ', still air') }; }
const specOf = (x) => { const m = P[x.t].marks[x.m]; return worksSpec(P[x.t], x.s === 's' ? Object.assign({}, m.v, m.s) : m.v, x.drv, { eng: x.dmg || 0 }, P[x.t].boat); };
/** The options that give a stored race again, exactly. */
export const optsOf = (R) => ({ specs: [specOf(R.a), specOf(R.b)], distance: DIST, chop: R.chop, wind: R.wind, seed: R.seed, structural: R.st, dunk: dunked(R.v), playerRT: R.rt[0] === null ? undefined : R.rt[0], aiRT: R.rt[1], hour: R.hour });

// ---------------------------------------------------------------- a round
function openRound(c, k) {
  const W = c.works, w = water(W, k), ent = [];
  for (const { did, team, i } of seated(W)) { let who = did, sub = ''; if ((W.out[did] || 0) > 0) { who = W.teams[team].res; sub = did; if ((W.out[who] || 0) > 0) who = ''; } ent.push({ who, t: team, i, sub, dmg: 0 }); }
  const r = new RNG(hash32(W.seed, 'draw', W.s, k)); let L = ent.slice(); for (let guard = 0; guard < 40; guard++) { L = ent.slice(); for (let i = L.length - 1; i > 0; i--) { const j = r.int(0, i); [L[i], L[j]] = [L[j], L[i]]; } if (L.every((x, i) => i % 2 || x.t !== L[i + 1].t)) break; } // teammates do not meet in the heats
  W.cur = Object.assign({ s: W.s, k, day: dayOf(W, ROUNDS[k]), ent: L, races: [], mine: L.some((x) => x.who === YOU), pick: null, st: !!c.structural }, w); return W.cur;
}
const winnerOf = (R) => (R.w === 0 ? R.a.who : R.w === 1 ? R.b.who : null);
/** The next race of the round, or null when it is over. Heats, then the four fastest winners (made up with the fastest losers if there are not four), then the final. */
export function next(c) {
  const m = c.works.cur; if (!m) return null; const get = (x) => m.races.filter((R) => R.rd === x), H = get('H'), ent = (who) => m.ent.find((e) => e.who === who);
  const mk = (rd, i, a, b) => { if (b && b.who === YOU) [a, b] = [b, a]; return { rd, i, a, b, mine: !!(m.mine && a && a.who === YOU) }; }; if (H.length < 6) return mk('H', H.length, m.ent[H.length * 2], m.ent[H.length * 2 + 1]);
  const time = (who) => { const R = H.find((x) => x.a.who === who || x.b.who === who); return R.a.who === who ? R.et[0] : R.et[1]; }, wins = H.map(winnerOf).filter(Boolean), fast = wins.filter(time).sort((a, b) => time(a) - time(b)), walk = wins.filter((x) => !time(x)), lose = H.flatMap((R) => [R.a.who, R.b.who]).filter((x) => x && !wins.includes(x) && time(x)).sort((a, b) => time(a) - time(b)), four = [...fast, ...walk, ...lose].slice(0, 4), S = get('S');
  if (S.length < 2) { const p = S.length ? [four[1], four[2]] : [four[0], four[3]]; return mk('S', S.length, ent(p[0]) || null, ent(p[1]) || null); }
  if (!get('F').length) return mk('F', 0, ent(winnerOf(S[0])) || null, ent(winnerOf(S[1])) || null); return null;
}
/** Everything the next race needs. If you are in it and set is given, that is the set-up you asked for. */
export function prepare(c, nx, set) {
  const W = c.works, m = W.cur, n = m.races.length, rnd = CH.stream(W.seed, 'rt', m.s, m.k, n), lane = (e) => { if (!e || !e.who) return { who: '', t: e ? e.t : '', s: 'x', drv: [60, 0.5, 0.5], m: 0, dmg: 0 }; const drv = driveOf(c, e.who), t = W.teams[e.t]; return { who: e.who, t: e.t, m: t.m, dmg: e.dmg, drv, s: e.who === YOU && set ? set : choose(e.t, t.m, drv[2], m.chop, m.wind, e.dmg) }; };
  const a = lane(nx.a), b = lane(nx.b), rt = [a, b].map((x) => CH.reaction({ skill: x.drv[1], reckless: x.drv[2], steady: x.drv[3] }, rnd)); return { v: START, rd: nx.rd, i: nx.i, n, a, b, rt: [nx.mine && set ? null : rt[0], rt[1]], chop: m.chop, wind: m.wind, hour: m.hour, st: m.st, seed: hash32('works', W.seed, m.s, m.k, n) >>> 0, place: m.place };
}
/** Run the next race, or book the one you have just driven (played: the finished race, with the set-up you chose). */
export function runNext(c, played, set) {
  const W = c.works, m = W.cur, nx = next(c); if (!nx) return null; const R = prepare(c, nx, played || set ? set : undefined), ax = R.a.s === 'x', bx = R.b.s === 'x';
  if (ax || bx) { R.w = ax && bx ? -1 : ax ? 1 : 0; R.et = [0, 0]; R.tr = [0, 0]; R.end = [ax ? 'stood down' : 'walked over', bx ? 'stood down' : 'walked over']; R.why = ax && bx ? 'nobody would take this water' : `${nameOf(c, (ax ? R.a : R.b).who) || 'The other boat'} stood down`; for (const x of [R.a, R.b]) if (x.who && x.s === 'x') stat(W, x.who).ab++; if (R.rt[0] === null) R.rt[0] = 0.2; m.races.push(R); return R; }
  const race = played || runHeadless(optsOf(R)).race, res = race.result, B = race.boats; if (R.rt[0] === null) R.rt[0] = +(res.boats[0].rt === null ? 0.2 : res.boats[0].rt).toFixed(4);
  R.w = res.winner === 0 || res.winner === 1 ? res.winner : -1; R.et = [0, 1].map((i) => (res.boats[i].et && !res.boats[i].foul ? +res.boats[i].et.toFixed(3) : 0)); R.tr = B.map((b) => Math.round((b.trapSpeed || 0) * 3.6)); R.top = B.map((b) => Math.round(b.maxSpeed * 3.6));
  R.end = B.map((b, i) => (b.crashed ? 'wrecked' : b.blown ? 'blew up' : res.boats[i].foul ? 'jumped the light' : !res.boats[i].et ? 'broke' : 'finished')); R.why = R.w < 0 ? 'nobody finished' : R.end[1 - R.w] === 'finished' ? 'at the line' : `${nameOf(c, (R.w ? R.a : R.b).who)} ${R.end[1 - R.w]}`;
  [R.a, R.b].forEach((x, i) => { const s = stat(W, x.who), e = m.ent.find((q) => q.who === x.who); s.st++; if (R.w === i) s.w++; if (B[i].crashed) s.wr++; if (B[i].blown) s.bl++; s.top = Math.max(s.top, R.top[i]); e.dmg = B[i].blown ? 1 : +Math.min(0.95, B[i].dmg || 0).toFixed(3); e.top = Math.max(e.top || 0, R.top[i]); if (B[i].crashed) e.wreck = true; if (R.end[i] !== 'finished' && R.w !== i) e.dnf = true;
    if (R.et[i] && (!W.rec.et || R.et[i] < W.rec.et.et)) { W.rec.et = { et: R.et[i], who: x.who, name: nameOf(c, x.who), t: x.t, m: x.m, d: m.day, place: m.place, was: W.rec.et ? { et: W.rec.et.et, name: W.rec.et.name } : null }; e.rec = true; } if (!B[i].crashed && R.tr[i] && (!W.rec.top || R.tr[i] > W.rec.top.v)) W.rec.top = { v: R.tr[i], who: x.who, name: nameOf(c, x.who), t: x.t, m: x.m, d: m.day }; });
  m.races.push(R); return R;
}
function finish(c) {
  const W = c.works, m = W.cur, F = m.races.find((R) => R.rd === 'F'), S = m.races.filter((R) => R.rd === 'S'), H = m.races.filter((R) => R.rd === 'H'), place = {}, put = (who, p) => { if (who && !place[who]) place[who] = p; };
  if (F && F.w >= 0) { put(winnerOf(F), 'W'); put((F.w ? F.a : F.b).who, 'F'); } else if (F) { put(F.a.who, 'F'); put(F.b.who, 'F'); } for (const R of S) { put(R.a.who, 'SF'); put(R.b.who, 'SF'); } for (const R of H) for (const [x, i] of [[R.a, 0], [R.b, 1]]) put(x.who, R.w === i ? 'H' : R.et[i] ? 'L' : 'X');
  const take = {}; for (const e of m.ent) { if (!e.who) continue; const p = place[e.who] || 'X', ct = W.ct[e.who] || { sal: 0, share: 0.1 }, s = stat(W, e.who), t = W.teams[e.t], cut = Math.round(PRIZE[p] * ct.share / 100) * 100, d = person(c, e.who); W.pts[e.who] = (W.pts[e.who] || 0) + POINTS[p]; s.pts += POINTS[p]; s.rounds++; t.pts += POINTS[p]; t.money += PRIZE[p] - cut - ct.sal - (e.wreck ? 90000 : 0); s.earn += cut + ct.sal; take[e.who] = { p, cut, sal: ct.sal };
    if (p === 'W') { s.wins++; t.wins++; } if (d) { d.econ.money += cut + ct.sal; d.hist.meets = (d.hist.meets || 0) + (p === 'W' ? 1 : 0); } else { c.money += cut + ct.sal; W.me.earn += cut + ct.sal; c.log.push(`Day ${m.day}. Factory League round ${m.k + 1}: ${PLACES[p]}. Salary ${ct.sal.toLocaleString()} and ${cut.toLocaleString()} of the team's ${PRIZE[p].toLocaleString()} baht.`); }
    if (e.wreck && CH.stream(W.seed, 'hurt', m.s, m.k, e.who)() < 0.3) { W.out[e.who] = 2; say(c, `${nameOf(c, e.who)} ${e.who === YOU ? 'are' : 'is'} out of the next round after the wreck at ${m.place}. ${e.who === W.teams[e.t].res ? '' : `${nameOf(c, W.teams[e.t].res)} will drive.`}`.trim()); } }
  // the drivers' own book counts these races like any others they ran
  for (const R of m.races) if (R.end[0] !== 'stood down' && R.end[1] !== 'stood down') [R.a, R.b].forEach((x, i) => { const d = person(c, x.who); if (!d) return; const e = d.hist.employers[d.hist.employers.length - 1] || {}; d.hist.starts++; e.starts = (e.starts || 0) + 1; if (R.w === i) { d.hist.wins++; e.wins = (e.wins || 0) + 1; } if (R.end[i] === 'wrecked') { d.hist.wrecks++; e.wrecks = (e.wrecks || 0) + 1; } });
  if (W.me && place[YOU]) W.me.drv[1] = r2(Math.min(0.92, W.me.drv[1] + 0.01)); for (const k of Object.keys(W.out)) { if (W.out[k] > 0) W.out[k]--; if (!W.out[k]) delete W.out[k]; }
  const win = Object.keys(place).find((x) => place[x] === 'W'), we = win && m.ent.find((e) => e.who === win), top = Math.max(0, ...m.ent.map((e) => e.top || 0)), recs = m.ent.filter((e) => e.rec); W.last = { s: m.s, k: m.k, day: m.day, place: m.place, words: m.words, chop: m.chop, wind: m.wind, races: m.races, boats: BOATS, placed: place, take, top, seen: false, mine: m.mine };
  W.rounds.push({ s: m.s, k: m.k, day: m.day, place: m.place, words: m.words, win: win || '', name: win ? nameOf(c, win) : 'nobody', t: we ? we.t : '', et: F && F.w >= 0 ? F.et[F.w] : 0, wrecks: m.ent.filter((e) => e.wreck).length, stood: m.races.reduce((n, R) => n + (R.a.s === 'x' && R.a.who ? 1 : 0) + (R.b.s === 'x' && R.b.who ? 1 : 0), 0), top });
  if (win) say(c, `Round ${m.k + 1} at ${m.place}: ${nameOf(c, win)} won for ${P[we.t].name}. ${PRIZE.W.toLocaleString()} baht to the team, ${take[win].cut.toLocaleString()} of it to the driver.`); else say(c, `Round ${m.k + 1} at ${m.place}: nobody won it. The water did.`);
  if (recs.length && W.rounds.length > 1) say(c, `A new record over ${DIST} metres: ${W.rec.et.et.toFixed(3)} s, ${W.rec.et.name}, ${P[W.rec.et.t].boat} Mk ${W.rec.et.m + 1}.`);
  if (W.follow && place[W.follow]) tell(c, `${nameOf(c, W.follow)}, who you follow, ${PLACES[place[W.follow]]} at ${m.place}.`); W.cur = null; W.k = m.k + 1;
}
/** Carry the open round to its end. You not being there means the reserve takes your boat out. */
export function runOut(c) { const W = c.works, m = W.cur; if (!m) return; if (m.mine && !m.races.some((R) => R.a.who === YOU)) { const e = m.ent.find((x) => x.who === YOU), res = W.teams[e.t].res; if (res && !m.ent.some((x) => x.who === res) && !W.out[res]) { e.who = res; e.sub = YOU; W.me.missed = (W.me.missed || 0) + 1; say(c, `You were not at ${m.place}. ${nameOf(c, res)} drove your boat.`); } } m.mine = false; for (let g = 0; g < 12 && next(c); g++) runNext(c); if (m.races.length >= 9) finish(c); }
/** You are at the round: everybody else's races are run until it is your turn. Returns your race, or null when the round is over. */
export function toMine(c) { const W = c.works; for (let g = 0; g < 12; g++) { if (!W.cur) return null; const nx = next(c); if (!nx) { finish(c); return null; } if (nx.mine) { if (!nx.b || !nx.b.who) { runNext(c, null, 's'); continue; } const R = prepare(c, nx, 's'); if (R.b.s === 'x') { runNext(c, null, 's'); continue; } return nx; } runNext(c); } return null; }
export const played = (c, race, set) => { const R = runNext(c, race, set); return R; };
export const standDownRace = (c) => runNext(c, null, 'x');

// ---------------------------------------------------------------- who gets the call
/** A driver's case, from what can be seen: races run this season, and who will speak for them. 0 to about 1.3. */
export function caseFor(c, did) {
  const W = c.works, ch = c.champ, why = []; let v = 0; const rec = T.recommenders(c, did);
  if (did === YOU) { const pace = T.recentPace(c), n = (ch.places[YOU] || []).length, per = n ? (ch.pts[YOU] || 0) / Math.max(4, n) : 0; v = Math.max(Math.min(1, pace / 11), per / 14); if (pace > 2) why.push('what you have beaten lately'); if (per > 6) why.push(`${ch.pts[YOU]} championship points from ${n} meetings`); }
  else { const w = c.river, seat = Object.keys(w.seat).find((k) => w.seat[k] === did), d = person(c, did), s = W.stat[did]; if (!d) return { v: 0, why, rec };
    if (seat) { const last = ch.hist[ch.hist.length - 1], pl = ch.places[seat] || [], use = pl.length >= 3 || !last, per = use ? (ch.pts[seat] || 0) / Math.max(3, pl.length) : (last.table.find((r) => r[0] === seat) || [0, 0])[1] / 8; v = per / 14; why.push(`${use ? ch.pts[seat] || 0 : Math.round(per * 8)} championship points ${use ? 'this season' : 'last season'}`); const kw = CH.powerOf(CH.teamOf(ch, seat)), rank = ch.teams.filter((t) => CH.powerOf(t) > kw).length; if (rank >= 7 && per > 5) { v += 0.12; why.push('done with one of the smaller engines'); } }
    else if (W.ct[did]) { const ct = W.ct[did], per = (W.pts[did] || 0) / 6; v = ct.res ? 0.42 + per / 14 : per / 8; why.push(ct.res ? `reserve at ${P[ct.team].name}` : `${W.pts[did] || 0} league points`); }
    else { const h = d.hist, rate = h.starts >= 8 ? h.wins / h.starts : 0; v = rate * 0.62; why.push(`${h.wins} wins from ${h.starts} starts on the back-river`); if (s && s.st) { v += 0.15; why.push('has driven a works boat before'); } }
    const age = D.ageOf(w, d); if (age <= 22 && v > 0.25) { v += 0.08; why.push(`${age} years old`); } if (age >= 52) v -= 0.1; }
  if (rec.length) { v += 0.14; why.push(`recommended by ${shopById[rec[0]].name}`); } return { v: r2(v), why, rec };
}
/** Would they come? A driver with their own boat and no wish to leave it says so. */
export function willing(c, did) { const d = person(c, did); if (!d) return ''; const w = c.river, seat = Object.keys(w.seat).find((k) => w.seat[k] === did), loves = d.own && seat ? 0.55 * d.pers.loyal + 0.35 * (1 - d.pers.amb) + (D.ageOf(w, d) > 55 ? 0.3 : 0) : 0; return loves > 0.52 ? `would not leave "${CH.boatOf(c, seat)}"` : D.ageOf(w, d) >= 60 ? 'says they are too old for it' : ''; }
function call(c) { // contracts that run out: a driver who has earned it is signed again; the rest must test for it
  const W = c.works; W.vac = []; const order = builders(W).map((x) => x.id);
  for (const id of order) { const t = W.teams[id]; t.seat.forEach((did, i) => { const ct = W.ct[did]; if (!ct || ct.to > W.s) return; const mate = t.seat[1 - i], p = W.pts[did] || 0, q = W.pts[mate] || 0, wr = W.stat[did] ? W.stat[did].wr : 0, good = p >= 22 && p >= 0.8 * q || p >= 34;
      if (good) { if (did === YOU) makeOffer(c, id, i, 'You have earned another season.', null); else { ct.from = W.s + 1; ct.to = W.s + 1 + (CH.stream(W.seed, 'term', W.s, did)() < 0.4 ? 1 : 0); ct.sal = Math.round(Math.min(45000, ct.sal * (p >= 34 ? 1.25 : 1.05)) / 500) * 500; ct.share = r2(Math.min(0.3, ct.share + (p >= 34 ? 0.02 : 0))); say(c, `${P[id].name} has signed ${nameOf(c, did)} again, to the end of season ${ct.to}.`); } return; }
      void wr; W.vac.push({ team: id, i, old: did, pts: p, list: [], done: false }); }); }
  const pool = [...c.champ.teams.map((t) => c.river.seat[t.id]), ...c.river.drivers.filter((d) => d.status === 'racing' && !d.real && d.hist.starts >= 8).map((d) => d.id), ...PACKAGES.map((p) => W.teams[p.id].res)].filter((x, i, a) => x && a.indexOf(x) === i && x !== c.river.mine), scored = pool.map((did) => Object.assign({ did }, caseFor(c, did))).sort((a, b) => b.v - a.v || (a.did < b.did ? -1 : 1)), asked = new Set(), mine = W.me || W.offer ? null : Object.assign({ did: YOU }, caseFor(c, YOU));
  for (const V of W.vac) { V.day = dayOf(W, TEST) + W.vac.indexOf(V) % 4; V.bad = 0; const reserve = W.teams[V.team].res; if (reserve && !asked.has(reserve)) { asked.add(reserve); const s = scored.find((x) => x.did === reserve); V.list.push({ did: reserve, why: (s ? s.why : ['the reserve']).slice(0, 3), v: s ? s.v : 0.4 }); }
    if (mine && !W.inv && mine.v >= 0.42 && c.day >= W.opened + 40) { V.list.push({ did: YOU, why: mine.why.slice(0, 3), v: mine.v }); W.inv = { team: V.team, i: V.i, day: V.day, until: V.day, yes: null, runs: [], why: mine.why.slice(0, 3) }; W.firstCall = W.firstCall || { day: W.day, s: W.s }; T.letter(c, { shop: null, team: V.team, from: P[V.team].name, subject: 'A test', text: `We have a seat that is not settled for next season. We have been keeping a list, and you are on it: ${mine.why.join(', ')}.\n\nCome and drive "${P[V.team].boat}". Three runs, the same water as ${V.list.filter((x) => x.did !== YOU).map((x) => nameOf(c, x.did)).concat(nameOf(c, V.old)).join(' and ')}. We look at three things: how quick you are, how alike your runs are, and whether the boat comes back.\n\nThe boat is on the water until the end of day ${V.day}.`, inv: true }); }
    for (const x of scored) { if (V.list.length >= 3) break; if (asked.has(x.did) || x.v < 0.3) continue; const no = willing(c, x.did); asked.add(x.did); if (no) { W.declined = W.declined || []; W.declined.push({ s: W.s, did: x.did, team: V.team, why: no }); if (W.declined.length > 20) W.declined.shift(); say(c, `${nameOf(c, x.did)} was asked to test for ${P[V.team].name} and ${no}.`); continue; } V.list.push({ did: x.did, why: x.why.slice(0, 3), v: x.v }); }
    if (V.old === YOU && !W.inv) { W.inv = { team: V.team, i: V.i, day: V.day, until: V.day, yes: null, runs: [], why: ['your contract ends'], own: true }; T.letter(c, { shop: null, team: V.team, from: P[V.team].name, subject: 'Your seat', text: `Your contract ends with the season and ${V.pts} points is not enough for us to sign you again without looking.\n\nSo we are looking. Three runs, the same water as ${V.list.map((x) => nameOf(c, x.did)).join(' and ') || 'anybody else who turns up'}. The boat is there until the end of day ${V.day}. If you are the best of them, you stay.`, inv: true }); }
    V.list.push({ did: V.old, why: [`${V.pts} points this season`, 'their contract ends'], v: 0, old: true }); say(c, `${P[V.team].name} will test ${V.list.map((x) => nameOf(c, x.did)).join(', ')} on day ${V.day}. ${nameOf(c, V.old)}'s contract ends with the season.`); }
}
/** The test: the same boat, water and three starts for everybody. Judged on time from the light, on how alike the runs are, and on bringing it back. */
export const testWater = (W) => ({ chop: 0.8, wind: 0, hour: 9.5, seeds: [0, 1, 2].map((i) => hash32('trial', W.seed, W.s, i) >>> 0) });
export function trialOpts(c, team, n, drv, rt) { const W = c.works, t = testWater(W), m = W.teams[team].m, x = { t: team, m, s: 's', drv, dmg: 0 }; return { specs: [specOf(x), specOf(Object.assign({}, x, { drv: [66, 0.85, 0.4] }))], distance: DIST, chop: t.chop, wind: t.wind, seed: t.seeds[n], structural: !!c.structural, playerRT: rt, aiRT: 0.2, hour: t.hour }; }
const runNote = (race) => { const b = race.boats[0], R = race.result.boats[0]; return { et: R.et && !R.foul ? +R.et.toFixed(3) : 0, rt: R.rt === null ? 0.5 : +R.rt.toFixed(3), wreck: !!b.crashed, foul: !!R.foul, tr: Math.round((b.trapSpeed || 0) * 3.6) }; };
export function mark(runs) { const ok = runs.filter((x) => x.et), t = ok.map((x) => x.et + Math.max(0, x.rt)), pace = t.length ? t.reduce((a, b) => a + b, 0) / t.length : 30, spread = t.length > 1 ? Math.max(...t) - Math.min(...t) : 0, lost = runs.filter((x) => !x.et).length + (3 - runs.length); return { pace: r2(pace * 10) / 10, spread: +spread.toFixed(3), lost, score: +(pace + 0.5 * spread + 1.5 * lost).toFixed(3) }; }
function decide(c, V) {
  const W = c.works; for (const x of V.list) { if (x.did === YOU) { const I = W.inv; x.runs = I && I.yes !== false ? I.runs : []; if (!x.runs.length) { x.absent = true; continue; } } else { const drv = driveOf(c, x.did); x.runs = [0, 1, 2].map((n) => runNote(runHeadless(trialOpts(c, V.team, n, drv, CH.reaction({ skill: drv[1], reckless: drv[2] }, CH.stream(W.seed, 'trt', W.s, x.did, n)))).race)); } x.m = mark(x.runs); }
  if (!V.list.some((x) => x.m)) { V.done = true; const nu = newcomer(c, V.team, 'v' + V.i); V.said = 'Nobody else came to the test.'; W.inv = V.old === YOU ? null : W.inv; W.moves = W.moves || []; W.moves.push({ V: { team: V.team, i: V.i, old: V.old }, did: nu, ct: Object.assign({}, W.ct[nu], { from: W.s + 1, to: W.s + 1 }) }); return; }
  const L = V.list.filter((x) => x.m).sort((a, b) => a.m.score - b.m.score || (a.did < b.did ? -1 : 1)), win = L[0], second = L[1]; V.done = true; V.win = win.did; const gap = second ? r2(second.m.score - win.m.score) : 0;
  V.said = second ? (win.m.lost < second.m.lost ? `${nameOf(c, second.did)} did not finish every run. ${nameOf(c, win.did)} did.` : second.m.pace < win.m.pace ? `${was(c, second.did)} quicker on average. ${win.did === YOU ? 'Your' : nameOf(c, win.did) + '\'s'} three runs were closer together.` : `${was(c, win.did)} ${gap.toFixed(2)} s better than ${second.did === YOU ? 'you' : nameOf(c, second.did)} once consistency was counted.`) : 'Nobody else finished.';
  W.tests.push({ s: W.s, day: W.day, team: V.team, old: V.old, win: win.did, said: V.said, rows: V.list.map((x) => ({ did: x.did, name: nameOf(c, x.did), m: x.m || null, absent: !!x.absent })) }); if (W.tests.length > 24) W.tests.shift();
  if (V.list.some((x) => x.did === YOU)) { const me = V.list.find((x) => x.did === YOU); W.inv = null; if (win.did === YOU) { makeOffer(c, V.team, V.i, `${V.said}`, second ? second.did : V.old); return; } T.letter(c, { shop: null, team: V.team, from: P[V.team].name, subject: 'The test', text: me.absent ? `The boat was on the water and you were not there. ${nameOf(c, win.did)} has the seat.` : `${nameOf(c, win.did)} has the seat.\n\nYou averaged ${me.m.pace.toFixed(2)} s from the light with ${me.m.spread.toFixed(2)} s between your best and worst${me.m.lost ? `, and ${me.m.lost} run${me.m.lost > 1 ? 's' : ''} did not count` : ''}. ${nameOf(c, win.did)} averaged ${win.m.pace.toFixed(2)} with ${win.m.spread.toFixed(2)}${win.m.lost ? ` and lost ${win.m.lost}` : ''}. That is what separated you.\n\nWe keep the list from year to year.` }); }
  sign(c, V, win.did);
}
/** Put a driver in a seat, and find somewhere for whoever was in it. */
function sign(c, V, did) {
  const W = c.works, t = W.teams[V.team], w = c.river, nm = nameOf(c, did); const has = did === YOU ? 'have' : 'has'; say(c, did === V.old ? `${nm} ${has} kept the seat at ${P[V.team].name}. ${V.said || ''}` : `${nm} ${has} the seat at ${P[V.team].name} for season ${W.s + 1}. ${V.said || ''} ${V.old === YOU ? 'You are' : nameOf(c, V.old) + ' is'} out.`);
  const sk = did === YOU ? W.me.drv[1] : driveOf(c, did)[1], ct = { team: V.team, res: false, from: W.s + 1, to: W.s + 1 + (did === V.old ? 0 : CH.stream(W.seed, 'term', W.s, did)() < 0.4 ? 1 : 0), sal: Math.round((7000 + 90000 * Math.max(0, sk - 0.75) * 0.5) / 500) * 500, share: r2(0.12 + clamp(sk - 0.75, 0, 0.2) * 0.5) };
  if (did === V.old) { W.ct[did] = Object.assign(ct, { sal: Math.round((W.ct[did] || ct).sal * 0.85 / 500) * 500 }); return; }
  W.moves = W.moves || []; W.moves.push({ V: { team: V.team, i: V.i, old: V.old }, did, ct }); void t; void w; // it happens when the season has ended
}
function move(c, M) {
  const W = c.works, t = W.teams[M.V.team], w = c.river, d = person(c, M.did), was = W.ct[M.did]; if (d && d.status !== 'racing') return; // it can happen that they stopped in between
  if (was && was.res) W.teams[was.team].res = W.teams[was.team].res === M.did ? '' : W.teams[was.team].res; else if (d && !was) RV.leaveSeat(c, M.did, `signed for ${P[M.V.team].name}`);
  if (d) { const e = d.hist.employers[d.hist.employers.length - 1]; if (e && e.to === null) e.to = w.season; d.works = M.V.team; d.real = d.keep = true; d.hist.employers.push({ team: P[M.V.team].name, cid: 'w:' + M.V.team, from: w.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 }); if (d.hist.employers.length > 14) d.hist.employers.shift(); RV.note(d, w, `signed for ${P[M.V.team].name}.`); }
  t.seat[M.V.i] = M.did; W.ct[M.did] = M.ct; W.hires = (W.hires || 0) + 1; if (M.V.old && M.V.old !== M.did) displaced(c, M.V.old, M.V.team);
}
/** Somebody has lost a works seat: a reserve place if one is open and they are wanted, or back to the river. */
function displaced(c, did, team) {
  const W = c.works, d = person(c, did); delete W.ct[did]; if (did === YOU) { leaveWorks(c, `${P[team].name} did not keep you`); return; } if (!d) return; const free = PACKAGES.find((p) => !W.teams[p.id].res && p.id !== team), old = d.hist.employers[d.hist.employers.length - 1];
  if (free && D.ageOf(c.river, d) < 48) { W.teams[free.id].res = did; W.ct[did] = { team: free.id, res: true, from: W.s + 1, to: W.s + 1, sal: 4000, share: 0.08 }; if (old && old.to === null) old.to = c.river.season; d.hist.employers.push({ team: P[free.id].name + ' (reserve)', cid: 'w:' + free.id, from: c.river.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 }); d.works = free.id; say(c, `${d.shown} has gone to ${P[free.id].name} as reserve.`); return; }
  if (old && old.to === null) old.to = c.river.season; delete d.works; RV.comeBack(c, did, `lost the works seat at ${P[team].name}`); say(c, `${d.shown} is back on the river${d.boat ? ` with "${d.boat}"` : d.fate ? `: ${d.fate}` : ''}.`);
}
export const builders = (W) => PACKAGES.map((p) => Object.assign({ id: p.id }, W.teams[p.id])).sort((a, b) => b.pts - a.pts || b.wins - a.wins || (a.id < b.id ? -1 : 1));
export const table = (W) => Object.entries(W.pts).map(([did, pts]) => ({ did, pts, team: (W.ct[did] || {}).team })).sort((a, b) => b.pts - a.pts || (a.did < b.did ? -1 : 1));

// ---------------------------------------------------------------- your contract
function makeOffer(c, team, i, said, runner) {
  const W = c.works, again = !!W.me, sk = (W.me ? W.me.drv[1] : 0.74), best = (W.pts[YOU] || 0) >= 34, ct = again ? W.ct[YOU] : null; W.offer = { team, i, said, runner, old: again ? null : W.teams[team].seat[i], again, sal: again ? Math.round(ct.sal * (best ? 1.3 : 1.1) / 500) * 500 : Math.round((7000 + 45000 * Math.max(0, sk - 0.72)) / 500) * 500, share: again ? r2(Math.min(0.3, ct.share + (best ? 0.03 : 0.01))) : 0.12, from: W.s + 1, to: W.s + 1, until: dayOf(W, SEASON - 1), day: W.day };
  T.letter(c, { shop: null, team, from: P[team].name, subject: again ? 'Next season' : 'The seat is yours if you want it', text: `${said}\n\nThe papers are on the factory page. Read them. We need an answer by the end of day ${W.offer.until}${runner ? `, or ${nameOf(c, runner)} gets the call` : ''}.`, job: true });
}
/** What you would be agreeing to, in the same order every time. */
export function offerTerms(c, O = c.works.offer) {
  const W = c.works, t = O.team, mate = W.teams[t].seat[1 - O.i], deals = T.dealsOf(c), lent = deals.filter((d) => d.kind === 'loan' || d.kind === 'proptest');
  return [['Pay', `${O.sal.toLocaleString()} ฿ a round, six rounds a season: ${(O.sal * 6).toLocaleString()} ฿. A win is worth ${Math.round(PRIZE.W * O.share).toLocaleString()} ฿ more to you.`], ['Purse share', `${Math.round(O.share * 100)}% of what the team wins with your boat. The rest is the team's.`], ['Seat', `A race seat beside ${nameOf(c, mate)}. You score for the team together, and you are measured against each other.`], ['Term', `Season ${O.from}, from day ${dayOf(W, SEASON)} to day ${dayOf(W, SEASON * 2) - 1}.`],
    ['The boat', `"${P[t].boat}" belongs to the team. You choose the fast set-up, the safe one, or to stand down. You cannot change what it is made of.`], ['Testing', `The team develops the boat between seasons with its own test drivers. Nothing is asked of you but to turn up: miss two rounds and they can end it.`], ['Next year', 'They keep you if you score 22 points and keep up with your teammate. If not, you test for the seat like anybody else.'],
    ['Your boat', `"${c.name}" goes into storage as she is. You cannot race her while you are under contract. She is waiting when you come back.`], ['Your shops', deals.length ? `${deals.map((d) => shopById[d.shop].name).join(', ')}: these agreements end, and nobody holds it against you.${lent.length ? ` What is on loan goes back.` : ''}` : 'You have no private agreements to end.'], ['Leaving', 'You can walk away between rounds. You keep what you have been paid. They will not call again for two seasons.']];
}
export function acceptOffer(c) {
  const W = c.works, O = W.offer; if (!O) return { ok: false, say: 'There is no offer.' }; if (O.again) { Object.assign(W.ct[YOU], { from: O.from, to: O.to, sal: O.sal, share: O.share }); W.offer = null; say(c, `You have signed for another season with ${P[O.team].name}.`); return { ok: true, say: 'Signed for another season.' }; }
  W.me = W.me || { drv: [66, 0.74, 0.4], earn: 0, missed: 0, first: W.s + 1 }; W.moves = W.moves || []; W.moves.push({ V: { team: O.team, i: O.i, old: O.old }, did: YOU, ct: { team: O.team, res: false, from: O.from, to: O.to, sal: O.sal, share: O.share } }); W.me.team = O.team; W.me.waiting = true; W.offer = null; say(c, `You have signed for ${P[O.team].name}. ${nameOf(c, O.old)} loses the seat.`); c.log.push(`Day ${c.day}. Signed for ${P[O.team].name}: season ${O.from}.`); return { ok: true, say: `Signed. It starts on day ${dayOf(W, SEASON)}. Until then your boat is your own.` };
}
export function declineOffer(c) { const W = c.works, O = W.offer; if (!O) return; W.offer = null; if (O.again) { W.vac.push({ team: O.team, i: O.i, old: YOU, list: [], done: true }); say(c, `You have told ${P[O.team].name} you will not be back.`); const res = W.teams[O.team].res; if (res) sign(c, { team: O.team, i: O.i, old: YOU, said: '' }, res); W.me.leaving = true; return; } say(c, `You turned down the seat at ${P[O.team].name}.`); W.refused = { s: W.s, team: O.team }; const n = O.runner || O.old; sign(c, { team: O.team, i: O.i, old: O.old, said: 'They were next on the sheet.' }, n); }
function leaveWorks(c, why) { const W = c.works; if (!W.me) return; W.past = W.past || []; W.past.push({ team: W.me.team, from: W.me.first, to: W.s, earn: W.me.earn, why }); W.skill = W.me.drv.slice(); W.me = null; delete W.ct[YOU]; c.stored = false; delete c.stored; T.letter(c, { shop: null, from: 'The shed', subject: `"${c.name}" is where you left her`, text: `${why}. Your boat is out of storage with everything that was in her. The river is still there, and so are the shops that knew you before.` }); }
/** Walk away between rounds. The reserve has your boat from the next one. */
export function quit(c) { const W = c.works; if (!W.me || W.me.waiting) return { ok: false, say: 'You are not under contract.' }; if (W.cur) return { ok: false, say: 'Not in the middle of a round.' }; const t = W.teams[W.me.team], i = t.seat.indexOf(YOU), team = W.me.team; W.offer = null; W.ban = W.s + 2; const res = t.res; t.seat[i] = res || newcomer(c, team, 'q' + i); if (res) { t.res = ''; W.ct[res] = Object.assign(W.ct[res] || {}, { team, res: false, to: W.s, sal: 7000, share: 0.12 }); t.res = newcomer(c, team, 'r', true); } say(c, `You have walked out on ${P[team].name}. ${nameOf(c, t.seat[i])} has the boat.`); leaveWorks(c, `You left ${P[team].name}`); return { ok: true, say: 'You are your own again.' }; }
/** Nobody on the river to be had: the league brings somebody up from its own school. */
function newcomer(c, team, tag, reserve) { const W = c.works, w = c.river, pool = w.drivers.filter((d) => d.status === 'racing' && !d.real && d.hist.starts >= 5 && D.ageOf(w, d) < 30 && d.id !== w.mine && !W.ct[d.id]).sort((a, b) => b.hist.wins / b.hist.starts - a.hist.wins / a.hist.starts); let d = pool[0]; if (d) RV.leaveSeat(c, d.id, `taken on by ${P[team].name}`); else { const r = new RNG(hash32(W.seed, 'new', W.s, team, tag)); d = D.makeDriver(w, r, { age: r.int(18, 24) }); d.real = d.keep = true; RV.driveOf(d); }
  d.works = team; d.hist.employers.push({ team: P[team].name + (reserve ? ' (reserve)' : ''), cid: 'w:' + team, from: w.season, to: null, starts: 0, wins: 0, wrecks: 0, meets: 0, titles: 0 }); W.ct[d.id] = { team, res: !!reserve, from: W.s, to: W.s + 1, sal: reserve ? 4000 : 6000, share: reserve ? 0.08 : 0.12 }; say(c, `${d.shown} (${D.ageOf(w, d)}), of ${d.home}, joins ${P[team].name}${reserve ? ' as reserve' : ''}.`); return d.id; }

// ---------------------------------------------------------------- the end of a season
function seasonEnd(c) {
  const W = c.works, B = builders(W), L = table(W), w = c.river, yr = SEASON / D.YEAR; B.slice(0, 3).forEach((b, i) => { W.teams[b.id].money += BUILDERS[i]; }); L.slice(0, 3).forEach((x, i) => { const ct = W.ct[x.did]; if (!ct) return; const cut = Math.round(TITLE[i] * ct.share * 1.5 / 1000) * 1000; W.teams[ct.team].money += TITLE[i] - cut; const d = person(c, x.did); stat(W, x.did).earn += cut; if (d) d.econ.money += cut; else { c.money += cut; W.me.earn += cut; c.log.push(`Day ${c.day}. ${['Champion of', 'Second in', 'Third in'][i]} the Factory League: ${cut.toLocaleString()} baht.`); } });
  const ch = L[0]; if (ch) { stat(W, ch.did).titles++; const d = person(c, ch.did); if (d) { d.hist.titles++; const e = d.hist.employers[d.hist.employers.length - 1]; if (e) e.titles = (e.titles || 0) + 1; RV.note(d, w, `champion of the Factory League for ${P[ch.team].name}.`); } } W.teams[B[0].id].titles++;
  W.hist.push({ s: W.s, champ: ch ? ch.did : '', name: ch ? nameOf(c, ch.did) : '', team: ch ? ch.team : '', pts: ch ? ch.pts : 0, builder: B[0].id, bpts: B[0].pts, table: L.slice(0, 14).map((x) => [x.did, nameOf(c, x.did), x.team || '', x.pts]), teams: B.map((b) => [b.id, b.pts, b.m]), rounds: W.rounds.filter((r) => r.s === W.s).map((r) => [r.name, r.t, r.et, r.wrecks, r.stood, r.top]) }); say(c, `${ch ? nameOf(c, ch.did) : 'Nobody'} ${ch && ch.did === YOU ? 'are' : 'is'} champion of the Factory League, season ${W.s}. ${P[B[0].id].name} ${B[0].id === (ch || {}).team ? 'also takes' : 'takes'} the builders' title.`);
  const moves = W.moves || []; W.moves = []; if (W.offer) { if (W.offer.again) { displaced(c, YOU, W.offer.team); const t = W.teams[W.offer.team]; if (t.seat[W.offer.i] === YOU) t.seat[W.offer.i] = ''; } else { const O = W.offer; say(c, `${P[O.team].name} did not hear from you.`); if (O.runner && O.runner !== O.old) { sign(c, { team: O.team, i: O.i, old: O.old, said: '' }, O.runner); moves.push(...W.moves.splice(0)); } else if (W.ct[O.old]) W.ct[O.old].to = W.s + 1; } W.offer = null; }
  // age, and stopping
  for (const { did, team, i } of seated(W)) { const d = person(c, did); if (!d) continue; const age = D.ageOf(w, d), dr = d.drive; dr.skill = clamp(dr.skill + yr * (age < 27 ? 0.05 : age > 40 ? -0.006 * (age - 39) : 0), 0.4, 0.97); const r = CH.stream(W.seed, 'stop', W.s, did); if (!moves.some((M) => M.did === did || M.V.old === did) && r() < yr * (age >= 50 ? 0.1 + 0.05 * (age - 50) : age >= 40 ? 0.05 : 0.004) + ((stat(W, did).wr >= 8 && d.talent.nerve < 0.35) ? 0.15 : 0)) { const then = RV.stopRacing(c, did, `retired at ${age}`); delete W.ct[did]; say(c, `${d.shown} has retired at ${age} after ${d.hist.starts} starts. ${then}`); W.teams[team].seat[i] = ''; } }
  for (const M of moves) move(c, M); W.s++; W.start += SEASON; W.k = 0; W.pts = {};
  // the drawing office: one step a winter at most, if the team can pay for the test runs. Each step is a boat that was really found and tested (tools/envelope.mjs).
  for (const p of PACKAGES) { const t = W.teams[p.id], cost = 900000 + 500000 * t.m, place = B.findIndex((b) => b.id === p.id); t.seasons.push([W.s - 1, t.pts, place + 1]); if (t.seasons.length > 12) t.seasons.shift(); t.money += 1500000; if (t.m < p.marks.length - 1 && t.money > cost && CH.stream(W.seed, 'draw', W.s, p.id)() < 0.2 + 0.07 * place) { t.money -= cost; t.m++; t.made = W.s; say(c, `${p.name} has launched "${p.boat}" Mk ${t.m + 1}.`); } t.pts = 0; }
  for (const p of PACKAGES) { const t = W.teams[p.id]; if (t.res && !(person(c, t.res) || {}).works) t.res = ''; for (let i = 0; i < 2; i++) if (!t.seat[i]) { if (t.res && !W.out[t.res]) { t.seat[i] = t.res; W.ct[t.res] = Object.assign(W.ct[t.res], { res: false, from: W.s, to: W.s, sal: 6500, share: 0.12 }); say(c, `${nameOf(c, t.res)} steps up from reserve at ${p.name}.`); t.res = ''; } else t.seat[i] = newcomer(c, p.id, i); } if (!t.res) t.res = newcomer(c, p.id, 'r', true); const ct = W.ct[t.res]; if (ct && ct.to < W.s) ct.to = W.s; for (const did of t.seat) if (W.ct[did] && W.ct[did].to < W.s) W.ct[did].to = W.s; }
  W.vac = []; W.inv = null; W.out = {}; const me = PACKAGES.find((p) => W.teams[p.id].seat.includes(YOU));
  if (me && W.me && W.me.waiting) { W.me.waiting = false; W.me.team = me.id; if (W.skill) W.me.drv = W.skill; T.standDown(c, me.name); c.stored = true; tell(c, `Your season with ${me.name} starts now. "${c.name}" is in storage.`); } else if (W.me && !me) leaveWorks(c, 'Your contract is over'); if (W.me) W.me.missed = 0; W.seen = null;
}

// ---------------------------------------------------------------- the clock
export function ensure(c) { const W = c.works; return W && W.v === 1 && W.teams && PACKAGES.every((p) => W.teams[p.id] && Array.isArray(W.teams[p.id].seat)) ? W : open(c); }
/** Bring the league up to the career's day. Safe to call as often as you like. If you hold a seat, the round waits for you until the day has passed. */
export function sync(c) {
  if (!c.river || !c.champ || !c.trade) return []; const W = ensure(c);
  for (let day = W.day + 1; day <= c.day; day++) {
    if (W.cur) { W.day = Math.max(W.day, W.cur.day); runOut(c); } W.day = day; let n = day - W.start; if (n >= SEASON) { seasonEnd(c); n = day - W.start; }
    if (W.k < 6 && n >= ROUNDS[W.k]) { if (W.me && !W.me.waiting && W.me.missed >= 2) quit(c); openRound(c, W.k); if (!W.cur.mine) { const pl = W.cur.place; runOut(c); if (day === c.day) tell(c, `The works boats raced at ${pl} today.`); } }
    if (n === CALL) { if (W.ban && W.ban <= W.s) W.ban = 0; call(c); if (W.ban && W.inv) { W.inv = null; for (const V of W.vac) V.list = V.list.filter((x) => x.did !== YOU); } }
    for (const V of W.vac) if (!V.done && day > V.day) decide(c, V);
  }
  if (W.cur && W.cur.mine && c.day > W.cur.day) runOut(c); return (W.tell || []).splice(0);
}
/** Your answer to an invitation, and your runs. */
export function answer(c, yes) { const I = c.works.inv; if (I) { I.yes = !!yes; if (!yes) say(c, `You told ${P[I.team].name} you would not test.`); } }
export function trialRun(c, race) { const I = c.works.inv; if (!I || I.runs.length >= 3) return null; I.yes = true; const n = runNote(race); I.runs.push(n); return n; }
export const myDrive = (c) => (c.works.me ? c.works.me.drv : c.works.skill || [66, 0.74, 0.4]);
/** What is coming, for anybody who wants to follow it: [day, words]. */
export function ahead(c) { const W = c.works, out = []; for (let k = W.k; k < 6; k++) { const w = water(W, k); out.push([dayOf(W, ROUNDS[k]), `Round ${k + 1}, ${w.place}`]); } out.push([dayOf(W, CALL), 'contracts and vacancies'], [dayOf(W, TEST), 'tests for next season'], [dayOf(W, SEASON), `season ${W.s + 1}`]); return out.filter((x) => x[0] >= c.day); }
