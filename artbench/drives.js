// Everything the crank turns that can be seen: pulleys, the belts round them, and the flywheel. For the picture only: it reads the engine's speed and throttle and writes to neither.
// Each is worked out once, when the engine is put together, and after that only its own pixels are drawn again. What stands in front of them stays in front: a pixel somebody else has drawn on since has lost its tag.
import { finish } from './kit.js';
export const FLY = 12, BELT = 13, NEAR = 128; // what the sheet's pixels are: the flywheel's rim, a belt, and (added to what it was) a pixel a belt can flap across
const TAU = 2 * Math.PI, sat = (x) => Math.min(1, Math.max(0, x)), smooth = (x) => sat(x) ** 2 * (3 - 2 * sat(x)), INK = [14, 13, 21];
const RATE = 4.5;       // turns of the crank a second at the red line, as shown. The real thing is a hundred or more, which no screen can show
const OPEN = 0.8 / 60;  // how long the eye stays open. Whatever goes past in that time is smeared, so nothing seems to run backwards
/** How much of a stripe is over a point, for one that comes round once in every 1 and is d wide, while it moves on by go. */
const over = (t, d, go) => { const n = (v) => { const f = Math.floor(v); return f * d + Math.min(v - f, d); }; return (n(t) - n(t - go)) / go; };

// ---- the flywheel, edge on
/** x, y: the corner of the piece as it was drawn (turned round, so its teeth are to the right). deep: how many of its columns are teeth; hub: how many at the other end are the boss. */
export function installFly(sh, p, x, y, deep, hub) {
  const R = p.h / 2, U = [], V = [], at = [], tooth = [], teeth = Math.round(TAU * R / 5);
  for (let v = 1; v < p.h - 1; v++) for (let u = hub; u < p.w - 1; u++) { const X = x + u, Y = y + v, j = Y * sh.w + X; if (X < 0 || Y < 0 || X >= sh.w || Y >= sh.h || !sh.d[j * 4 + 3] || sh.tag[j] !== 1) continue;
    sh.tag[j] = FLY; U.push(u); V.push(v); at.push(Math.asin(Math.max(-1, Math.min(1, (v + 0.5 - R) / R))) / TAU); tooth.push(u >= p.w - 1 - deep ? 1 : 0); }
  (sh.drives ??= []).push({ kind: 'fly', x, y, w: p.w, h: p.h, R, teeth, U: Int16Array.from(U), V: Int16Array.from(V), at: Float32Array.from(at), tooth: Uint8Array.from(tooth) });
}
/** The colours a tooth and a gap have at each place, rust and all, out of the finished picture. */
function lookAtFly(sh, f) {
  const n = f.U.length, hi = new Uint8Array(n * 3), lo = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const X = f.x + f.U[i]; let a = -1, b = 1e9; const j = ((f.y + f.V[i]) * sh.w + X) * 4; if (!f.tooth[i]) { for (let c = 0; c < 3; c++) hi[i * 3 + c] = lo[i * 3 + c] = sh.d[j + c]; continue; }
    for (let q = -2; q <= 2; q++) { const Y = f.y + f.V[i] + q, k = (Y * sh.w + X) * 4; if (Y < 0 || Y >= sh.h || sh.tag[k >> 2] !== FLY) continue; const l = sh.d[k] + sh.d[k + 1] + sh.d[k + 2]; if (l > a) { a = l; hi.set(sh.d.subarray(k, k + 3), i * 3); } if (l < b) { b = l; lo.set(sh.d.subarray(k, k + 3), i * 3); } } }
  f.hi = hi; f.lo = lo;
}
const DAUB = [255, 214, 64]; // the timing mark: a daub of paint across the rim
function paintFly(sh, f, q) {
  if (!f.hi) lookAtFly(sh, f); const { d, tag, w } = sh, wide = 7 / (TAU * f.R), go = Math.max(0.5 / (TAU * f.R), q.v * OPEN), run = q.teeth * f.teeth, tg = Math.max(0.12, q.v * TEETH * f.teeth * OPEN), plain = smooth((tg - 0.3) / 0.6);
  for (let i = 0; i < f.U.length; i++) { const j = (f.y + f.V[i]) * w + f.x + f.U[i]; if (tag[j] !== FLY) continue; const a = f.at[i];
    let k = 1; if (f.tooth[i]) { const fine = smooth((5 * Math.cos(a * TAU) - 1.4) / 1.6) * (1 - plain); k = 0.5 + (over(a * f.teeth - run, 0.5, tg) - 0.5) * fine; }
    const m = 0.85 * over(a - q.turns + wide / 2, wide, go); for (let c = 0; c < 3; c++) { const metal = f.lo[i * 3 + c] + (f.hi[i * 3 + c] - f.lo[i * 3 + c]) * k; d[j * 4 + c] = metal + (DAUB[c] * (0.35 + metal / 260) - metal) * m; } }
}
const TEETH = 0.15; // the teeth are shown going by more slowly than the wheel: at the wheel's own pace they are a blur from the first stroke

