// THE SAME SUM ON EVERY MACHINE. JavaScript promises + - * / and square roots to the last digit everywhere; it does not promise Math.pow, sin, exp and the rest, and two browsers can differ in the last one. That does
// not matter to a sound. It matters when the race asks the simulated engine what it pulls, because two phones racing each other must see the same race. exactly(f) runs f with those functions swapped for the race's
// own (src/dmath.js), which are made of nothing but what is promised, and puts the browser's back. The engine itself need not know, and nothing else can run meanwhile. ** cannot be swapped: write x * x.
import { dsin, dcos, dexp, dlog, dpow, datan, datan2, dhypot } from './dmath.js';

const LN2 = 0.6931471805599453, LN10 = 2.302585092994046, tanh = (x) => { if (x > 20) return 1; if (x < -20) return -1; const e = dexp(2 * x); return (e - 1) / (e + 1); };
export const EXACT = {
  sin: dsin, cos: dcos, tan: (x) => dsin(x) / dcos(x), atan: datan, atan2: datan2, exp: dexp, expm1: (x) => dexp(x) - 1, log: dlog, log1p: (x) => dlog(1 + x), log2: (x) => dlog(x) / LN2, log10: (x) => dlog(x) / LN10,
  sinh: (x) => (dexp(x) - dexp(-x)) / 2, cosh: (x) => (dexp(x) + dexp(-x)) / 2, tanh, cbrt: (x) => (x < 0 ? -dpow(-x, 1 / 3) : dpow(x, 1 / 3)), hypot: (...a) => (a.length === 2 ? dhypot(a[0], a[1]) : Math.sqrt(a.reduce((n, x) => n + x * x, 0))),
  /** Whole powers are multiplied out; a negative number to a broken power is not a number, as always. */
  pow: (a, b) => { if (b === Math.floor(b) && b >= -8 && b <= 8) { let r = 1; for (let i = b < 0 ? -b : b; i > 0; i--) r *= a; return b < 0 ? 1 / r : r; } return a < 0 ? NaN : a === 0 && b < 0 ? Infinity : dpow(a, b); },
};
let deep = 0;
export function exactly(f) {
  if (deep > 0) return f(); const was = {}; deep++;
  try { for (const k in EXACT) { was[k] = Math[k]; Math[k] = EXACT[k]; } return f(); } finally { for (const k in was) Math[k] = was[k]; deep--; }
}
