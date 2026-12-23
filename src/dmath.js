// Deterministic maths for the simulation (the author, 13 Dec 2026: cross-device determinism is "essential for
// Witchball's betting, saves and replays"). JavaScript guarantees + - * / and Math.sqrt to the last bit on every engine;
// it does NOT guarantee Math.sin, cos, atan2, hypot, exp, log or pow, and Chrome and Safari can differ in the last bit.
// So the simulation never calls those. Everything here is built from + - * /, Math.sqrt, Math.round/floor/abs (all
// exact), in a fixed order of operations, so a seed gives the same match on every device. Accurate to about 1e-9, which
// is far finer than a cell.
//
// tools/determinism.mjs fails if a simulation file calls a forbidden Math function.

export const PI = 3.141592653589793, TAU = 6.283185307179586, HALF_PI = 1.5707963267948966;
const LN2 = 0.6931471805599453;

/** sin(x): folded into [-pi/2, pi/2], then its Taylor series to x^15. */
export function dsin(x) {
  x -= Math.round(x / TAU) * TAU; // [-pi, pi]
  if (x > HALF_PI) x = PI - x; else if (x < -HALF_PI) x = -PI - x;
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800 + x2 * (-1 / 1307674368000))))))));
}
export function dcos(x) { return dsin(x + HALF_PI); }

/** atan(z): halved twice (atan z = 2 atan(z / (1 + sqrt(1 + z^2)))) so the series converges fast, then the series. */
export function datan(z) {
  let neg = false, inv = false;
  if (z < 0) { z = -z; neg = true; }
  if (z > 1) { z = 1 / z; inv = true; }
  z = z / (1 + Math.sqrt(1 + z * z));
  z = z / (1 + Math.sqrt(1 + z * z)); // now z <= tan(pi/16) ~ 0.199
  const z2 = z * z;
  let a = 4 * z * (1 + z2 * (-1 / 3 + z2 * (1 / 5 + z2 * (-1 / 7 + z2 * (1 / 9 + z2 * (-1 / 11 + z2 * (1 / 13)))))));
  if (inv) a = HALF_PI - a;
  return neg ? -a : a;
}
export function datan2(y, x) {
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + PI : datan(y / x) - PI;
  return y > 0 ? HALF_PI : y < 0 ? -HALF_PI : 0;
}

/** The length of (x, y): sqrt is exact everywhere; the engine's hypot is not. */
export function dhypot(x, y) { return Math.sqrt(x * x + y * y); }

/** exp(x): x = k ln2 + r, exp(r) by its series, then doubled or halved k times (exact). */
export function dexp(x) {
  if (x > 700) return Infinity;
  if (x < -700) return 0;
  const k = Math.round(x / LN2), r = x - k * LN2;
  let e = 1 + r * (1 + r * (1 / 2 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r * (1 / 720 + r * (1 / 5040 + r * (1 / 40320 + r * (1 / 362880 + r * (1 / 3628800 + r * (1 / 39916800)))))))))));
  if (k > 0) for (let i = 0; i < k; i++) e *= 2; else for (let i = 0; i < -k; i++) e *= 0.5;
  return e;
}
/** log(x), x > 0: x = m 2^k with m in [1, 2) (exact), then log m = 2 atanh((m - 1) / (m + 1)) by its series. */
export function dlog(x) {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  let k = 0;
  while (x >= 2) { x *= 0.5; k++; }
  while (x < 1) { x *= 2; k--; }
  const s = (x - 1) / (x + 1), s2 = s * s;
  return k * LN2 + 2 * s * (1 + s2 * (1 / 3 + s2 * (1 / 5 + s2 * (1 / 7 + s2 * (1 / 9 + s2 * (1 / 11 + s2 * (1 / 13 + s2 * (1 / 15 + s2 * (1 / 17)))))))));
}
/** a^b for a >= 0. */
export function dpow(a, b) { return a === 0 ? (b === 0 ? 1 : 0) : dexp(b * dlog(a)); }
/** x squared (the power operator is the engine's pow, which is not guaranteed either). */
export function sq(x) { return x * x; }
