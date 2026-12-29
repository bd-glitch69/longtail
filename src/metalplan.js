// WHAT AN ENGINE IS MADE OF, AND HOW IT RINGS. A bang in a cylinder is heard twice: once down the pipe, and once through the metal round it. That metal used to be five notes, the same five in every engine but for how
// high they lay. Here the block, the crankcase, the sump, the lids and the head are worked out as the plates, tubes and beams they are, from the bore, the stroke, the number and lay of the cylinders, what it is cast in
// and what it weighs. Each cylinder strikes it at its own place along the crank, so the order they fire in is in the metal too.
//
//   beam    the whole block bending, up and down and sideways, and twisting. Long and thin is low: a six in line; short and stiff is high: a vee. The crank and all that hangs on it weigh it down and do not stiffen it
//   panels  the crankcase sides, one between each two main bearings. They hang together, so they go in step, or by turns
//   walls   the cylinders going out of round. That is what a piston raps when it crosses over
//   tin     the sump and the lid over the valves: big, thin, oily, on gaskets. A short boom and no note
//   head    the plate over the fire, held down by bolts, which the valves land on
//   fins    of an engine cooled by air: small stiff leaves with nothing round them to hush them
//
// DERIVED from the game's own numbers: every length (bore, stroke, cylinders, layout), how thick the walls are (from the catalogue weight), every note, how long it lasts (from how lossy its metal and its joints are), and
// what a body of its size can give the air. CHOSEN, as ordinary for engines and not measured: the proportions in `sizes`, the share of the weight that is block, which engines came in aluminium, the losses, and how much of
// each blow every part gets. Nobody has hit a real engine with a hammer for this. How loud it all is was held to what the five notes were.
import { cleanMods, coolKind, recipeOf, whole } from './engine-mods.js';
import { ENGINES } from './career.js';
import { AIRHZ, ear, moves } from './metal.js';

const TAU = 2 * Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r3 = (x) => +x.toPrecision(4);
/** Stiffness (Pa), weight (kg/m3), what the metal itself loses of each swing, how thick it is cast against iron doing the same job, and how much of the engine's weight is block. Handbook figures but for the last two. */
const STUFF = { iron: [110e9, 7200, 0.010, 1, 0.30], alu: [71e9, 2700, 0.003, 1.45, 0.22], mag: [44e9, 1800, 0.012, 1.7, 0.2] };
/** Those that are not iron as they come: the small ones, the flat ones, the light ones and the racer. Heads: every petrol engine has one of aluminium but the big old V8. */
const LIGHT = ['tiller', 'scooter', 'twin', 'kei', 'two6', 'moto', 'boxer', 'rotary', 'v6', 'flat6', 'f1'], IRONHEAD = ['v8'];
/** What the joints lose: gaskets, bolts, bearings full of oil. More than any metal does by itself, and it is why an engine is not a bell. */
const LOSS = { beam: 0.05, panel: 0.05, wall: 0.06, tin: 0.10, head: 0.05, petrol: 0.10 /* the head of a petrol engine, 0.05 until 25 Dec: a fixed high note that no recording has. A diesel's is heavy iron, had no such note to be heard, and its clatter would drown the knock */, fin: 0.025 };
/** How much of a burn, and of a piston crossing over, goes into each. */
const TAKES = { bend: [1, 0.5], sway: [0.5, 0.9], twist: [0.7, 0.7], panel: [0.75, 0.9], wall: [0.6, 1], sump: [0.45, 0.4], lid: [0.3, 0.12], head: [0.6, 0.15], fin: [0.5, 0.5], rock: [0.6, 1] };
/** Which cylinder along the crank is the next to fire. The usual orders; for lengths nobody makes, by steps that miss their neighbours. */
const ORDER = { 1: [0], 2: [0, 1], 3: [0, 2, 1], 4: [0, 2, 3, 1], 5: [0, 1, 3, 4, 2], 6: [0, 4, 2, 5, 1, 3], 8: [0, 5, 1, 4, 7, 2, 6, 3] }, CROSS8 = [0, 3, 1, 1, 2, 2, 3, 0]; // 1-8-4-3-6-5-7-2
function order(n) { if (ORDER[n]) return ORDER[n]; const cop = (a, b) => (b ? cop(b, a % b) : a); let s = Math.max(2, Math.round(n * 0.4)); while (cop(s, n) !== 1) s++; return Array.from({ length: n }, (_, i) => i * s % n); }
const odd = (i) => { let x = 0; while (i) { x ^= i & 1; i >>= 1; } return x; };

