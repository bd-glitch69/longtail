// MORE: the things that are not a place on the river. Six tiles and the sound, and behind them the book, the paper, other people's boats, the settings and the front page.
import { ROUNDS, open as quickBook } from '../../src/quick.js';
import { ROSTER, byId } from '../../src/roster.js';
import { openRadio } from '../radio.js';
import { setSimulated, simulated, tryVolume, vols, wireVolume } from '../volume.js';
import { soundTest } from './soundtest.js';
import * as G from '../../fishing/src/game.js';
import { WATERS } from '../../fishing/src/world.js';
import { fishThumb, openSpeciesCard } from '../fishing.js';
import { openLogbook } from '../logbook.js';
import { openGazette } from '../gazette.js';
import { clockOn, setClock } from '../clock.js';
import { lowPicture, setLowPicture } from '../sharp.js';
import { setSmoke, smokeOn } from '../../src/riversmoke.js';
import { renderPier, stopPierLoop } from '../pier.js';
import { fmtDate } from '../state.js';
import { $, $$, act, baht, ctxApp, esc, go, head, hm, list, onPick, page, pick, redraw, row, say, room, setMore, sheet, state, tag } from './core.js';

const wt = (g) => (g >= 1000 ? (g / 1000).toFixed(g >= 10000 ? 1 : 2) + ' kg' : Math.round(g) + ' g'), muted = () => { try { return localStorage.getItem('longtail.mute') === '1'; } catch (e) { return false; } };
const mute = (on) => { try { localStorage.setItem('longtail.mute', on ? '1' : '0'); } catch (e) { /* only for this visit */ } const a = ctxApp.getAudio(); if (a) { a.resume && a.resume(); a.setMuted(on); } };
const sw = (on) => tag(on ? 'ON' : 'OFF', on ? 'good' : '');

function more() {
  const kinds = Object.keys(state.fish.journal.species).length;
  sheet({ title: 'MORE', html: `<div class="tiles">${[['free', 'FREE-BUILD', 'any boat, no bills'], ['online', 'ONLINE', "other people's boats"], ['log', 'LOGBOOK', 'records and diary'], ['log/fish', 'FISH BOOK', `${kinds} of ${state.species.length} kinds`], ['gazette', 'GAZETTE', 'the river paper'], ['settings', 'SETTINGS', 'and saving'], ].map(([a, b, d]) => `<button data-go="${a}"><b>${b}</b><small>${d}</small></button>`).join('')}</div>${list([row({ t: 'Sound', s: 'Engines, river and rain', v: sw(!muted()), id: 'mSnd', cls: 'plain' }), row({ t: 'Main menu', s: 'The front page, drivers and credits', go: 'menu' })])}`,
    wire(b) { $('#mSnd', b).onclick = () => { mute(!muted()); $('#mSnd .v', b).innerHTML = sw(!muted()); }; } });
}
setMore(more);

