// The waves in all of an engine's pipes, moved on one step at a time: the slow part of src/gasengine.js, four pieces of pipe at once.
// The machine code is put together here, by hand, from the list of steps below, so there is nothing to download and nothing to build. Where a browser will not have it, the same sum is done in plain
// JavaScript, several times slower, and comes out the same to the last bit. Waves are kept as how far they are from still air, which leaves the small ones their detail.
//
// Memory, in rows of S numbers: 0 l and 1 b (the two waves), 2 and 3 the same after the step, then for each piece of pipe 4 C (how far still sound goes in a step), 5 ar (widening), 6 fr (rubbing, by the square of the speed), 7 H, 8 still (what is lost at any speed).
// Where the gas goes faster than sound no wave gets back up against it, and a piece of pipe could be left cut off for good, running away by itself. A real one is put right by a shock that walks back through it. So a
// little always gets through: CREEP of what would in still gas. Below nine tenths of the speed of sound this changes nothing at all.
// And a jet faster than sound does not follow a pipe that widens, it tears off the wall, so the more it is past the speed of sound the less a change of width does to it, down to nothing at twice.
// Where fast gas runs into slow gas the front between them moves at the middle of the two speeds, not at the speed of the piece it is in: FRONT is the most that is given for that, so it too is nothing below seven tenths.
// And a change of width, worked out in steps of time, makes a little more sound than went into it: by the square of the change, and a can with a step at each end then whistles by itself. Just that much is taken off again: ar x ar x H, the first part of the row called still. The other part is the wall (Pipe.lay).
const CREEP = 0.1, FRONT = 0.3;
const uleb = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; }, sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
const vec = (a) => [...uleb(a.length), ...a], sec = (id, body) => [id, ...uleb(body.length), ...body], f32 = (x) => [...new Uint8Array(new Float32Array([x]).buffer)];

function code(S) {
  // locals: 0 src (0 or 2: which pair of rows is now), 1 end (bytes), 2 p, 3 q; then v128s
  const V = {}, names = ['l0', 'b0', 'lp', 'lm', 'lk', 'bp', 'bq', 'bm', 'A', 'U', 'c', 'e', 'sf', 'fu', 'one', 'H', 'w', 'half', 'six', 'three']; names.forEach((n, i) => { V[n] = 4 + i; });
  const o = [], get = (i) => o.push(0x20, ...uleb(typeof i === 'string' ? V[i] : i)), set = (i) => o.push(0x21, ...uleb(typeof i === 'string' ? V[i] : i)), simd = (n) => o.push(0xfd, ...uleb(n)), splat = (x) => { o.push(0x43, ...f32(x)); simd(19); };
  const add = () => simd(228), sub = () => simd(229), mul = () => simd(230), min = () => simd(232), max = () => simd(233), abs = () => simd(224);
  const load = (reg, row, d) => { get(reg); simd(0); o.push(2, ...uleb(row * S * 4 + d * 4 + 16)); }, store = (reg, row) => { simd(11); o.push(2, ...uleb(row * S * 4 + 16)); }; // everything sits 16 bytes in, so that two back from the first is still inside
  const K = (n) => (typeof n === 'number' ? splat(n) : get(n)), bin = (a, f, b) => { a(); b(); f(); }, G = (n) => () => get(n);
  splat(1); set('one'); splat(0.5); set('half'); splat(1 / 6); set('six'); splat(3); set('three');
  o.push(0x03, 0x40); // loop
  load(2, 0, 0); set('l0'); load(2, 0, 1); set('lp'); load(2, 0, -1); set('lm'); load(2, 0, -2); set('lk'); load(2, 1, 0); set('b0'); load(2, 1, 1); set('bp'); load(2, 1, 2); set('bq'); load(2, 1, -1); set('bm');
  get('one'); get('half'); get('l0'); get('b0'); add(); mul(); add(); set('A'); get('l0'); get('b0'); sub(); load(0, 7, 0); set('H'); get('H'); mul(); set('U');
  // How fast each wave goes here. Then, only if one of the four is at seven tenths of the speed of sound or more, the slow part: each not less than the front coming up behind it (ul, ub: the piece it comes from), and the jet off the wall
  const own = (sg, out) => { get('A'); get('U'); if (sg > 0) add(); else sub(); load(0, 4, 0); mul(); get('one'); min(); set(out); }; own(1, 'c'); own(-1, 'e'); get('U'); set('w');
  get('A'); get('U'); abs(); sub(); splat(FRONT); simd(67); simd(83); o.push(0x04, 0x40);
  const front = (sg, ul, ub, out) => {
    const sum = () => (sg > 0 ? add() : sub()); get(out);
    get('A'); get('U'); sum(); get('one'); add(); get(ul); get(ub); add(); get('half'); mul(); add(); get(ul); get(ub); sub(); get('H'); mul(); sum(); get('half'); mul(); splat(FRONT); min(); splat(CREEP); max(); load(0, 4, 0); mul(); max(); set(out);
  };
  front(1, 'lm', 'bm', 'c'); front(-1, 'lp', 'bp', 'e'); get('U'); get('A'); get('A'); add(); get('U'); sub(); min(); splat(0); get('A'); sub(); get('A'); sub(); get('U'); sub(); max(); set('w');
  o.push(0x0b);
  load(0, 5, 0); get('A'); mul(); get('w'); mul(); set('sf'); load(0, 6, 0); get('U'); mul(); get('U'); abs(); mul(); load(0, 8, 0); get('U'); mul(); add(); set('fu');
  // x: here, y: the next one downwind, u: the next one upwind, k: the one beyond that. A curve through all four
  const move = (x, y, u, k, c, sign, row) => {
    get(3); get(x); get('half'); get(c); mul(); get(y); get(u); sub(); mul(); sub();
    get('half'); get(c); mul(); get(c); mul(); get(y); get(x); sub(); get(x); sub(); get(u); add(); mul(); add();
    get(c); get('one'); get(c); get(c); mul(); sub(); mul(); get('six'); mul(); get(y); get(k); sub(); get('three'); get(u); get(x); sub(); mul(); add(); mul(); add();
    get('sf'); sub(); get('fu'); if (sign) add(); else sub(); store(3, row);
  };
  move('l0', 'lp', 'lm', 'lk', 'c', false, 0); move('b0', 'bm', 'bp', 'bq', 'e', true, 1);
  for (const r of [0, 2, 3]) { get(r); o.push(0x41, 16, 0x6a); set(r); } get(0); get(1); o.push(0x49, 0x0d, 0x00, 0x0b, 0x0b); // on by sixteen bytes, and round again
  const body = [1, names.length, 0x7b, ...o], rows = S * 4 * 9 + 64, pages = Math.ceil(rows / 65536);
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sec(1, [1, 0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 0]), ...sec(3, [1, 0]), ...sec(5, [1, 0, ...uleb(pages)]), ...sec(7, [2, 1, 0x6d, 2, 0, 1, 0x66, 0, 0]), ...sec(10, [1, ...vec(body)])]);
}

