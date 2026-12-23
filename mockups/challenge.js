// Challenges: a run packed into a link, with no server. The link carries your boat, the river it ran on and your reaction; whoever opens it
// has your boat simulated again in the far lane beside theirs. The packing is the old garage's (src/main.js), so a link made on either screen
// opens on either. Links made here open the river shell (mockups/app.html#c=...); old links to index.html#c=... still open the old garage.
import { START } from '../src/sim.js';
import { PARAMS, cleanLivery } from '../src/presets.js';
import { rangeFor, ENGINES, heatSpec } from '../src/career.js';
import { cleanMods } from '../src/engine-mods.js';
import { ENGINE_PROFILES, TURBO_PROFILES, inferEngineId } from '../src/audio-profiles.js';
const clean = (t) => String(t || '').replace(/[^A-Za-z0-9 _.,!?()\-\u0E00-\u0E7F]/g, '').slice(0, 24);
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (t) => JSON.parse(decodeURIComponent(escape(atob(t.replace(/-/g, '+').replace(/_/g, '/')))));
export const cleanHandle = clean;
export const getHandle = () => { try { return localStorage.getItem('longtail.handle') || ''; } catch (e) { return ''; } };
export const setHandle = (h) => { try { localStorage.setItem('longtail.handle', clean(h)); } catch (e) { /* not kept */ } };
/** Read a challenge out of a page address. Every number is held to its slider's range; anything unreadable is no challenge. */
export function readChallenge(hash) {
  try { const m = String(hash || '').match(/c=([A-Za-z0-9_-]+)/); if (!m) return null; const c = dec(m[1]);
    if (c && c.v === 1 && c.spec && typeof c.spec.hullLength === 'number' && c.spec.livery) { { const m = ENGINES[c.spec.engineId] && cleanMods(c.spec.engineId, c.spec.mods); if (m) c.spec.mods = m; else delete c.spec.mods; } for (const [k, , a, b] of PARAMS) { const [min, max] = rangeFor(c.spec, k, a, b); c.spec[k] = Math.max(min, Math.min(max, +c.spec[k] || (k === 'shaftCd' ? 0.6 : min))); } c.spec.name = clean(c.spec.name) || 'Nameless'; c.by = clean(c.by) || 'A stranger'; cleanLivery(c.spec.livery);
      if (c.spec.engineId && !ENGINE_PROFILES[c.spec.engineId]) delete c.spec.engineId;
      if (c.spec.turboId && !TURBO_PROFILES[c.spec.turboId]) delete c.spec.turboId;
      heatSpec(c.spec, !!c.spec.heat, inferEngineId(c.spec)); // a link says only whether she ran with engine heat: her cooling is worked out again from her own pieces
      c.spec.limiter = !!c.spec.limiter; c.spec.diesel = !!c.spec.diesel; c.d = Math.max(50, Math.min(1600, +c.d || 200)); c.chop = Math.max(0, Math.min(4, +c.chop || 0)); c.wind = Math.max(-10, Math.min(20, +c.wind || 0)); c.seed = (+c.seed || 1) >>> 0; c.rt = Math.max(-1, Math.min(5, +c.rt || 0.3)); c.et = +c.et || null; c.status = clean(c.status); c.p = +c.p || 1; return c; } } catch (e) { console.warn('bad challenge link', e); }
  return null;
}
/** The link for a finished race: the near lane's boat, the river and its reaction. */
export function challengeLink(r, by) {
  const b = r.boats[0], R = r.result.boats[0], spec = JSON.parse(JSON.stringify(b.spec)); delete spec.blurb; delete spec.startDamage;
  const base = location.origin + location.pathname.replace(/[^/]*$/, '') + 'app.html';
  return base + '#c=' + enc({ v: 1, p: START, by: clean(by) || 'A stranger', spec, d: r.distance, chop: r.opts.chop, wind: r.opts.wind || 0, seed: r.seed, rt: b.launched ? Math.floor(b.rt * 1e5) / 1e5 : 0.3, et: R.et, total: R.total, status: R.status });
}
