// Unified LONG/TAIL mockup shell controller (Pass A + B + C).
import { openRadio, startRadio } from './radio.js';
import { applyVolumes, muted, rivalToo, setRival, setSimulated, simulated, timeRival, tryVolume, vols, wireVolume } from './volume.js';
import * as C from '../src/career.js';
import { mayRace } from './shakedown.js';
import * as CH from '../src/champ.js';
import { DRIVE } from '../src/dyno.js'; DRIVE.soon = true; /* the screens may draw an engine before it has been run; a race never does */
import * as RV from '../src/river.js';
import * as G from '../fishing/src/game.js';
import * as LINK from '../fishing/src/link.js';
import { DISTANCES, PRESETS } from '../src/presets.js';
import { waterById } from '../fishing/src/world.js';
import { createRealState, baht, esc, fmtDate, VALID } from './state.js';
import * as SAVE from './save.js';
import { initOnlineUI } from '../src/mpui.js';
import { createRace, DEG } from '../src/sim.js';
import { confirmAdvanceDay, renderPier, stopPierLoop, triggerPassingBoat } from './pier.js';
import { lowPicture, setLowPicture } from './sharp.js';
import { setSmoke, smokeOn } from '../src/riversmoke.js';
import { after, careerAt, clockOn, freeAt, hm, setClock, stamp } from './clock.js';
import { renderWorkshop, stopWorkshopLoop } from './workshop.js';
import { openTeamProfile, renderBracket, setBracketState, openEntryConfirmModal } from './bracket.js';
import { launchLiveRace, stopRaceLoop, toggleRaceFlag, raceEar } from './race.js';
import * as T from '../src/shops.js';
import * as F from '../src/factory.js';
import { renderShops, setShops, unread } from './shops.js';
import { stopMarketLoop } from './market.js';
import { mountBoats } from './boats.js';
import { renderFishingPrep, stopFishingLoop, openFishDrawer, openSpeciesCard, fishThumb, fishBusy, fishBeforeSave, loadSprites, resumeCatch } from './fishing.js';
import { openGazette } from './gazette.js';
import { openLogbook, ensureBook, noteBook } from './logbook.js';
import { renderGarage, stopGarageLoop, garageSetSpec, garageBench, garageRiver, garageSetChallenge } from './garage.js';
import { readChallenge } from './challenge.js';

const state = createRealState();
const MENU = { on: /^#(\/)?(menu|quick|cup)$/.test(location.hash) }; /* quick play and the tournament belong to the front page: opened again there, the game starts at the front page and the career stays shut */
const PHONE = document.documentElement.classList.contains('phone'); let PH = null; // on a phone the same game is drawn by mockups/phone/; PH is that shell once it has loaded

let scenery = null;
let audio = null;
let curNav = 'pier';
let toastT = null;
let jTab = 'fish'; // 'fish' | 'records' | 'log'
let jFilter = 'all', jFind = '', jShown = 48;

const scened = import('../src/scenery.js').then((m) => { scenery = m; if (!PHONE && curNav === 'pier') renderPier(document.getElementById('vPier'), ctxApp); }).catch(() => {});
import('../src/audio.js').then((m) => { audio = m.createAudio(); applyVolumes(audio); setTimeout(timeRival, 5000, ctxApp); audio.setMuted(muted()); }).catch(() => {});

(async () => {
  try {
    const rows = await fetch('../fishing/catalogue/master.json')
      .then(r => r.ok ? r.json() : Promise.reject())
      .catch(() => fetch('../fishing/catalogue/species.json').then(r => r.json()));
    state.species = rows;
    state.speciesById = Object.fromEntries(rows.map(r => [r.id, r]));
    G.syncCatalogue(state.fish, rows); G.ordersOf(state.fish, rows); loadSprites();
    if (PHONE) await phoneUp;
    if (!MENU.on) { save(); resumeCatch(ctxApp); }
    if (PHONE) { PH.fishCame(); return; }
    if (curNav === 'pier') renderPier(document.getElementById('vPier'), ctxApp);
    if (curNav === 'fishing') renderFishingPrep(document.getElementById('vFishing'), ctxApp);
    if (curNav === 'journal') renderJournal();
  } catch (e) { console.warn('catalogue load', e); }
})();

function toast(msg) {
  if (PHONE) { if (PH) PH.say(msg); return; }
  const el = document.getElementById('toast'); if (!el) return;
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2800);
}

function openModal(html, locked) { // locked: a question that must be answered (a fish on the bank), so a tap outside does not close it
  if (PHONE) { PH.openModal(html, locked); return; }
  const box = document.getElementById('modalBox'), was = document.getElementById('modalBackdrop').classList.contains('on'); box.innerHTML = html; if (!was) box.scrollTop = 0; /* a new window opens at its top, not where the last one was scrolled to */ document.getElementById('modalBackdrop').dataset.locked = locked ? '1' : '';
  document.getElementById('modalBackdrop').classList.add('on'); if (!was) box.scrollTop = 0;
}
/** A fish's weight as the catch card writes it: a half-gram fish is not 0.00 kg. */
const fishWt = (gr) => (gr < 10 ? gr.toFixed(1) + ' g' : gr < 1000 ? gr.toFixed(0) + ' g' : (gr / 1000).toFixed(2) + ' kg');
function closeModal() { if (PHONE) { if (PH) PH.closeModal(); return; } document.getElementById('modalBackdrop').classList.remove('on'); }
if (!PHONE) document.getElementById('modalBackdrop').addEventListener('click', (e) => { if (e.target.id === 'modalBackdrop' && !e.currentTarget.dataset.locked) closeModal(); });

/** A meeting whose day has gone by is held without you. It was held on its own day, which you already spent elsewhere, so it does not
 *  move your calendar (CH.finishMeeting adds a day for the meeting you attend; a missed one once cost the player a second day). */
