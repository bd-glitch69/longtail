// SILENCERS THAT DO WHAT SILENCERS DO. Used by src/gasplan.js (what each one is made of) and src/gasengine.js (what it does to the gas, every sample). No memory is taken while it runs.
//
//   packed     a tube full of holes, straight through, in a can stuffed with steel wool. The waves run down the tube as in any other pipe (src/gaswave.js), and at every piece of it some gas goes out through the
//              holes into the packing and comes back later and tired. The gas in the holes has weight, so it takes a moment to get going; the packing rubs; the can has only so much room. That is all there is to
//              it: a low note finds the can full before it has given much away, a high one is let out and rubbed to nothing. Gas may also creep along the can through the packing
//   chambers   a pipe that opens into a wide box and leaves it by another pipe. The step up in width sends most of a wave back, and so does the step down. The waves in the box are weak, being spread over so much
//              room, so they are carried from end to end by a delay and not cut into pieces: exact, and cheap. What fits the box a whole number of half waves goes straight through, which is why an empty tin drones
//   tubes      one that sticks into the box leaves a blind ring round itself, and a wave that is four rings long comes back out of it upside down and cancels: a note swallowed. One half as long as the
//   that       box swallows the first note the box would have let through, and the third. It is an old trick
//   stick in
//   resonator  a closed room on a neck. The plug of gas in the neck bounces on the gas in the room, and at its own note takes what comes past
//   second     in the lorry box: only a push and a size, the same everywhere in it at once. True of notes many times longer than the room, and it flatters it with the high ones
//   room
//   narrow     gas must speed up to get into a tube, and the push that takes is lost at the far side, by the square of the speed. This is most of what a silencer costs an engine
//
// Every length here is a time, so all these notes climb and sink with the heat of the gas as the pipes' own do (suit). The gas in a box is taken to be as hot as in the pipe that leads to it.
// CHOSEN, NOT MEASURED: every size, how much of the tube is hole, how tight the packing is. LEFT OUT: the metal of the can ringing; the whistle gas can make blowing over holes and edges; and that a note shorter than
// the box is wide beams straight across it, so that above about 1.2 x the speed of sound / the box's width a real box stops far less than these do. How it stands against measured ones: tools/silencercheck.mjs.
const P0 = 101325, GAM = 4 / 3, RG = 287, area = (d) => Math.PI / 4 * d * d, mu = (T) => 1.72e-5 * Math.pow(T / 273, 0.7);
/** What a tube costs to get into: one for the speed, a half for the way the stream pinches at a sharp edge. And how much of a hole the stream through it fills. */
const SQUEEZE = 1.5, CD = 0.7;
/** How tightly the can is stuffed: Pa for each m/s through each metre of it, in cold air. A loose one. */
const PACK = 6000;

/** The silencer k on a pipe d metres wide, made to size z; undefined if k is none of these. prof: the part of it that is ordinary pipe. skin: what else of it the gas can warm. */
export function silencer(k, d, z) {
  const w = Math.sqrt(z);
  if (k === 'purr') { const D = d * (1.5 + 0.7 * w), L = 0.36 * z; return { kind: 'pack', prof: [[0.03, d, d], [L, d, d], [0.05, d, d]], L, after: 0.05, D, open: 0.3, hole: 0.003, wall: 0.0012, pack: PACK, every: 2 }; }
  if (k === 'tin') { const D = d * (1.7 + 0.9 * w), L = 0.24 * z; return { kind: 'box', prof: [], skin: [[L, D, D]], D, L, e1: 0, e2: 0, out: [0.07, d * 0.8] }; }
  if (k === 'box') { const D = d * (2.1 + 1.2 * w), A = 0.3 * z, B = 0.22 * z; return { kind: 'box', prof: [], skin: [[A + B, D, D]], D, L: A, e1: A / 2, e2: 0, side: { V: area(D) * 0.16 * z, L: 0.06, d: d * 0.6 }, next: { V: area(D) * B, L: 0.1, d: d * 0.85 }, out: [0.08 + B / 2, d * 0.85] }; }
}
/** Made up for pipe q of an engine: null for a plain end. */
export function fitted(c, q, sr) {
  if (!c) return null; const s = c.kind === 'pack' ? new Packed(c, q, 1 / sr) : new Box(c, q.a0, q.dn, 1 / sr);
  if (c.kind === 'box') { q.prof = [...q.prof, ...c.skin]; q.dn = c.out[1]; q.F1 = area(q.dn); } return s; // the gas now leaves by the silencer's own mouth
}

/** How much more gas than a sample ago would leave pipe q if it ended where its silencer s begins: twice what the wave going out carries, since the air outside sends it back upside down. The hand on the recorder goes by
 *  this (src/gasvoice.js), or it would only turn a silenced engine up again. */
export function before(s, q, L) { const f = 6 * q.rho * q.a0 * s.F * L[s.box ? q.j : s.i - 1], d = f - s.f[0]; s.f[0] = f; return d; }