// ---- pulleys, face on, and a toothed belt round two of them
/** A spoked wheel at x, y, r to the edge of the metal. ratio: how many times it goes round for each turn of the crank. */
function pulley(sh, x, y, r, ratio, skin) {
  const metal = finish(skin), n = r > 7 ? 5 : 3, p = { kind: 'pulley', x: x - r - 1, y: y - r - 1, w: 2 * r + 3, h: 2 * r + 3, ratio, n, U: [], V: [], at: [], duty: [], bright: [], dark: [], rim: [] };
  for (let v = -r - 1; v <= r + 1; v++) for (let u = -r - 1; u <= r + 1; u++) { const d = Math.hypot(u, v); if (d > r + 0.4) continue; const X = x + u, Y = y + v, l = -(0.45 * u + 0.8 * v) / Math.max(1, d), hub = d < 2.7, rim = d > r - 2.3, line = rim && d < r - 1.3;
    if (d < 1.2) { sh.put(X, Y, INK, 9); continue; } const tone = hub ? 5 + 1.6 * l : rim ? 4.4 + 2.4 * l : 4 + 1.4 * l, c = metal(tone, 0.5, X, Y);
    sh.put(X, Y, c, 10); p.U.push(u + r + 1); p.V.push(v + r + 1); p.at.push(Math.atan2(v, u) / TAU); p.duty.push(hub || rim ? 1 : Math.min(0.8, (n * (r > 7 ? 2.3 : 1.9)) / (TAU * d))); p.bright.push(...c); p.dark.push(...(line ? c.map((q) => q * 0.55) : [20, 19, 28])); p.rim.push(rim ? 1 : 0); }
  for (const k of ['at', 'duty']) p[k] = Float32Array.from(p[k]); for (const k of ['U', 'V']) p[k] = Int16Array.from(p[k]); for (const k of ['bright', 'dark', 'rim']) p[k] = Uint8ClampedArray.from(p[k]);
  (sh.drives ??= []).push(p); paintPulley(sh, p, REST);
}
function paintPulley(sh, p, q) {
  const own = p.kind === 'fan' && !p.ratio, turns = own ? q.motor || 0 : q.turns * p.ratio, go = Math.max(0.03, (own ? q.hum || 0 : q.v * p.ratio) * OPEN), { d, tag, w } = sh, blur = smooth((go * p.n - 0.35) / 0.6);
  for (let i = 0; i < p.U.length; i++) { const j = (p.y + p.V[i]) * w + p.x + p.U[i]; if (tag[j] !== 10) continue; let k = p.duty[i]; if (k < 1) { const s = over((p.at[i] - turns) * p.n + k / 2, k, go * p.n); k = s + (k - s) * blur; }
    const m = p.rim[i] && q !== REST ? 0.9 * over(p.at[i] - turns + 0.05, 0.1, go) : 0; for (let c = 0; c < 3; c++) { const v = p.dark[i * 3 + c] + (p.bright[i * 3 + c] - p.dark[i * 3 + c]) * k; d[j * 4 + c] = v + (DAUB[c] - v) * m; } }
}
/** A fan, face on, behind whatever frame is put over it afterwards. What is behind it shows between the blades. ratio: turns for each of the crank's; 0: it has a motor of its own. */
export function installFan(sh, x, y, r, blades, ratio, skin) {
  const metal = finish(skin), p = { kind: 'fan', x: x - r, y: y - r, w: 2 * r + 1, h: 2 * r + 1, ratio, n: blades, U: [], V: [], at: [], duty: [], bright: [], dark: [], rim: [] };
  for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const d = Math.hypot(u, v); if (d > r + 0.4) continue; const X = x + u, Y = y + v, j = (Y * sh.w + X) * 4; if (X < 0 || Y < 0 || X >= sh.w || Y >= sh.h) continue; const hub = d < r * 0.24, l = -(0.45 * u + 0.8 * v) / Math.max(1, d), c = metal(hub ? 4.6 + 2 * l : 3.6 + 1.5 * l, 0.5, X, Y), b = sh.d[j + 3] ? [sh.d[j], sh.d[j + 1], sh.d[j + 2]].map((q) => q * 0.6) : [17, 18, 28];
    if (d < 1.3) { sh.put(X, Y, INK, 9); continue; } sh.put(X, Y, c, 10); p.U.push(u + r); p.V.push(v + r); p.at.push(Math.atan2(v, u) / TAU + 0.05 * d / r); p.duty.push(hub ? 1 : 0.56); p.bright.push(...c); p.dark.push(...b); p.rim.push(0); }
  for (const k of ['at', 'duty']) p[k] = Float32Array.from(p[k]); for (const k of ['U', 'V']) p[k] = Int16Array.from(p[k]); for (const k of ['bright', 'dark', 'rim']) p[k] = Uint8ClampedArray.from(p[k]);
  (sh.drives ??= []).push(p); paintPulley(sh, p, REST);
}
const PRINT = [[0, 6], [8, 12], [14, 23], [29, 31]]; // what is printed along its back, in 75ths of the way to the next lot: a maker's name and a size, too small to read, as they always are
const LOW = -2.6, BACK = 2.4, EDGE = 3.4; // across a belt, from the line it runs on: the ends of its teeth, its back, and the dark line round that
/** A belt round A, which turns with the crank, and B. Radii are to the edge of the metal. */
export function installBelt(sh, A, B, skin) {
  const ra = A.r - LOW - 1.2, rb = B.r - LOW - 1.2, D = Math.hypot(B.x - A.x, B.y - A.y), phi = Math.atan2(B.y - A.y, B.x - A.x), beta = Math.acos((ra - rb) / D), run = Math.sqrt(D * D - (ra - rb) ** 2);
  pulley(sh, A.x, A.y, A.r, 1, skin); pulley(sh, B.x, B.y, B.r, ra / rb, skin);
  const la = ra * (TAU - 2 * beta), lb = rb * 2 * beta, len = la + lb + 2 * run, on = (C, r, a) => [C.x + r * Math.cos(a), C.y + r * Math.sin(a)], ang = (a) => ((a % TAU) + TAU) % TAU;
  // the way it goes: round A, over to B, round B and back. The run away from the crank is the slack one, and it flaps most
  const spans = [[on(A, ra, phi - beta), on(B, rb, phi - beta), la, 1], [on(B, rb, phi + beta), on(A, ra, phi + beta), la + run + lb, 0.4]];
  const far = Math.max(A.r, B.r) + 9, x0 = Math.floor(Math.min(A.x, B.x) - far), y0 = Math.floor(Math.min(A.y, B.y) - far), x1 = Math.ceil(Math.max(A.x, B.x) + far), y1 = Math.ceil(Math.max(A.y, B.y) + far), L = { U: [], V: [], s: [], o: [], flap: [], light: [], under: [] };
  for (let Y = Math.max(0, y0); Y <= Math.min(sh.h - 1, y1); Y++) for (let X = Math.max(0, x0); X <= Math.min(sh.w - 1, x1); X++) { let best = null;
    const near = (s, o, flap, nx, ny) => { if (!best || Math.abs(o) < Math.abs(best[1])) best = [s, o, flap, -0.45 * nx - 0.8 * ny]; };
    for (const [C, r, from, way, s0] of [[A, ra, phi + beta, TAU - 2 * beta, 0], [B, rb, phi - beta, 2 * beta, la + run]]) { const u = X - C.x, v = Y - C.y, d = Math.hypot(u, v), a = ang(Math.atan2(v, u) - from); if (a <= way && d > 0.5) near(s0 + a * r, d - r, 0, u / d, v / d); }
    for (const [P, Q, s0, flap] of spans) { const tx = (Q[0] - P[0]) / run, ty = (Q[1] - P[1]) / run, t = (X - P[0]) * tx + (Y - P[1]) * ty; if (t >= 0 && t <= run) near(s0 + t, (X - P[0]) * ty - (Y - P[1]) * tx, flap * Math.sin(Math.PI * t / run), ty, -tx); }
    if (!best || best[1] > EDGE + 1.6 * best[2] || best[1] < LOW - 1.6 * best[2]) continue; const j = Y * sh.w + X;
    L.U.push(X - x0); L.V.push(Y - y0); L.s.push(best[0]); L.o.push(best[1]); L.flap.push(best[2]); L.light.push(best[3]); L.under.push(sh.d[j * 4], sh.d[j * 4 + 1], sh.d[j * 4 + 2], sh.d[j * 4 + 3]);
    sh.tag[j] = best[1] <= EDGE && best[1] >= LOW ? BELT : sh.tag[j] | NEAR; }
  const words = Math.max(1, Math.round(len / 74)), row = new Float32Array(76); for (let i = 0; i < 75; i++) row[i + 1] = row[i] + (PRINT.some(([p, q]) => i >= p && i < q) ? 1 : 0);
  const b = { kind: 'belt', x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, ra, len, every: len / words, pitch: len / Math.round(len / 4.6), row, first: true }; for (const k of ['U', 'V']) b[k] = Int16Array.from(L[k]); for (const k of ['s', 'o', 'flap', 'light']) b[k] = Float32Array.from(L[k]); b.under = Uint8ClampedArray.from(L.under);
  sh.drives.push(b); paintBelt(sh, b, REST);
}
function paintBelt(sh, b, q) {
  const { d, tag, w } = sh, trip = q.turns * TAU * b.ra, step = q.v * TAU * b.ra * OPEN, go = Math.max(1, step), tg = Math.max(0.2, step / b.pitch), plain = smooth((tg - 0.35) / 0.6), scale = 75 / b.every;
  if (b.first && q !== REST) b.under = b.under.slice(); // engines coupled together share one drawing, but not what is behind it
  const read = (t) => { const n = Math.floor(t / 75), f = t - n * 75, i = Math.floor(f), a = b.row; return n * a[75] + a[i] + (a[i + 1] - a[i]) * (f - i); };
  for (let i = 0; i < b.U.length; i++) { const x = b.x + b.U[i], y = b.y + b.V[i]; if (x < 0 || y < 0 || x >= w || y >= sh.h) continue; const j = y * w + x, on = tag[j] === BELT; if (!on && !(tag[j] & NEAR)) continue; if (!on && q === REST) continue;
    const u = i * 4, k = j * 4; if (b.first && !on) for (let c = 0; c < 4; c++) b.under[u + c] = d[k + c]; // what it may flap across, with the dirt that has settled on it since
    const s = b.s[i], o = b.o[i] - (b.flap[i] ? b.flap[i] * q.shake * (Math.sin(q.time * 71 + s * 0.045) + 0.5 * Math.sin(q.time * 113 - s * 0.11)) : 0); let r = 0, g = 0, l = 0, a = 1;
    if (o > EDGE || o < LOW) a = 0; else if (o > BACK) [r, g, l] = INK;
    else if (o > -0.7) { const e = o > BACK - 0.9 ? 26 : 0, m = 52 + 34 * b.light[i] + e; r = m; g = m; l = m + 7; const t = (s - trip) * scale, z = go * scale, f = 0.92 * sat(1.35 - Math.abs(o - 0.75)) * (read(t) - read(t - z)) / z; r += (238 - r) * f; g += (226 - g) * f; l += (184 - l) * f; }
    else { const t = over((s - trip) / b.pitch, 0.55, tg); a = t + (0.55 - t) * plain; const m = 40 + 26 * b.light[i]; r = m; g = m; l = m + 6; }
    const clear = !b.under[u + 3]; if (clear) { if (a < 0.5) { d[k + 3] = 0; continue; } a = 1; } d[k + 3] = 255; d[k] = b.under[u] + (r - b.under[u]) * a; d[k + 1] = b.under[u + 1] + (g - b.under[u + 1]) * a; d[k + 2] = b.under[u + 2] + (l - b.under[u + 2]) * a; }
  if (q !== REST) b.first = false;
}
const REST = { v: 0, turns: 0.06, teeth: 0, shake: 0, time: 0 };