/** Where each cylinder stands, by its turn to fire: how far along the block (0 to 1), and which side. */
export function places(w) {
  const two = w.lay === 'vee' || w.lay === 'flat' || w.lay === 'w', out = [], n = w.n, seen = [0, 0], side = Array.from({ length: n }, (_, i) => (two ? (w.crank === 'cross' ? odd(i) : i % 2) : 0)), long = [0, 1].map((b) => side.filter((x) => x === b).length);
  for (let i = 0; i < n; i++) { const b = side[i], m = long[b], k = seen[b]++, row = w.lay === 'vee' && w.crank === 'cross' && n === 8 ? CROSS8[i] : order(m)[k]; out.push(w.lay === 'radial' ? [0.5, Math.cos(TAU * i / n)] : [(row + 0.5) / m, two ? (b ? -1 : 1) : 1]); }
  return Array.from({ length: n * w.pair }, (_, i) => out[i % n]); // engines coupled on one shaft are the same casting twice
}
/** The block as a box, metres: long, high, wide, and how thick. */
export function sizes(id, mods) {
  const m = cleanMods(id, mods) || {}, w = whole(id, m), r = recipeOf(id), stock = whole(id, null), B = w.bore / 1000, S = w.kind === 'R' ? B * 1.2 : w.stroke / 1000, oil = w.kind === 'D' || w.kind === 'T';
  const came = LIGHT.includes(id) ? 'alu' : 'iron', cast = { ship: 'iron', alloy: 'alu', billet: 'alu', mag: 'mag' }[m.mat] || came, two = w.lay === 'vee' || w.lay === 'flat', rows = w.lay === 'w' ? w.n / 4 : two ? Math.ceil(w.n / 2) : w.lay === 'radial' ? 1 : w.n;
  const box = (q, b, s, k) => { const pitch = b * (q.kind === 'R' ? 1.6 : oil ? 1.24 : 1.14), long = k * pitch + 0.35 * b, rod = Math.max(1.65 * s, 1.1 * b), tall = 0.5 * s + rod + 0.45 * b, wide = 0.6 * b * 1.3 + 0.4 * 2.1 * s; return q.lay === 'flat' ? { long, pitch, high: 1.4 * b, wide: 2 * tall, tall } : q.lay === 'vee' || q.lay === 'w' ? { long, pitch, high: 0.75 * tall + 0.5 * s, wide: 1.45 * tall, tall } : q.lay === 'radial' ? { long, pitch, high: 2 * tall, wide: 2 * tall, tall } : { long, pitch, high: tall + 0.55 * s, wide, tall }; };
  // the walls: so much iron, spread over so much block. Then thicker or thinner with the bore and with what it is cast in now
  const skin = (g, q, b, s) => 2 * g.long * g.high + 2 * g.long * g.wide * 0.6 + (g.long / g.pitch + 1) * 0.6 * g.high * g.wide + q.n * Math.PI * b * 1.3 * s, sB = stock.bore / 1000, sS = stock.kind === 'R' ? sB * 1.2 : stock.stroke / 1000, sRows = stock.lay === 'vee' || stock.lay === 'flat' ? Math.ceil(stock.n / 2) : stock.n, g0 = box(stock, sB, sS, sRows), M0 = (ENGINES[id] || { engineMass: 150 }).engineMass;
  const A = STUFF[came], t0 = clamp(A[4] * M0 / (A[1] * skin(g0, stock, sB, sS)), 0.003, 0.12 * sB), thick = t0 * Math.sqrt(B / sB) * STUFF[cast][3] / A[3] * ({ ship: came === 'iron' ? 1.4 : 1.2, billet: 1.25 }[m.mat] || 1), g = box(w, B, S, rows);
  const block = thick * STUFF[cast][1] * skin(g, w, B, S), rest = M0 * (1 - A[4]) * w.n / stock.n * (B / sB) ** 2 * (S / sS);
  return { ...g, thick, cast, block, mass: block + rest, rows, B, S, w, air: coolKind(id, m), billet: m.mat === 'billet', head: IRONHEAD.includes(id) || oil ? 'iron' : 'alu', multi: m.head === 'multi' };
}
/** The five notes there used to be, by the head's: how high, how long (s), how strong. Kept for one thing: how loud all this is together. */
const FIVE = [[0.42, 0.008, 1], [0.71, 0.006, 0.9], [1.13, 0.0045, 0.8], [1.72, 0.003, 0.6], [2.6, 0.002, 0.4]];
/** The takes made as loud together to the ear as the five were, for the blows this engine gives: every cylinder in turn, note by note up the scale, with the notes adding or cancelling as they do. A piston's rap is sharp and has every
 *  pitch in it. A burn is a push: it is over in some part of a turn (deg), and has little above half as many a second. That is reckoned at three quarters of the red line, where a petrol engine's metal is
 *  heard; and for a diesel, which knocks at idle and is smooth when it pulls, at a quarter. */