/** The perforated tube: pieces of q's own pipe, each with a slice of the can round it. w: gas on its way out through the holes, against the most the tube could carry; y: the push in the slice, against the air's; h: gas creeping along to the next slice. */
export class Packed {
  constructor(c, q, dt) {
    const e = this.every = c.every || 1, n = this.n = Math.max(1, Math.min(Math.floor((q.n - 1) / e), Math.round(c.L / q.dx / e))), end = Math.max(0, Math.min(q.n - 1 - n * e, Math.round((c.after || 0) / q.dx))); this.i = q.i + q.n - n * e - end + (e >> 1); this.c = c; this.dt = dt; this.dx = c.L / n; /* every: how many pieces of the tube share one ring of holes */ this.a0 = q.a0; this.box = false; this.V = area(c.D) * c.L; this.F = q.F1; this.f = new Float64Array(1);
    this.w = new Float64Array(n); this.y = new Float64Array(n); this.h = new Float64Array(n); this.d = q.prof[q.prof.length - 1][2]; this.suit(1);
  }
  suit(k) {
    const { c, d, dx, dt } = this, a = this.a0 * k, T = a * a / (GAM * RG), rho = GAM * P0 / (a * a), t = (c.D - d) / 2, S = 4 * c.open * dx / d, face = d * d / (4 * (d + t) * dx), pk = c.pack * mu(T) / mu(293);
    const plug = c.wall + 0.85 * c.hole * (1 - 0.7 * Math.sqrt(c.open)), C = a * dt / dx, Ce = C * this.every; // the holes carry some of the gas on either side of them along
    // 2 x the weight, over a step; the packing, a third of its depth, since the gas fills it on the way; the holes' own loss by the square; and what the stream rushing past the holes does to them
    this.M = 2 * GAM * (plug / S + (c.pack ? t / 3 * face : 0)) / (a * dt); this.R = GAM * pk * t / 3 * face / (rho * a) + GAM * 0.01 / S; this.Q = GAM / 2 / (S * S * CD * CD); this.G = GAM * 0.5 * 3 / S;
    this.C6 = Ce / 6; this.Ct = Ce * GAM / 2; this.kc = c.pack ? 1 : GAM /* wool keeps the gas in it at one heat */; this.Cc = this.kc * C / ((c.D * c.D) / (d * d) - 1); this.Ca = C / GAM; this.rub = 1 / (1 + pk * dt / rho); this.Ck = this.kc * C;
    if (c.free) { this.Cc = 0; this.Ca = 0; } // holes into the open air: only for the check
  }
  clear() { this.f[0] = 0; this.w.fill(0); this.y.fill(0); this.h.fill(0); }
  /** After the waves have moved on. L, B: the two of them. What goes out of a piece of the tube takes as much off the one as off the other. */
  soak(L, B) {
    const { n, i, every, w, y, h, M, R, Q, G, C6, Ct, Cc, Ca, Ck, rub } = this, D0 = M + R + 0.5 * Cc; let y0 = 0;
    for (let j = 0; j < n; j++) {
      const a = i + j * every, l = L[a], b = B[a], g = 1 + 0.5 * (l + b), t = g > 0.3 ? g : 0.3 /* never empty */, t2 = t * t, t4 = t2 * t2, t5 = t4 * t, w0 = w[j], u = l - b, yj = y[j], v = (M * w0 + t4 * t4 - 1 - yj) / ((D0 + Q * (w0 < 0 ? -w0 : w0) + G * (u < 0 ? -u : u) + Ct * t2) * t5), s = v * t5, x = v * C6;
      w[j] = 2 * s - w0; L[a] = l - x; B[a] = b - x; const y1 = yj + Cc * s; y[j] = y1; if (j > 0) h[j] = (h[j] + Ca * (y0 - y1)) * rub; y0 = y1;
    }
    let c = 0; for (let j = 1; j < n; j++) { const d = h[j]; y[j - 1] += Ck * (c - d); c = d; } y[n - 1] += Ck * c;
  }
}

/** A box with a pipe in and a tube out; and, if it has them, a closed room on a neck beside the way out, and a second room between the first and the tube. Six ways a wave can be going: down the room, back up it, round
 *  the blind ring at each end, down the last tube, back up it. The numbers all live in one row, S, because fetching them from many places takes longer than the sum. For each way: what has arrived, what the filter
 *  holds, its strength, and the walls' share (0 to 23). Then the areas of the room, the pipe, the tube and the two rings, and the gas on its way in and out (24 to 30). Then for the closed room, and the same
 *  again for the second one: the gas in its neck, the push in it, the weight of the neck's gas, how fast the room fills, what the neck costs, and the least it costs (31 to 36, 37 to 42). */