/** The drivers' book is brought up to date from what was really raced (src/river.js). Anything the player must hear is said once. */
function riverSync() { const c = state.c, said = []; try { said.push(...RV.sync(c)); said.push(...T.sync(c)); said.push(...F.sync(c)); RV.sync(c); } catch (e) { console.error('river', e); } if (said.length) toast(said.slice(-3).join(' ')); } /* the drivers first, then what the shops make of it, then the factories, who read both */
function catchUp() {
  const h = CH.ensure(state.c); let n = 0;
  while (!h.cur && state.c.day > h.due && n < 3) { const d = state.c.day; CH.simMeeting(state.c, false); state.c.day = d; n++; RV.sync(state.c); T.sync(state.c); }
  if (n) toast(`${n > 1 ? n + ' championship meetings were' : 'A championship meeting was'} held while you were busy elsewhere. You did not race.`);
  return n;
}
/** Everything the shell does to the career is written to the real save. */
/** One wallet and one calendar with the fishing (fishing/src/link.js): money earned on either side is added, and days that pass on one side pass on the other. */
function linkFish() {
  const g = state.fish, rows = state.species; if (!rows.length) return; fishBeforeSave(g);
  const days = LINK.sync(g, state.c, !fishBusy()); for (let i = 0; i < days; i++) G.nextDay(g, rows, state.speciesById); if (days) LINK.settled(g);
  if (!fishBusy() && g.day !== state.c.day) { /* a fishing save from before the calendar was one: it is put on the career's day, once (save.js) */
    const d = SAVE.rebaseFish(g, state.c.day); G.ordersOf(g, rows); if (d && !state.isNew) toast(`One calendar now: the fishing is on the career's day, day ${state.c.day}.`); }
}
let stale = false;
function goStale() {
  if (stale) return; stale = true; stopAllLoops();
  if (PHONE) { if (PH) PH.lock('elsewhere'); return; }
  const d = document.createElement('div'); d.id = 'staleTab';
  d.innerHTML = '<div><h2>THIS GAME IS OPEN SOMEWHERE ELSE</h2><p>Your career was changed in another tab or window. This one has stopped so that the two do not write over each other.</p><button class="pk lg" id="staleGo">LOAD THE LATEST AND CARRY ON HERE</button></div>';
  document.body.appendChild(d); document.getElementById('staleGo').onclick = () => location.reload();
}
/** One save (save.js): the career, the fishing and the boats you built, under one day and one wallet. */
let fullTold = false;
function save() {
  if (stale) return;
  for (let i = 0; i < 4; i++) { const d0 = state.c.day; linkFish(); catchUp(); if (state.c.day === d0) break; } /* a meeting held without you takes a day, and the fishing lives through that day too before anything is written */
  riverSync();
  ensureBook(state.c, state.boatUid); noteBook(state.c); /* the boat's logbook: a rename, a swap or a repaint is written down on the day */
  const r = SAVE.write(localStorage, { career: state.c, fishing: state.fish, boats: state.boats }, state.rev, new Date().toISOString());
  if (r.stale) { goStale(); return; }
  if (r.ok) state.rev = r.rev; else if (r.full && !fullTold) { fullTold = true; toast('This device is out of room for the save. The game is still being kept the old way.'); }
  refreshHeader();
}
/** Two tabs on one save would write over each other. The tab that did not make the change stops, and offers to load what the other one wrote. */
addEventListener('storage', (e) => {
  if (stale || MENU.on || e.newValue === e.oldValue || !(e.key === SAVE.KEY || Object.values(SAVE.PARTS).includes(e.key))) return;
  goStale();
});
let saveT = null;
const autosave = () => { clearTimeout(saveT); saveT = setTimeout(() => { if (!MENU.on) save(); }, 150); };
for (const ev of ['click', 'change']) document.getElementById('app').addEventListener(ev, autosave);
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); /* a page brought back from the cache would hold a stale career */
const leave = (url) => { stopAllLoops(); if (!MENU.on) save(); location.href = url; };

function refreshHeader() {
  if (PHONE) { if (PH) PH.top(); return; }
  const f = fmtDate(state.c.day);
  document.getElementById('hdrDate').innerHTML = `DAY ${state.c.day}${clockOn() ? `<span class="dp-dot">&nbsp;· </span><span class="dp-clock">${hm(state.fish.hour)}</span>` : ''}<span class="dp-more"> · ${esc(f.short)} · ${esc(f.season)}</span>`;
  document.getElementById('hdrMoney').textContent = baht(state.c.money);
  { const n = unread(state.c), m = document.getElementById('navMail'); if (m) m.textContent = n ? ` ${n}` : ''; }
  const h = CH.ensure(state.c), evt = document.getElementById('hdrNext');
  if (h.cur) { evt.textContent = `CHAMP #${h.k + 1} LIVE`; evt.classList.add('urgent'); }
  else { const left = h.due - state.c.day; evt.textContent = left <= 0 ? 'CHAMP TODAY' : `CHAMP IN ${left}D`; evt.classList.toggle('urgent', left <= 0); }
}

function notifyReview(screen) {
  try { window.parent?.postMessage({ source: 'lt-app', event: 'screen', screen }, '*'); } catch (e) {}
}

function togglePierIdle() {
  state.pierIdle = !state.pierIdle;
  if (audio) {
    if (state.pierIdle) {
      audio.resume();
      const sp = C.buildSpec(state.c);
      audio.startPreview(sp, { crank: true });
      audio.updatePreview({ rpm: 920, throttle: 0.08, boost: 0, load: 0.05, torque: 10, speed: 0, immersion: 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut: false, launched: false, blown: false, stalled: false, crashed: false, slow: 1 }, sp);
    } else {
      audio.stopPreview({ off: true });
    }
  }
  toast(state.pierIdle ? 'Engine idling at the pier (920 RPM).' : 'Engine shut down.');
}

function setZenPier(on) { document.getElementById('app')?.classList.toggle('zen-pier', !!on); }

function stopAllLoops() {
  if (PHONE) { if (PH) PH.quiet(); return; }
  setZenPier(false);
  stopPierLoop();
  stopWorkshopLoop();
  stopRaceLoop();
  stopFishingLoop();
  if (onlineUI) onlineUI.hide();
  stopGarageLoop();
  stopMarketLoop();
  if (state.pierIdle && audio) { state.pierIdle = false; audio.stopPreview(); }
}

