// The list of boats you can put on the free-build bench: the ones you built, your career boat, and the river's. One list, in the free-build menu and behind LOAD BOAT in the garage.
// It has a height of its own and scrolls inside it, and it can be searched and sorted, so forty boats take no more room than four.
import { PRESETS } from '../src/presets.js';
import { ENGINE_PROFILES, inferEngineId } from '../src/audio-profiles.js';
import { esc } from './state.js';

const V = { q: '', sort: 'new', src: 'all' }, MOST = 150;
const kw = (s) => Math.round(s.engineKw * (1 + 0.85 * (s.boostBar || 0))), engineName = (s) => { const p = ENGINE_PROFILES[inferEngineId(s)]; return p ? p.name : ''; };
const colour = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(v || '') ? v : d);
const swatch = (l) => `<i class="bt-sw" style="background:linear-gradient(90deg,${colour(l && l.hull, '#888')} 0 55%,${colour(l && l.stripe, '#444')} 55% 80%,${colour(l && l.trim, '#222')} 80%)"></i>`;

function boats(ctxApp, river) {
  const mine = ctxApp.state.boats.map((b, i) => ({ key: 'mine:' + b.name, name: b.name, spec: Object.assign({}, PRESETS[1], b.spec), src: 'mine', at: i }));
  const L = [{ key: 'career', name: ctxApp.state.c.name, spec: ctxApp.boatSpec('career'), src: 'career', at: 1e9, note: 'your career boat' }, ...mine];
  return river ? L.concat(PRESETS.map((p, i) => ({ key: p.key, name: p.name, spec: p, src: 'river', at: -1 - i, note: "the river's" }))) : L;
}
/** Fill el with the list. pick(key, name): a boat was chosen. gone(name): one was deleted (the save is already written). river: the river's own boats too. verb: what the button says. */
export function mountBoats(el, ctxApp, { pick, gone, river = false, verb = 'LOAD', fresh = false }) {
  if (fresh) { V.q = ''; V.src = 'all'; }
  const n = ctxApp.state.boats.length, src = () => (V.src === 'river' && !river ? 'all' : V.src);
  el.innerHTML = `<div class="bt-top">${river ? `<div class="cat-strip">${[['all', 'ALL'], ['mine', `YOURS (${n})`], ['river', "THE RIVER'S"]].map(([k, l]) => `<button class="seg-btn" data-bsrc="${k}">${l}</button>`).join('')}</div>` : ''}
    <input type="search" class="bt-q" placeholder="Find a boat or an engine" value="${esc(V.q)}" aria-label="Find a boat"><select class="bt-s" aria-label="Order">${[['new', 'Newest first'], ['name', 'By name'], ['kw', 'Most power'], ['kg', 'Lightest']].map(([k, l]) => `<option value="${k}" ${V.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div class="bt-list"></div>`;
  const list = el.querySelector('.bt-list');
  const draw = () => {
    const words = V.q.toLowerCase().split(/\s+/).filter(Boolean), kg = (s) => s.hullMass + s.engineMass, by = { new: (a, b) => b.at - a.at, name: (a, b) => a.name.localeCompare(b.name), kw: (a, b) => kw(b.spec) - kw(a.spec), kg: (a, b) => kg(a.spec) - kg(b.spec) }[V.sort];
    const L = boats(ctxApp, river).filter((b) => (src() === 'all' || b.src === src()) && words.every((w) => `${b.name} ${engineName(b.spec)}`.toLowerCase().includes(w))).sort(by);
    el.querySelectorAll('[data-bsrc]').forEach((b) => b.classList.toggle('on', b.dataset.bsrc === src()));
    list.innerHTML = L.slice(0, MOST).map((b) => `<div class="bt-row" data-bkey="${esc(b.key)}" tabindex="0" role="button">${swatch(b.spec.livery)}<span class="ws-ell"><b>${esc(b.name)}</b> <span class="mut sec-txt">${b.note ? b.note + ' · ' : ''}${esc(engineName(b.spec))} · ${kw(b.spec)} kW · ${Math.round(kg(b.spec))} kg</span></span><span class="cy bt-go">${verb}</span>${b.src === 'mine' ? `<button class="mini ghost" data-bdel="${esc(b.name)}" title="Delete this boat" aria-label="Delete ${esc(b.name)}">×</button>` : ''}</div>`).join('')
      + (L.length > MOST ? `<div class="mut sec-txt">and ${L.length - MOST} more: type part of a name to find them.</div>` : '') || `<div class="mut sec-txt" style="padding:8px">${V.q ? 'No boat by that name.' : 'Nothing saved yet. SAVE BOAT in the garage keeps one here.'}</div>`;
    list.querySelectorAll('[data-bkey]').forEach((r) => { const b = L.find((x) => x.key === r.dataset.bkey); r.onclick = () => pick(b.key, b.name); r.onkeydown = (e) => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); pick(b.key, b.name); } }; });
    /* deleting asks in place, on the same button, and forgets the question if you go elsewhere */
    list.querySelectorAll('[data-bdel]').forEach((b) => { const off = () => { b.dataset.sure = ''; b.textContent = '×'; b.classList.remove('bad'); }; b.onblur = off; b.onpointerleave = off;
      b.onclick = (e) => { e.stopPropagation(); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'DELETE FOR GOOD?'; b.classList.add('bad'); return; }
        const name = b.dataset.bdel, all = ctxApp.state.boats, i = all.findIndex((x) => x.name === name); if (i < 0) return; all.splice(i, 1); ctxApp.save(); draw(); if (gone) gone(name); }; });
  };
  const q = el.querySelector('.bt-q'); q.onkeydown = (e) => e.stopPropagation(); q.oninput = () => { V.q = q.value; draw(); };
  el.querySelector('.bt-s').onchange = (e) => { V.sort = e.target.value; draw(); };
  el.querySelectorAll('[data-bsrc]').forEach((b) => { b.onclick = () => { V.src = b.dataset.bsrc; draw(); }; });
  draw();
}
