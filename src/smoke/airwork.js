// The air behind one boat, on a core of its own (a worker). air.js sends what it needs to know and gets the smoke back. PICTURE ONLY.
import { Gas } from './gas.js';
const PARTS = ['X', 'Y', 'VX', 'VY', 'R', 'M', 'GAS', 'Z', 'A', 'UX', 'UY', 'K'], CELL = 0.125, ROW = 64;
const gas = new Gas(), floor = new Map(), T = { zone: () => T.sky ? 'moor' : 'mine', x0: 0, endX: 0, sky: false, look(x, o) { const q = x / CELL, i = Math.floor(q), a = floor.get(Math.floor(i / ROW)), k = i - Math.floor(i / ROW) * ROW; if (!a) return o ? 1e9 : 0; return a[o + k] + (a[o + k + 1] - a[o + k]) * (q - i); }, at: (x) => T.look(x, 0), up: (x) => T.look(x, ROW + 1) }, R = { track: T, w: { bodies: [], ground: null } };
self.onmessage = ({ data: m }) => {
  const t0 = performance.now(), D = new Float64Array(m.buf); if (m.fresh) { gas.reset(); floor.clear(); } for (const [k, a] of m.floor) floor.set(k, a);
  T.sky = m.sky; T.x0 = m.x0; T.endX = m.endX; gas.still = m.still; gas.cells = m.cells; gas.most = m.most; gas.far = m.far; gas.near = m.near; gas.blow = m.blow; let o = 0; const B = R.w.bodies; B.length = 0;
  for (let i = 0; i < m.bodies; i++) { const b = { x: D[o], y: D[o + 1], R: D[o + 2], r: D[o + 3], vx: D[o + 4], vy: D[o + 5], w: D[o + 6], hard: D[o + 8] === 1, wheel: D[o + 8] === 2, polys: null }, n = D[o + 7]; o += 9; if (n) { b.polys = []; for (let p = 0; p < n; p++) { const q = D[o++], wv = [], wn = []; for (let v = 0; v < q; v++, o += 4) { wv.push([D[o], D[o + 1]]); wn.push([D[o + 2], D[o + 3]]); } b.polys.push({ wv, wn }); } } B.push(b); }
  for (let i = 0; i < m.src; i++) gas.src.push(D[o++]);
  const steps = Math.min(3, Math.max(1, Math.ceil(m.dt / 0.034))); for (let i = 0; i < steps; i++) { gas.window(m.cx, m.cy, m.vw, m.vh); gas.step(Math.min(m.dt / steps, 0.05), R); }
  const n = gas.n, out = new Float32Array(m.out && m.out.byteLength >= n * PARTS.length * 4 ? m.out : Math.max(256, n * 1.5 | 0) * PARTS.length); PARTS.forEach((k, i) => { const a = gas[k]; for (let j = 0, p = i * n; j < n; j++) out[p + j] = a[j]; });
  const back = { n, on: gas.on, run: m.run, buf: m.buf, out: out.buffer, stamp: m.stamp, pic: null, fire: null, cam: null, ms: 0, air: null }, move = [m.buf, out.buffer];
  if (m.wind && gas.a) { const a = gas.a, c = (k) => { const q = a[k].slice(); move.push(q.buffer); return q; }; back.air = { cw: a.cw, ch: a.ch, h: a.h, x0: a.x0, y0: a.y0, u: c('u'), v: c('v'), F: c('F'), U: c('U') }; } // for dye.js
  back.ms = performance.now() - t0; self.postMessage(back, move);
};
