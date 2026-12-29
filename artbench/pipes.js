// HAND-MADE EXHAUSTS, DRAWN. Takes a design (src/pipework.js) and the places on an engine where the gas comes out, and draws every pipe: any length, width, angle, curl and end.
// Plain pixels, like the rest of the art bench, so it runs the same in a browser, in a worker and in Node. Looks only.
import { DIALS, FINS, INKS, METALS, TIPS, groups } from '../src/pipework.js';
import { Sheet, blot, curve, finish, hex, noise } from './kit.js';

const val = (k, i) => DIALS[k].of(i), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const LINE = [12, 11, 22], along = (L, t) => { t = clamp(t, 0, 0.9999) * (L.length - 1); const i = Math.floor(t); return mix(L[i], L[i + 1], t - i); };

// ---- what it is made of, and what has happened to it since
const BARE = { steel: 'mild', stainless: 'steel', titan: 'titan', iron: 'cast', copper: 'copper', drain: 'galv' }, TAKES = { titan: 1, stainless: 0.85, steel: 0.6, copper: 0.45, iron: 0.3, drain: 0.5 }, RUSTS = { steel: 1, iron: 1, drain: 0.6, copper: 0.9, stainless: 0.35, titan: 0.12 };
const BLUED = ['#e9dcb0', '#e2b65a', '#b8743e', '#8f4a78', '#5a4fb4', '#3f7fc4', '#8fb6c6', '#b4b0a8'].map(hex); // straw, gold, bronze, purple, blue, then grey: the colours steel goes, in order
const BEAD = [[0.5, 1.5], [0.7, 1.8], [1.3, 2.6], [2.5, 3.4]]; // how far a weld stands out, and how wide it is
/** The colour of one pipe. from, to: how far along the whole exhaust it starts and ends (0 at the engine, 1 at the open end). welds: distances along it, in pixels. end: it is the last pipe. */
function skinOf(d, D, part, metal, from, to, len, welds, end, seed) {
  const f = FINS[{ h: d.fh, c: d.fc, t: d.ft }[part]], ink = INKS[{ h: d.ih, c: d.ic, t: d.it }[part]], own = f[0] === '' ? D.exhaust || 'steel' : f[0] === 'bare' ? BARE[metal.k] : f[0] + (f[2] ? ink : ''), F = finish(own), bare = f[0] === 'bare', painted = !!f[2] && f[0] !== 'tinted' || f[0] === 'black' || /^(paint|matte)/.test(own);
  const heat = d.heat / 9, takes = bare ? TAKES[metal.k] : painted ? 0 : 0.7, rust = d.rust / 9 * (bare || !f[0] ? RUSTS[metal.k] : 0.75), soot = d.soot / 9, green = metal.k === 'copper' && (bare || f[0] === 'copper'), bead = BEAD[d.weld][1];
  return (s, u, l, o) => {
    let c = F(s, u, l | 0, Math.round(o * 5) + 7); const at = from + (to - from) * u, lit = (c[0] + c[1] + c[2]) / 480;
    if (heat > 0) { const T = heat * 1.3 - at * 0.95 + 0.03 * Math.sin(l * 0.35); if (T > 0.02) { if (takes) c = mix(c, along(BLUED, T).map((v) => v * Math.min(1.35, 0.18 + lit * 0.95)), takes * Math.min(0.92, T * 2.2)); else if (T > 0.3 && blot(l, o * 6, seed + 5, 4) < (T - 0.3) * 1.7) c = mix(c, [96 * lit + 20, 78 * lit + 16, 70 * lit + 14], 0.8); } } // paint blisters off where it is hot
    if (rust > 0) { const k = blot(l, o * 7 + 9, seed, 5) * 0.65 + blot(l, o * 7 + 9, seed + 1, 2) * 0.35; if (k < rust * 0.95) c = mix(c, (green ? (k < rust * 0.5 ? [96, 178, 150] : [70, 128, 104]) : k < rust * 0.5 ? [150, 72, 32] : [104, 52, 30]).map((v) => v * (0.45 + lit * 0.6)), 0.85); }
    for (const w of welds) { const q = Math.abs(l - w); if (q < bead) { const n = noise(Math.round(o * 3), Math.round(w) + (d.weld > 1 ? Math.round(l) : 0), seed); c = d.weld === 0 ? mix(along(BLUED, 0.2 + 0.5 * (q / bead)), [255, 250, 235], Math.floor(o * 4 + 40) % 2 ? 0.45 : 0.1).map((v) => v * (0.5 + lit * 0.5)) : (d.weld === 1 ? [150, 146, 150] : n > 0.6 ? [196, 186, 170] : n > 0.3 ? [122, 112, 116] : [74, 62, 66]).map((v) => v * (0.5 + lit * 0.5)); } }
    if (soot > 0) { const e = end ? Math.exp(-(len - l) / (6 + 40 * soot)) : 0, a = Math.exp(-l / 7) * (part === 'h' ? 0.6 : 0.2), k = soot * Math.min(1, e * 1.1 + a + 0.15 * blot(l, o * 5, seed + 3, 6)); c = mix(c, [18, 16, 18], Math.min(0.93, k)); }
    return c;
  };
}