function level(out, where, size, hz, rpm, deg) {
  const f0 = AIRHZ / size, half = 5.9 * rpm / deg, N = where.length, five = FIVE.map(([f, t, g]) => [f * hz, t, g]), Y = where.map(([x, b]) => out.map((m) => moves(m[2], m[3], x, b)));
  const sum = [0, 0, 0, 0]; for (let q = 0; q < 56; q++) {
    const f = 90 * Math.pow(70, q / 55), push = Math.pow(4, -((f / half) ** 2)), to = f * ear(f), wide = to * (f * f / (f * f + f0 * f0)); // each step up the scale covers a share of f
    const at = ([n, t]) => { const a = n * n - f * f, b = f / (Math.PI * t), d = a * a + b * b; return [n * a / d, -n * b / d]; }; // how a thing that rings at n for t answers f
    let r = 0, i = 0; for (const x of five) { const [u, v] = at(x); r += x[2] * u; i += x[2] * v; } const was = (r * r + i * i) * to; sum[0] += was * push; sum[1] += was;
    const A = out.map(at); for (let c = 0; c < N; c++) for (const k of [4, 5]) { r = i = 0; for (let j = 0; j < out.length; j++) { const w = out[j][k] * Y[c][j]; r += w * A[j][0]; i += w * A[j][1]; } sum[k - 2] += (r * r + i * i) * wide * (k === 4 ? push : 1) / N; }
  }
  for (const k of [4, 5]) { const g = Math.sqrt(sum[k - 4] / Math.max(1e-12, sum[k - 2])); for (const m of out) m[k] = r3(m[k] * g); }
  return out;
}
const SHAPE = { bend: 0, sway: 1, twist: 2, row: 3, all: 4 };
/** What the block, the lids and the head are, for the plan (src/gasplan.js). modes: [Hz, how long (s), how it moves (SHAPE), how many times along the block, how much of a burn, of a piston crossing over].
 *  head, lid: the notes the valves land on. low: the four the pump, the gears and the bearings find. size: how big it is, m. where: each cylinder's place. */