// B1/B3 keyboard shortcuts: Escape restores UI from Zen mode; Space launches Test Run in Workshop outside inputs
window.addEventListener('keydown', (e) => {
  if (MENU.on || PHONE) return;
  if (e.key === 'Escape' && document.getElementById('app')?.classList.contains('zen-pier')) {
    setZenPier(false); return;
  }
  const tag = e.target && e.target.tagName;
  if (curNav === 'workshop' && e.key === ' ' && !e.repeat && !document.getElementById('vRaceLive').classList.contains('on') && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(tag) && !document.getElementById('modalBackdrop')?.classList.contains('on')) {
    e.preventDefault();
    startRace('test');
  }
});

const waterInfo = (id) => waterById(id) || { basin: '' };
function renderJournal() {
  const host = document.getElementById('vJournal');
  const c = state.c, f = state.fish;
  const rows = state.species;
  const js = f.journal.species, caughtSet = new Set(Object.keys(js)), nCaught = caughtSet.size;
  const here = new Set(rows.length ? rows.filter((r) => r.basins.includes(waterInfo(f.water).basin)).map((r) => r.id) : []);
  let body = '';
  if (jTab === 'fish') {
    const q = jFind.trim().toLowerCase();
    const list = rows
      .filter(sp => (jFilter === 'caught' ? caughtSet.has(sp.id) : jFilter === 'unseen' ? !caughtSet.has(sp.id) : jFilter === 'here' ? here.has(sp.id) : jFilter === 'records' ? !!f.records[sp.id] : true) && (!q || (sp.en + ' ' + sp.sci + ' ' + (sp.th || '')).toLowerCase().includes(q)))
      .sort((a, b) => (caughtSet.has(b.id) ? 1 : 0) - (caughtSet.has(a.id) ? 1 : 0));
    const shown = list.slice(0, jShown);
    body = `
      <div class="panel cyb">
        <div class="row-between" style="flex-wrap:wrap;gap:6px">
          <div><b>ANGLER LOG</b> · ${nCaught} of ${rows.length} kinds caught${(() => { const rk = G.rankOf(nCaught), nx = G.nextMile(nCaught); return (rk ? ' · ' + esc(rk.name) : '') + (nx ? ` · at ${nx.n}: ${esc(nx.name)}, ${baht(nx.baht)}` : ''); })()}</div>
          <div class="seg">
            ${[['all', 'ALL'], ['caught', 'CAUGHT'], ['unseen', 'UNSEEN'], ['here', 'THIS RIVER'], ['records', 'RECORDS']].map(([k, l]) => `<button class="seg-btn ${jFilter === k ? 'on' : ''}" data-jf="${k}">${l}</button>`).join('')}
          </div>
        </div>
        <div class="bar-meter" style="margin-top:6px"><i class="pk" style="width:${Math.max(3, (nCaught / Math.max(1, rows.length)) * 100)}%"></i></div>
        <div style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="search" id="jFind" placeholder="find a fish by name" value="${esc(jFind)}" style="flex:1;min-width:140px"><span class="mut sec-txt">${list.length} shown here, ${list.filter((sp) => caughtSet.has(sp.id)).length} of them caught</span></div>
      </div>
      <div class="j-grid">
        ${shown.map(sp => {
          const got = caughtSet.has(sp.id);
          return `<div class="j-card ${got ? '' : 'un'}" data-sp="${sp.id}">
            <div class="j-pic" data-pic="${sp.id}"></div>
            <div style="font-size:10.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${got ? esc(sp.en) : '???'}</div>
            <div class="mut" style="font-size:9.5px;font-style:italic">${got ? `${js[sp.id].n} caught, best ${fishWt(js[sp.id].best.g)}` : esc(sp.sci)}</div>
          </div>`;
        }).join('')}
      </div>
      ${list.length > jShown ? `<button class="alt" id="jMore">MORE (${list.length - jShown} to go)</button>` : ''}`;
  } else if (jTab === 'records') {
    const r = Object.assign({ et: {}, top: 0, pitch: 0, blown: 0, purse: 0 }, c.rec); /* there is no record book until the first race */
    body = `
      <div class="grid-2">
        <div class="panel hot">
          <h3>RACING RECORDS <small><button class="sm ghost" id="jOpenLog">BOAT LOGBOOK →</button></small></h3>
          <table class="tbl">
            <tr><td>100 m Best ET</td><td class="r"><b>${r.et[100] ? r.et[100].toFixed(3) + ' s' : '-'}</b></td></tr>
            <tr><td>200 m Best ET</td><td class="r"><b>${r.et[200] ? r.et[200].toFixed(3) + ' s' : '-'}</b></td></tr>
            <tr><td>Top Speed</td><td class="r"><b>${r.top} km/h</b></td></tr>
            <tr><td>Steepest Pitch</td><td class="r">${r.pitch}°</td></tr>
            <tr><td>Biggest Day</td><td class="r yel">${baht(r.purse)}</td></tr>
            <tr><td>Engines Blown</td><td class="r bad">${r.blown}</td></tr>
            <tr><td>Lantern Cups</td><td class="r yel">${c.cups || 0}</td></tr>
          </table>
        </div>
        <div class="panel cyb">
          <h3>FISHING RECORDS</h3>
          <table class="tbl">
            <tr><td>Kinds Caught</td><td class="r"><b>${nCaught} / ${rows.length}</b></td></tr>
            <tr><td>Total Landed</td><td class="r">${f.stats.caught}</td></tr>
            <tr><td>Released</td><td class="r">${f.stats.released}</td></tr>
            <tr><td>Recaptures</td><td class="r cy">${f.stats.recaptures}</td></tr>
            <tr><td>Market Earnings</td><td class="r yel">${baht(f.stats.sold)}</td></tr>
            <tr><td>Orders Filled</td><td class="r">${f.stats.orders || 0}</td></tr>
            <tr><td>Matches Fished</td><td class="r">${f.matches.length}${f.matches.filter((m) => m.place === 1).length ? ', ' + f.matches.filter((m) => m.place === 1).length + ' won' : ''}</td></tr>
            ${Object.entries(f.records).filter(([k]) => !k.startsWith('match:')).sort((a, b) => b[1].g - a[1].g).slice(0, 6).map(([k, r]) => `<tr><td>${esc(state.speciesById[k] ? state.speciesById[k].en : k)}</td><td class="r">${fishWt(r.g)}</td></tr>`).join('')}
          </table>
        </div>
      </div>`;
  } else {
    body = `<div class="panel"><h3>CAREER LOG &amp; RIVER GAZETTE</h3>
      <div style="margin-bottom:6px;display:flex;gap:6px;flex-wrap:wrap">
        <button class="sm alt" id="jOpenLog2">OPEN BOAT LOGBOOK</button>
        <button class="sm ghost" id="jOpenGaz">OPEN RIVER GAZETTE</button>
      </div>
      ${[...c.log].reverse().map(line => line.includes('RIVER GAZETTE') ? `<div class="gaz" style="margin:5px 0"><small>THE RIVER GAZETTE</small>${esc(line.replace(/^\s*RIVER GAZETTE:\s*/, '').replace(/^"|"$/g, ''))}</div>` : `<div style="padding:4px 0;border-top:1px solid #ffffff12;font-size:11.5px">${esc(line)}</div>`).join('')}
    </div>`;
  }

  host.innerHTML = `<div class="race-hub-bg"><div class="pad" style="display:flex;flex-direction:column;gap:8px;padding-bottom:24px">
    <div class="seg">
      <button class="seg-btn ${jTab === 'fish' ? 'on' : ''}" data-jt="fish">FISH CATALOGUE (${rows.length})</button>
      <button class="seg-btn ${jTab === 'records' ? 'on' : ''}" data-jt="records">RECORDS</button>
      <button class="seg-btn ${jTab === 'log' ? 'on' : ''}" data-jt="log">CAREER LOG &amp; GAZETTE</button>
    </div>
    ${body}
  </div></div>`;

  host.querySelectorAll('[data-pic]').forEach(el => el.appendChild(fishThumb(state.fish, state.speciesById[el.dataset.pic])));
  host.querySelectorAll('[data-jt]').forEach(b => b.onclick = () => { jTab = b.dataset.jt; renderJournal(); });
  host.querySelectorAll('[data-jf]').forEach(b => b.onclick = () => { jFilter = b.dataset.jf; jShown = 48; renderJournal(); });
  host.querySelector('#jMore')?.addEventListener('click', () => { jShown += 96; renderJournal(); });
  const jf = host.querySelector('#jFind'); if (jf) jf.onchange = () => { jFind = jf.value; jShown = 48; renderJournal(); };
  host.querySelectorAll('[data-sp]').forEach(el => el.onclick = () => openSpeciesCard(ctxApp, el.dataset.sp));
  host.querySelector('#jOpenLog')?.addEventListener('click', () => openLogbook(ctxApp));
  host.querySelector('#jOpenLog2')?.addEventListener('click', () => openLogbook(ctxApp));
  host.querySelector('#jOpenGaz')?.addEventListener('click', () => openGazette(ctxApp));
}

