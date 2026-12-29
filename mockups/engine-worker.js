// Puts engines together away from the page, so that a race never waits for one. Told the painted pieces once, then one order at a time (see riverengine.js).
import { assemble, FLOOR } from '../artbench/assemble.js';
import { ready } from './enginesizes.js';
let P = null;
self.onmessage = (m) => {
  const q = m.data; if (q.pieces) { P = q.pieces; return; }
  try { const e = ready(assemble(q.look, P), FLOOR); self.postMessage({ id: q.id, e }, [e.d.buffer, e.tag.buffer, ...e.sizes.filter((s) => s.d).map((s) => s.d.buffer)]); } catch (er) { self.postMessage({ id: q.id, bad: String(er && er.message || er) }); }
};
