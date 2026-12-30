// QUICK PLAY and the TOURNAMENT, without their pages (mockups/phone/quick.js): who you meet, how quick they are made, what is kept. It has a drawer of its own in the browser and never opens the career.
// How a race is made close: every boat has been timed with its engine turned down and up (src/rostertimes.js). Yours always runs as it comes. The rival's engine is set so that it should cross the line a chosen
// time after you, or before. The race itself is the ordinary one, with nobody's hand on it.
import { ROSTER, boatOf, byId, lateOf } from './roster.js';
import { POWERS, TIMES } from './rostertimes.js';
import { createRace, stepRace } from './sim.js';

export const KEY = 'longtail.quick', ROUNDS = ['Round of 16', 'Quarter-final', 'Semi-final', 'Final'], CUP_WATER = [[200, 1], [200, 1], [300, 1], [300, 1.6]], CUP_GAP = [0.42, 0.2, 0.06, -0.04], USUAL = 0.3; // USUAL: a fair reaction to the green, seconds
/** Numbers that are always the same for the same names. */
function luck(...k) { let h = 2166136261; for (const ch of k.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), h | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const row = (id, dist, chop) => TIMES[id][chop > 1.3 ? 1 : 0][dist > 200 ? 1 : 0];
/** Seconds a boat takes as it comes. */
export const paceOf = (id, dist = 200, chop = 1) => row(id, dist, chop)[POWERS.indexOf(1)];
/** How far to turn an engine for a time, and the time that really gives: never further than it has been tried, and no further than it needs. */
export function powerFor(id, want, dist, chop) {
  const T = row(id, dist, chop); let best = [1, T[POWERS.indexOf(1)]];
  for (let i = 0; i < POWERS.length; i++) { if (!T[i]) continue; if (T[i] < best[1]) best = [POWERS[i], T[i]]; if (T[i] > want) continue; if (!i || !T[i - 1]) return [POWERS[i], T[i]]; const f = (T[i - 1] - want) / (T[i - 1] - T[i]); return [POWERS[i - 1] + (POWERS[i] - POWERS[i - 1]) * f, want]; }
  return best;
}
const can = (id, want, dist, chop) => powerFor(id, want, dist, chop)[1] <= want + 0.08;

/** The rival made ready: it should finish gap seconds after a driver of yours who leaves in the usual time. */
function against(you, foe, { dist, chop, seed, gap, sharp }) {
  const r = luck('rt', seed), aiRT = Math.max(0.15, 0.34 - 0.1 * sharp + (r() - 0.5) * 0.1) + lateOf(foe), [power] = powerFor(foe, paceOf(you, dist, chop) + USUAL + gap - aiRT, dist, chop);
  return { specs: [boatOf(byId[you]), boatOf(byId[foe], { power })], distance: dist, chop, wind: 0, seed, aiRT, hour: [17.6, 9, 18.6, 13, 21.5, 6.4][Math.floor(r() * 6)] };
}

// ---- quick play: the run goes on until you lose
/** What race n of a run is like (from 0): how far, how rough, and how much slower than you the rival should be. */
export function step(n) { return { dist: n >= 4 && n % 2 === 0 ? 300 : 200, chop: n >= 5 && n % 3 === 2 ? 1.6 : 1, gap: n < 8 ? [1, 0.75, 0.55, 0.4, 0.28, 0.18, 0.1, 0.03][n] : Math.max(-0.6, 0.03 - 0.03 * (n - 7)), sharp: Math.min(1, n / 8) }; }
export function newRun(you, seed) { const R = { you, foe: '', seed: seed >>> 0, n: 0, met: [], again: 0, record: false }; R.foe = pickFoe(R); return R; }
function pickFoe(R) {
  const s = step(R.n), want = paceOf(R.you, s.dist, s.chop) + s.gap - 0.02, all = ROSTER.map((d) => d.id).filter((id) => id !== R.you), able = all.filter((id) => can(id, want, s.dist, s.chop)), L = able.length ? able : all;
  const since = (id) => { const i = R.met.lastIndexOf(id); return i < 0 ? 99 : R.met.length - i; }, far = Math.max(...L.map(since)), fresh = L.filter((id) => since(id) >= Math.min(far, 8)).sort((a, b) => paceOf(b) - paceOf(a)), n = Math.max(1, Math.ceil(fresh.length / 3)); // the slower boats first, while there are any you have not met
  return fresh[Math.floor(luck('foe', R.seed, R.n)() * n)];
}
export const quickOpts = (R) => { const s = step(R.n); return against(R.you, R.foe, { ...s, seed: (R.seed + R.n * 7919 + R.again * 104729) >>> 0 }); };
/** w: 0 you won, 1 you lost, -1 nobody did, and it is run again. */
export function afterQuick(B, w) {
  const R = B.run; if (!R) return; if (w < 0) { R.again++; return; }
  if (w === 0) { R.met.push(R.foe); R.n++; R.again = 0; B.by[R.you] = Math.max(B.by[R.you] || 0, R.n); if (R.n > B.best.n) { B.best = { n: R.n, you: R.you }; R.record = true; } R.foe = pickFoe(R); return; }
  B.last = { you: R.you, n: R.n, foe: R.foe, record: !!R.record }; B.run = null;
}

// ---- the tournament: sixteen boats of all there are, four rounds, one race each
export function newCup(you, seed) {
  const r = luck('cup', seed), all = ROSTER.map((d) => d.id).filter((id) => id !== you), mix = (L) => { for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; }, L = mix([you, ...mix(all).slice(0, 15)]); // you, and fifteen of the others
  return { you, seed: seed >>> 0, rd: 0, slots: L, res: [[], [], [], []], again: 0, end: '' };
}
export const mine = (K) => (K.slots.indexOf(K.you) < 0 ? -1 : K.slots.indexOf(K.you) >> 1);
export const pairOf = (K, i) => { const a = K.slots[2 * i], b = K.slots[2 * i + 1]; return b === K.you ? [b, a] : [a, b]; }; // yours is always the near lane
const seedOf = (K, i) => (K.seed + K.rd * 6151 + i * 389 + K.again * 104729) >>> 0;
export const cupOpts = (K) => { const i = mine(K), [dist, chop] = CUP_WATER[K.rd]; return against(K.you, pairOf(K, i)[1], { dist, chop, gap: CUP_GAP[K.rd], sharp: K.rd / 3, seed: seedOf(K, i) }); };
/** A race between two others: a real one, both engines set to about your pace, with what each crew has made of the day. */
export function runOther(K, i) { for (const x of running(K, i)) void x; }
/** The same race in small pieces, so that a page can go on being touched while it is run. */
export function* running(K, i) {
  const [a, b] = pairOf(K, i), [dist, chop] = CUP_WATER[K.rd], pace = paceOf(K.you, dist, chop), form = (id) => (luck('form', K.seed, id)() - 0.5) * 0.7, rt = (id) => 0.2 + 0.18 * luck('rt', K.seed, K.rd, id)() + lateOf(id), sp = (id) => boatOf(byId[id], { power: powerFor(id, pace + form(id) - lateOf(id), dist, chop)[0] });
  const race = createRace({ specs: [sp(a), sp(b)], distance: dist, chop, seed: seedOf(K, i), playerRT: rt(a), aiRT: rt(b) }); let left = 240 * (race.limit + 30); while (!race.result && left-- > 0) { stepRace(race, false); race.events.length = 0; if (left % 60 === 0) yield; }
  const R = race.result || { winner: 0, boats: [{}, {}] }, w = R.winner < 0 ? 0 : R.winner; K.res[K.rd][i] = { a, b, w, t: R.boats.map((x) => (x.et ? +(x.et + x.rt).toFixed(3) : 0)), why: R.boats.map((x) => (x.et ? '' : x.status || 'did not finish')) };
}
/** Your race is over. */
export function afterCup(B, w, R) {
  const K = B.cup, i = mine(K); if (w < 0) { K.again++; return; } const [a, b] = pairOf(K, i); K.again = 0; K.res[K.rd][i] = { a, b, w, t: R.boats.map((x) => (x.et ? +(x.et + x.rt).toFixed(3) : 0)), why: R.boats.map((x) => (x.foul ? 'red light' : x.et ? '' : x.status || 'did not finish')) };
  if (w === 1) K.end = 'lost'; else if (K.rd === 3) { K.end = 'won'; B.cups[K.you] = (B.cups[K.you] || 0) + 1; }
}
/** Which of this round's races nobody has run yet: yours is left out. */
export const waiting = (K) => K.res[K.rd] && Array.from({ length: K.slots.length / 2 }, (_, i) => i).filter((i) => !K.res[K.rd][i] && i !== mine(K));
/** On to the next round, once every race of this one is run. */
export function onward(K) { const n = K.slots.length / 2, L = K.res[K.rd]; if (n < 2 || Array.from({ length: n }, (_, i) => L[i]).some((x) => !x)) return false; K.slots = Array.from({ length: n }, (_, i) => [L[i].a, L[i].b][L[i].w]); K.rd++; return true; }

// ---- what is kept
const known = (id) => Object.prototype.hasOwnProperty.call(byId, id), count = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => known(k) && v > 0).map(([k, v]) => [k, Math.floor(v)]));
/** Whatever was in the drawer, made safe. A run or a tournament that does not hold together is let go; the records are kept. */
export function clean(x) {
  const o = x && typeof x === 'object' ? x : {}, B = { v: 1, who: known(o.who) ? o.who : 'fon', run: null, best: o.best && known(o.best.you) && o.best.n > 0 ? { n: Math.floor(o.best.n), you: o.best.you } : { n: 0, you: '' }, by: count(o.by), cups: count(o.cups), cup: null, last: o.last && known(o.last.you) && known(o.last.foe) ? o.last : null }, R = o.run, K = o.cup;
  if (R && known(R.you) && known(R.foe) && R.foe !== R.you && R.n >= 0 && Number.isFinite(R.seed) && Array.isArray(R.met) && R.met.every(known)) B.run = { you: R.you, foe: R.foe, seed: R.seed >>> 0, n: Math.floor(R.n), met: R.met, again: R.again >>> 0, record: !!R.record };
  if (K && known(K.you) && Array.isArray(K.slots) && K.slots.length === 16 >> K.rd && K.slots.every(known) && Array.isArray(K.res) && K.res.length === 4 && K.res.every((L) => Array.isArray(L) && L.every((m) => !m || (known(m.a) && known(m.b) && Array.isArray(m.t) && Array.isArray(m.why))))) B.cup = { you: K.you, seed: K.seed >>> 0, rd: K.rd, slots: K.slots, res: K.res, again: K.again >>> 0, end: ['won', 'lost'].includes(K.end) ? K.end : '' };
  return B;
}
let book = null;
export function open() { if (!book) { let x = null; try { x = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* no storage, or it is not ours */ } book = clean(x); } return book; }
export function keep() { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch (e) { /* no room or no storage: it lasts as long as the page does */ } }
