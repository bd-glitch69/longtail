// The waves in all of an engine's pipes, moved on one step at a time: the slow part of src/gasengine.js, four pieces of pipe at once.
// The machine code is put together here, by hand, from the list of steps below, so there is nothing to download and nothing to build. Where a browser will not have it, the same sum is done in plain
// JavaScript, several times slower. Waves are kept as how far they are from still air, which leaves the small ones their detail.
//
// Memory, in rows of S numbers: 0 l and 1 b (the two waves), 2 and 3 the same after the step, then for each piece of pipe 4 C (how far still sound goes in a step), 5 ar (widening), 6 fr (rubbing), 7 H.
const uleb = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; }, sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && (b & 64))) { o.push(b); return o; } o.push(b | 128); } };
const vec = (a) => [...uleb(a.length), ...a], sec = (id, body) => [id, ...uleb(body.length), ...body], f32 = (x) => [...new Uint8Array(new Float32Array([x]).buffer)];

function code(S) {
  // locals: 0 src (0 or 2: which pair of rows is now), 1 end (bytes), 2 p, 3 q; then v128s
  const V = {}, names = ['l0', 'b0', 'lp', 'lm', 'lk', 'bp', 'bq', 'bm', 'A', 'U', 'c', 'e', 'sf', 'fu', 'one', 'zero', 'half', 'six', 'three']; names.forEach((n, i) => { V[n] = 4 + i; });
  const o = [], get = (i) => o.push(0x20, ...uleb(typeof i === 'string' ? V[i] : i)), set = (i) => o.push(0x21, ...uleb(typeof i === 'string' ? V[i] : i)), simd = (n) => o.push(0xfd, ...uleb(n)), splat = (x) => { o.push(0x43, ...f32(x)); simd(19); };
  const add = () => simd(228), sub = () => simd(229), mul = () => simd(230), min = () => simd(232), max = () => simd(233), abs = () => simd(224);
  const load = (reg, row, d) => { get(reg); simd(0); o.push(2, ...uleb(row * S * 4 + d * 4 + 16)); }, store = (reg, row) => { simd(11); o.push(2, ...uleb(row * S * 4 + 16)); }; // everything sits 16 bytes in, so that two back from the first is still inside
  const K = (n) => (typeof n === 'number' ? splat(n) : get(n)), bin = (a, f, b) => { a(); b(); f(); }, G = (n) => () => get(n);
  splat(1); set('one'); splat(0); set('zero'); splat(0.5); set('half'); splat(1 / 6); set('six'); splat(3); set('three');
  o.push(0x03, 0x40); // loop
  load(2, 0, 0); set('l0'); load(2, 0, 1); set('lp'); load(2, 0, -1); set('lm'); load(2, 0, -2); set('lk'); load(2, 1, 0); set('b0'); load(2, 1, 1); set('bp'); load(2, 1, 2); set('bq'); load(2, 1, -1); set('bm');
  get('one'); get('half'); get('l0'); get('b0'); add(); mul(); add(); set('A'); get('l0'); get('b0'); sub(); load(0, 7, 0); mul(); set('U');
  get('A'); get('U'); add(); load(0, 4, 0); mul(); get('one'); min(); get('zero'); max(); set('c'); get('A'); get('U'); sub(); load(0, 4, 0); mul(); get('one'); min(); get('zero'); max(); set('e');
  load(0, 5, 0); get('A'); mul(); get('U'); mul(); set('sf'); load(0, 6, 0); get('U'); mul(); get('U'); abs(); mul(); set('fu');
  // x: here, y: the next one downwind, u: the next one upwind, k: the one beyond that. A curve through all four
  const move = (x, y, u, k, c, sign, row) => {
    get(3); get(x); get('half'); get(c); mul(); get(y); get(u); sub(); mul(); sub();
    get('half'); get(c); mul(); get(c); mul(); get(y); get(x); sub(); get(x); sub(); get(u); add(); mul(); add();
    get(c); get('one'); get(c); get(c); mul(); sub(); mul(); get('six'); mul(); get(y); get(k); sub(); get('three'); get(u); get(x); sub(); mul(); add(); mul(); add();
    get('sf'); sub(); get('fu'); if (sign) add(); else sub(); store(3, row);
  };
  move('l0', 'lp', 'lm', 'lk', 'c', false, 0); move('b0', 'bm', 'bp', 'bq', 'e', true, 1);
  for (const r of [0, 2, 3]) { get(r); o.push(0x41, 16, 0x6a); set(r); } get(0); get(1); o.push(0x49, 0x0d, 0x00, 0x0b, 0x0b); // on by sixteen bytes, and round again
  const body = [1, names.length, 0x7b, ...o], rows = S * 4 * 8 + 64, pages = Math.ceil(rows / 65536);
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sec(1, [1, 0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 0]), ...sec(3, [1, 0]), ...sec(5, [1, 0, ...uleb(pages)]), ...sec(7, [2, 1, 0x6d, 2, 0, 1, 0x66, 0, 0]), ...sec(10, [1, ...vec(body)])]);
}

/** Every pipe of one engine in one piece of memory. sizes: how many pieces each pipe is cut into. */
export class Waves {
  constructor(sizes, plain = false) {
    this.at = []; let n = 2; for (const s of sizes) { this.at.push(n); n += s + 4; } this.end = n + 2; const S = this.S = (Math.ceil(this.end / 4) + 2) * 4; let buf = null; this.run = null;
    if (!plain) try { const m = new WebAssembly.Instance(new WebAssembly.Module(code(S))).exports; buf = m.m.buffer; this.run = m.f; } catch (e) { this.why = e; }
    if (!buf) buf = new ArrayBuffer(S * 32 + 64); this.row = Array.from({ length: 8 }, (_, i) => new Float32Array(buf, i * S * 4 + 16, S)); this.now = 0; this.l = this.row[0]; this.b = this.row[1]; this.fast = !!this.run;
  }
  clear() { for (let i = 0; i < 4; i++) this.row[i].fill(0); }
  step() {
    const s = this.now, d = 2 - s, B = this.S * 4;
    if (this.run) this.run(0, (this.end - 2) * 4, s * B, d * B);
    else { const [, , , , C, ar, fr, H] = this.row, l = this.row[s], b = this.row[s + 1], L = this.row[d], M = this.row[d + 1]; for (let i = 2; i < this.end - 2; i++) { const l0 = l[i], b0 = b[i], A = 1 + 0.5 * (l0 + b0), U = (l0 - b0) * H[i], c = Math.max(0, Math.min(1, (A + U) * C[i])), e = Math.max(0, Math.min(1, (A - U) * C[i])), sf = ar[i] * A * U, f = fr[i] * U * Math.abs(U);
      L[i] = l0 - 0.5 * c * (l[i + 1] - l[i - 1]) + 0.5 * c * c * (l[i + 1] - 2 * l0 + l[i - 1]) + c * (1 - c * c) / 6 * (l[i + 1] - l[i - 2] + 3 * (l[i - 1] - l0)) - sf - f; M[i] = b0 - 0.5 * e * (b[i - 1] - b[i + 1]) + 0.5 * e * e * (b[i - 1] - 2 * b0 + b[i + 1]) + e * (1 - e * e) / 6 * (b[i - 1] - b[i + 2] + 3 * (b[i + 1] - b0)) - sf + f; } }
    this.now = d; this.l = this.row[d]; this.b = this.row[d + 1];
  }
}