/** Move them on by dt seconds. state is the engine's own (newRotor). True while anything is still turning. Heavy engines take longer to stop. */
export function stepDrives(sh, state, boat, spec, dt) {
  if (!sh.drives || !sh.drives.length) return false; const q = state.drive ??= Object.assign({}, REST), runs = boat.rpm > 0 && !boat.stalled && !boat.blown, t = Math.max(0, dt), was = q.v; if (!runs && was <= 0 && !(q.hum > 0)) return false;
  const to = runs ? RATE * (0.1 + 0.9 * sat(boat.rpm / Math.max(1, spec.redline))) : 0, tau = to > was ? 0.1 : runs ? 0.12 : 0.3 + 0.9 * sat(spec.inertia || 0.2); q.v = to + (was - to) * Math.exp(-t / tau); if (!runs && q.v < 0.03) q.v = 0;
  const gone = t * (was + q.v) / 2; q.turns += gone; { const was2 = q.hum || 0, to2 = runs ? 3.2 : 0; q.hum = to2 + (was2 - to2) * Math.exp(-t / (runs ? 0.5 : 0.8)); if (!runs && q.hum < 0.03) q.hum = 0; q.motor = (q.motor || 0) + t * (was2 + q.hum) / 2; } q.teeth += gone * TEETH; q.time = (q.time + t) % 1000; const load = runs ? 0.2 + 0.8 * sat(boat.throttle || 0) : 0.1; q.shake = sat(q.v / 1.2) * load;
  for (const p of sh.drives) (p.kind === 'fly' ? paintFly : p.kind === 'belt' ? paintBelt : paintPulley)(sh, p, q); return true;
}
/** Is anything still coasting? */
export const coasting = (state) => !!(state.drive && (state.drive.v > 0 || state.drive.hum > 0));