function openSettings() {
  openModal(`
    <div class="row-between"><h2>SETTINGS, AUDIO &amp; LAB</h2><button class="sm ghost" id="stClose">CLOSE</button></div>
    <div class="panel" style="padding:8px">
      <h3>GAMEPLAY</h3>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px">
        <input type="checkbox" id="stStruct" ${state.c.structural ? 'checked' : ''}>
        <span><b>Structural Failure</b> — hulls, shafts and propellers take load damage</span>
      </label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;margin-top:6px">
        <input type="checkbox" id="stHeat" ${state.c.heat ? 'checked' : ''}>
        <span><b>Engine Heat</b> — an engine asked for more than its cooling was built for runs hot, loses power, wears, and in the end cooks. In the career and in free-build. Cooling is in the workshop's ENGINE tab.</span>
      </label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;margin-top:6px">
        <input type="checkbox" id="stClock" ${clockOn() ? 'checked' : ''}>
        <span><b>Test runs take time</b> (an experiment): each finished test run takes half an hour, in the career and in free-build. The light, the sky and the fishing follow. Remembered on this device.</span>
      </label>
    </div>
    <div class="panel" style="padding:8px">
      <h3>PICTURE</h3>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px">
        <input type="checkbox" id="stLow" ${lowPicture() ? 'checked' : ''}>
        <span><b>Low resolution</b>: the old, chunkier picture, for a phone or PC that stutters. Remembered on this device; a race takes it up from the next one.</span>
      </label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;margin-top:6px">
        <input type="checkbox" id="stSmk" ${smokeOn() ? 'checked' : ''}>
        <span><b>Real smoke and flames</b>: worked out as hot gas in moving air. Only a picture: no race goes differently. If races stutter, turn it off. Remembered on this device.</span>
      </label>
    </div>
    <div class="panel" style="padding:8px">
      <h3>SOUND</h3>
      <label class="row-between" style="font-size:11.5px"><span>Engines</span><input type="range" id="stEngV" min="0" max="1" step="0.05" value="${vols.engine}"></label>
      <label class="row-between" style="font-size:11.5px;margin-top:4px"><span>River &amp; Rain</span><input type="range" id="stAmbV" min="0" max="1" step="0.05" value="${vols.river}"></label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;margin-top:6px">
        <input type="checkbox" id="stSim" ${simulated() ? 'checked' : ''}>
        <span><b>Simulated engine</b>: your own engine worked out as gas going through its pipes. About twice the work for this device; if the sound crackles, turn it off. Remembered on this device.</span>
      </label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;margin-top:6px">
        <input type="checkbox" id="stRiv" ${rivalToo() ? 'checked' : ''} ${simulated() ? '' : 'disabled'}>
        <span><b>And the boat beside you</b>: the same for your rival's engine. Half as much work again.</span>
      </label>
    </div>
    <div class="panel" style="padding:8px">
      <h3>SAVE PROTECTION</h3>
      <div class="mut sec-txt">One save, <code>longtail.save.v2</code>, kept on this device after every action: the career, the fishing and the boats you built, on one day and one wallet. It is at save number ${state.rev}. The three older keys are still written as copies, so the old career screen, the garage and the fishing page keep working; what they change is taken in when you come back. The saves from before were copied to <code>longtail.backup.*</code> first. If the game is open in two tabs, the one that did not make the last change stops.</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
        <button class="sm alt" id="stExport">SAVE TO A FILE</button>
        <button class="sm ghost" id="stImport">LOAD FROM A FILE</button>
        <input type="file" id="stFile" accept=".json,application/json" style="display:none">
      </div>
      <div class="mut sec-txt" style="margin-top:4px">A file carries the whole game to another device or browser. Your online name stays with the device.</div>
    </div>
    <div class="panel" style="padding:8px">
      <h3>DIAGNOSTICS &amp; EXTRAS</h3>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        <button class="sm pk" id="stFree">FREE-BUILD SANDBOX</button>
        <button class="sm pk" id="stOnline">ONLINE</button>
        <a class="btn sm alt" href="../bench.html" target="_blank">OPEN ACOUSTIC BENCH ↗</a>
        <a class="btn sm ghost" href="../garage.html" target="_blank">THE OLD CAREER SCREEN ↗</a>
        <button class="sm ghost" id="stDet">DETERMINISM HASHES</button>
      </div>
      <div class="mut sec-txt" style="margin-top:6px">Baseline frozen hashes: <code>c7c083ca 6fc86e90 ed8e6e5a 7928249e</code></div>
    </div>
  `);
  document.getElementById('stClose').onclick = closeModal;
  document.getElementById('stFree').onclick = () => openFreebuild();
  document.getElementById('stOnline').onclick = () => go('online');
  document.getElementById('stExport').onclick = exportSave;
  document.getElementById('stImport').onclick = () => document.getElementById('stFile').click();
  document.getElementById('stFile').onchange = (e) => { const file = e.target.files && e.target.files[0]; if (file) file.text().then(importSave, () => toast('That file could not be read.')); };
  document.getElementById('stStruct').onchange = (e) => { state.c.structural = e.target.checked; save(); toast(`Structural failure ${e.target.checked ? 'ON' : 'OFF'}.`); };
  document.getElementById('stHeat').onchange = (e) => { state.c.heat = e.target.checked; save(); toast(`Engine heat ${e.target.checked ? 'ON' : 'OFF'}.`); };
  document.getElementById('stClock').onchange = (e) => { setClock(e.target.checked); refreshHeader(); if (curNav === 'pier') renderPier(document.getElementById('vPier'), ctxApp); else if (curNav === 'workshop') renderWorkshop(document.getElementById('vWorkshop'), ctxApp); else if (curNav === 'garage') go('garage'); toast(e.target.checked ? `Test runs take half an hour each. It is ${hm(state.fish.hour)}.` : 'Test runs take no time.'); };
  document.getElementById('stSmk').onchange = (e) => { setSmoke(e.target.checked); toast(`Real smoke: ${e.target.checked ? 'on' : 'off'}.`); };
  document.getElementById('stLow').onchange = (e) => { setLowPicture(e.target.checked); toast(`Picture: ${e.target.checked ? 'low' : 'full'} resolution.`); };
  wireVolume(document.getElementById('stEngV'), 'engine', ctxApp);
  wireVolume(document.getElementById('stAmbV'), 'river', ctxApp);
  document.getElementById('stRiv').onchange = (e) => { setRival(e.target.checked, ctxApp); toast(`Rival's simulated engine ${e.target.checked ? 'ON' : 'OFF'}.`); };
  document.getElementById('stSim').onchange = (e) => { setSimulated(e.target.checked, ctxApp); document.getElementById('stRiv').disabled = !e.target.checked; document.getElementById('stRiv').checked = rivalToo(); toast(`Simulated engine ${e.target.checked ? 'ON' : 'OFF'}.`); tryVolume('engine', ctxApp, e.target); };
  document.getElementById('stDet').onclick = () => toast('Baseline hashes: c7c083ca 6fc86e90 ed8e6e5a 7928249e');
}