// ---- where it is drawn: on the engine's own sheet, and past the edges of it when a pipe is longer than anybody planned for
export class Layer {
  constructor(sh, box) { const [x0, y0, x1, y1] = box; this.sh = sh; this.ox = Math.max(0, Math.ceil(-x0)); this.oy = Math.max(0, Math.ceil(-y0)); const w = Math.max(sh.w, Math.ceil(x1)) + this.ox, h = Math.max(sh.h, Math.ceil(y1)) + this.oy; this.w = w; this.h = h; this.big = w > sh.w || h > sh.h ? new Sheet(w, h) : null; this.q = new Float32Array(w * h); this.o = new Float32Array(w * h); this.i = new Uint16Array(w * h); this.g = new Uint16Array(w * h); this.gen = 0; }
  put(x, y, c) { this.sh.put(x, y, c, 11); if (this.big) this.big.put(x + this.ox, y + this.oy, c, 11); }
  /** A round thing of changing width along pts, each at most a pixel or so from the next. rad: its radius at each. */
  lathe(pts, rad, skin, line = LINE) {
    const n = pts.length; if (n < 2) return; const { w, h, ox, oy, q, o, i: I, g } = this, gen = ++this.gen, hit = [], S = new Float32Array(n); for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); const len = S[n - 1] || 1;
    for (let i = 0, on = 1; i < n; i = i === n - 1 ? n : Math.min(n - 1, i + on)) { on = Math.max(1, Math.floor(rad[i] / 6)); // a wide pipe needs fewer steps
      const [px, py] = pts[i], a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 2)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L, r = rad[i], R = r + 1.2, y0 = Math.max(-oy, Math.floor(py - R)), y1 = Math.min(h - oy - 1, Math.ceil(py + R)), x0 = Math.max(-ox, Math.floor(px - R)), x1 = Math.min(w - ox - 1, Math.ceil(px + R));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = x + 0.5 - px, dy = y + 0.5 - py, m = Math.sqrt(dx * dx + dy * dy); if (m > R) continue; const k = (y + oy) * w + x + ox, z = m - r; if (g[k] === gen && z >= q[k]) continue; if (g[k] !== gen) { g[k] = gen; hit.push(k); }
        const f = dx * tx + dy * ty; q[k] = z; I[k] = i; o[k] = (i === 0 && f < -0.8) || (i === n - 1 && f > 0.8) ? 9 : clamp((dy * tx - dx * ty) / Math.max(0.7, r), -1, 1); }
    }
    for (const k of hit) { const e = o[k]; if (e === 9) continue; const x = k % w - ox, y = Math.floor(k / w) - oy; if (q[k] > 0) { if (line) this.put(x, y, line); continue; } const i = I[k], a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 2)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      this.put(x, y, skin(Math.round(1 + (-0.42 * nx * e - 0.76 * ny * e + 0.5 * Math.sqrt(Math.max(0, 1 - e * e)) + 0.45) * 4.6), S[i] / len, S[i], e)); }
  }
  /** The dark inside of an open end, seen a little from the side. deep: how round it looks. */
  hole(x, y, tx, ty, r, deep = 0.5, rim = null) { for (let j = -Math.ceil(r) - 2; j <= r + 2; j++) for (let i = -Math.ceil(r) - 2; i <= r + 2; i++) { const X = Math.floor(x + i), Y = Math.floor(y + j), dx = X + 0.5 - x, dy = Y + 0.5 - y, u = (dx * tx + dy * ty) / Math.max(0.8, r * deep), v = (-dx * ty + dy * tx) / r, q = u * u + v * v; if (q < 0.6) this.put(X, Y, [20, 16, 24]); else if (q < 1.08) this.put(X, Y, rim ? rim(dy < 0 ? 6 : 2, 1, 0, 0) : dy < 0 ? [236, 236, 240] : [110, 108, 122]); } }
  /** The finished sheet. All its places are moved with it. */
  done() { const { sh, big, ox, oy } = this; if (!big) return sh; for (let y = 0; y < sh.h; y++) for (let x = 0; x < sh.w; x++) { const j = (y * sh.w + x) * 4; if (!sh.d[j + 3]) continue; const k = ((y + oy) * big.w + x + ox) * 4; big.d[k] = sh.d[j]; big.d[k + 1] = sh.d[j + 1]; big.d[k + 2] = sh.d[j + 2]; big.d[k + 3] = 255; big.tag[k >> 2] = sh.tag[j >> 2]; }
    big.drive = [sh.drive[0] + ox, sh.drive[1] + ox, sh.drive[2] + oy]; if (sh.tips) big.tips = sh.tips.map(([x, y, a, b]) => [x + ox, y + oy, a, b]); if (sh.wheels) big.wheels = sh.wheels.map((q) => Object.assign({}, q, { x: q.x + ox, y: q.y + oy })); if (sh.drives) big.drives = sh.drives.map((q) => Object.assign({}, q, { x: q.x + ox, y: q.y + oy })); if (sh.pipes) big.pipes = movePipes(sh.pipes, ox, oy); big.floor = sh.floor + oy; return big; }
}

