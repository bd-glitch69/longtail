// From Gobsled (prototypes/gobsled), 25 December: the air, the curling and the painting are that game's own. What a boat lets out into it is in src/riversmoke.js.
// FIRE: the air. A real gas, side on: it has a speed and a pressure everywhere, it cannot be squashed into nothing, hot parts of it rise, and
// whatever is in it (soot, steam, dust, heat) goes where it goes. The cart, its wheels, its load and its crew push it about as they move, the
// floor and the roof stop it. Nobody draws a curl: they come out of the sums.
//
// THIS IS PICTURE ONLY. It reads the ride and never writes to it, and it has its own dice, so it cannot change where anything goes.
// What is not real: it is flat. Air cannot go round the side of the cart, only over, under and (by a fudge, PASS) partly through it.
//
// The air is on a grid over whatever the camera sees. It follows the camera, and its cells grow when that pulls back; each step reads the old grid
// from the new one, so moving it costs nothing. The smoke is in parcels, a couple of thousand at most: each is so much soot or steam or dust in a ball
// of air, so hot. The air carries it, the eddies too small for the grid shake it and swell it, swelling thins and cools it, and its heat lifts the air.
import { stops } from './solid.js'; /** What smoke lies on: the road, or the top of the water where there is some. */
export const ground = (R, T, x) => { const y = T.at(x), s = R.water ? R.water.over(x) : null; return s !== null && s > y ? s : y; };
const SUB = 4; // each cell is looked at four by four for what is in the way
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const SOOT = 0, GREY = 1, RUBBER = 2, STEAM = 3, DUST = 4, BLUE = 5; // BLUE: burning spirits, no smoke in it at all
/** fade: share of it gone in a second: steam dries up, dust comes down. fall: metres a second it settles at. */
export const WAY = [{ fade: 0.07, fall: 0 }, { fade: 0.12, fall: 0 }, { fade: 0.1, fall: 0 }, { fade: 0.9, fall: 0 }, { fade: 0.45, fall: 0.22 }, { fade: 3, fall: 0 }];
const PASS = 9;        // how hard a thing drags the air inside its outline along with it, a second. Not a wall: there is room beside a cart
const LAYER = 0.38, STIR = 0.5; // see spun()
const SWELL = 0.017;   // square metres a second: how fast the small eddies fatten a parcel
const SHINE = 0.0011;  // degrees lost a second for each degree over, for each degree over, by glowing
const ROUNDS = 16, OVER = 1.72, CURL = 0.17 /* it was 0.07: the whirls died before you could see them */;
export const MOST = 2400;

const WHIRLS = [[2.6, 1.7, 0.7, 0.26, 0.4], [5.7, 4.1, 0.9, 0.13, 2.1], [11.3, -7.9, 1.1, 0.06, 4.4]]; // how tight, how tight the other way, how fast they climb, how hard (metres a second), and where they start

export class Gas {
  constructor(cells = 11000) { this.cells = cells; this.on = false; this.src = []; this.n = 0; this.idle = 0; for (const k of ['X', 'Y', 'VX', 'VY', 'R', 'M', 'HOT', 'GAS', 'Z', 'AGE', 'R0', 'A', 'UX', 'UY']) this[k] = new Float32Array(MOST); this.K = new Uint8Array(MOST); this.dice = 12345; }
  toss() { this.dice = (Math.imul(this.dice, 1664525) + 1013904223) >>> 0; return this.dice / 4294967296; }
  /** The grid for a view w by h metres round (cx, cy). Cell sizes go up in steps, and wait a little before changing, so it is not for ever being redone. */
  window(cx, cy, vw, vh) {
    const W = vw * 1.16 + 0.6, V = vh * 1.12 + 0.6, need = Math.sqrt(W * V / this.cells); let h = this.next ? this.next.h : 0; if (!h || h < need * 0.985 || h > need * 1.5) h = 0.05 * Math.pow(1.19, Math.ceil(Math.log(need / 0.05) / Math.log(1.19))); // coarser at once, finer only when it is worth it
    const cw = Math.ceil(W / h), ch = Math.ceil(V / h); this.next = { h, cw, ch, x0: Math.round((cx - cw * h / 2) / h) * h, y0: Math.round((cy - ch * h / 2) / h) * h };
  }
  make(g) { const { cw, ch } = g; return { ...g, u: new Float32Array((cw + 1) * ch), v: new Float32Array(cw * (ch + 1)), p: new Float32Array(cw * ch) }; }
  reset() { this.a = this.b = null; this.next = null; this.on = false; this.n = 0; this.src.length = 0; this.dice = 12345; this.clock = 0; }
  /** Something let out into it. r: how big a puff, metres. vx, vy: how fast it was going. what: which kind. amt: how thick, 1 being hard to see through a metre of. hot: degrees over. push: cubic metres of new gas a second, per metre of depth. */
  puff(x, y, vx, vy, r, what, amt, hot = 0, push = 0, fuel = 0) {
    // anything going fast lets it out all along the way it came since the last picture, not in a lump at the end of it
    const v = Math.sqrt(vx * vx + vy * vy) * 0.0167, n = push || v < 0.12 ? 1 : fuel ? 1 : Math.min(5, Math.ceil(v / 0.13)); for (let i = 0; i < n; i++) { if (this.src.length > 6000) return; const u = push || v < 0.12 ? 0 : (i + this.toss()) / n * 0.0167; this.src.push(x - vx * u, y - vy * u, vx, vy, r * (n > 1 ? 0.8 + this.toss() * 0.6 : 1), what, amt / (n > 1 ? n * 0.75 : 1), hot, push, fuel); }
  }