// ---- THE LOGBOOK: records, the diary, the fish
const TABS = [['log', 'RECORDS'], ['log/diary', 'DIARY'], ['log/fish', 'FISH']];
const book = (cur, sub, html, wire, bar = '') => ({ title: 'LOGBOOK', sub, html: `<div class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>${bar}<div class="box">${html}</div>`, wire(el) { $$('[data-tab]', el).forEach((b) => { b.onclick = () => go(b.dataset.tab, { same: true }); }); if (wire) wire(el); } });
const kv = (L) => `<div class="card"><div class="kv">${L.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('')}</div></div>`;
page('log', () => {
  const c = state.c, f = state.fish, r = Object.assign({ et: {}, top: 0, pitch: 0, blown: 0, purse: 0 }, c.rec), won = f.matches.filter((m) => m.place === 1).length;
  return book('log', esc(c.name), `${list([row({ t: `${esc(c.name)}'s own book`, s: 'Her names, engines, coats of paint and best runs', id: 'lgB' })])}${head('RACING')}${kv([...Object.keys(r.et).map(Number).filter((d) => r.et[d]).sort((a, b) => a - b).map((d) => [`${d === 1600 ? 'The mile' : d + ' m'}, best time`, r.et[d].toFixed(3) + ' s']), ['Top speed', `${r.top} km/h`], ['Steepest pitch', `${r.pitch}°`], ['Biggest day', baht(r.purse)], ['Engines blown', r.blown], ['Lantern Cups', c.cups || 0]])}
    ${head('FISHING')}${kv([['Kinds caught', `${Object.keys(f.journal.species).length} of ${state.species.length}`], ['Landed', f.stats.caught], ['Released', f.stats.released], ['Caught again', f.stats.recaptures], ['Sold for', baht(f.stats.sold)], ['Orders filled', f.stats.orders || 0], ['Matches fished', `${f.matches.length}${won ? `, ${won} won` : ''}`]])}
    ${head('BIGGEST FISH')}${list(Object.entries(f.records).filter(([k]) => !k.startsWith('match:') && state.speciesById[k]).sort((a, b) => b[1].g - a[1].g).slice(0, 6).map(([k, x]) => row({ t: esc(state.speciesById[k].en), v: wt(x.g), data: `data-sp="${k}"` }))) || ''}`,
  (el) => { $('#lgB', el).onclick = () => openLogbook(ctxApp); $$('[data-sp]', el).forEach((b) => { b.onclick = () => openSpeciesCard(ctxApp, b.dataset.sp); }); });
});
page('log/diary', () => book('log/diary', 'the newest first', `<div class="diary">${[...state.c.log].reverse().map((t) => (t.includes('RIVER GAZETTE') ? `<div class="gz"><small>THE RIVER GAZETTE</small>${esc(t.replace(/^\s*RIVER GAZETTE:\s*/, '').replace(/^"|"$/g, ''))}</div>` : ((d) => `<div>${d ? `<b>Day ${d[1]}</b>${esc(d[2])}` : esc(t)}</div>`)(/^Day (\d+)\.\s*(.*)$/.exec(t.trim())))).join('')}</div>`));
let find = '', filt = 'all', shown = 48;
page('log/fish', () => {
  const f = state.fish, js = f.journal.species, got = new Set(Object.keys(js)), w = WATERS.find((x) => x.id === f.water), q = find.trim().toLowerCase(), rk = G.rankOf(got.size), nx = G.nextMile(got.size);
  const L = state.species.filter((s) => (filt === 'caught' ? got.has(s.id) : filt === 'unseen' ? !got.has(s.id) : filt === 'here' ? w && s.basins.includes(w.basin) : filt === 'records' ? !!f.records[s.id] : true) && (!q || (s.en + ' ' + s.sci + ' ' + (s.th || '')).toLowerCase().includes(q))).sort((a, b) => got.has(b.id) - got.has(a.id));
  return book('log/fish', `${got.size} of ${state.species.length} kinds${rk ? ' · ' + esc(rk.name) : ''}`, `<div class="fgrid">${L.slice(0, shown).map((s) => { const y = got.has(s.id); return `<button data-sp="${s.id}" class="${y ? '' : 'un'}"><span data-pic="${s.id}"></span><b>${y ? esc(s.en) : '???'}</b><small>${y ? `${js[s.id].n} · best ${wt(js[s.id].best.g)}` : `<i>${esc(s.sci)}</i>`}</small></button>`; }).join('')}</div>${L.length ? '' : '<p class="note">No fish by that name.</p>'}${L.length > shown ? `<button class="ghost wide" id="lfMore">SHOW MORE · ${L.length - shown} to go</button>` : ''}`,
  (el) => { $$('[data-pic]', el).forEach((x) => x.appendChild(fishThumb(f, state.speciesById[x.dataset.pic]))); $$('[data-sp]', el).forEach((b) => { b.onclick = () => openSpeciesCard(ctxApp, b.dataset.sp); }); onPick(el, 'f', (v) => { filt = v; shown = 48; redraw(); $('#page').scrollTop = 0; }); const m = $('#lfMore', el); if (m) m.onclick = () => { shown += 96; redraw(); }; const i = $('#lfQ', el); i.onkeydown = (e) => e.stopPropagation(); i.onchange = () => { find = i.value; shown = 48; redraw(); }; },
  `<div class="fbar"><input type="search" id="lfQ" placeholder="Find a fish by name" value="${esc(find)}" aria-label="Find a fish">${pick('f', [['all', 'ALL'], ['caught', 'CAUGHT'], ['unseen', 'UNSEEN'], ['here', 'HERE'], ['records', 'BEST']], filt)}${nx ? `<small>At ${nx.n} kinds: ${esc(nx.name)}, ${baht(nx.baht)}</small>` : ''}</div>`);
});

// ---- THE GAZETTE
page('gazette', () => {
  const seen = new Set(), E = (state.gazetteEvents || []).filter((e) => e && !seen.has(e.id) && seen.add(e.id)), a = E[0] || { day: state.c.day, source: 'THE MILL PIER', lead: 'QUIET MORNING BELOW THE MILL', body: 'Water level steady. No championship heats or new records entered today.' }, to = { race: ['race/champ', 'TO THE RACING ›'], journal: ['log', 'THE LOGBOOK ›'] }, lk = (e) => (e.link && to[e.link] ? `<button class="ghost" data-go="${to[e.link][0]}">${to[e.link][1]}</button>` : '');
  return { title: 'GAZETTE', sub: 'Mill Pier edition', html: `<div class="paper"><h2>THE RIVER GAZETTE</h2><p class="dt">Day ${state.c.day} · ${esc(fmtDate(state.c.day).full)}</p>${[a, ...E.slice(1, 3)].map((e, i) => `<article class="${i ? '' : 'lead'}"><small>${esc(e.source)} · DAY ${e.day}</small><h3>${esc(e.lead)}</h3><p>${esc(e.body)}</p>${lk(e)}</article>`).join('')}${E.length > 3 ? `<article><small>OLDER</small>${E.slice(3).map((e) => `<p>Day ${e.day}. ${esc(e.lead)}</p>`).join('')}</article>` : ''}</div>` };
});

// ---- SETTINGS: the sound first, because that is what is looked for
page('settings', () => {
  const vol = (id, t, v) => `<div class="set"><div class="set-h"><span style="font-size:13px">${t}</span><b>${Math.round(v * 100)}%</b></div><div class="set-b"><input type="range" id="${id}" min="0" max="1" step="0.05" value="${v}" aria-label="${t}"></div></div>`, S = (id, t, s, on) => row({ t, s, v: sw(on), id, cls: 'plain' });
  return { title: 'SETTINGS', sub: 'sound, picture, saving', html: `<div class="box">${head('SOUND')}${list([S('sSnd', 'Sound', 'Everything, on or off', !muted())])}<div class="sets">${vol('sEng', 'Engines', vols.engine)}${vol('sAmb', 'River and rain', vols.river)}</div>${list([S('sSim', 'Simulated engine', 'Your own engine worked out as gas in its pipes. About twice the work for this phone', simulated()), row({ t: 'Sound check', s: 'Times this phone and says which engine sound suits it', id: 'sChk' }), row({ t: 'Radio', s: 'What is playing, how loud, and out of which set', id: 'sRad' })])}
    ${head('PICTURE')}${list([S('sLow', 'Low resolution', 'Chunkier, for a phone that stutters. Kept on this device', lowPicture()), S('sSmk', 'Real smoke and flames', 'Hot gas in moving air. More work for the phone: not yet tried on one', smokeOn())])}
    ${head('THE GAME')}${list([S('sStr', 'Structural failure', 'Hulls, shafts and propellers take load damage', !!state.c.structural), S('sHea', 'Engine heat', 'An engine asked for more than its cooling was built for runs hot, loses power, wears, and in the end cooks. Career and free-build', !!state.c.heat), S('sClk', 'Test runs take time', 'An experiment: half an hour each, here and in free-build', clockOn())])}
    ${head('YOUR SAVE')}<p class="note dim">Kept on this device after everything you do. A file carries the whole game to another one. Your online name stays here.</p>${list([row({ t: 'Save to a file', s: `Day ${state.c.day}, ${baht(state.c.money)}`, id: 'sExp', cls: 'plain' }), row({ t: 'Load from a file', s: 'Asks before it replaces anything', id: 'sImp' })])}<input type="file" id="sFile" accept=".json,application/json" hidden>
    ${head('ODDS AND ENDS')}${list([row({ t: 'Audio bench', s: 'The engine sounds, taken apart. Opens in a new tab', id: 'sBen' }), row({ t: 'The old career screen', s: 'Opens in a new tab', id: 'sOld' }), row({ t: 'Determinism hashes', s: 'c7c083ca 6fc86e90 ed8e6e5a 7928249e' })])}</div>`,
  wire(el) { const on = (id, f) => { $('#' + id, el).onclick = f; }, sl = (id, k) => { const i = $('#' + id, el); wireVolume(i, k, ctxApp, (v) => { i.closest('.set').querySelector('b').textContent = Math.round(v * 100) + '%'; }); };
    on('sRad', () => openRadio(ctxApp)); on('sSnd', () => { mute(!muted()); redraw(); }); sl('sEng', 'engine'); sl('sAmb', 'river'); on('sChk', () => soundTest(redraw)); on('sSim', () => { setSimulated(!simulated(), ctxApp); redraw(); tryVolume('engine', ctxApp, $('#sSim')); }); on('sSmk', () => { setSmoke(!smokeOn()); redraw(); }); on('sLow', () => { setLowPicture(!lowPicture()); redraw(); }); on('sStr', () => { state.c.structural = !state.c.structural; ctxApp.save(); redraw(); }); on('sHea', () => { state.c.heat = !state.c.heat; ctxApp.save(); redraw(); }); on('sClk', () => { setClock(!clockOn()); redraw(); }); on('sExp', room.exportSave); $('#sFile', el).onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) f.text().then(room.importSave, () => say('That file could not be read.')); e.target.value = ''; };
    on('sImp', () => $('#sFile', el).click()); on('sBen', () => open('../bench.html', '_blank')); on('sOld', () => open('../garage.html', '_blank')); } };
});

// ---- THE FRONT PAGE
/** The same game in two tabs: the one left behind stops here. Nothing opens this but the save itself (app.js, goStale). */
page('elsewhere', () => ({ bare: true, title: 'OPEN SOMEWHERE ELSE', html: `<div id="pr" class="mn-bg"></div><div class="mn"><h1><img src="art/logo.png" alt="LONG/TAIL"></h1><p style="display:block !important;font-size:16px;color:var(--yel);font-weight:700">This game is open somewhere else</p><p style="display:block !important;font-size:14px">Your career was changed in another tab or window. This one has stopped, so that the two do not write over each other.</p><button class="pk lg" id="staleGo" style="min-height:56px">CARRY ON HERE →</button></div>`, wire(el) { $('#staleGo', el).onclick = () => location.reload(); } }));
page('menu', () => { const c = state.c, n = state.isNew, Q = quickBook(); return { bare: true, title: 'MENU', html: `<div id="pr" class="mn-bg"></div><div class="mn"><h1><img src="art/logo.png" alt="LONG/TAIL"></h1><button class="pk mn-q" data-go="quick" id="mnQ">QUICK PLAY<small>${Q.run ? `${esc(byId[Q.run.you].name)}: ${Q.run.n} won so far. Carry on` : Q.best.n ? `best run ${Q.best.n}, with ${esc(byId[Q.best.you].name)}` : `${ROSTER.length} drivers. Race until you lose`}</small></button><div class="two-b"><button class="alt" data-go="cup" id="mnT">TOURNAMENT<small>${Q.cup && !Q.cup.end ? esc(ROUNDS[Q.cup.rd].toLowerCase()) + ' next' : '16 boats, one winner'}</small></button><button class="alt" data-go="free">FREE-BUILD<small>any boat, no bills</small></button></div><button class="alt" data-go="duel" id="mnL" hidden>RACE A FRIEND<small>live, on the same Wi-Fi</small></button><button class="ghost" data-go="pier" id="main">${n ? 'START A CAREER' : 'CONTINUE CAREER'}<small>${n ? 'a longtail, a river, and ten thousand baht' : `${esc(c.name)} · day ${c.day} · ${baht(c.money)}`}</small></button><div class="mn-s"><button data-go="online">ONLINE</button><button data-go="settings">SETTINGS</button><button id="mnD">DRIVERS</button><button id="mnC">CREDITS</button></div></div>`,
  wire(el) { import('./duel.js').then((m) => m.boardHere()).then((yes) => { const l = $('#mnL', el); if (l) l.hidden = !yes; }); const b = document.createElement('div'); b.style.cssText = 'position:absolute;inset:0;visibility:hidden;pointer-events:none;overflow:hidden'; $('#pr', el).appendChild(b); renderPier(b, ctxApp); const cv = $('#pierCanvas', b); cv.style.visibility = 'visible'; $('#pr', el).prepend(cv); $('#mnD', el).onclick = () => { room.leave('../drivers.html?river=career'); }; $('#mnC', el).onclick = () => { room.leave('../fishing/credits.html'); }; }, leave: stopPierLoop }; });