/** The places on the pipes that a hand can take hold of (mockups/fabricator.js), moved. */
export const movePipes = (L, dx, dy) => L.map((p) => { const m = ([x, y]) => [x + dx, y + dy]; return Object.assign({}, p, { line: p.line.map(m) }, p.from ? { from: m(p.from), bend: m(p.bend) } : null, p.tip ? { tip: m(p.tip) } : null); });

// ---- shapes
const reach = (pts) => { let n = 0; for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return n; };
/** Straight runs with their corners bent round, a point to every pixel. */
function bent(P, R) {
  const C = [P[0]]; for (let i = 1; i < P.length; i++) { const q = C[C.length - 1]; if (Math.hypot(P[i][0] - q[0], P[i][1] - q[1]) > 0.6) C.push(P[i]); } if (C.length < 2) return C.length ? [C[0], [C[0][0], C[0][1] - 1]] : []; const out = [], line = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); for (let k = 0; k < n; k++) out.push(mixp(a, b, k / n)); }, mixp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; let at = C[0];
  for (let i = 1; i < C.length - 1; i++) { const a = C[i - 1], b = C[i], c = C[i + 1], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(R, la * 0.5, lc * 0.5), p = mixp(b, a, r / la), q = mixp(b, c, r / lc); line(at, p); const n = Math.max(3, Math.ceil(r * 1.8)); for (let k = 0; k < n; k++) { const t = k / n; out.push(mixp(mixp(p, b, t), mixp(b, q, t), t)); } at = q; }
  line(at, C[C.length - 1]); out.push(C[C.length - 1]); return out;
}
/** A header: out of the port the way it points (n), into S the way it must arrive (a), as long as it was cut (L) and swaying as it was bent. */
function header(p, n, S, a, L, sway, low) {
  const one = (b) => { const b1 = [p[0] + n[0] * b, p[1] + n[1] * b], b2 = [S[0] - a[0] * b, S[1] - a[1] * b], sx = S[0] - p[0], sy = S[1] - p[1], m = Math.hypot(sx, sy) || 1, out = [], N = 90; for (let k = 0; k <= N; k++) { const t = k / N, u = 1 - t, w = sway * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI); out.push([u * u * u * p[0] + 3 * u * u * t * b1[0] + 3 * u * t * t * b2[0] + t * t * t * S[0] - sy / m * w, Math.min(low, u * u * u * p[1] + 3 * u * u * t * b1[1] + 3 * u * t * t * b2[1] + t * t * t * S[1] + sx / m * w)]); } return out; };
  let lo = 3, hi = 150; if (reach(one(hi)) <= L) lo = hi; else for (let k = 0; k < 11; k++) { const m = (lo + hi) / 2; if (reach(one(m)) < L) lo = m; else hi = m; } const P = one(lo), out = [P[0]]; for (let i = 1; i < P.length; i++) { const [x, y] = P[i - 1], q = P[i], k = Math.ceil(Math.hypot(q[0] - x, q[1] - y)); for (let j = 1; j <= k; j++) out.push([x + (q[0] - x) * j / k, y + (q[1] - y) * j / k]); } return out;
}

