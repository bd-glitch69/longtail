// LONG/TAIL: an experiment, off unless it is ticked in Settings. Every finished test run takes half an hour.
// Career has one clock already, the hour the fishing keeps (state.fish.hour: 6 in the morning when a day begins, saved with the game), and the test runs move that one.
// Free-build has a clock and a date of its own, kept on this device, and nothing in the career hears of it.
// The race knows nothing of any of this (src/sim.js): the hour and the sky are the picture's. Taking the experiment out again is this file and the lines that ask clockOn().
export const TEST_HOURS = 0.5;
const ON = 'longtail.testclock', FREE = 'longtail.freeclock.v1';
export const clockOn = () => { try { return localStorage.getItem(ON) === '1'; } catch (e) { return false; } };
export const setClock = (on) => { try { localStorage.setItem(ON, on ? '1' : '0'); } catch (e) { /* only for this visit */ } };
/** The time a test run later. Midnight belongs to the next day. */
export function after(at) { const h = Math.round((at.hour + TEST_HOURS) * 3600) / 3600, over = h >= 24 - 1e-9; return { day: at.day + (over ? 1 : 0), hour: over ? Math.max(0, h - 24) : h }; }
/** The next time it is that hour: later today, or tomorrow. */
export const until = (at, hour) => ({ day: at.day + (hour > at.hour + 1e-6 ? 0 : 1), hour });
export const hm = (h) => { const m = Math.floor(h * 60 + 1e-6) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
export const stamp = (at) => `Day ${at.day}, ${hm(at.hour)}`;
/** The career's time now. */
export const careerAt = (s) => ({ day: s.c.day, hour: s.fish.hour });
export function freeAt() {
  let j = null; try { j = JSON.parse(localStorage.getItem(FREE) || 'null'); } catch (e) { j = null; }
  return j && Number.isInteger(j.day) && j.day >= 1 && j.day < 1e6 && Number.isFinite(j.hour) && j.hour >= 0 && j.hour < 24 ? { day: j.day, hour: j.hour } : { day: 1, hour: 6 };
}
export function setFree(at) { try { localStorage.setItem(FREE, JSON.stringify({ day: at.day, hour: at.hour })); } catch (e) { /* only for this visit */ } }
/** A finished test run in the career. save(): writes the game, and carries the fishing over to a new day when there is one. */
export function passCareer(s, save) {
  const n = after(careerAt(s));
  if (n.day > s.c.day) { s.c.day = n.day; s.c.log.push(`Day ${n.day}. Test runs went on past midnight.`); save(); } /* the new day begins in both games; it began at six, and it is only just past midnight */
  s.fish.hour = n.hour; save(); return n;
}