// ---------------------------------------------------------------- the save as a file
function exportSave() {
  save(); const p = SAVE.pack({ career: state.c, fishing: state.fish, boats: state.boats }, state.rev, new Date().toISOString());
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([p.text], { type: 'application/json' }));
  a.href = url; a.download = `longtail-save-day${state.c.day}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(`Saved to a file: day ${state.c.day}, ${baht(state.c.money)}.`);
}
function importSave(text) {
  const r = SAVE.readFile(text, VALID); if (!r.ok) { toast(r.why); return; }
  const c = r.parts.career, nf = r.parts.fishing ? Object.keys(r.parts.fishing.journal.species).length : null;
  openModal(`<h2>LOAD THIS SAVE?</h2>
    <div class="panel hot" style="padding:8px"><b>${esc(c.name)}</b> · day ${c.day} · ${baht(c.money)}<div class="mut sec-txt">${nf === null ? 'No fishing in this file: the fishing on this device is kept.' : nf + ' kinds of fish in the journal'}${r.parts.boats ? ` · ${r.parts.boats.length} boats built` : ''}</div></div>
    <div class="mut sec-txt">It takes the place of the game on this device (${esc(state.c.name)}, day ${state.c.day}, ${baht(state.c.money)}). That game is copied to a backup first.</div>
    <div style="display:flex;gap:6px;margin-top:8px"><button class="pk" id="imGo">LOAD IT</button><button class="ghost" id="imNo">KEEP MY GAME</button></div>`, true);
  document.getElementById('imNo').onclick = closeModal;
  document.getElementById('imGo').onclick = () => {
    save(); const stamp = new Date().toISOString().replace(/[-:.]/g, ''); let raw = null; try { raw = localStorage.getItem(SAVE.KEY); } catch (e) { raw = null; }
    SAVE.backup(localStorage, SAVE.KEY, raw, stamp); SAVE.prune(localStorage, 2);
    const w = SAVE.write(localStorage, { career: c, fishing: r.parts.fishing || state.fish, boats: r.parts.boats || state.boats }, state.rev, new Date().toISOString());
    if (!w.ok) { toast(w.stale ? 'The game changed in another tab. Reload and try again.' : 'This device has no room for that save.'); closeModal(); return; }
    stale = true; location.reload(); /* nothing more is written from this page: the next one reads the file's game */
  };
}

// ---------------------------------------------------------------- online: the same river, other people's boats. The judge (mp-server.mjs) runs every race; nothing here touches the career.
let onlineUI = null;
function boatStats(s) { // the boat settled on flat water, as the garage describes it
  let rest = null; try { rest = createRace({ specs: [s, s], distance: 100, seed: 1, chop: 0 }).boats[0]; } catch (e) { rest = null; }
  const M = s.hullMass + s.engineMass + s.driverMass + (s.ballast || 0), kw = s.engineKw * (1 + 0.85 * s.boostBar), warn = [];
  if (rest) { if (rest.status) warn.push('at rest: ' + rest.status); if (rest.restPitch / DEG > 6) warn.push('sits very bow-high'); if (rest.restPitch / DEG < -3) warn.push('sits bow-down'); }
  return `All-up mass ${M.toFixed(0)} kg   peak ${kw.toFixed(0)} kW (${(kw / M * 1000).toFixed(0)} kW/t)\n` + (rest ? `Static trim ${(rest.restPitch / DEG).toFixed(1)} deg\n` : '')
    + `Prop: no-slip speed at redline ${(s.propPitch * s.redline / 60 / (s.gearRatio || 1) * 3.6).toFixed(0)} km/h` + (warn.length ? '\n! ' + warn.join('\n! ') : '');
}
const onlineEnv = { stats: boatStats, getSpec: () => fbSpec('career'), boats: () => fbBoats(),
  handle: () => { try { return localStorage.getItem('longtail.handle') || ''; } catch (e) { return ''; } },
  addBoat: (spec) => { let name = String(spec.name || 'Won boat').slice(0, 24), n = 2; while (state.boats.some((b) => b.name === name) || PRESETS.some((p) => p.name === name)) name = String(spec.name || 'Won boat').slice(0, 21) + ' ' + n++; state.boats.push({ name, spec: Object.assign(clone(PRESETS[1]), clone(spec), { name }) }); save(); return name; } };
function showOnline() {
  const host = document.getElementById('vOnline');
  if (!onlineUI) {
    host.innerHTML = '<div class="race-hub-bg"><div class="pad" id="olPad" style="padding-bottom:24px"></div></div>';
    onlineUI = initOnlineUI({ shell: true, host: host.querySelector('#olPad'), ...onlineEnv,
      back: () => go('pier'), race: (meet) => startRace(meet.watch ? 'spectator' : 'player', { online: meet }),
      words: { now: 'Your career boat', built: 'Or pick a boat you built in free-build.', take: 'ADD IT TO MY BOATS', takeNote: 'You can add them to the boats you built, race them in free-build, and see how they were made.', taken: 'is with the boats you built (free-build).' } });
  }
  onlineUI.show();
}

// ---------------------------------------------------------------- free-build: any two boats, the same river, no bills
const clone = (x) => JSON.parse(JSON.stringify(x));
const FB = { you: 'bench', opp: 'diesel', distance: 0, chop: 0, n: 0 }; /* the boat on the bench, over the distance and on the water the bench is set to, until told otherwise */
const fbBoats = () => state.boats;
function fbSpec(key) {
  if (key === 'bench') { const b = clone(garageBench()); b.name = b.name.replace(/ \*$/, ''); return b; }
  if (key === 'career') { const sp = clone(C.buildSpec(state.c)); sp.name = state.c.name; if (!sp.livery) sp.livery = clone(PRESETS[1].livery); return sp; }
  if (key.startsWith('mine:')) { const b = fbBoats().find((q) => 'mine:' + q.name === key); return b ? Object.assign(clone(PRESETS[1]), clone(b.spec), { name: b.name }) : null; }
  const p = PRESETS.find((q) => q.key === key); return p ? clone(p) : null;
}
function openFreebuild() {
  const lib = fbBoats(); if (!fbSpec(FB.you)) FB.you = 'bench'; if (!FB.distance) { garageBench(); const r = garageRiver(); FB.distance = r.distance; FB.chop = r.chop; } if (FB.opp !== 'none' && !fbSpec(FB.opp)) FB.opp = 'diesel';
  const opts = (cur) => `<option value="bench" ${cur === 'bench' ? 'selected' : ''}>On the bench: ${esc(fbSpec('bench').name)}</option><option value="career" ${cur === 'career' ? 'selected' : ''}>Your career boat: ${esc(state.c.name)}</option><optgroup label="Boats you built">${lib.slice().reverse().map((b) => `<option value="mine:${esc(b.name)}" ${cur === 'mine:' + b.name ? 'selected' : ''}>${esc(b.name)}</option>`).join('') || '<option disabled>none saved yet</option>'}</optgroup><optgroup label="The river's boats">${PRESETS.map((p) => `<option value="${p.key}" ${cur === p.key ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`;
  const line = (sp) => `${Math.round(sp.engineKw * (1 + 0.85 * (sp.boostBar || 0)))} kW · ${Math.round(sp.hullMass)} kg hull`;
  const a = fbSpec(FB.you), b = fbSpec(FB.opp), bench = garageBench(), was = document.getElementById('modalBackdrop').classList.contains('on') && document.querySelector('#fbList .bt-list'), at = was ? was.scrollTop : 0;
  openModal(`
    <div class="row-between"><h2>FREE-BUILD</h2><button class="sm ghost" id="fbClose">CLOSE</button></div>
    <div class="mut sec-txt">Build any boat you like, from every part and every number, at no cost. Nothing here touches your career.${clockOn() ? ` <b class="cy" id="fbClock">Free-build clock: ${stamp(freeAt()).toLowerCase()}.</b> Each finished run takes half an hour here, and none in your career.` : ''}</div>
    <div class="panel hot" style="padding:8px">
      <button class="pk lg" id="fbGarage" style="width:100%">OPEN THE GARAGE →</button>
      <div class="mut sec-txt" style="margin-top:5px;text-align:center">On the bench: <b class="yel">${esc(bench.name.replace(/ \*$/, ''))}</b> · ${line(bench)}</div>
      <h3 style="margin-top:10px">OR TAKE ONE OF YOURS IN <small>${lib.length ? `${lib.length} saved` : 'none saved yet'}</small></h3>
      <div id="fbList" class="bt"></div>
    </div>
    <div class="panel" style="padding:8px">
      <h3>QUICK RACE <small>any two boats, as they are</small></h3>
      <div class="grid-2" style="gap:6px">
        <label><span class="mut" style="font-size:9.5px">YOU DRIVE</span><select id="fbYou" style="width:100%">${opts(FB.you)}</select><div class="mut sec-txt">${line(a)}</div></label>
        <label><span class="mut" style="font-size:9.5px">AGAINST</span><select id="fbOpp" style="width:100%"><option value="none" ${b ? '' : 'selected'}>Nobody: the river to yourself</option>${opts(FB.opp)}</select><div class="mut sec-txt">${b ? line(b) : 'An empty lane'}</div></label>
      </div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin-top:6px"><span class="mut" style="font-size:10px">DISTANCE</span>${DISTANCES.map((d) => `<button class="sm ${FB.distance === d ? 'pk on' : 'ghost'}" data-fbd="${d}">${d} m</button>`).join('')}
        <span class="mut" style="font-size:10px;margin-left:8px">WATER</span>${[[0.3, 'GLASSY'], [1, 'LIGHT CHOP'], [1.6, 'CHOPPY'], [2.4, 'ROUGH']].map(([v, l]) => `<button class="sm ${FB.chop === v ? 'pk on' : 'ghost'}" data-fbc="${v}">${l}</button>`).join('')}
        <button class="alt" id="fbRace" style="margin-left:auto">${b ? 'RACE' : 'RUN'} →</button></div>
    </div>`);
  const toGarage = (spec) => go('garage', { spec }); /* the garage is a screen of the shell now; with no boat given it opens on what was last on the bench */
  document.getElementById('fbClose').onclick = closeModal;
  document.getElementById('fbYou').onchange = (e) => { FB.you = e.target.value; openFreebuild(); };
  document.getElementById('fbOpp').onchange = (e) => { FB.opp = e.target.value; openFreebuild(); };
  document.querySelectorAll('[data-fbd]').forEach((x) => x.onclick = () => { FB.distance = +x.dataset.fbd; openFreebuild(); });
  document.querySelectorAll('[data-fbc]').forEach((x) => x.onclick = () => { FB.chop = +x.dataset.fbc; openFreebuild(); });
  document.getElementById('fbRace').onclick = () => { FB.n++; startRace('player', { free: { a: fbSpec(FB.you), b: fbSpec(FB.opp) || fbSpec(FB.you), solo: FB.opp === 'none', distance: FB.distance, chop: FB.chop, seed: (FB.n * 7919 + (Date.now() & 0xffff)) >>> 0 } }); };
  document.getElementById('fbGarage').onclick = () => toGarage(null);
  mountBoats(document.getElementById('fbList'), ctxApp, { fresh: !was, pick: (key) => toGarage(fbSpec(key)), gone: () => openFreebuild() }); document.querySelector('#fbList .bt-list').scrollTop = at;
}

function go(screen, opts = {}) {
  if (PHONE) { ctxApp.go(screen, opts); return; }
  stopAllLoops();
  closeModal();
  document.getElementById('vRaceLive').classList.remove('on');
  document.getElementById('vFishLive').classList.remove('on');
  curNav = screen;
  document.querySelectorAll('#mainNav .nav-btn').forEach(b => b.classList.toggle('on', b.dataset.nav === screen));
  document.querySelectorAll('#viewHost .view').forEach(v => v.classList.remove('on'));
  refreshHeader();

  if (screen === 'pier') {
    document.getElementById('vPier').classList.add('on');
    renderPier(document.getElementById('vPier'), ctxApp);
    notifyReview('pier');
  } else if (screen === 'workshop') {
    if (opts.tab) state.wsTab = opts.tab;
    document.getElementById('vWorkshop').classList.add('on');
    renderWorkshop(document.getElementById('vWorkshop'), ctxApp);
    notifyReview('workshop');
  } else if (screen === 'race') {
    if (opts.mainTab || opts.view || opts.draw) setBracketState(opts);
    document.getElementById('vRace').classList.add('on');
    renderBracket(document.getElementById('vRace'), ctxApp);
    notifyReview('race');
  } else if (screen === 'shops') {
    if (opts.cat) state.wsCat = opts.cat;
    setShops(opts);
    document.getElementById('vShops').classList.add('on');
    renderShops(document.getElementById('vShops'), ctxApp);
    notifyReview('shops');
  } else if (screen === 'fishing') {
    document.getElementById('vFishing').classList.add('on');
    renderFishingPrep(document.getElementById('vFishing'), ctxApp);
    if (opts.drawer) openFishDrawer(opts.drawer, ctxApp);
    notifyReview('fishing');
  } else if (screen === 'garage') {
    if (opts.spec) garageSetSpec(opts.spec);
    document.getElementById('vGarage').classList.add('on');
    renderGarage(document.getElementById('vGarage'), ctxApp);
    notifyReview('garage');
  } else if (screen === 'online') {
    document.getElementById('vOnline').classList.add('on');
    showOnline();
    notifyReview('online');
  } else if (screen === 'journal') {
    document.getElementById('vJournal').classList.add('on');
    renderJournal();
    notifyReview('journal');
  }
}

function startRace(mode = 'spectator', opts = {}) {
  if (mode === 'test' && !opts.shake && !mayRace({ d: state.c.testDist, c: state.c, ctx: ctxApp, start: () => startRace('test', { shake: true }) })) return; // in the career the long ones have to be earned; free-build is free
  if (mode === 'test' && !opts.sure && clockOn() && after(careerAt(state)).day > state.c.day) { confirmAdvanceDay('Testing past midnight', () => startRace('test', { ...opts, sure: true }), ctxApp, 'NOT TONIGHT'); return; } /* it asks only when something booked for today would be missed */
  stopAllLoops();
  closeModal();
  if (PHONE) { PH.race(mode, opts); return; }
  document.getElementById('vFishLive').classList.remove('on');
  launchLiveRace(document.getElementById('vRaceLive'), ctxApp, mode, opts);
}

const ctxApp = {
  state,
  get scenery() { return scenery; },
  getAudio: () => audio,
  go, startRace, openModal, closeModal, refreshHeader, toast, save, catchUp, leave, openFreebuild: () => openFreebuild(), boatSpec: (key) => fbSpec(key), curNav: () => curNav,
  togglePierIdle, setZenPier, notifyReview,
  openGazette: () => openGazette(ctxApp),
  openLogbook: (forceReturn) => openLogbook(ctxApp, forceReturn),
  openTeam: (id) => openTeamProfile(id, ctxApp),
  rerenderBracket: () => PHONE ? (save(), PH.redraw()) : renderBracket(document.getElementById('vRace'), ctxApp),
};

startRadio(ctxApp, raceEar);

if (!PHONE) {
document.getElementById('btnHome').onclick = () => go('pier');
document.getElementById('hdrNext').onclick = () => go('race', { view: 'bracket' });
document.getElementById('btnSettings').onclick = openSettings;
document.getElementById('btnFreebuild').onclick = () => openFreebuild();
document.getElementById('btnOnline').onclick = () => go('online');
document.getElementById('btnRadio').onclick = () => openRadio(ctxApp);
document.getElementById('btnMenu').onclick = () => leave('app.html#menu');
document.querySelectorAll('#mainNav .nav-btn').forEach(b => b.onclick = () => go(b.dataset.nav));
}

// ---------------------------------------------------------------- the main menu: the pier with the interface put away
function showMenu() {
  MENU.on = true; go('pier'); setZenPier(true);
  const c = state.c, m = document.createElement('div'); m.id = 'mainMenu';
  m.innerHTML = `<div class="mm-box">
    <h1><img src="art/logo.png" width="1120" height="457" alt="LONG/TAIL"></h1>
    <div class="mm-sub">${state.isNew ? 'A longtail, a river, and ten thousand baht.' : `${esc(c.name)} · day ${c.day} · ${baht(c.money)}`}</div>
    <button class="pk lg" data-mm="career">${state.isNew ? 'START A CAREER' : 'CONTINUE CAREER'}</button>
    <button class="alt" data-mm="online">ONLINE<small>race other people's boats</small></button>
    <button class="alt" data-mm="sandbox">FREE-BUILD SANDBOX<small>any boat, no bills</small></button>
    <button class="ghost" data-mm="fishing">GO FISHING<small>sixteen waters, 840 kinds of fish</small></button>
    <div class="mm-row"><button class="ghost sm" data-mm="drivers">DRIVERS</button><button class="ghost sm" data-mm="bench">AUDIO BENCH</button><button class="ghost sm" data-mm="credits">CREDITS</button><button class="ghost sm" data-mm="idle">ENGINE: IDLE</button></div>
  </div>`;
  document.body.appendChild(m);
  m.addEventListener('click', (e) => { const b = e.target.closest('[data-mm]'); if (!b) return; const k = b.dataset.mm;
    if (k === 'idle') { togglePierIdle(); b.textContent = state.pierIdle ? 'ENGINE: OFF' : 'ENGINE: IDLE'; return; }
    if (k === 'career' || k === 'fishing' || k === 'sandbox' || k === 'online') { if (state.pierIdle) togglePierIdle(); m.remove(); MENU.on = false; try { history.replaceState(null, '', location.pathname); } catch (x) { /* fine */ } setZenPier(false); if (state.isNew) save(); /* a new career: the shops and the factories are set up before the pier is first drawn */ go('pier'); resumeCatch(ctxApp); if (state.isNew) { state.isNew = false; toast('Day 1. Uncle Lek hands you the keys to the family boat and 10,000 baht.'); } save(); if (k === 'fishing') go('fishing'); else if (k === 'online') go('online'); else if (k === 'sandbox') openFreebuild(); return; }
    stopAllLoops(); location.href = { bench: '../bench.html', credits: '../fishing/credits.html', drivers: '../drivers.html?river=career' }[k]; });
}
addEventListener('hashchange', () => { if (location.hash === '#menu' && !MENU.on) location.reload(); });

/** A challenge link (app.html#c=...) opens straight into the garage with the challenge on the table. */
function takeChallenge() { const ch = readChallenge(location.hash); if (!ch) return false; garageSetChallenge(ch); if (PHONE) PH.challenge(ch); else go('garage'); return true; }
addEventListener('hashchange', () => { if (!MENU.on && /c=/.test(location.hash)) takeChallenge(); });

/** Leaving the front page, for wherever: the career begins or goes on, and is saved from here on. enter: before the next page is drawn. entered: after. */
const enter = () => { if (!MENU.on) return; MENU.on = false; if (state.isNew) save(); };
const entered = () => { resumeCatch(ctxApp); if (state.isNew) { state.isNew = false; toast('Day 1. Uncle Lek hands you the keys to the family boat and 10,000 baht.'); } save(); };
const phoneUp = PHONE ? scened.then(() => import('./phone/shell.js')).then((m) => m.load({ state, ctxApp, enter, entered, leave, exportSave, importSave, online: onlineEnv })).then((p) => { PH = p; if (!MENU.on && takeChallenge()) return; PH.start(MENU.on ? 'menu' : ''); PH.soundCheck(); }) : null;
if (PHONE) phoneUp.catch((e) => { console.error('phone shell', e); document.getElementById('page').innerHTML = '<p style="padding:16px">The game did not load. <a href="app.html" style="color:#19e3ff">Try again</a></p>'; });
else if (MENU.on) showMenu(); else if (!takeChallenge()) go('pier');

/** A window made narrow, or wide again, is given the other shell. It waits for a race to finish, a fish to be landed and a word to be typed. */
let turnT = 0;
const turn = () => { clearTimeout(turnT); if (!window.ltPhone || window.ltPhone() === PHONE) return; turnT = setTimeout(() => {
  if (window.ltPhone() === PHONE) return; const f = document.activeElement, live = ['vRaceLive', 'vFishLive'].some((id) => { const el = document.getElementById(id); return el && el.classList.contains('on'); });
  if (live || document.querySelector('.fab') || (f && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName))) { turn(); return; }
  if (!MENU.on) save(); if (!stale) location.reload(); }, 900); };
addEventListener('resize', turn);