export function metalOf(id, mods, cfg) {
  const g = sizes(id, mods), [E, rho, own] = STUFF[g.cast], [Eh, rhoH, ownH] = STUFF[g.head], { long: L, high: H, wide: W, thick: t, pitch: a, B, S, w } = g, oil = w.kind === 'D' || w.kind === 'T', out = [], cl = Math.sqrt(E / rho / 0.93), clH = Math.sqrt(Eh / rhoH / 0.93), long = w.lay !== 'radial' && L > 0.8 * H, STEEL = 5200;
  let h = ((cfg.unit >>> 0) || 7) ^ 0x3c6ef372; const cast = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return 0.97 + 0.06 * (h & 1023) / 1023; }; // no two are cast quite alike
  const slack = g.billet ? 0.6 : 1 /* fewer joints */, dry = g.air ? 0.7 : 1; /* no water in it */
  const add = (f, loss, metal, shape, k, takes, tap) => { f *= cast(); if (f > 60 && f < 9500) out.push([r3(f), r3(clamp(1 / (Math.PI * f * (loss + metal)), 0.0007, 0.02)), SHAPE[shape], k, takes[0], takes[1]]); }, low = [], lid = [];
  // a flat plate a by b, held at its edges: half way between resting there and being clamped
  const plate = (c, thin, a, b, m = 1, n = 1) => 1.4 * 0.4534 * c * thin * (m * m / (a * a) + n * n / (b * b));
  // the block as a beam. The sides are far from the middle and stiffen it, the bottom is open; what it carries is dead weight. Short ones shear before they bend (Timoshenko)
  const line = g.mass * 0.75 / L, As = 2 * t * H + 1.2 * t * W, Iv = (2 * t * H ** 3 / 12 + 1.2 * t * W * H * H / 4) * 0.5, Ih = (2 * t * H * W * W / 4 + 1.2 * t * W ** 3 / 12) * 0.5, bend = (I, k) => { const l = k === 1 ? 4.73 : 7.853; return l * l / (TAU * L * L) * Math.sqrt(E * I / line) / Math.sqrt(1 + (l / L) ** 2 * I / As * 6.2); };
  if (long) { add(bend(Iv, 1), LOSS.beam * slack, own, 'bend', 1, TAKES.bend); add(bend(Ih, 1), LOSS.beam * slack, own, 'sway', 1, TAKES.sway); if (w.n > 3) add(bend(Iv, 2), LOSS.beam * slack, own, 'bend', 2, TAKES.bend); }
  const J = 4 * (H * W) ** 2 * t / (2 * (H + W)) * 0.22 /* open underneath */, Ip = line * (H * H + W * W) / 12; for (const k of w.n > 3 ? [1, 2] : [1]) if (long) add(k / (2 * L) * Math.sqrt(E / 2.55 * J / Ip), LOSS.beam * slack, own, 'twist', k, TAKES.twist);
  // a block as short as it is wide does neither. There the cylinder, with the head on top of it, rocks on the crankcase like a post with a weight on it, more easily one way than the other
  if (!long) { const up = 0.75 * g.tall, I = Math.PI * (B * 0.56) ** 3 * t, f = Math.sqrt(3 * E * I / (0.15 * g.mass / g.rows * up ** 3)) / TAU; for (const k of [1, 1.31, 2.4]) add(f * k, LOSS.beam * slack, own, 'all', 0, TAKES.rock); }
  // the crankcase sides: half the metal is in the flanges, ribs and caps, so they are half as thick as the whole on the average
  const drop = 0.7 * S + 0.55 * B, side = plate(cl, t * 0.5, a, drop), bays = Math.min(3, g.rows); for (let k = 0; k < bays; k++) add(side * (1 + 0.22 * k), LOSS.panel * slack, own, 'row', k, TAKES.panel);
  if (bays < 3) add(plate(cl, t * 0.5, W, drop), LOSS.panel * slack, own, 'all', 0, TAKES.panel);
  if (bays < 2) add(plate(cl, t * 0.5, W, drop, 1, 2), LOSS.panel * slack, own, 'all', 0, TAKES.panel); low.push(...out.map((x) => [x[0], x[1]]).sort((x, y) => x[0] - y[0]));
  // a cylinder squeezed out of round, two ways and three (Love). A wet or finned one is stiffened by the deck it stands in
  const ring = (n) => 1.3 * n * (n * n - 1) / Math.sqrt(n * n + 1) / (TAU * (B * 0.55) ** 2) * cl * t * 0.6 / Math.sqrt(12); add(ring(2), LOSS.wall * slack * dry, own, 'row', 1, TAKES.wall); add(ring(3), LOSS.wall * slack * dry, own, 'all', 0, TAKES.wall);
  // pressed or cast, ribbed until it stopped booming: about four times as stiff as a flat sheet. Little ones have none
  const pan = oil ? 0.0016 : 0.0012, wide = Math.min(W, 0.3); if (L > 0.2) { add(4 * plate(STEEL, pan, L, wide), LOSS.tin, 0, 'row', 1, TAKES.sump); add(4 * plate(STEEL, pan, L, wide, 2, 1), LOSS.tin, 0, 'row', 2, TAKES.sump); }
  if (w.kind === '4' || oil) { const lw = 1.5 * B, ll = Math.max(1.3 * B, L); add(3 * plate(STEEL, 0.0013, ll, lw), LOSS.tin, 0, 'row', 1, TAKES.lid); add(3 * plate(STEEL, 0.0013, ll, lw, 1, 2), LOSS.tin, 0, 'row', 2, TAKES.lid); lid.push(...out.slice(-2).map((x) => [x[0], x[1]])); }
  if (g.air) { const fl = 0.24 * B, f = 0.1615 * Math.sqrt(E / rho) * 0.0022 / (fl * fl); for (const k of [0.62, 1, 1.45]) add(f * k, LOSS.fin, own, 'all', 0, TAKES.fin); }
  // the head: a slab as thick as an eighth of the bore, held down by a ring of bolts round every cylinder. Water and oil run through it
  const slab = B * 0.125, aw = 1.55 * B, top = [plate(clH, slab, a * 1.8, aw), plate(clH, slab, a, aw), plate(clH, slab, a, aw, 1, 1.6), plate(clH, slab, a, aw, 1.7, 1.6)], bolt = 0.62; // two cylinders at a time, then each by itself, and in halves
  const size = r3(Math.cbrt(L * (H + 1.6 * B + 0.6 * S) * W * 0.24)) /* with the head, the lid and the sump on: all of it pushes the air */, dial = (cfg.headHz || 1250) / clamp(1250 / Math.pow(cfg.massScale || 1, 0.35), 700, 2400), head = top.map((f, i) => { const v = f * bolt * dial * cast(); return [r3(v), r3(1 / (Math.PI * v * ((oil ? LOSS.head : LOSS.petrol) * slack * dry + ownH)))]; });
  head.slice(0, 3).forEach((x, i) => out.push([x[0], x[1], SHAPE.row, i, TAKES.head[0], TAKES.head[1]]));
  const four = [low[0]]; for (const x of low) if (four.length < 4 && x[0] > four[four.length - 1][0] * 1.4) four.push(x); while (four.length < 4) { const x = four[four.length - 1]; four.push([r3(x[0] * 1.5), r3(x[1] / 1.5)]); }
  return { modes: level(out, places(w), size, cfg.headHz || 1250, (oil ? 0.25 : 0.75) * (cfg.redline || 6000), oil ? 11 : 62), head, lid, low: four, size, where: places(w).map((p) => p.map(r3)) };
}
