// A line to the board (live-server.mjs): who is at the pier, notes to and from them, and one clock for everybody. This is the only file that knows how a note travels.
const KEY = 'longtail.live', URL0 = '/mp/live';
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
export const lastName = () => kept().name || '';
export class Board {
  constructor(on) { this.on = on; this.me = null; this.who = []; this.up = false; this.off = 0; this.lag = 0; }
  async ask(what, o = {}) { try { const r = await fetch(URL0, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...o, do: what, ...(this.me ? { id: this.me.id, key: this.me.key } : {}) }) }); return await r.json(); } catch (e) { return { err: 'Cannot reach the pier.', lost: true }; } }
  /** Is there a board where this game came from? The one on the web has none. */
  async there() { const r = await this.ask('time'); return Number.isFinite(r.t); }
  /** The board's clock, ms. Each asking is a guess half as wrong as its round trip, so the quickest answer is kept. */
  now() { return performance.now() + this.off; }
  async clock(n = 7) { let best = 1e9; for (let i = 0; i < n; i++) { const a = performance.now(), r = await this.ask('time'), z = performance.now(); if (Number.isFinite(r.t) && z - a < best) { best = z - a; this.off = r.t - (a + z) / 2; } } this.lag = best; return best < 1e9; }
  async join(name) { const r = await this.ask('hello', { name }); if (r.err) return r; this.me = r; try { localStorage.setItem(KEY, JSON.stringify({ name: r.name })); } catch (e) { /* only for now, then */ } this.listen(); await this.clock(); return r; }
  listen() { if (this.line) this.line.close(); const L = this.line = new EventSource(`${URL0}?id=${this.me.id}&key=${this.me.key}`);
    L.onopen = () => { this.up = true; }; L.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.k === 'who') { this.who = m.L; this.on.who(m.L); } else if (m.k === 'note' && m.m && typeof m.m === 'object') this.on.note(m.from, m.name, m.m); };
    L.onerror = () => { this.up = false; if (L.readyState === 2 && this.line === L && this.me) setTimeout(async () => { if (this.line !== L || !this.me) return; const n = this.me.name; this.me = null; const r = await this.join(n); if (r.err && this.on.lost) this.on.lost(r.err); }, 1200); }; }
  note(to, m) { return this.ask('note', { to, m }); }
  busy(on) { return this.ask('busy', { on }); }
  leave() { if (this.line) this.line.close(); this.line = null; if (this.me) this.ask('bye'); this.me = null; this.who = []; this.up = false; }
}
