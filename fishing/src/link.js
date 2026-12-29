// One wallet and one calendar with the racing career. The racing game is frozen and knows nothing of this: the fishing game reads the racing
// career's save and writes two numbers into it, the money and the day, and a line in its log. Racing already copes with both changing: a day
// spent on the ferry moves them the same way, and a championship meeting whose day has passed goes ahead without you.
// One day number, the career's: a fishing save that began on its own day 1 is moved onto it once (rebaseFish, below), and after that the two
// stay level, because each day that passes on one side is passed on the other.
export const CAREER_KEY = 'longtail.career.v1';
/** Is this a racing career that can be linked to? Only the fields used here are looked at. */
export const usable = (c) => !!c && typeof c === 'object' && c.v === 1 && Number.isFinite(c.money) && Number.isFinite(c.day) && c.day >= 1;
/**
 * Bring the two saves level. g: the fishing save. c: the racing career, or null when there is none. canAdvance: fishing is able to let days go by now
 * (no session is open). Changes g and c in place. Returns how many days have passed on the racing side that the fishing side must now live through.
 * Works by differences since the last time, so that money earned on both sides since then is added, not overwritten.
 */
export function sync(g, c, canAdvance) {
  if (!usable(c)) return 0;
  if (!g.link) { g.link = { m: 0, d: g.day, r: c.day }; }                                    // first meeting: the fishing money goes into the racing wallet, and the days start counting from here
  const L = g.link, earned = g.money - L.m; c.money = Math.round(c.money + earned); g.money = c.money; L.m = g.money;
  const fished = Math.max(0, g.day - L.d); L.d = g.day;
  let raced = c.day - L.r; if (raced < 0) raced = 0;                                         // a racing career begun again: count from its new first day
  if (!canAdvance) { L.r = c.day - raced; raced = 0; } else L.r = c.day;                     // days owed stay owed until fishing can pay them
  if (fished > 0) { c.day += fished; L.r += fished; if (Array.isArray(c.log)) c.log.push(`Day ${c.day}. ${fished === 1 ? 'A day' : fished + ' days'} gone fishing.`); }
  return Math.min(raced, 400);
}
/** Call after the fishing side has lived through the days sync() returned. */
export function settled(g) { if (g.link) g.link.d = g.day; }
/** What the racing side has coming, for the fishing status line: days to the next championship meeting, or null. */
export function meetingIn(c) { const h = c && c.champ; return usable(c) && h && Number.isFinite(h.due) ? (h.cur ? 0 : h.due - c.day) : null; }
/**
 * Put the fishing on the career's day. The fishing game began counting from its own day 1; from here on there is one day number, the career's.
 * Everything in the fishing save that is stamped with a day moves by the same amount, so what was "yesterday" is still yesterday and a permit
 * keeps the days it had left. Dates in the history (first caught, records, the log) cannot go before day 1. Returns the days moved.
 */
export function rebaseFish(g, day) {
  const d = day - g.day; if (!d || !Number.isFinite(d)) return 0;
  const wk = Math.floor((day - 1) / 7) - Math.floor((g.day - 1) / 7);
  const mv = (x) => (Number.isFinite(x) ? x + d : x), past = (x) => (Number.isFinite(x) ? Math.max(1, x + d) : x), mw = (x) => (Number.isFinite(x) ? x + wk : x);
  g.day = day;
  for (const k in g.tickets || {}) g.tickets[k] = mv(g.tickets[k]);
  for (const k in g.licences || {}) g.licences[k] = mv(g.licences[k]);
  for (const k in g.traps || {}) if (g.traps[k]) g.traps[k].day = mv(g.traps[k].day);
  for (const f of g.keepnet || []) f.day = mv(f.day);
  for (const k in g.taken || {}) g.taken[k] = mw(g.taken[k]);
  if (g.orders) g.orders.week = mw(g.orders.week);
  for (const k in g.known || {}) { const f = g.known[k]; f.day = past(f.day); f.first = past(f.first); }
  for (const k in (g.journal && g.journal.species) || {}) { const j = g.journal.species[k]; j.first = past(j.first); if (j.best) j.best.day = past(j.best.day); }
  for (const e of (g.journal && g.journal.log) || []) e.day = past(e.day);
  for (const k in g.records || {}) { const r = g.records[k]; r.day = past(r.day); if (Number.isFinite(r.week)) r.week = Math.max(1, r.week + wk); }
  for (const m of g.matches || []) { m.day = past(m.day); if (Number.isFinite(m.week)) m.week = Math.max(1, m.week + wk); }
  if (g.link) { g.link.d = g.day; g.link.r = day; }
  return d;
}
