// From Gobsled (prototypes/gobsled), 25 December: the air, the curling and the painting are that game's own. What a boat lets out into it is in src/riversmoke.js.
// FIRE: what comes out of an exhaust pipe, for the first half metre or so. PICTURE ONLY: it reads the ride and never writes to it, and has its own dice.
// A pipe is a few centimetres across and a cell of the air (gas.js) is fifteen, so smoke let straight into the air starts as a cloud wider than a goblin. Here it starts at the bore.
//   - How fast: the gas the engine really passes (its size, revs, throttle, boost, and how hot it is) over the area of that pipe, shared between the pipes. Slow turning, it comes in beats.
//   - A jet widens by swallowing the air beside it, by 0.28 of the way it has gone, and slows as it widens, because the push in it is shared with what it swallowed.
//   - Bent over by the wind, or by the cart's own speed, it swallows more (0.6 of the speed across it).
//   - What it blows against turns it: it runs along that, and loses some of its push and takes in more air doing it.
//   - A pipe that ends behind a part of the cart (everything here is flat, a cart is not): the gas goes by beside that part, and is seen from where it comes clear of it.
//   - Once it is wide enough for the air to see, it lets its smoke go into that, along with its push, a bit at a time, and the air curls it.
// JUDGED BY EYE, not measured: how thick each kind of smoke is, and how much the jet wanders.
import { stops, gap, near as side } from './solid.js'; import { INKS, PUFFS, PW } from './puffslow.js'; import { SOOT, GREY, STEAM } from './gas.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), MOST = 260, FULL = PUFFS.reduce((s, p) => s + p.q.reduce((a, b) => a + b, 0) / (PW * PW), 0) / PUFFS.length * 4; // FULL: how much smoke a stamped puff comes to, for a radius of one
export const JET = { wide: 0.28, bent: 0.6, give: 0.15, end: 0.55, slow: 1.1, fast: 300, thick: 3 };
/** How a stamp of dye.js is sized: r there is this many times the r it is told. The same for how thick. */
const FAT = 1.15 * 1.7, AMT = 1.1 * 1.45;
export class Jets {
  constructor() { this.L = []; this.m = new Map(); this.dice = 4711; this.by = []; }
  toss() { this.dice = (Math.imul(this.dice, 1664525) + 1013904223) >>> 0; return this.dice / 4294967296; }
  reset() { this.L.length = 0; this.m.clear(); }
  /** An engine is running. o: { at(): the ends of its pipes now, each [x, y, which way x, y, bore]; b: what it is on; own: what the pipe is part of; Q: cubic metres of hot gas a second; hz: bangs a second; T: degrees over the air; mix: [[kind, how thick]] } */
  blow(id, o) { const was = this.m.get(id); o.t = was ? was.t : 0; o.fresh = true; this.m.set(id, o); }
  step(dt, R, gas, coarse) {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.05); const A = gas.wind, near = this.L.length || this.m.size ? R.w.bodies.filter((b) => b !== R.w.ground && !b.gone && stops(b)) : [];
    const L = this.L; this.L = []; for (const p of L) this.go(p, dt, R, gas, A, near, coarse);
    for (const [id, o] of this.m) {
      if (!o.fresh) { this.m.delete(id); continue; } o.fresh = false; const E = o.at(), n = E.length; if (!n) continue; const each = Math.max(1, Math.min(3, Math.floor(16 / n))), beat = clamp((34 - o.hz) / 14, 0, 1), few = n > 16 ? 16 / n : 1; // many pipes: each has fewer bits, never less smoke
      for (let e = 0; e < n; e++) { if (few < 1 && this.toss() > few) continue; const [x, y, dx, dy, d] = E[e], U = Math.min(JET.fast, o.Q / n / (0.7854 * d * d)), by = near.filter((b) => (x - b.x) ** 2 + (y - b.y) ** 2 < b.R * b.R && (o.own.includes(b) || gap(b, x, y) < 0.01));
        for (let i = 0; i < each; i++) { const ago = dt * (i + this.toss()) / each, t = o.t + (dt - ago) * o.hz / (n > 1 && beat ? n : 1) + e / n, f = t % 1, puff = f < 0.4 ? 5 * Math.sin(f * 7.854) ** 2 : 0, k = 1 + (puff - 1) * beat; if (k < 0.08) continue; const u = Math.max(0.6, U * k), a = Math.sin(o.t * 5.3 + e * 2.1) * 0.05 + (this.toss() - 0.5) * 0.09, vx = u * (dx - dy * a), vy = u * (dy + dx * a);
          { const M = JET.thick * d * u * dt / each / few; this.go({ x: x - o.b.vx * ago, y: y - o.b.vy * ago, vx: o.b.vx + vx, vy: o.b.vy + vy, w: d, M, mix: o.mix, T: o.T, age: 0, len: u * dt / each, z: this.toss(), own: by, bx: o.b.vx, by: o.b.vy }, ago, R, gas, A, near, coarse); } } }
      o.t = (o.t + dt * o.hz) % 5040; }
  }
  /** The wind there. */
  air(A, x, y) { if (!A) { this.u = this.v = 0; return; } const { cw, ch, u, v } = A, X = (x - A.x0) / A.h, Y = (y - A.y0) / A.h, k = (F, w, h, a, b) => { a = clamp(a, 0, w - 1.001); b = clamp(b, 0, h - 1.001); const i = Math.floor(a), j = Math.floor(b), o = j * w + i, f = a - i, g = b - j; return (F[o] * (1 - f) + F[o + 1] * f) * (1 - g) + (F[o + w] * (1 - f) + F[o + w + 1] * f) * g; }; this.u = k(u, cw + 1, ch, X, Y - 0.5); this.v = k(v, cw, ch + 1, X - 0.5, Y); }
  go(p, dt, R, gas, A, near, coarse) {
    const T = R.track; this.air(A, p.x, p.y); const U = this.u, V = this.v; let left = dt, out = 0, end = false;
    const far = (Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(U) + Math.abs(V) + 3) * dt * 1.5 + 0.1, by = this.by; by.length = 0; for (const b of near) { const X = p.x - b.x, Y = p.y - b.y, q = b.R + far; if (X * X + Y * Y < q * q && !p.own.includes(b)) by.push(b); } const road = p.y - T.at(p.x) < far * 3 + 0.3, roof = !gas.sky && T.up(p.x) - p.y < far * 3 + 0.3; // only what it could get to in this picture: asking after everything cost half a millisecond
    for (let i = 0; i < 9 && left > 0; i++) {
      const rx = p.vx - U, ry = p.vy - V, s = Math.sqrt(rx * rx + ry * ry), go = Math.sqrt((p.vx - p.bx) ** 2 + (p.vy - p.by) ** 2) + 0.01, h = i === 8 ? left : Math.min(left, 0.7 * p.w / Math.max(s, go, 0.3)); left -= h;
      const cross = Math.abs(rx * (p.vy - p.by) - ry * (p.vx - p.bx)) / go, w = p.w + (JET.wide * s + JET.bent * cross + 0.05) * h, k = p.w / w; /* the push in it is shared with what it takes in */ const bend = s * (p.z - 0.5) * 0.12 * Math.min(1, s * h / w), nx = U + rx * k - ry / (s + 0.01) * bend, ny = V + ry * k + rx / (s + 0.01) * bend + p.T / (p.T + 293) * 9.8 * h; p.T *= k;
      const x = p.x + (p.vx + nx) * 0.5 * h, y = p.y + (p.vy + ny) * 0.5 * h; let on = null, low = road && y < T.at(x) + 0.02, hit = low || (roof && y > T.up(x) - 0.02); if (!hit) for (const b of by) { const X = x - b.x, Y = y - b.y; if (X * X + Y * Y > b.R * b.R) continue; if (gap(b, x, y) < 0) { hit = true; on = b; break; } }
      if (hit) { // along it, whichever way it was leaning; straight on, half goes each way
        let ax = 0, ay = 1, bu = 0, bv = 0; if (on) { ax = side.x; ay = side.y; bu = (on.vx || 0) - (on.w || 0) * (y - on.y); bv = (on.vy || 0) + (on.w || 0) * (x - on.x); } else { const g = low ? (T.at(x + 0.1) - T.at(x - 0.1)) / 0.2 : 0, l = Math.sqrt(1 + g * g); ax = -g / l; ay = 1 / l; if (!low) ay = -1; }
        const qx = p.vx - bu, qy = p.vy - bv, q = Math.sqrt(qx * qx + qy * qy), t = qx * ay - qy * ax, to = Math.abs(t) > 0.35 * q ? Math.sign(t) : p.z < 0.5 ? -1 : 1, f = 0.7 * q * to; p.vx = bu + ay * f + ax * 0.12 * q; p.vy = bv - ax * f + ay * 0.12 * q; p.w = Math.min(JET.end, w * 1.35); p.z = this.toss(); p.hits = (p.hits || 0) + 1; if (p.hits > 4) { end = true; break; } continue; }
      p.x = x; p.y = y; p.vx = nx; p.vy = ny; p.w = w; p.age += h; const hid = this.hid(p); if (w > JET.give && !hid) out += s * h / (1.6 * w) + h * 2; if (hid ? p.age > 1.2 : w > JET.end || (s < JET.slow && w > 0.08) || p.age > 0.7 || (coarse && w > 0.1) || this.L.length >= MOST) { end = true; break; }
    }
    const g = end ? p.M : p.M * (1 - Math.exp(-out)); if (g > 0 && (end || g > p.M * 0.2)) { const r = Math.max(p.w, coarse ? 0.3 : 0.05) / 2 / FAT * 1.25, rr = r * FAT; const j = p.w * 0.16; for (const [k, a] of p.mix) { const thin = coarse ? 0.2 * INKS[k][1] * AMT : 0.012; /* for the spare painter gas.js drops any puff that is thin by itself (0.035), however many there are: it gets fewer and thicker, and three times the smoke, by eye, for what it still loses */ let z = (coarse ? 3 : 1) * a * g / (FULL * rr * rr); if (z < thin) { if (this.toss() * thin > z) continue; z = thin; } /* the painter drops anything thinner: one in so many at that, and none is lost */ gas.src.push(p.x + (this.toss() - 0.5) * j, p.y + (this.toss() - 0.5) * j, p.vx, p.vy, r, k, z / (INKS[k][1] * AMT), p.T, 0, 0); } p.M -= g; }
    if (!end && this.L.length < MOST) this.L.push(p);
  }
  /** Is it still behind what the pipe ends behind? */
  hid(p) { for (const b of p.own) if (!b.gone && (p.x - b.x) ** 2 + (p.y - b.y) ** 2 < b.R * b.R && gap(b, p.x, p.y) < 0.015) return true; return false; }
  /** The part still a jet, straight into the picture's sum of smoke: long thin bits, end to end. D: ten numbers each, as puffgl.js has them. */
  deal(D, o, most, tint, v, my) {
    const S = v.S; let n = 0; for (const p of this.L) { if (n >= most) break; if (this.hid(p)) continue; const x = (p.x - v.kx) * S + v.w * 0.5, y = my - (p.y - v.ky) * S; if (x < -90 || y < -90 || x > v.w + 90 || y > v.h + 90) continue; const vx = p.vx - p.bx, vy = p.vy - p.by, s = Math.sqrt(vx * vx + vy * vy), a = Math.max(p.w * 0.62 * S, 0.8), b = Math.max(a, Math.min(p.len * 1.1 + p.w * 0.5, s * 0.0055 + p.w * 0.62) * S);
      D[o] = x; D[o + 1] = y; D[o + 2] = 1; D[o + 3] = Math.atan2(-vy, vx) - 1.5708; let m = 0, l = 0, c = 0; for (const [k, q] of p.mix) { m += q; l += q * tint[k][0]; c += q * tint[k][1]; } D[o + 4] = Math.min(6, m * p.M * S * S / (FULL * a * b)); D[o + 5] = l / m; D[o + 6] = c / m; D[o + 7] = Math.floor(p.z * 4) % 4; D[o + 8] = a; D[o + 9] = b; o += 10; n++; }
    return n;
  }
}
/** What is in it. warm: 0 stone cold to 1. load: how hard it is pulling. rich: more fuel than air. A healthy warm petrol engine is thin and pale; cold it steams; overloaded, or a diesel at work, it is dark. */
export function mixOf({ diesel, warm, load, rich, air, ill = 0 }) {
  const cold = 1 - warm, wet = clamp((8 - air) / 16, 0, 1); return [[GREY, 0.42 + 0.4 * load + 0.35 * cold + 0.5 * ill], [STEAM, 0.1 + 1.1 * cold + 0.35 * wet], [SOOT, diesel ? 0.1 + 0.7 * load * load + 1.3 * rich + 0.3 * cold : 0.03 * load + 0.65 * rich]].filter((q) => q[1] > 0.02);
}
/** Cubic metres of hot gas a second. cc: how big it is. hz: turns a second. two: a bang every turn. */
export const gasOf = (cc, hz, throttle, boost, hot, two) => cc * 1e-6 * hz * (two ? 1 : 0.5) * (0.25 + 0.65 * throttle) * (1 + boost) * (hot + 273) / 293;