  step(dt, R) {
    if (!this.next || !(dt > 0)) { this.src.length = 0; return; } if (!this.src.length && !this.on) return; // still air with nothing in it is nobody's business
    const old = this.a, g = this.next; let q = this.b; if (!q || q.cw !== g.cw || q.ch !== g.ch) q = this.make(g); else { q.x0 = g.x0; q.y0 = g.y0; q.h = g.h; }
    this.edges(q, R); if (old) this.carry(old, q, dt); else { q.u.fill(0); q.v.fill(0); q.p.fill(0); }
    this.a = q; this.b = old; this.things(q, R); this.let(q, dt); this.push(q, dt); this.spun(q, R, dt); this.press(q, dt); this.drift(q, dt); if (this.n) this.idle = 0; this.on = this.n > 0 || ++this.idle < 30;
  }
  /** Where the floor and roof are, by column, and which coarse cells are rock. */
  edges(q, R) {
    const T = R.track, { cw, ch, h, x0, y0 } = q, F = q.F = q.F || new Float32Array(cw), U = q.U = q.U || new Float32Array(cw), S = q.S = q.S || new Uint8Array(cw * ch); this.sky = T.zone(x0 + cw * h / 2) === 'moor';
    for (let i = 0; i < cw; i++) { const x = clamp(x0 + (i + 0.5) * h, T.x0 ?? 0, T.endX), f = F[i] = ground(R, T, x), u = U[i] = this.sky ? 1e9 : T.up(x); for (let j = 0; j < ch; j++) { const y = y0 + (j + 0.5) * h; S[j * cw + i] = y < f || y > u ? 1 : 0; } }
  }
  /** Speed of the air at a place, from the staggered grid. Gives this.su, this.sv. */
  at(a, x, y) {
    const H = a.h, X = (x - a.x0) / H, Y = (y - a.y0) / H, { cw, ch, u, v } = a; let i, j, s, t, k;
    s = X < 0 ? 0 : X > cw - 0.001 ? cw - 0.001 : X; t = Y - 0.5; t = t < 0 ? 0 : t > ch - 1.001 ? ch - 1.001 : t; i = s | 0; j = t | 0; s -= i; t -= j; k = j * (cw + 1) + i; this.su = (u[k] * (1 - s) + u[k + 1] * s) * (1 - t) + (u[k + cw + 1] * (1 - s) + u[k + cw + 2] * s) * t;
    s = X - 0.5; s = s < 0 ? 0 : s > cw - 1.001 ? cw - 1.001 : s; t = Y < 0 ? 0 : Y > ch - 0.001 ? ch - 0.001 : Y; i = s | 0; j = t | 0; s -= i; t -= j; k = j * cw + i; this.sv = (v[k] * (1 - s) + v[k + 1] * s) * (1 - t) + (v[k + cw] * (1 - s) + v[k + cw + 1] * s) * t;
  }
  /** Everything goes where the air takes it: each new cell looks back along the wind to where its air was. */
  carry(a, q, dt) {
    const { cw, ch, x0, y0 } = q, H = q.h, calm = Math.exp(-dt * 0.22), GX = q.GX = q.GX || new Float32Array(cw * ch), GY = q.GY = q.GY || new Float32Array(cw * ch), AH = a.h, ax = (x0 - a.x0) / AH, ay = (y0 - a.y0) / AH, K = H / AH; // GX, GY: how far the air now here has come, looked up half way back
    for (let j = 0, k = 0; j < ch; j++) for (let i = 0; i < cw; i++, k++) { const x = x0 + (i + 0.5) * H, y = y0 + (j + 0.5) * H; this.at(a, x, y); this.at(a, x - this.su * dt * 0.5, y - this.sv * dt * 0.5); GX[k] = this.su * dt; GY[k] = this.sv * dt; }
    const look = (G, gw, gn, X, Y) => { X = X < 0 ? 0 : X > gw - 1.001 ? gw - 1.001 : X; Y = Y < 0 ? 0 : Y > gn - 1.001 ? gn - 1.001 : Y; const i = X | 0, j = Y | 0, s = X - i, t = Y - j, k = j * gw + i; return (G[k] * (1 - s) + G[k + 1] * s) * (1 - t) + (G[k + gw] * (1 - s) + G[k + gw + 1] * s) * t; };
    for (let j = 0; j < ch; j++) for (let i = 0; i <= cw; i++) { const k = j * cw + i, l = i > 0 ? k - 1 : k, m = i < cw ? k : k - 1; q.u[j * (cw + 1) + i] = calm * look(a.u, a.cw + 1, a.ch, ax + i * K - (GX[l] + GX[m]) * 0.5 / AH, ay + (j + 0.5) * K - 0.5 - (GY[l] + GY[m]) * 0.5 / AH); }
    for (let j = 0; j <= ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i, l = j > 0 ? k - cw : k, m = j < ch ? k : k - cw; q.v[k] = calm * look(a.v, a.cw, a.ch + 1, ax + (i + 0.5) * K - 0.5 - (GX[l] + GX[m]) * 0.5 / AH, ay + j * K - (GY[l] + GY[m]) * 0.5 / AH); }
    // last step's pressure is a good first guess at this one's
    { const k = q.h / a.h, di = (q.x0 - a.x0) / a.h, dj = (q.y0 - a.y0) / a.h, p = q.p; for (let j = 0; j < ch; j++) { const J = Math.round((j + 0.5) * k + dj - 0.5); for (let i = 0; i < cw; i++) { const I = Math.round((i + 0.5) * k + di - 0.5); p[j * cw + i] = I >= 0 && J >= 0 && I < a.cw && J < a.ch ? a.p[J * a.cw + I] : 0; } } }
  }
  /** What is in the air's way, and how fast it is going: a share of each coarse cell. */
  things(q, R) {
    const { cw, ch, x0, y0 } = q, H = q.h, P = q.P = q.P || new Float32Array(cw * ch), X = q.PX = q.PX || new Float32Array(cw * ch), Y = q.PY = q.PY || new Float32Array(cw * ch); P.fill(0); X.fill(0); Y.fill(0); const sw = cw * SUB, sh = ch * SUB, O = q.OC = q.OC || new Uint8Array(sw * sh), ON = q.ON = q.ON || new Float32Array(cw * ch), OX = q.OX = q.OX || new Float32Array(cw * ch), OY = q.OY = q.OY || new Float32Array(cw * ch); O.fill(0); ON.fill(0); OX.fill(0); OY.fill(0); q.walls = false;
    const put = (b, f) => { const i0 = Math.max(0, Math.floor((b.x - b.R - x0) / H - 0.5)), i1 = Math.min(cw - 1, Math.ceil((b.x + b.R - x0) / H)), j0 = Math.max(0, Math.floor((b.y - b.R - y0) / H - 0.5)), j1 = Math.min(ch - 1, Math.ceil((b.y + b.R - y0) / H)); const go = this.still ? 0 : 1, vx = go * (b.vx || 0), vy = go * (b.vy || 0), w = go * (b.w || 0);
      if (stops(b)) { const e = H / SUB, a0 = Math.max(0, Math.floor((b.x - b.R - x0) / e)), a1 = Math.min(sw - 1, Math.floor((b.x + b.R - x0) / e)), c0 = Math.max(0, Math.floor((b.y - b.R - y0) / e)), c1 = Math.min(sh - 1, Math.floor((b.y + b.R - y0) / e)); for (let j = c0; j <= c1; j++) for (let i = a0; i <= a1; i++) { const x = x0 + (i + 0.5) * e, y = y0 + (j + 0.5) * e; if (f(x, y) > e * 0.45) continue; const k = ((j / SUB) | 0) * cw + ((i / SUB) | 0); O[j * sw + i] = 1; ON[k]++; OX[k] += vx - w * (y - b.y); OY[k] += vy + w * (x - b.x); q.walls = true; } }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + 0.5) * H, y = y0 + (j + 0.5) * H, s = clamp(0.5 - f(x, y) / H, 0, 1); if (s <= 0) continue; const k = j * cw + i; P[k] += s; X[k] += s * (vx - w * (y - b.y)); Y[k] += s * (vy + w * (x - b.x)); } };
    for (const b of R.w.bodies) { if (b.gone || b.x + b.R < x0 || b.x - b.R > x0 + cw * H || b.y + b.R < y0 || b.y - b.R > y0 + ch * H || b === R.w.ground) continue; if (b.r) put(b, (x, y) => Math.sqrt((x - b.x) * (x - b.x) + (y - b.y) * (y - b.y)) - b.r); else if (b.polys) for (const p of b.polys) { const W = p.wv, V = p.wn; if (!W || !V) continue; put(b, (x, y) => { let d = -1e9; for (let i = 0; i < W.length; i++) { const e = V[i][0] * (x - W[i][0]) + V[i][1] * (y - W[i][1]); if (e > d) d = e; } return d; }); } }
    // the doors between the cells: how much of each is open, 0 to 1. One is shut if anything stands between the middles of the two cells, so a plank thinner than a cell still shuts it
    const WU = q.WU = q.WU || new Float32Array((cw + 1) * ch), WV = q.WV = q.WV || new Float32Array(cw * (ch + 1)); WU.fill(1); WV.fill(1); if (q.walls) {
      const h2 = SUB / 2; for (let j = 0; j < ch; j++) for (let i = 1; i < cw; i++) { const k = j * cw + i; if (!ON[k] && !ON[k - 1]) continue; let n = 0; for (let m = 0; m < SUB; m++) { const o = (j * SUB + m) * sw + i * SUB; for (let l = -h2; l < h2; l++) if (O[o + l]) { n++; break; } } WU[j * (cw + 1) + i] = 1 - n / SUB; }
      for (let j = 1; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i; if (!ON[k] && !ON[k - cw]) continue; let n = 0; for (let m = 0; m < SUB; m++) { const o = j * SUB * sw + i * SUB + m; for (let l = -h2; l < h2; l++) if (O[o + l * sw]) { n++; break; } } WV[k] = 1 - n / SUB; } }
    for (let k = 0; k < P.length; k++) if (P[k] > 0) { X[k] /= P[k]; Y[k] /= P[k]; if (P[k] > 1) P[k] = 1; }
  }
  /** What has been let out since the last step. A parcel may only be so small, and the air where it comes out is knocked along by it. */
  let(q, dt) {
    const { x0, y0, cw, ch } = q, S = this.src, H = q.h, D = q.D = q.D || new Float32Array(cw * ch); D.fill(0);
    for (let s = 0; s < S.length; s += 10) {
      const x = S[s], y = S[s + 1], vx = S[s + 2], vy = S[s + 3], r = S[s + 4], push = S[s + 8], a = Math.max(1.5 * r, H * 1.2), thin = Math.min(1, (r / H) ** 2 * 2);
      if (this.n < (this.most || MOST)) { const k = this.n++; this.UX[k] = vx; this.UY[k] = vy; this.X[k] = x; this.Y[k] = y; this.VX[k] = vx; this.VY[k] = vy; this.R[k] = this.R0[k] = r; this.K[k] = S[s + 5]; this.M[k] = S[s + 6] * r * r; this.HOT[k] = S[s + 7]; this.GAS[k] = S[s + 9]; this.Z[k] = this.toss(); this.AGE[k] = 0; this.A[k] = this.toss() * 6.283; }
      const I0 = Math.max(0, Math.floor((x - a - x0) / H)), I1 = Math.min(cw - 1, Math.floor((x + a - x0) / H)), J0 = Math.max(0, Math.floor((y - a - y0) / H)), J1 = Math.min(ch - 1, Math.floor((y + a - y0) / H)); let m = 0; for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) { const dx = x0 + (i + 0.5) * H - x, dy = y0 + (j + 0.5) * H - y, d = Math.max(0, 1 - (dx * dx + dy * dy) / (a * a)), k = j * cw + i, f = Math.min(1, d * d * 0.35 * thin); q.u[j * (cw + 1) + i] += (vx - q.u[j * (cw + 1) + i]) * f; q.v[k] += (vy - q.v[k]) * f; m += d; } if (push && m > 0) for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) { const dx = x0 + (i + 0.5) * H - x, dy = y0 + (j + 0.5) * H - y, d = Math.max(0, 1 - (dx * dx + dy * dy) / (a * a)); D[j * cw + i] += push * d / m / (H * H); }
    }
    S.length = 0; void dt;
  }
  /** What moves it: heat lifts, things drag it along, and the little whirls the grid is too coarse to keep are given back. */
  push(q, dt) {
    const { cw, ch, u, v, P, PX, PY, x0, y0 } = q, H = q.h, L = q.L = q.L || new Float32Array(cw * ch); L.fill(0);
    for (let n = 0; n < this.n; n++) { const T = this.HOT[n], r = this.R[n], lift = T / (T + 293) * 9.81; if (lift < 0.05) continue; const X = (this.X[n] - x0) / H, Y = (this.Y[n] - y0) / H, a = r / H, i0 = Math.max(0, Math.floor(X - a)), i1 = Math.min(cw - 1, Math.floor(X + a)), j0 = Math.max(0, Math.floor(Y - a)), j1 = Math.min(ch - 1, Math.floor(Y + a)), c = (i1 - i0 + 1) * (j1 - j0 + 1); if (c <= 0) continue; const f = lift * Math.min(1, 3.1416 * a * a / c); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * cw + i; if (L[k] < lift) L[k] = Math.min(lift, L[k] + f); } } // as hot as the hottest thing in it, and no hotter
    for (let j = 1; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i; v[k] += (L[k] + L[k - cw]) * 0.5 * dt; } if (this.lean) for (let j = 0; j < ch; j++) for (let i = 1; i < cw; i++) { const k = j * cw + i; u[j * (cw + 1) + i] -= (L[k] + L[k - 1]) * 0.5 * this.lean * dt; } /* WILD: up is not straight up aboard a ship that rolls */
    { // the draught: no mine is quite still. Slow eddies, two sizes of them, pushing at everything a little
      const t = this.clock = (this.clock || 0) + dt, _ = 0; for (const [k, l, s, p, A] of [[1.3, 1.9, 0.5, 0, 0.55], [2.9, 2.6, 1.1, 2, 0.3]]) { const X = [], X2 = []; for (let i = 0; i < cw; i++) { const f = k * (x0 + (i + 0.5) * H) + p + Math.sin(t * s * 0.7 + p) * 1.5; X.push(Math.sin(f)); X2.push(Math.cos(f)); } for (let j = 1; j < ch; j++) { const g = l * (y0 + (j + 0.5) * H) - t * s, a = Math.cos(g) * A * dt, b = -Math.sin(g) * A * dt * k / l; for (let i = 0; i < cw; i++) { u[j * (cw + 1) + i] += X[i] * a; v[j * cw + i] += X2[i] * b; } } } }
    if (this.blow && q.F) { const k = Math.min(1, dt * 1.6), B = this.blow, W = new Float32Array(cw + 1); for (let i = 0; i <= cw; i++) { const f = Math.max(0, Math.min(B.u.length - 1.001, (x0 + i * H - B.x0) / 2)), n = Math.floor(f); W[i] = B.u[n] + (B.u[n + 1] - B.u[n]) * (f - n); } for (let j = 0; j < ch; j++) for (let i = 0; i <= cw; i++) { const g = y0 + (j + 0.5) * H - q.F[i < cw ? i : cw - 1]; if (g <= 0) continue; const z = j * (cw + 1) + i; u[z] += (W[i] * Math.sqrt(Math.sqrt(Math.min(g, 12) / 3)) - u[z]) * k; } } /* WEATHER: the wind, in metres a second along the road at three metres up, one for every two metres of the picture. It is always pulling the air back to its own pace */
    if (CURL) { const O = q.O = q.O || new Float32Array(cw * ch); for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) { const k = j * cw + i, a = j * (cw + 1) + i, e = cw + 1; O[k] = ((v[k + 1] + v[k + 1 + cw] - v[k - 1] - v[k - 1 + cw]) - (u[a + e] + u[a + e + 1] - u[a - e] - u[a - e + 1])) * 0.25 / H; }
      for (let j = 2; j < ch - 2; j++) for (let i = 2; i < cw - 2; i++) { const k = j * cw + i, o = O[k]; if (o > -0.4 && o < 0.4) continue; const gx = Math.abs(O[k + 1]) - Math.abs(O[k - 1]), gy = Math.abs(O[k + cw]) - Math.abs(O[k - cw]), l = Math.sqrt(gx * gx + gy * gy); if (l < 1e-3) continue; const f = clamp(CURL * o * dt * H * 6, -0.25, 0.25); u[j * (cw + 1) + i] += gy / l * f; v[k] -= gx / l * f; } }
    const K = PASS * dt; for (let j = 0; j < ch; j++) for (let i = 1; i < cw; i++) { const k = j * cw + i, a = P[k], b = P[k - 1], s = a + b; if (s <= 0) continue; const f = K * s * 0.5, z = j * (cw + 1) + i; u[z] = (u[z] + f * (a * PX[k] + b * PX[k - 1]) / s) / (1 + f); }
    for (let j = 1; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i, a = P[k], b = P[k - cw], s = a + b; if (s <= 0) continue; const f = K * s * 0.5; v[k] = (v[k] + f * (a * PY[k] + b * PY[k - cw]) / s) / (1 + f); }
  }
  /** The layer of air a tyre carries round with it. It is a few millimetres deep at the tread and the grid is coarser than that, so without help a spinning wheel hardly stirs anything (tools/spinair.mjs measures it). LAYER: the share of the tread's speed the air has close in, falling off with distance. It only ever drags, and what the air does after that is up to the air. */
  spun(q, R, dt) {
    const { cw, ch, u, v, S, x0, y0 } = q, H = q.h; if (this.still) return; for (const b of R.w.bodies) { if (!b.wheel || !b.r || b.gone || Math.abs(b.w || 0) * b.r < 1) continue; const r = b.r, far = r * 2, U = Math.abs(b.w) * r, i0 = Math.max(1, Math.floor((b.x - far - x0) / H)), i1 = Math.min(cw - 1, Math.ceil((b.x + far - x0) / H)), j0 = Math.max(1, Math.floor((b.y - far - y0) / H)), j1 = Math.min(ch - 1, Math.ceil((b.y + far - y0) / H));
      const pull = (x, y, a, up) => { const dx = x - b.x, dy = y - b.y, d = Math.max(r, Math.sqrt(dx * dx + dy * dy)); if (d > far) return a; const f = LAYER * Math.pow(r / d, 2.1), t = f * (up ? (b.vy || 0) + b.w * dx : (b.vx || 0) - b.w * dy); return (t - a) * t > 0 ? a + (t - a) * (1 - Math.exp(-dt * STIR * U / d)) : a; };
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * cw + i; if (S[k]) continue; const z = j * (cw + 1) + i; u[z] = pull(x0 + i * H, y0 + (j + 0.5) * H, u[z], false); v[k] = pull(x0 + (i + 0.5) * H, y0 + j * H, v[k], true); } }
  }
  /** Pressure: whatever it takes for as much air to leave each cell as comes in. */
  press(q, dt) {
    const { cw, ch, u, v, p, S, D } = q, H = q.h, e = cw + 1, M = q.M = q.M || new Float32Array(cw * ch), B = q.B = q.B || new Float32Array(cw * ch), top = this.sky;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i; if (S[k]) { u[j * e + i] = u[j * e + i + 1] = 0; v[k] = v[k + cw] = 0; } }
    if (!top) for (let i = 0; i < cw; i++) v[(ch) * cw + i] = 0; for (let i = 0; i < cw; i++) v[i] = 0;
    const { WU, WV, ON, OX, OY } = q; if (q.walls) { // through a door that is part shut goes that much less, and what shuts it pushes the air along at its own speed
      for (let j = 0; j < ch; j++) for (let i = 1; i < cw; i++) { const z = j * e + i, a = WU[z]; if (a === 1) continue; const k = j * cw + i; u[z] = S[k] || S[k - 1] ? 0 : a * u[z] + (1 - a) * (OX[k] + OX[k - 1]) / (ON[k] + ON[k - 1]); }
      for (let j = 1; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i, a = WV[k]; if (a === 1) continue; v[k] = S[k] || S[k - cw] ? 0 : a * v[k] + (1 - a) * (OY[k] + OY[k - cw]) / (ON[k] + ON[k - cw]); } }
    // the pressure is kept as speed times cells. Off the two ends of the picture the air is still and the pressure is nothing
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i; if (S[k]) { M[k] = 0; p[k] = 0; continue; } const z = j * e + i; let n = 0; if (i === 0 || !S[k - 1]) n += WU[z]; if (i === cw - 1 || !S[k + 1]) n += WU[z + 1]; if (j > 0 && !S[k - cw]) n += WV[k]; if (j === ch - 1 ? top : !S[k + cw]) n += WV[k + cw]; M[k] = n > 0.01 ? 1 / (n + (n < 4 ? 0.01 : 0)) : 0; if (!M[k]) p[k] = 0; B[k] = u[j * e + i + 1] - u[j * e + i] + v[k + cw] - v[k] - D[k] * H; }
    for (let r = 0; r < ROUNDS; r++) for (let c = 0; c < 2; c++) for (let j = 0; j < ch; j++) for (let i = (j + c) & 1; i < cw; i += 2) { const k = j * cw + i, m = M[k]; if (!m) continue; let s = -B[k]; const z = j * e + i; if (i > 0) s += WU[z] * p[k - 1]; if (i < cw - 1) s += WU[z + 1] * p[k + 1]; if (j > 0) s += WV[k] * p[k - cw]; if (j < ch - 1) s += WV[k + cw] * p[k + cw]; p[k] += OVER * (s * m - p[k]); } // rock holds a pressure of nothing and is not counted in m
    for (let j = 0; j < ch; j++) for (let i = 0; i <= cw; i++) { const k = j * cw + i, a = i > 0 ? S[k - 1] : 0, b = i < cw ? S[k] : 0; if (a || b) continue; u[j * e + i] -= WU[j * e + i] * ((i < cw ? p[k] : 0) - (i > 0 ? p[k - 1] : 0)); }
    for (let j = 1; j <= ch; j++) for (let i = 0; i < cw; i++) { const k = j * cw + i; if (S[k - cw] || (j < ch && S[k]) || (j === ch && !top)) continue; v[k] -= WV[k] * ((j < ch ? p[k] : 0) - p[k - cw]); } void dt;
  }
  /** Whirls smaller than a cell of the grid, three sizes of them, turning over as they are carried up: how fast they push at (x, y). Round and round only, so they never bunch smoke up or thin it. */
  whirl(x, y) { const t = this.clock || 0; let u = 0, v = 0; for (const [k, l, s, a, p] of WHIRLS) { const wx = x + 0.2 * Math.sin(t * 0.7 + p), wy = y - t * s, A = k * wx + l * wy + p, B = l * 0.9 * wx - k * 1.1 * wy + p * 2.3, c = Math.cos(A) * Math.sin(B), d = Math.sin(A) * Math.cos(B); u += a * (l * c - k * 1.1 * d) / k; v -= a * (k * c + l * 0.9 * d) / k; } this.wu = u; this.wv = v; }
  /** Is something solid there? */
  wall(q, x, y) { const i = Math.floor((x - q.x0) / q.h * SUB), j = Math.floor((y - q.y0) / q.h * SUB); return i >= 0 && j >= 0 && i < q.cw * SUB && j < q.ch * SUB && q.OC[j * q.cw * SUB + i] === 1; }
  /** The parcels go where the air goes. */
  drift(q, dt) {
    const { X, Y, VX, VY, R, M, HOT, GAS, K, AGE, Z, R0, A, UX, UY } = this, x1 = q.x0 + q.cw * q.h, y1 = q.y0 + q.ch * q.h, take = 1 - Math.exp(-dt * 22), shake = Math.sqrt(2 * SWELL * 0.5 * dt), FU = q.FU = q.FU || new Float32Array(q.cw * q.ch); let n = 0;
    FU.fill(0); for (let k = 0; k < this.n; k++) if (GAS[k] > 0.03) { const i = Math.floor((X[k] - q.x0) / q.h), j = Math.floor((Y[k] - q.y0) / q.h); if (i > 0 && j > 0 && i < q.cw - 1 && j < q.ch - 1) { const m = GAS[k] * Math.min(4, R[k] * R[k] / (q.h * q.h)), a = j * q.cw + i; FU[a] += m; FU[a - 1] += m * 0.6; FU[a + 1] += m * 0.6; } } // how much is waiting to burn here. It can only burn as fast as air gets to it, so a crowd of it burns slower and climbs higher
    for (let k = 0; k < this.n; k++) {
      let x = X[k], y = Y[k], vx = VX[k], vy = VY[k], r = R[k], T = HOT[k]; const w = WAY[K[k]]; this.at(q, x + vx * dt * 0.5, y + vy * dt * 0.5); vx += (this.su - vx) * take; vy += (this.sv - w.fall - vy) * take; this.whirl(x, y); const wild = Math.min(1.7, 0.35 + 0.45 * Math.sqrt(vx * vx + vy * vy)) * Math.min(1, AGE[k] * 3) /* the harder the air is moving the rougher it is, and it takes a moment to break up */; x += (vx + this.wu * wild) * dt + (this.toss() + this.toss() - 1) * shake; y += (vy + this.wv * wild) * dt + (this.toss() + this.toss() - 1) * shake;
      if (q.walls && this.wall(q, x, y)) { const c = clamp(Math.floor((Y[k] - q.y0) / q.h), 0, q.ch - 1) * q.cw + clamp(Math.floor((X[k] - q.x0) / q.h), 0, q.cw - 1), go = q.P[c] > 0, bx = X[k] + (go ? q.PX[c] : 0) * dt, by = Y[k] + (go ? q.PY[c] : 0) * dt; if (!this.wall(q, bx, by)) { if (!this.wall(q, x, by)) y = by; else if (!this.wall(q, bx, y)) x = bx; else { x = bx; y = by; } } } // it slides along what it meets. One that started inside something is let out
      const was = r * r, now = was + 2 * SWELL * dt * (1 + 0.25 * Math.min(6, Math.abs(vy))); r = Math.sqrt(now); T *= was / now; let f = GAS[k]; if (f > 0.03) { const i = Math.floor((x - q.x0) / q.h), j = Math.floor((y - q.y0) / q.h), wait = i > 0 && j > 0 && i < q.cw && j < q.ch ? FU[j * q.cw + i] : 0; f *= Math.exp(-dt * (clamp(0.62 / R0[k], 1.6, 8) + (now - was) / was / dt * 0.6) * (0.6 + 0.8 * Z[k]) / (1 + 0.22 * Math.min(9, wait))); T = Math.max(T, 1000 * Math.min(1, f * 2.5)); } else f = 0; /* it burns as fast as air can get into it: a small flame sooner than a big one, and while it burns it stays hot */ T -= Math.min(T * 0.5, SHINE * T * T * dt); const m = M[k] * Math.exp(-(w.fade + (this.far ? this.far * clamp((Math.abs(x - this.near) - 5) / 5, 0, 1.5) : 0)) * dt);
      if (x < q.x0 - r || x > x1 + r || y < q.y0 - r || y > y1 + r || (m / now < 0.035 && !f)) continue; const i = clamp(Math.floor((x - q.x0) / q.h), 0, q.cw - 1), lo = q.F[i] + r * 0.35, hi = q.U[i] - r * 0.35; if (y > hi) { y = hi; if (vy > 0) vy = 0; } if (y < lo) { y = lo; if (vy < 0) vy = 0; } // it lies along the roof and the floor, not in them
      X[n] = x; Y[n] = y; VX[n] = vx; VY[n] = vy; R[n] = r; HOT[n] = T; M[n] = m; GAS[n] = f; UX[n] = UX[k]; UY[n] = UY[k]; K[n] = K[k]; AGE[n] = AGE[k] + dt; Z[n] = Z[k]; R0[n] = R0[k]; A[n] = A[k] + clamp(q.O ? q.O[clamp(Math.floor((y - q.y0) / q.h), 0, q.ch - 1) * q.cw + i] : 0, -9, 9) * 0.5 * dt; /* it turns with the air round it */ n++;
    }
    this.n = n;
  }
}