/** What to draw. site: { ports: [{ x, y, n: which way it points, far }], row: the engine's length, r: a header's radius, low: the lowest a pipe may go, drop: from a port to where its own pipe begins, hub(g): where a collector stands, air: { at, into(i, k) } behind a turbo }.
 *  Gives { back, front: things to draw on a Layer, before and after the near side of the engine, box, tips, pipes }. */
export function exhaust(d, w, site, D, seed = 1) {
  const back = [], front = [], tips = [], pipes = [], box = [1e9, 1e9, -1e9, -1e9], P = site.ports, G = groups(d.join, w), T = site.air, bump = BEAD[d.weld], see = (pts, r) => { for (const [x, y] of pts) { if (x - r < box[0]) box[0] = x - r; if (y - r < box[1]) box[1] = y - r; if (x + r > box[2]) box[2] = x + r; if (y + r > box[3]) box[3] = y + r; } };
  const thick = (pts, r, welds) => { let l = 0; return pts.map((p, i) => { if (i) l += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); let x = r; for (const q of welds) if (Math.abs(l - q) < bump[1]) x = r + bump[0] * (d.weld > 1 ? 0.45 + noise(Math.round(l), Math.round(q), seed) : 1); return x; }); };
  const tube = (to, pts, r, part, metal, a, b, welds, end, key) => { see(pts, r + 5); const len = reach(pts), k = skinOf(d, D, part, metal, a, b, len, welds, end, seed + key * 7), R = thick(pts, r, welds); to.push((L) => L.lathe(pts, R, k)); };
  const some = (pts) => pts.filter((_, i) => i % 7 === 0 || i === pts.length - 1), rad = (deg) => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)], pmat = METALS[d.mat], spans = site.row;
  const hubs = [];
  G.forEach((g, j) => {
    const outs = d.o.slice(j * d.split, (j + 1) * d.split), o0 = outs[0], alone = g.length === 1, near = g.some((i) => !P[i].far), to = near ? front : back, run0 = val('run', o0.run), up = T ? [0, -1] : run0 ? [Math.sign(run0), 0] : rad(val('dir', o0.dir)); let C;
    if (T) C = T.at; else if (alone) { const p = P[g[0]], s = Math.min(1.15, 0.35 + 0.65 * val('len', d.h[g[0]].len)), q = p.drop || site.drop; C = [p.x + q[0] * s, Math.min(site.low, p.y + q[1] * s)]; } else C = site.hub(g);
    g.forEach((i, k) => { const h = d.h[i], p = P[i], r = Math.max(1.6, site.r * val('dia', h.dia)), side = p.far ? back : front, pitch = Math.min(2 * r + 1, 34 / g.length), q = (k - (g.length - 1) / 2) * pitch, S = T ? null : alone ? C : [C[0] - up[0] * 9 - up[1] * q, C[1] - up[1] * 9 + up[0] * q];
      let pts; if (T) { pts = curve(T.into(i, k), 1); const A = val('bend', h.bend) * 13; if (A) { const n = pts.length; pts = pts.map(([x, y], z) => { const e = Math.sin(z / n * Math.PI) * Math.sin(z / n * Math.PI * 4) * A; return [x, Math.min(site.low, y + e)]; }); } } else pts = header([p.x, p.y], p.n, S, up, val('len', h.len) * 56, val('bend', h.bend) * 30, site.low);
      const len = reach(pts); tube(side, pts, r, 'h', METALS[h.mat], 0, 0.45, len > 16 ? [3, len - 2] : [3], false, i + 1); pipes.push({ kind: 'h', i, r, far: !!p.far, line: some(pts) }); });
    hubs[j] = { C, up, alone, to, g };
  });
  // behind a turbo there is one way out of it, and everything goes on from there
  if (T) { const [x, y] = T.at, R = Math.max(...d.o.map((o) => site.r * val('dia', o.dia))), pts = bent([[T.from[0], T.from[1]], [x, y + 4], [x, y - 4]], 6); tube(front, pts, clamp(R, 6, 12), 'c', pmat, 0.42, 0.5, [4], false, 90); }
  let nth = 0; const all = T ? d.o.length : 0;
  G.forEach((g, j) => {
    const H = hubs[j], outs = d.o.slice(j * d.split, (j + 1) * d.split), to = H.to; let C = H.C;
    const sizes = outs.map((o) => Math.max(1.8, site.r * val('dia', o.dia))), big = Math.max(...sizes);
    if (!H.alone && !T) { const [ux, uy] = H.up, a = [C[0] - ux * 11, C[1] - uy * 11], b = [C[0] + ux * 12, C[1] + uy * 12], pts = bent([a, b], 1), wideR = Math.min(19, Math.max(big, site.r * 1.1 + 34 / g.length * (g.length - 1) / 2, 7)), R = pts.map((_, i) => { const t = i / (pts.length - 1); return wideR + (big - wideR) * clamp((t - 0.25) / 0.6, 0, 1); }), k = skinOf(d, D, 'c', pmat, 0.42, 0.5, reach(pts), [2, reach(pts) - 2], false, seed + 60 + j); see(pts, wideR + 3); to.push((L) => L.lathe(pts, R, k)); C = b; }
    outs.forEach((o, q) => { const id = j * d.split + q, r = sizes[q], N = outs.length, dx = T ? -(nth++) * (2 * r + 4) + (all > 1 ? 4 : 0) : (q - (N - 1) / 2) * (2 * big + 4) * (N > 1 ? 1 : 0), X = val('run', o.run) * spans + dx, L = val('rise', o.rise), a = rad(val('dir', o.dir)), e = rad(val('dir', o.dir) + val('kink', o.kink)), k = o.kink === 17 ? 1 : 0.66, S = [C[0] + X, C[1]], K = [S[0] + a[0] * L * k, S[1] + a[1] * L * k], E = [K[0] + e[0] * L * (1 - k), K[1] + e[1] * L * (1 - k)], lim = (p) => [p[0], Math.min(site.low, p[1])];
      const pts = bent([C, S, K, E].map(lim), Math.max(5, r * 2.1)), len = reach(pts), leg = Math.abs(X) + L * k, welds = [2]; if (Math.abs(X) > 14) welds.push(Math.abs(X) - r); if (k < 1 && L > 40) welds.push(leg - r * 2.2); if (o.tip) welds.push(len - 1);
      tube(to, pts, r, 'c', pmat, 0.45, 1, welds.filter((z) => z > 0 && z < len), true, 30 + id); const held = { kind: 'o', i: id, r, far: to === back, line: some(pts), from: lim(S), bend: lim(K) }; pipes.push(held);
      const n = pts.length, z = pts[n - 1], y = pts[Math.max(0, n - 4)], l = Math.hypot(z[0] - y[0], z[1] - y[1]) || 1; finial(to, z, [(z[0] - y[0]) / l, (z[1] - y[1]) / l], r, TIPS[o.tip].k, val('size', o.size), 200 + id); held.tip = tips[tips.length - 1].slice(0, 2); });
  });
  /** The end of one pipe. */
  function finial(to, [x, y], [tx, ty], r, kind, z, key) {
    const line = (n, back0 = 2) => Array.from({ length: Math.max(3, Math.ceil(n + back0) + 1) }, (_, i) => [x + tx * (i - back0), y + ty * (i - back0)]), skin = (len, welds = []) => skinOf(d, D, 't', pmat, 0.86, 1, len, welds, true, seed + key), put = (pts, R, s) => { see(pts, Math.max(...R) + 3); to.push((L) => L.lathe(pts, R, s)); };
    const open = (pts, R, deep = 0.45) => { const q = pts[pts.length - 1], s = skin(4); see([q], R + 4); to.push((L) => L.hole(q[0], q[1], tx, ty, R, deep, d.ft ? s : null)); tips.push([q[0], q[1], tx, ty]); };
    const turned = (n, f, last = null, deep) => { const pts = line(n), R = pts.map((_, i) => Math.max(1.2, f(clamp((i - 2) / (pts.length - 3), 0, 1)))); put(pts, R, skin(n)); open(pts, last || R[R.length - 1], deep); return pts; };
    if (kind === 'mega') turned(24 * z, (t) => r + (4 + 5 * z) * t); else if (kind === 'cone') turned(26 * z, (t) => (t < 0.72 ? r + (4 + 5 * z) * t / 0.72 : r + (4 + 5 * z) * (1 - 0.42 * (t - 0.72) / 0.28)));
    else if (kind === 'horn') turned(26 * z, (t) => r * (0.9 + 0.25 * t) + 13 * z * Math.pow(t, 3.2) + (t > 0.3 && t < 0.38 ? 1.4 : 0), null, 0.38);
    else if (kind === 'can') { const n = 34 * z, R = r + 3 + 4.5 * z, pts = line(n), q = pts.length, s = skin(n, [n * 0.12, n * 0.88]); put(pts, pts.map((_, i) => { const t = i / (q - 1); return t < 0.05 || t > 0.95 ? R * 0.8 : R; }), s); const e = pts[q - 1], on = Array.from({ length: 7 }, (_, i) => [e[0] + tx * i, e[1] + ty * i]); put(on, on.map(() => r * 0.8), skin(6)); open(on, r * 0.8); }
    // the three from src/silencer.js: a round tin with a lip at each end, a long can with sloping shoulders, and a fat box with bands round it
    else if (kind === 'tin' || kind === 'purr' || kind === 'box') { const n = { tin: 24, purr: 44, box: 48 }[kind] * z, R = r + { tin: 2.5, purr: 2, box: 4 }[kind] + { tin: 4, purr: 2.5, box: 5.5 }[kind] * z, pts = line(n), q = pts.length, s = skin(n, kind === 'box' ? [n * 0.1, n * 0.36, n * 0.62, n * 0.9] : kind === 'tin' ? [n * 0.5] : [n * 0.2, n * 0.8]);
      put(pts, pts.map((_, i) => { const t = i / (q - 1), m = Math.min(t, 1 - t); return kind === 'tin' ? (m < 0.07 ? R + 0.8 : R) : kind === 'purr' ? r + (R - r) * Math.min(1, m / 0.16) : m < 0.04 ? R * 0.86 : R; }), s); const e = pts[q - 1], u = r * (kind === 'purr' ? 1 : 0.85), on = Array.from({ length: 6 }, (_, i) => [e[0] + tx * i, e[1] + ty * i]); put(on, on.map(() => u), skin(5)); open([on[5]], u); }
    else if (kind === 'chamber') turned(58 * z, (t) => { const F = r + 4 + 6 * z; return t < 0.4 ? r + (F - r) * Math.sin(t / 0.4 * Math.PI / 2) : t < 0.58 ? F : t < 0.86 ? F + (r * 0.55 - F) * (t - 0.58) / 0.28 : r * 0.55; });
    else if (kind === 'fish') { const pts = line(22 * z), n = pts.length, R = pts.map((_, i) => r + (2 + 6 * z) * Math.pow(clamp((i - 2) / (n - 3), 0, 1), 1.3)); put(pts, R, skin(22 * z)); open(pts, R[n - 1], 0.16); }
    else if (kind === 'pig') { const C = 5 + 7 * z, turns = 2.25, n = Math.ceil(C * 6.3 * turns), full = []; for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * Math.PI * 2, f = t * (r * 2 + 3) * turns + Math.sin(a) * C, v = (1 - Math.cos(a)) * C; full.push([x + tx * f - ty * v, y + ty * f + tx * v]); }
      const m = Math.ceil(n / 9), s = skin(n); for (let i = 0; i < n; i += m) { const seg = full.slice(Math.max(0, i - 3), Math.min(n + 1, i + m + 1)); if (seg.length > 2) put(seg, seg.map(() => r * 0.85), (a, u, l, o) => s(a, (i + l) / n, i + l, o)); } const e = full[n], b = full[n - 4], l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, gx = (e[0] - b[0]) / l, gy = (e[1] - b[1]) / l; to.push((L) => L.hole(e[0], e[1], gx, gy, r * 0.85, 0.45)); tips.push([e[0], e[1], gx, gy]); }
    else if (kind === 'slash') { const pts = line(7 * z); put(pts, pts.map(() => r), skin(7 * z)); const q = pts[pts.length - 1], n = r * (1.1 + 0.5 * z); see([q], n + 3); to.push((L) => L.hole(q[0] - tx * n * 0.55, q[1] - ty * n * 0.55, tx, ty, r * 0.96, n / r * 0.75)); tips.push([q[0], q[1], tx, ty]); }
    else { open([[x, y]], r + (kind === 'flap' ? 0.6 : 0)); if (kind === 'flap') { const s = ty < -0.2 ? -1 : tx > 0 ? -1 : 1, hx = x - ty * r * s, hy = y + tx * r * s, a = [ty * s * 0.62 + tx * 0.78, -tx * s * 0.62 + ty * 0.78], n = r * 2.1 * z, pts = Array.from({ length: Math.ceil(n) + 1 }, (_, i) => [hx + a[0] * i, hy + a[1] * i]); put(pts, pts.map(() => 1.5), skin(n)); const ball = [[hx - 1, hy], [hx + 1, hy]]; put(ball, [2.2, 2.2], skin(2)); } }
  }
  box[0] -= 2; box[1] -= 2; box[2] += 2; box[3] += 2; return { back, front, box, tips, pipes };
}