/** The same sum in plain JavaScript, in the same order and rounded to the same short numbers at every step, so that it gives the same waves to the last bit: a race that asks the engine what it pulls (src/dyno.js) must not
 *  come out differently in a browser that will not have the machine code. The slow part is done everywhere: where the gas is not fast it changes nothing. */
const fr = Math.fround, SIX = fr(1 / 6), C1 = fr(CREEP), F1 = fr(FRONT), least = Math.min, most = Math.max;
function slowly(row, s, d, end) {
  const l = row[s], b = row[s + 1], L = row[d], M = row[d + 1], C = row[4], ar = row[5], rub = row[6], H = row[7], still = row[8];
  for (let i = 2; i < end; i++) {
    const l0 = l[i], b0 = b[i], lp = l[i + 1], lm = l[i - 1], lk = l[i - 2], bp = b[i + 1], bq = b[i + 2], bm = b[i - 1], h = H[i], k = C[i], A = fr(1 + fr(0.5 * fr(l0 + b0))), U = fr(fr(l0 - b0) * h), up = fr(A + U), dn = fr(A - U);
    const c = most(least(fr(up * k), 1), fr(most(least(fr(fr(fr(fr(up + 1) + fr(fr(lm + bm) * 0.5)) + fr(fr(lm - bm) * h)) * 0.5), F1), C1) * k)), e = most(least(fr(dn * k), 1), fr(most(least(fr(fr(fr(fr(dn + 1) + fr(fr(lp + bp) * 0.5)) - fr(fr(lp - bp) * h)) * 0.5), F1), C1) * k));
    const w = most(least(U, fr(fr(A + A) - U)), fr(fr(fr(0 - A) - A) - U)), sf = fr(fr(ar[i] * A) * w), fu = fr(fr(fr(rub[i] * U) * (U < 0 ? -U : U)) + fr(still[i] * U));
    const c2 = fr(fr(0.5 * c) * c), c6 = fr(fr(c * fr(1 - fr(c * c))) * SIX), e2 = fr(fr(0.5 * e) * e), e6 = fr(fr(e * fr(1 - fr(e * e))) * SIX);
    L[i] = fr(fr(fr(fr(fr(l0 - fr(fr(0.5 * c) * fr(lp - lm))) + fr(c2 * fr(fr(fr(lp - l0) - l0) + lm))) + fr(c6 * fr(fr(lp - lk) + fr(3 * fr(lm - l0))))) - sf) - fu);
    M[i] = fr(fr(fr(fr(fr(b0 - fr(fr(0.5 * e) * fr(bm - bp))) + fr(e2 * fr(fr(fr(bm - b0) - b0) + bp))) + fr(e6 * fr(fr(bm - bq) + fr(3 * fr(bp - b0))))) - sf) + fu);
  }
}

/** Every pipe of one engine in one piece of memory. sizes: how many pieces each pipe is cut into. */
export class Waves {
  constructor(sizes, plain = false) {
    this.at = []; let n = 2; for (const s of sizes) { this.at.push(n); n += s + 4; } this.end = n + 2; const S = this.S = (Math.ceil(this.end / 4) + 2) * 4; let buf = null; this.run = null;
    if (!plain) try { const m = new WebAssembly.Instance(new WebAssembly.Module(code(S))).exports; buf = m.m.buffer; this.run = m.f; } catch (e) { this.why = e; }
    if (!buf) buf = new ArrayBuffer(S * 36 + 64); this.row = Array.from({ length: 9 }, (_, i) => new Float32Array(buf, i * S * 4 + 16, S)); this.now = 0; this.l = this.row[0]; this.b = this.row[1]; this.fast = !!this.run;
  }
  clear() { for (let i = 0; i < 4; i++) this.row[i].fill(0); }
  step() {
    const s = this.now, d = 2 - s, B = this.S * 4;
    if (this.run) this.run(0, (this.end - 2) * 4, s * B, d * B);
    else slowly(this.row, s, d, this.end - 2);
    this.now = d; this.l = this.row[d]; this.b = this.row[d + 1];
  }
}