export class Box {
  constructor(c, a0, d, dt) {
    const S = this.S = new Float64Array(43), on = [], tube = c.out, f = area(c.D), a1 = area(d), a2 = area(tube[1]), L = Math.max(0.01, c.L - c.e1 - c.e2); this.c = c; this.a0 = a0; this.dt = dt; this.box = true; this.n = 0; this.F = a1; this.f = new Float64Array(1); this.V = f * c.L + (c.side ? c.side.V : 0) + (c.next ? c.next.V : 0);
    this.len = [L, L, 2 * c.e1, 2 * c.e2, tube[0], tube[0]]; this.len.forEach((x, k) => { if (x > 0) on.push(k, 1); }); S.set([f, a1, a2, c.e1 > 0 ? f - a1 : 0, c.e2 > 0 ? f - a2 : 0], 24);
    let size = 16; while (size < Math.max(...this.len) / (0.6 * a0 * dt) + 4 && size < 1024) size *= 2; this.last = size - 1; this.buf = new Float32Array(8 * size); this.J = Int32Array.from(on); /* as long as the longest way round in cold gas, and no longer. J: which way, and how many samples it takes */ this.side = !!c.side; this.next = !!c.next; this.suit(1);
  }
  suit(k) {
    const { len, c, S, J } = this, a = this.a0 * k, T = a * a / (GAM * RG), nu = mu(T) * a * a / (GAM * P0);
    // so many whole samples, and a half to one and a half more: those by a filter that lets every note through at full strength and only holds it up. The highest are held up a little wrong
    for (let m = 0; m < J.length; m += 2) { const j = J[m], L = len[j], D = Math.max(1.5, Math.min(this.last - 3, L / (a * this.dt))), i = Math.floor(D - 0.5), x = D - i, wide = (j < 4 ? c.D : c.out[1]) / 2; J[m + 1] = i; S[j * 4 + 2] = (1 - x) / (1 + x); S[j * 4 + 3] = Math.exp(-L * 1.45 * Math.sqrt(Math.PI * 500 * nu) / (a * wide)); } // the walls' share, as smooth pipe takes it from a note of 500: next to nothing
    for (let i = 0; i < 2; i++) { const r = i ? c.next : c.side, o = 31 + i * 6; if (r) { const F = area(r.d); S[o + 2] = 2 * (r.L + 0.7 * r.d) / (F * a * this.dt); /* a neck is a little longer than it is, for the gas it pushes about at its ends */ S[o + 3] = a * this.dt / r.V; S[o + 4] = 3 * SQUEEZE / (F * F); S[o + 5] = 0.02 / F; } }
  }
  clear() { const S = this.S; this.f[0] = 0; this.buf.fill(0); for (let j = 0; j < 24; j += 4) S[j] = S[j + 1] = 0; S[29] = S[30] = S[31] = S[32] = S[37] = S[38] = 0; }
  /** The wave arriving at the mouth. */
  mouth() { return this.S[16]; }
  /** One sample: l comes down the pipe, r comes back from the open air. Gives the wave that goes back up the pipe. */
  pass(l, r) {
    const { S, J, buf, last, n } = this, z = n * 8, f = S[24], a1 = S[25], a2 = S[26], R1 = S[27], R2 = S[28], v1 = S[29], v2 = S[30], down = S[0], b = S[4], g2 = S[12], tb = S[20], c2 = v2 > 0 ? 1 + 3 * SQUEEZE * v2 : 1;
    // where the pipe ends in the room: one pressure for the pipe, the room and the ring round the pipe. Only gas on its way into a tube has to pay for it
    const c1 = v1 < 0 ? 1 - 3 * SQUEEZE * v1 : 1, t1 = f + R1, u1 = (t1 * l - f * b - R1 * S[8]) / (a1 + t1 * c1), X = 2 * (l - u1 * c1); S[29] = u1; buf[z] = X - b; buf[z + 2] = X - S[8];
    // and the far end of it, with the neck of the closed room, and the way on: by a neck into the second room and out of that, or straight into the tube
    let s = f * down + R2 * g2, t = f + R2, G = 0, H = 0, Y = 0, u = 0; if (this.side) { const q = S[31]; G = 1 / (S[33] + S[36] + S[35] * (q < 0 ? -q : q) + 0.5 * S[34]); H = (S[33] * q - S[32]) * G; s -= H; t += G; }
    if (this.next) { const q = S[37], g = 1 / (S[39] + S[42] + S[41] * (q < 0 ? -q : q) + 0.5 * S[40]), h = (S[39] * q - S[38]) * g; Y = (s - h) / (t + g); u = (S[38] - tb) / c2; const m = g * Y + h; S[37] = 2 * m - q; S[38] += S[40] * (m - a2 * u); } else { u = (s - t * tb) / (a2 + t * c2); Y = tb + u * c2; }
    if (this.side) { const m = G * Y + H; S[31] = 2 * m - S[31]; S[32] += S[34] * m; } S[30] = u; buf[z + 1] = 2 * Y - down; buf[z + 3] = 2 * Y - g2; buf[z + 4] = tb + 2 * u; buf[z + 5] = r;
    const n1 = this.n = (n + 1) & last; for (let m = 0; m < J.length; m += 2) { const j = J[m], q = j * 4, p = n1 - J[m + 1], x = buf[((p - 1) & last) * 8 + j] + S[q + 2] * (buf[(p & last) * 8 + j] - S[q + 1]); S[q + 1] = x; S[q] = x * S[q + 3]; } // what will have arrived by the next one
    return l - 2 * u1;
  }
}
