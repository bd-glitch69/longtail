// Screen 6: FISHING. The bank (prep) and the fullscreen swim, run on the real fishing game: the same save (longtail-fishing), the same
// rules (fishing/src/game.js) and the same water (fishing/src/swim.js) as the fishing page. No rules live here.
import { WATERS, BASINS, waterById, dateOf, MONTHS } from '../fishing/src/world.js';
import { RODS, REELS, LINES, HOOKS, FLOATS, WEIGHTS, BAITS, NET, kitOf } from '../fishing/src/tackle.js';
import { step as swimStep, DT, feed as swFeed } from '../fishing/src/swim.js';
import { individual } from '../fishing/src/fish.js';
import { speciesIn } from '../fishing/src/pop.js';
import { kindOf, weightG } from '../fishing/src/catalogue.js';
import * as G from '../fishing/src/game.js';
import * as R from '../fishing/src/render.js';
import * as SND from '../fishing/src/sound.js';
import { baht, esc } from './state.js';
/** A phone has one sound switch for the whole game (MORE). Here on a PC the water has its own. */
const offOnPhone = () => { try { return document.documentElement.classList.contains('phone') && localStorage.getItem('longtail.mute') === '1'; } catch (e) { return false; } };

let shopTab = 'rods';
let s = null, match = null, card = null, app = null;   // the open session, the match being fished, the catch waiting for its answer
const queue = [], splashes = [];
let raf = null, lastNow = 0, acc = 0, speed = 1, zoom = true, sayText = '', sayUntil = 0, calm = 0, pecks = 0, twitch = 0, lastX = 0, cropObjX = 0;
const inp = { rod: 0, reel: false, cast: false, net: false, clutch: 0.35 };
const SPEEDS = [1, 8, 30];
const kg = (gr) => gr < 10 ? gr.toFixed(1) + ' g' : gr < 1000 ? gr.toFixed(0) + ' g' : (gr / 1000).toFixed(2) + ' kg';
const when = (day) => { const d = dateOf(day); return `${d.dom} ${MONTHS[d.month - 1]}, year ${d.year}`; };
const hm = (h) => `${String(h | 0).padStart(2, '0')}:${String((h % 1) * 60 | 0).padStart(2, '0')}`;
const say = (t, sec = 3) => { sayText = t; sayUntil = performance.now() + sec * 1000; };
const modalOn = () => !!document.getElementById('modalBackdrop')?.classList.contains('on');
const live = () => !!document.getElementById('vFishLive')?.classList.contains('on');

function releaseAllInputs() { inp.cast = false; inp.reel = false; inp.rod = 0; inp.net = false; }
window.addEventListener('blur', releaseAllInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAllInputs(); });

/** Is a session open? While one is, days that pass at the races stay owed. */
export const fishBusy = () => !!s;
/** Called before every save: a page reloaded in the middle of a session comes back at the hour it had reached. */
export function fishBeforeSave(g) { if (s) g.hour = s.hour < s.hour0 - 0.01 ? 23.9 : s.hour; }
/** Sprites that exist are drawn from their sheets; the rest are drawn by hand, as on the fishing page. */
export async function loadSprites() { try { const m = await fetch('../fishing/sprites/manifest.json').then((r) => r.json()); for (const q of m.sprites) if (q.have) R.drawn[q.id] = true; } catch (e) { /* no manifest */ } }

function stopLoop() { releaseAllInputs(); if (raf) { cancelAnimationFrame(raf); raf = null; } }
function packUp(g) { if (!s) return; g.hour = s.hour < s.hour0 - 0.01 ? 23.9 : s.hour; s = null; SND.mute(true); }
/** Leaving the fishing screen for another: the rod comes in. A match walked out of is settled on what was caught. */
export function stopFishingLoop() {
  stopLoop(); if (!app) return; const g = app.state.fish;
  if (card) { const c = card; card = null; G.enterCatch(g, c, app.state.speciesById, 'release'); } g.bank = null; queue.length = 0;
  if (match && s) { G.settleMatch(g, match.m, match.field, { best: match.best, n: match.n }, app.state.speciesById); } match = null;
  packUp(g); document.getElementById('vFishLive')?.classList.remove('on');
}

function plate(f, sp, w = 240, h = 100) { // the fish in its own water, as the fishing page paints it
  const big = w >= 200; if (big) { w >>= 1; h >>= 1; } const c = document.createElement('canvas'); c.width = w; c.height = h; c.style.cssText = 'width:100%;image-rendering:pixelated;display:block'; const x = c.getContext('2d'), bed = sp.zone === 'bed', top = sp.zone === 'surface';
  const paint = () => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top ? '#2f9a8c' : '#1c6f68'); gr.addColorStop(1, bed ? '#0c2a2c' : '#0a2c33'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    let q = 9; for (let i = 0; i < sp.id.length; i++) q = Math.imul(q ^ sp.id.charCodeAt(i), 2654435761) >>> 0;
    const gy = h - (bed ? 9 : 5); x.fillStyle = sp.flow > 0.5 ? '#6a6a66' : '#5a4a32'; x.fillRect(0, gy, w, h - gy); x.fillStyle = sp.flow > 0.5 ? '#8a8a84' : '#7a6644'; for (let i = 0; i < w; i += 3) if ((q >> (i % 23)) & 1) x.fillRect(i, gy + ((i * 7) % 3), 2, 1);
    if (sp.cover > 0.4) for (let i = 0; i < 5; i++) { const wx = (q >>> (i * 5)) % w, wh = 8 + (q >>> (i * 3)) % (h * 0.4); x.fillStyle = i % 2 ? '#2f7a4a' : '#3f9a5a'; for (let k = 0; k < wh; k++) x.fillRect(wx + Math.round(Math.sin(k * 0.35 + i) * 1.5), gy - k, 1, 1); }
    R.drawFish(x, w / 2, bed ? gy - h * 0.2 : top ? h * 0.36 : h * 0.46, w * (sp.shape === 'eel' || sp.shape === 'halfbeak' || sp.shape === 'snakehead' ? 0.8 : 0.66), 1, sp, f.look, 1); };
  paint(); R.whenSprite(sp.id, paint); return c;
}
const nameLine = (sp) => `${sp.th && sp.th !== sp.sci ? esc(sp.th) + ' · ' : ''}${sp.en === sp.sci ? esc(kindOf(sp)) + '; no English name on record' : '<i>' + esc(sp.sci) + '</i>'}`;

/** A kind's name inside a sentence. A scientific name keeps its capital. */
const lowName = (sp) => (sp.en === sp.sci ? sp.sci : sp.en.toLowerCase());
/** A fish that was on the bank when the game was closed is still on the bank. */
export function resumeCatch(ctxApp) { const g = ctxApp.state.fish; if (card || !g.bank || !g.bank.length || !ctxApp.state.species.length) return false; const L = g.bank.filter((c) => c && c.f && ctxApp.state.speciesById[c.f.sp]); if (!L.length) { g.bank = null; return false; } queue.length = 0; queue.push(...L.slice(1)); showCatch(ctxApp, L[0]); return true; }
// ---------------------------------------------------------------- a fish on the bank
function showCatch(ctxApp, c) {
  const { state, openModal, closeModal, toast } = ctxApp, g = state.fish, byId = state.speciesById, rows = state.species;
  const sp = byId[c.f.sp], f = c.f, env = s ? s.o.env : G.envNow(g), rule = G.ruling(g, sp, env, c.how), before = g.known[f.uid], small = f.cm <= 12 && !rule.mustRelease, isNew = !g.journal.species[sp.id]; card = c; releaseAllInputs(); g.bank = [c, ...queue]; ctxApp.save();
  openModal(`
    <div class="row-between" style="flex-wrap:wrap;gap:4px"><div><h2>${esc(sp.en)}</h2><div class="mut sec-txt">${nameLine(sp)} · ${esc(sp.taxFamily || '')}</div></div>
      ${isNew ? '<span class="tag yel">NEW TO YOUR JOURNAL</span>' : before ? '<span class="tag cy">OLD FRIEND</span>' : ''}</div>
    <div class="plate-box" id="ccPic"></div>
    <div class="ws-kpis">
      <div class="kpi-box"><small>Length</small><b>${f.cm.toFixed(1)} cm</b></div>
      <div class="kpi-box"><small>Weight</small><b>${kg(f.g)}</b></div>
      <div class="kpi-box"><small>Cond.</small><b>${f.cond > 1.06 ? 'FAT' : f.cond < 0.94 ? 'LEAN' : 'GOOD'}</b></div>
      <div class="kpi-box"><small>Market</small><b>${baht(Math.round(sp.priceKg * f.g / 1000))}</b></div>
    </div>
    <div class="mut sec-txt">Taken on ${c.how === 'net' ? 'the lift net' : c.how === 'pole' ? 'the pole' : c.how === 'trap' ? 'a trap' : 'a ' + esc(c.how) + ' rig'}${c.kit && c.kit.bait ? ', ' + esc((BAITS.find((b) => b.id === c.kit.bait) || { name: c.kit.bait }).name.toLowerCase()) : ''}${f.look.scar ? '. An old scar on the flank' : ''}${f.look.nick ? '. A nick in the tail' : ''}.</div>
    ${before ? `<div class="panel cyb" style="padding:6px 8px;font-size:11px">You know this fish. You have had it ${before.n === 1 ? 'once' : before.n + ' times'} before, first on ${when(before.first)}, when it measured ${before.cm} cm.</div>` : ''}
    ${rule.why.map((w) => `<div class="panel badb" style="padding:6px 8px;font-size:11px">${esc(w)}</div>`).join('')}
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="pk" id="ccRel" style="flex:1">RELEASE</button>
      ${rule.mustRelease ? '' : `<button class="alt" id="ccKeep" style="flex:1">KEEP (${baht(Math.round(sp.priceKg * f.g / 1000))} at market)</button>`}
      ${small ? '<button class="ghost" id="ccBait">KEEP AS LIVE BAIT</button>' : ''}
    </div>`, true);
  document.getElementById('ccPic').appendChild(plate(f, sp));
  const done = (choice) => { if (card !== c) return; const r = G.enterCatch(g, c, byId, choice); if (match && c.how !== 'trap' && sp.id === match.m.target) { match.n++; if (f.g > match.best) match.best = f.g; } card = null; g.bank = null; closeModal();
    SND.play(r.first || r.record ? 'record' : 'caught'); R.celebrate(r.first ? 90 : r.record || r.pb ? 40 : 12); if (r.mile) R.celebrate(200);
    const msg = r.mile ? `${r.count} kinds: you are a ${r.mile.name}. +${baht(r.mile.baht + r.bounty)}` : r.first ? `New: ${sp.en}. ${r.count} of ${rows.length}. +${baht(r.bounty)}` : r.record ? `A record ${lowName(sp)}: ${kg(f.g)}` : r.pb ? `Your best ${lowName(sp)}` : r.again ? 'An old friend.' : r.choice === 'release' ? 'Back it goes.' : r.choice === 'bait' ? 'Kept as live bait.' : 'In the keepnet.';
    toast(msg); say(msg, 4); ctxApp.save(); if (queue.length) showCatch(ctxApp, queue.shift()); else if (!live()) renderFishingPrep(document.getElementById('vFishing'), ctxApp); };
  document.getElementById('ccRel').onclick = () => done('release');
  document.getElementById('ccKeep')?.addEventListener('click', () => done('keep'));
  document.getElementById('ccBait')?.addEventListener('click', () => done('bait'));
}

/** A small picture of a kind for the journal grid: your best one if you have had it, a shadow if not. */
export function fishThumb(g, sp) { const j = g.journal.species[sp.id], c = plate(j ? individual(j.best.uid, sp, 1, j.best.cm) : individual(1, sp, 1), sp, 120, 50); if (!j) c.style.filter = 'brightness(0.22) saturate(0)'; return c; }
/** A page of the journal: what is known of the kind, and what you have had of it. */
export function openSpeciesCard(ctxApp, id) {
  const { state, openModal, closeModal } = ctxApp, g = state.fish, sp = state.speciesById[id]; if (!sp) return; const j = g.journal.species[sp.id], inf = new Set(sp.inferred || []), star = (f) => inf.has(f) ? '*' : '';
  const standing = { LC: 'least concern', NT: 'near threatened', VU: 'vulnerable', EN: 'endangered', CR: 'critically endangered', DD: 'too little known', NE: 'not assessed' }[sp.iucn] || 'not assessed';
  const lic = sp.licence === 'none' ? 'none needed' : (G.LICENCES.find((l) => l.id === sp.licence) || { name: sp.licence }).name;
  openModal(`
    <div class="row-between" style="flex-wrap:wrap;gap:4px"><div><h2>${j ? esc(sp.en) : '???'}</h2><div class="mut sec-txt">${nameLine(sp)} · ${esc(sp.taxFamily || '')}</div></div>
      <div style="display:flex;gap:6px;align-items:center">${j ? '' : '<span class="tag ora">NOT YET CAUGHT</span>'}<button class="sm ghost" id="scClose">CLOSE</button></div></div>
    <div class="plate-box" id="scPic"></div>
    <table class="tbl">
      <tr><td>Grows to</td><td class="r">${sp.maxCm} cm${star('maxCm')} (${kg(weightG(sp, sp.maxCm))}${star('lwA')}); usually ${sp.commonCm} cm${star('commonCm')}</td></tr>
      <tr><td>Lives</td><td class="r">${sp.zone === 'bed' ? 'on the bottom' : sp.zone === 'surface' ? 'at the surface' : 'in mid-water'}${star('zone')}, ${sp.depthM[0]} to ${sp.depthM[1]} m; ${esc(sp.waters.join(', '))}</td></tr>
      <tr><td>Rivers</td><td class="r">${sp.basins.map((b) => esc((BASINS.find((q) => q.id === b) || { name: b }).name)).join('; ')}</td></tr>
      <tr><td>Eats</td><td class="r">${esc(sp.diet.join(', '))}${star('diet')}; feeds ${sp.active === 'any' ? 'at any hour' : 'by ' + sp.active}${star('active')}</td></tr>
      <tr><td>Spawns</td><td class="r">${sp.spawnMonths.map((m) => MONTHS[m - 1].slice(0, 3)).join(' ')}${star('spawnMonths')}</td></tr>
      <tr><td>Standing</td><td class="r">${standing}${sp.native ? '' : '; introduced'}${sp.protected ? '; <b class="bad">protected, always released</b>' : ''}</td></tr>
      <tr><td>Permit</td><td class="r">${esc(lic)}</td></tr>
      ${j ? `<tr><td>Yours</td><td class="r">${j.n} caught, first on ${when(j.first)}; best ${kg(j.best.g)}, ${j.best.cm} cm${j.best.certified ? '' : ' (not certified)'}</td></tr>` : ''}
    </table>
    <div class="mut sec-txt">* worked out from its family, not known for this species.</div>`);
  const pic = plate(j ? individual(j.best.uid, sp, 1, j.best.cm) : individual(1, sp, 1), sp); if (!j) pic.style.filter = 'brightness(0.22) saturate(0)'; document.getElementById('scPic').appendChild(pic);
  document.getElementById('scClose').onclick = closeModal;
}

function bedSvg(swim) {
  const maxD = Math.max(...swim.bed.map(p => p[1])) + 0.5;
  const pts = swim.bed.map(([x, d]) => `${(x / swim.len * 100).toFixed(1)},${(d / maxD * 26).toFixed(1)}`).join(' ');
  return `<svg class="bed-svg" viewBox="0 0 100 28" preserveAspectRatio="none">
    <polygon points="0,28 0,${(swim.bed[0][1] / maxD * 26).toFixed(1)} ${pts} 100,28" fill="#4f4330" stroke="#99825d" stroke-width="0.8"/>
    ${(swim.snags || []).map(sn => `<rect x="${(sn.x / swim.len * 100 - 1).toFixed(1)}" y="14" width="2.5" height="12" fill="#2a2117"/>`).join('')}
  </svg>`;
}

// ---------------------------------------------------------------- the drawers: waters, tackle, shop, market, match
export function openFishDrawer(kind, ctxApp) {
  const { state, toast } = ctxApp;
  const g = state.fish, rows = state.species, byId = state.speciesById, curW = waterById(g.water);
  if (!rows.length) { toast('The fish list is still loading.'); return; }
  /* at the bank on a big screen it opens as a drawer under the river, with everything on show; on a phone, or with a line in the water, it is a sheet over the top */
  const drawer = () => (!live() && window.innerWidth >= 1000 && window.innerHeight > 460 ? document.getElementById('fishDrawer') : null);
  const mark = (k) => document.querySelectorAll('.fish-bank-bar [data-fd]').forEach((b) => b.classList.toggle('on', b.dataset.fd === k));
  const openModal = (html) => { const d = drawer(); if (!d) { ctxApp.openModal(html); return; } ctxApp.closeModal(); d.innerHTML = html; d.className = 'fish-drawer on k-' + kind; d.dataset.kind = kind; mark(kind); };
  const closeModal = () => { ctxApp.closeModal(); const d = document.getElementById('fishDrawer'); if (d) { d.innerHTML = ''; d.className = 'fish-drawer'; d.dataset.kind = ''; mark(''); } };
  const again = () => { ctxApp.save(); if (!live()) renderFishingPrep(document.getElementById('vFishing'), ctxApp, true); };
  const reopen = () => { again(); openFishDrawer(kind, ctxApp); };
  const head = (t, id) => `<div class="row-between"><h2>${t}</h2><div style="display:flex;gap:8px;align-items:center"><b class="yel">${baht(g.money)}</b><button class="sm ghost" id="${id}">CLOSE</button></div></div>`;

  if (kind === 'waters') {
    if (s) { toast('Pack up first.'); return; }
    const m = G.matchOf(g, rows), open = WATERS.filter(w => w.open && w.swims.length);
    openModal(`${head(`WATERS (${open.length})`, 'fwClose')}
      <div class="mut" style="font-size:10.5px">A trap stays at the water where you set it. A long journey is the night bus, and costs the day.</div>
      <div class="water-grid">
        ${open.map(w => {
          const here = w.id === g.water, kinds = speciesIn(w, rows), seen = kinds.filter((r) => g.journal.species[r.id]).length, fare = Math.max(w.fare, curW.fare), hrs = Math.max(w.hours, curW.hours);
          const trap = Object.entries(g.traps).find(([, v]) => v.water === w.id), ready = trap && g.day > trap[1].day, basin = BASINS.find(b => b.id === w.basin);
          return `<div class="water-card ${here ? 'here' : ''}">
            <div class="row-between"><b style="font-size:11px">${esc(w.name)}</b><span class="tag">${esc(w.kind)}</span></div>
            <div class="mut" style="font-size:9.5px">${esc(basin ? basin.name : w.basin)} · ${kinds.length} kinds, ${seen} in your journal${w.fee ? ` · Day ticket ${baht(w.fee)}` : ''}${m.water === w.id ? ' · <b class="yel">match venue, week ' + m.week + '</b>' : ''}</div>
            ${bedSvg(G.swimOf(g, w))}
            ${here && w.swims.length > 1 ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:3px">${w.swims.map((q, i) => `<button class="sm ${G.swimOf(g, w) === q ? 'pk on' : 'ghost'}" data-swim="${i}">${esc(q.name)}</button>`).join('')}</div>` : ''}
            <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;justify-content:space-between;margin-top:2px">
              ${here ? '<span class="tag cy">YOU ARE HERE</span>' : `<button class="sm alt" data-travel="${w.id}" ${g.money < fare ? 'disabled' : ''}>${fare ? baht(fare) : 'FREE'} · ${hrs >= 8 ? 'NIGHT BUS' : hrs + ' h'}</button>`}
              ${trap ? `<button class="sm ${ready ? '' : 'ghost'}" data-trap="${trap[0]}" ${ready && here ? '' : 'disabled'}>${ready ? (here ? 'LIFT TRAP' : 'TRAP READY') : 'TRAP SET'}</button>` : ''}
            </div>
          </div>`;
        }).join('')}
      </div>`);
    document.getElementById('fwClose').onclick = closeModal;
    document.querySelectorAll('[data-swim]').forEach(b => b.onclick = () => { g.at[g.water] = +b.dataset.swim; reopen(); });
    document.querySelectorAll('[data-travel]').forEach(b => b.onclick = () => {
      const id = b.dataset.travel, went = G.travel(g, id); if (!went) return; if (went === 'night') G.nextDay(g, rows, byId);
      closeModal(); again(); toast(went === 'night' ? `${waterById(id).name}. ${when(g.day)}, morning.` : `Arrived at ${waterById(id).name}.`);
    });
    document.querySelectorAll('[data-trap]').forEach(b => b.onclick = () => liftTrap(ctxApp, b.dataset.trap));
  } else if (kind === 'tackle') {
    if (s && s.rig.st !== 'idle') { toast('Bring your rig in first.'); return; }
    const k = g.kit, o = g.owned, kk = kitOf(k), sw = G.swimOf(g, curW), maxD = Math.max(...sw.bed.map(p => p[1]));
    const mouth = Math.round(kk.hook.w * 1.15 / 0.1), brk = kk.line.lb * 0.4536;
    const sel = (id, list, cur, own) => `<select id="${id}" style="width:100%">${list.filter(x => !own || own.includes(x.id)).map(x => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
    const lab = (t, h) => `<label><span class="mut" style="font-size:9.5px">${t}</span>${h}</label>`;
    openModal(`${head('TACKLE BOX', 'ftClose')}
      <div class="fd-cols"><div class="grid-2" style="gap:6px;align-content:start">
        ${lab('HOW', sel('tRig', [{ id: 'float', name: 'Float' }, { id: 'bottom', name: 'On the bottom' }].concat(k.rig === 'lure' ? [{ id: 'lure', name: 'Lure' }] : []).concat(o.net ? [{ id: 'net', name: 'Lift net' }] : []), k.rig))}
        ${lab('BAIT / LURE', sel('tBait', BAITS.filter(b => (g.bait[b.id] || 0) > 0 || b.id === k.bait), k.bait))}
        ${lab('ROD', sel('tRod', RODS, k.rod, o.rod))}${lab('REEL', sel('tReel', REELS, k.reel, o.reel))}
        ${lab('LINE', sel('tLine', LINES, k.line, o.line))}${lab('HOOK', sel('tHook', HOOKS, k.hook, o.hook))}
        ${lab('FLOAT', sel('tFloat', FLOATS, k.float, o.float))}${lab('LEAD', sel('tWeight', WEIGHTS, k.weight, o.weight))}
      </div>
      <div class="fd-col"><div class="panel" style="padding:8px;background:#070a12">
        <div class="row-between"><span class="mut" style="font-size:10px">BAIT HANGS BELOW THE FLOAT (bed ${maxD.toFixed(1)} m at its deepest here)</span><b class="yel" id="tdVal">${k.depthSet.toFixed(1)} m</b></div>
        <input type="range" id="tdSl" min="0.2" max="6" step="0.1" value="${k.depthSet}" style="width:100%">
        <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
          <span class="tag cy">HOOK FITS A FISH OF ${mouth} cm AND UP</span>
          <span class="tag yel">LINE PARTS AT ${brk < 1 ? Math.round(brk * 1000) + ' g' : brk.toFixed(1) + ' kg'}</span>
          <span class="tag">${esc(kk.bait.name)} ×${g.bait[k.bait] || 0}</span>
        </div>
        <div class="mut sec-txt" style="margin-top:5px">The pole has no reel: it is for the smallest fish on the smallest hook. A lure wants a fish that eats fish; cast it and wind it back.</div>
      </div>
      ${o.traps.length ? `<div class="panel" style="padding:8px"><h3>TRAPS</h3>${G.TRAPS.filter((t) => o.traps.includes(t.id)).map((t) => { const at = g.traps[t.id]; return `<div class="part-row"><div><b>${esc(t.name)}</b><div class="mut" style="font-size:10px">${at ? `set on ${when(at.day)} at ${esc(waterById(at.water).name)}` : 'needs ' + esc(BAITS.find((b) => b.id === t.bait).name.toLowerCase())}</div></div>${at ? `<button class="sm" data-lift="${t.id}" ${at.water === g.water && g.day > at.day ? '' : 'disabled'}>LIFT IT</button>` : `<button class="sm alt" data-set="${t.id}">SET IT HERE</button>`}</div>`; }).join('')}<div class="mut sec-txt">A trap fishes through the night. Lift it within three days, at the water where you set it.</div></div>` : ''}</div></div>`);
    document.getElementById('ftClose').onclick = closeModal;
    const read = () => { const v = (id) => document.getElementById(id).value;
      k.rig = v('tRig'); k.rod = v('tRod'); k.reel = k.rod === 'pole' ? null : (v('tReel') || o.reel[0]); k.line = v('tLine'); k.hook = v('tHook'); k.float = v('tFloat'); k.weight = v('tWeight'); if (v('tBait')) k.bait = v('tBait');
      const isLure = BAITS.find((b) => b.id === k.bait).lure; if (k.rod === 'pole' && k.rig === 'bottom') k.rig = 'float';
      if (isLure && k.rod !== 'pole') k.rig = 'lure'; else if (k.rig === 'lure' || (isLure && k.rod === 'pole')) { k.rig = 'float'; if (isLure) k.bait = (BAITS.find((b) => !b.lure && g.bait[b.id] > 0) || BAITS[0]).id; }
      k.depthSet = +v('tdSl'); if (s) s.o.kit = kitOf(k); };
    ['tRig', 'tRod', 'tReel', 'tLine', 'tHook', 'tFloat', 'tWeight', 'tBait'].forEach(id => { document.getElementById(id).onchange = () => { read(); reopen(); }; });
    document.getElementById('tdSl').oninput = () => { read(); document.getElementById('tdVal').textContent = k.depthSet.toFixed(1) + ' m'; };
    document.getElementById('tdSl').onchange = again;
    document.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { const why = G.setTrap(g, b.dataset.set); if (why) { SND.play('no'); toast(why === 'no' ? 'That trap cannot be set.' : why); again(); } else { toast('The trap is set. Come back tomorrow.'); reopen(); } });
    document.querySelectorAll('[data-lift]').forEach(b => b.onclick = () => liftTrap(ctxApp, b.dataset.lift));
  } else if (kind === 'shop') {
    if (s) { toast('Pack up first: the shop is in town.'); return; }
    const o = g.owned, tabs = [['rods', 'RODS/REELS'], ['term', 'LINE/HOOKS'], ['bait', 'BAIT/LURES'], ['permits', 'PERMITS']];
    const row = (name, note, price, data, owned, label) => `<div class="part-row"><div><b>${esc(name)}</b>${note ? `<div class="mut" style="font-size:10px">${note}</div>` : ''}</div>${owned ? '<span class="tag good">OWNED</span>' : `<button class="sm ${g.money >= price ? 'alt' : 'ghost'}" data-buy="${data}" ${g.money >= price ? '' : 'disabled'}>${label || baht(price)}</button>`}</div>`;
    const gear = (key, list, note) => list.map((x) => row(x.name, note ? note(x) : '', x.price, `${key}:${x.id}`, o[key].includes(x.id))).join('');
    let rowsHtml = '';
    if (shopTab === 'rods') rowsHtml = '<h3>RODS</h3>' + gear('rod', RODS) + '<h3>REELS</h3>' + gear('reel', REELS);
    else if (shopTab === 'term') rowsHtml = '<h3>LINE</h3>' + gear('line', LINES, (l) => `parts at about ${(l.lb * 0.4536).toFixed(1)} kg`) + '<h3>HOOKS</h3>' + gear('hook', HOOKS, (h) => `fits a fish of ${Math.round(h.w * 11.5)} cm and up`) + '<h3>FLOATS</h3>' + gear('float', FLOATS) + '<h3>LEADS</h3>' + gear('weight', WEIGHTS);
    else if (shopTab === 'bait') rowsHtml = '<h3>BAIT (TEN AT A TIME)</h3>' + BAITS.filter(b => !b.caught && !b.lure).map((b) => row(b.name, `you have ${g.bait[b.id] || 0}`, b.price * 10, `bait:${b.id}`)).join('')
      + '<h3>LURES (EACH)</h3>' + BAITS.filter(b => b.lure).map((b) => row(b.name, `you have ${g.bait[b.id] || 0}. Yours until a fish breaks you.`, b.price, `lure:${b.id}`)).join('')
      + '<h3>GROUNDBAIT AND NETS</h3>' + row('Bran and soil, five balls', `you have ${g.bait.ground || 0}. Thrown in where you fish (FEED), it draws the grazing fish for a quarter of an hour.`, 60, 'ground:1') + row(NET.name, 'For fish too small for a hook.', NET.price, 'net:1', o.net)
      + '<h3>TRAPS</h3>' + G.TRAPS.map((t) => row(t.name, esc(t.note), t.price, `trap:${t.id}`, o.traps.includes(t.id))).join('');
    else { const n = Object.keys(g.journal.species).length; rowsHtml = G.LICENCES.map((l) => { const have = G.holds(g, l.id), locked = l.need && n < l.need; return `<div class="part-row"><div><b>${esc(l.name)}</b><div class="mut" style="font-size:10px">${esc(l.note)}${l.need ? ` Needs ${l.need} kinds in your journal (you have ${n}).` : ''}</div></div>${have ? `<span class="tag good">HELD UNTIL ${when(g.licences[l.id]).toUpperCase()}</span>` : `<button class="sm ${g.money >= l.price && !locked ? 'alt' : 'ghost'}" data-buy="lic:${l.id}" ${g.money >= l.price && !locked ? '' : 'disabled'}>${baht(l.price)} / YR</button>`}</div>`; }).join(''); }
    openModal(`${head('TACKLE SHOP &amp; PERMITS', 'fsClose')}
      <div class="seg">${tabs.map(([k, l]) => `<button class="seg-btn ${shopTab === k ? 'on' : ''}" data-stab="${k}">${l}</button>`).join('')}</div>
      <div class="fd-list">${rowsHtml}</div>`);
    document.getElementById('fsClose').onclick = closeModal;
    document.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { shopTab = b.dataset.stab; openFishDrawer('shop', ctxApp); });
    document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => { const [key, id] = b.dataset.buy.split(':'); let price = 0;
      if (key === 'bait') { const it = BAITS.find((x) => x.id === id); price = it.price * 10; if (g.money < price) return; g.bait[id] = (g.bait[id] || 0) + 10; }
      else if (key === 'lure') { const it = BAITS.find((x) => x.id === id); price = it.price; if (g.money < price) return; g.bait[id] = (g.bait[id] || 0) + 1; }
      else if (key === 'ground') { price = 60; if (g.money < price) return; g.bait.ground = (g.bait.ground || 0) + 5; }
      else if (key === 'net') { price = NET.price; if (g.money < price || o.net) return; o.net = true; }
      else if (key === 'trap') { const t = G.TRAPS.find((x) => x.id === id); price = t.price; if (g.money < price || o.traps.includes(id)) return; o.traps.push(id); }
      else if (key === 'lic') { const l = G.LICENCES.find((x) => x.id === id); price = l.price; if (g.money < price) return; g.licences[id] = g.day + l.days; }
      else { const list = { rod: RODS, reel: REELS, line: LINES, hook: HOOKS, float: FLOATS, weight: WEIGHTS }[key], it = list.find((x) => x.id === id); price = it.price; if (g.money < price || o[key].includes(id)) return; o[key].push(id); }
      g.money -= price; SND.play('coin'); reopen(); });
  } else if (kind === 'market') {
    if (s) { toast('Pack up first: the market is in town.'); return; }
    const od = G.ordersOf(g, rows), total = Math.round(g.keepnet.reduce((t, k) => t + byId[k.sp].priceKg * k.g / 1000 * (g.day - k.day > 0 ? 0.6 : 1), 0));
    openModal(`${head('MARKET &amp; WEEKLY ORDERS', 'fmClose')}
      <div class="panel" style="padding:8px">
        <h3>WANTED THIS WEEK</h3>
        ${od.list.map((o, i) => { const have = G.orderHave(g, o), need = o.type === 'cook' ? o.kg : o.type === 'tank' ? o.n : o.kinds, unit = o.type === 'cook' ? ' kg' : '';
          return `<div class="part-row"><div style="min-width:0"><div style="font-size:11px">${esc(o.text)}</div>
            <div class="bar-meter" style="margin-top:4px"><i class="${have >= need ? '' : 'cy'}" style="width:${Math.min(100, have / need * 100)}%"></i></div>
            <div class="mut" style="font-size:9.5px">${o.done ? 'Done.' : `${o.type === 'cook' ? have.toFixed(2) : have}${unit} of ${need}${unit}`}</div></div>
            <button class="sm ${o.done ? 'ghost' : have >= need ? 'good' : 'ghost'}" data-ord="${i}" ${o.done || have < need ? 'disabled' : ''}>${o.done ? 'PAID' : baht(o.pay)}</button></div>`; }).join('')}
      </div>
      <div class="panel" style="padding:8px">
        <h3>KEEPNET (${g.keepnet.length})</h3>
        ${g.keepnet.map(k => { const sp = byId[k.sp], fresh = g.day === k.day; return `<div class="part-row"><span>${esc(sp ? sp.en : k.sp)} · <b>${kg(k.g)}</b> · ${sp.priceKg} ฿ a kilo</span><span class="tag ${fresh ? 'good' : 'ora'}">${fresh ? 'FRESH' : "YESTERDAY'S, 60%"}</span></div>`; }).join('') || '<div class="mut">Your keepnet is empty.</div>'}
        <button class="pk" id="fmSell" style="width:100%;margin-top:6px" ${g.keepnet.length ? '' : 'disabled'}>SELL ALL (${baht(total)})</button>
        <div class="mut sec-txt" style="margin-top:5px">The first of every kind you catch is paid for by the fisheries station on the spot.</div>
      </div>`);
    document.getElementById('fmClose').onclick = closeModal;
    document.querySelectorAll('[data-ord]').forEach(b => b.onclick = () => { const got = G.deliver(g, +b.dataset.ord); if (got) { SND.play('coin'); toast(`Order paid: +${baht(got)}.`); reopen(); } });
    document.getElementById('fmSell').onclick = () => { const got = G.sellAll(g, byId); SND.play('coin'); closeModal(); again(); toast(`Sold for ${baht(got)}.`); };
  } else if (kind === 'match') {
    const m = G.matchOf(g, rows), sp = byId[m.target], today = G.matchDay(g.day), left = m.day - g.day, done = g.matches[0] && g.matches[0].week === m.week, here = m.water === g.water;
    const can = today && here && !done && g.hour <= G.MATCH.start + 0.01 && g.money >= G.MATCH.entry && !s;
    openModal(`${head('THE WEEKLY MATCH', 'fxClose')}
      <div class="panel hot" style="padding:8px;font-size:11.5px">Week ${m.week}: <b>${esc(sp.en)}</b> at <b>${esc(waterById(m.water).name)}</b>${here ? '' : ', which is not where you are. Travel the day before: the match starts at seven'}. Heaviest single fish wins. ${G.MATCH.hours} hours from ${G.MATCH.start}:00, six others on the same water under the same rules. Entry ${baht(G.MATCH.entry)}; prizes ${G.MATCH.prizes.map(baht).join(', ')}.
        <div class="${today ? 'yel' : 'mut'}" style="margin-top:5px">${done ? "This week's match has been fished." : today ? (g.hour > G.MATCH.start + 0.01 ? 'It started at seven. You missed it.' : 'It is today.') : `It is in ${left} day${left === 1 ? '' : 's'}.`}</div>
        <div style="margin-top:6px"><button class="pk" id="fxGo" ${can ? '' : 'disabled'}>ENTER (${baht(G.MATCH.entry)})</button></div></div>
      <div class="panel" style="padding:8px"><h3>PAST MATCHES</h3>${g.matches.slice(0, 6).map((r) => `<div style="margin-bottom:6px"><div class="row-between" style="font-size:11px"><b>Week ${r.week}: ${esc(byId[r.target] ? byId[r.target].en : r.target)}</b><span class="yel">you came ${r.place}${r.prize ? ', won ' + baht(r.prize) : ''}</span></div>${r.table.map((t, i) => `<div class="row-between mut" style="font-size:10.5px"><span>${i + 1}. ${esc(t.name)}</span><span>${t.g ? kg(t.g) : 'nothing'}</span></div>`).join('')}</div>`).join('') || '<div class="mut">None yet.</div>'}</div>`);
    document.getElementById('fxClose').onclick = closeModal;
    document.getElementById('fxGo').onclick = () => { g.money -= G.MATCH.entry; closeModal(); if (!startActiveFishing(ctxApp, G.MATCH.start)) { g.money += G.MATCH.entry; return; }
      match = { m, field: G.openField(g, rows, byId, m), end: G.MATCH.hours * 3600, best: 0, n: 0 }; say(`The match is on: ${sp.en}.`, 4); ctxApp.save(); };
  }
}
function liftTrap(ctxApp, id) {
  const { state, closeModal, toast } = ctxApp, g = state.fish, got = G.liftTrap(g, id, state.species, state.speciesById);
  closeModal(); ctxApp.save(); if (!live()) renderFishingPrep(document.getElementById('vFishing'), ctxApp);
  if (!got || !got.length) { toast('The trap is empty.'); return; }
  toast(`${got.length} in the trap.`); queue.push(...got); showCatch(ctxApp, queue.shift());
}

// ---------------------------------------------------------------- the bank
export function renderFishingPrep(host, ctxApp, keep) {
  stopLoop(); app = ctxApp; const wasOpen = keep && host.querySelector('#fishDrawer.on');
  const { state, go, toast } = ctxApp, g = state.fish, rows = state.species;
  if (s) packUp(g);
  document.getElementById('vFishLive')?.classList.remove('on');
  const w = waterById(g.water), env = G.envNow(g), sw = G.swimOf(g, w), k = kitOf(g.kit);
  const trapReady = Object.entries(g.traps).find(([, v]) => g.day > v.day);
  const minBed = Math.min(...sw.bed.map(p => p[1])), maxBed = Math.max(...sw.bed.map(p => p[1]));
  const baitQty = g.bait[g.kit.bait] || 0, noBait = g.kit.rig !== 'net' && baitQty <= 0, late = g.hour >= 23.5;
  const md = G.matchDay(g.day), m = rows.length ? G.matchOf(g, rows) : null;
  const kinds = Object.keys(g.journal.species).length;

  host.innerHTML = `
  <div class="fish-prep-wrap">
    <div class="fish-scene">
      <canvas id="fishPrepCv" width="${R.W}" height="${R.H}"></canvas>
      <div class="pier-hud-top">
        <div class="pier-sign" style="border-left-color:var(--cyan)">
          <b class="cy">${esc(w.name.toUpperCase())}${w.swims.length > 1 ? ' · ' + esc(sw.name) : ''}</b>
          <small>${hm(g.hour)} · ${env.weather} · water ${env.temp.toFixed(0)}°C · level +${env.level.toFixed(1)} m · ${env.clarity > 0.45 ? 'clear' : env.clarity > 0.25 ? 'coloured' : 'muddy'} · flow ${env.current.toFixed(2)} m/s</small>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">
          ${env.closed ? '<span class="tag ora" style="padding:4px 8px">CLOSED SEASON: ROD, POLE AND LIFT NET ONLY</span>' : ''}
          ${md ? '<span class="tag yel" style="padding:4px 8px">MATCH DAY</span>' : ''}
          ${trapReady ? `<span class="tag yel" style="padding:4px 8px">TRAP READY: ${esc(waterById(trapReady[1].water).name)}</span>` : ''}
        </div>
      </div>
    </div>
    <div class="fish-prep-dock">
      <div class="fish-prep-in">
        <div class="panel ${noBait || late ? 'badb' : 'cyb'}">
          <div class="row-between" style="flex-wrap:wrap;gap:8px">
            <div>
              <div style="font-weight:700;color:#fff">${late ? 'IT IS NEARLY MIDNIGHT' : 'READY TO CAST'} · ${g.kit.rig === 'net' ? esc(NET.name) : `${esc(k.rod.name)} / ${esc(k.line.name)} / ${esc(k.hook.name)}`}</div>
              <div class="mut sec-txt">${g.kit.rig === 'net' ? 'Lower the net, wait for fish to swim over it, and lift.' : `${esc(k.bait.name)} (<span class="${noBait ? 'bad' : ''}">×${baitQty}</span>) · ${g.kit.rig === 'float' ? `bait hangs ${g.kit.depthSet.toFixed(1)} m below the float` : g.kit.rig === 'lure' ? 'cast and wind it back' : 'on the bottom'} (bed ${minBed.toFixed(1)}–${maxBed.toFixed(1)} m)`} · ${kinds} of ${rows.length || 840} kinds in your journal${w.fee && g.tickets[w.id] !== g.day ? ` · day ticket ${baht(w.fee)}` : ''}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${noBait ? `<button class="bad lg" id="fpFixBait">BUY BAIT →</button>` : ''}
              ${late ? '<button class="pk lg" id="fpSleep">SLEEP TILL MORNING</button>' : `<button class="pk lg" id="fpStart" ${noBait || !rows.length ? 'disabled' : ''}>START FISHING →</button>`}
            </div>
          </div>
        </div>
        <div class="fish-bank-bar">
          <button class="ghost" data-fd="waters">WATERS (${WATERS.filter(x => x.open && x.swims.length).length})</button>
          <button class="ghost" data-fd="tackle">TACKLE BOX</button>
          <button class="ghost" data-fd="shop">SHOP &amp; PERMITS</button>
          <button class="ghost" data-fd="market">MARKET (${g.keepnet.length})</button>
          <button class="${md ? 'alt' : 'ghost'}" data-fd="match">MATCH${m && !md ? ` (${m.day - g.day}d)` : ''}</button>
          <button class="ghost" data-go-pier="1" style="margin-left:auto">← BACK TO PIER</button>
        </div>
        <div id="fishDrawer" class="fish-drawer"></div>
      </div>
    </div>
  </div>`;

  if (wasOpen) { host.querySelector('#fishDrawer').replaceWith(wasOpen); host.querySelectorAll('[data-fd]').forEach((b) => b.classList.toggle('on', b.dataset.fd === wasOpen.dataset.kind)); }
  host.querySelector('#fpStart')?.addEventListener('click', () => startActiveFishing(ctxApp));
  host.querySelector('#fpSleep')?.addEventListener('click', () => { G.nextDay(g, rows, state.speciesById); ctxApp.save(); renderFishingPrep(host, ctxApp); toast(`${when(g.day)}. ${G.matchDay(g.day) ? 'Match day.' : 'Morning.'}`); });
  host.querySelector('#fpFixBait')?.addEventListener('click', () => { shopTab = 'bait'; openFishDrawer('shop', ctxApp); });
  host.querySelectorAll('[data-fd]').forEach(b => b.onclick = () => { const d = document.getElementById('fishDrawer'); if (d && d.dataset.kind === b.dataset.fd) { d.innerHTML = ''; d.className = 'fish-drawer'; d.dataset.kind = ''; b.classList.remove('on'); return; } openFishDrawer(b.dataset.fd, ctxApp); }); /* the same button shuts it */
  host.querySelector('[data-go-pier]').onclick = () => go('pier');

  const loop = (now) => {
    const cv = document.getElementById('fishPrepCv');
    if (!cv || !cv.isConnected) { raf = null; return; }
    R.draw(cv.getContext('2d'), { s: null, env, hour: g.hour, t: now / 1000, dt: 0.016, sw, water: w, xray: false, splashes: [], zoom: false, twitch: 0 });
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- the swim
function events(ctxApp) { const g = ctxApp.state.fish;
  for (const e of s.events) {
    if (e.type === 'splash' || e.type === 'leap') splashes.push({ x: e.x, big: e.type === 'leap' ? 1 : e.big, age: 0, seed: splashes.length * 7 + (s.tick | 0) });
    if (e.type === 'splash') SND.play('splash', e.big); else if (e.type === 'leap') SND.play('splash', 1); else if (e.type === 'peck' || e.type === 'take') SND.play('plop'); else if (e.type === 'hooked') SND.play('hooked'); else if (e.type === 'lost') SND.play(e.why === 'line broke' ? 'snap' : 'lost');
    if (e.type === 'lost' && e.why === 'line broke' && s.o.kit.bait.lure) g.bait[s.o.kit.bait.id] = Math.max(0, (g.bait[s.o.kit.bait.id] || 0) - 1);
    if (e.type === 'hooked') say('FISH ON'); else if (e.type === 'lost') say(e.why === 'line broke' ? 'The line broke.' : e.why === 'hook pulled' ? 'The hook pulled out.' : 'It threw the hook.', 4);
    else if (e.type === 'stripped') { const tip = G.tipsOn(g) && pecks >= 2; say(tip ? 'Small fish stole the bait. A smaller hook would hold them.' : 'Bait gone.', tip ? 5 : 2); pecks = 0; }
    else if (e.type === 'peck') { pecks++; twitch = 0.7; } else if (e.type === 'refused') { if (G.tipsOn(g)) say('A fish looked, and turned away. Finer line, perhaps.', 4); }
    else if (e.type === 'toolively') say('Too lively for the net yet.', 2); else if (e.type === 'caught') { if (card) queue.push(s.catches[e.n]); else showCatch(ctxApp, s.catches[e.n]); } else if (e.type === 'netup' && !card) say('The net comes up.', 2);
  }
  s.events.length = 0;
}
function endMatch(ctxApp) { const g = ctxApp.state.fish, m = match, left = Math.max(0, Math.round((m.end - m.field[0].s.t) / DT)); if (left) G.stepField(m.field, m.m, Math.min(left, 2400));
  const r = G.settleMatch(g, m.m, m.field, { best: m.best, n: m.n }, ctxApp.state.speciesById); match = null; backToBank(ctxApp); openFishDrawer('match', ctxApp); ctxApp.toast(r.place === 1 ? `You won the match: +${baht(r.prize)}.` : `You came ${r.place}${r.prize ? ': +' + baht(r.prize) : ''}.`); }
function backToBank(ctxApp) { stopLoop(); packUp(ctxApp.state.fish); document.getElementById('vFishLive')?.classList.remove('on'); ctxApp.save(); renderFishingPrep(document.getElementById('vFishing'), ctxApp); }

function startActiveFishing(ctxApp, hour) {
  const { state, toast } = ctxApp, g = state.fish, rows = state.species, byId = state.speciesById; app = ctxApp;
  if (!rows.length) { toast('The fish list is still loading.'); return false; }
  if (g.hour >= 23.5) { toast('It is nearly midnight. Sleep first.'); return false; }
  const fee = G.dayTicket(g); if (fee < 0) { toast('You cannot afford the day ticket.'); return false; }
  stopLoop(); SND.wake(); SND.mute(offOnPhone());
  s = G.openSession(g, rows, byId, g.kit, 'you', hour === undefined ? g.hour : hour); s.hour0 = s.hour; acc = 0; calm = 0; pecks = 0; splashes.length = 0; queue.length = 0;
  const w = waterById(g.water), host = document.getElementById('vFishLive');
  const isPortrait = window.innerWidth < 860 && window.innerHeight > window.innerWidth;
  let fillMode = isPortrait ? 'zoom' : 'wide';
  host.innerHTML = `
  <div class="fish-live-wrap ${fillMode === 'zoom' ? 'fish-zoom' : ''}" id="flWrap">
    <div class="fish-hud-stack">
      <div class="fish-live-top">
        <div class="fish-status-box">
          <span><b class="yel" id="flHour">${hm(s.hour)}</b></span>
          <span>${esc(w.name)}</span>
          <span id="flBait"></span>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;align-items:flex-start">
          <div class="tension-box">
            <div class="row-between" style="font-size:10px"><span id="ftLbl">LINE IDLE</span><span id="ftNum">0.0 / 0 N</span></div>
            <div class="tbar"><i id="ftFill" style="width:0%"></i><u id="ftClutch" style="left:35%"></u></div>
          </div>
          <button class="sm ghost" id="flSpeed">TIME ×${speed}</button>
          <button class="sm ghost" id="flFill">${fillMode === 'zoom' ? 'FILL' : 'FIT'}</button>
          <button class="sm ghost" id="flView">${zoom ? 'CAM: IN' : 'CAM: ALL'}</button>
          <button class="sm ghost" id="flSound">${SND.muted() ? 'SOUND OFF' : 'SOUND ON'}</button>
          <button class="sm ghost" id="flTackle">TACKLE</button>
          <button class="sm ghost" id="flTips" title="Coaching at the bank. It turns itself off once you have landed thirty fish yourself; traps do not count.">${G.tipsOn(g) ? 'TIPS ON' : 'TIPS OFF'}</button>
          <button class="sm ghost" id="flPack">PACK UP</button>
        </div>
      </div>
      <div class="fish-coach" id="flCoach"></div>
      <pre id="flMatch" style="display:none;margin:0;align-self:flex-end;background:rgba(8,10,16,.88);border:1px solid var(--line);padding:4px 6px;font:10px/1.35 Consolas,monospace;color:#dfe6f5"></pre>
    </div>
    <div class="fish-live-stage">
      <canvas id="fishLiveCv" width="${R.W}" height="${R.H}"></canvas>
      <div class="fish-say" id="flSay"></div>
    </div>
    <div class="fish-mob-dock">
      <div class="fish-thumb-L">
        <button class="ghost thumb-pad" id="pUp">▲ ROD UP</button>
        <button class="ghost thumb-pad" id="pDown">▼ ROD DOWN</button>
        <label style="font-size:10px;background:rgba(8,10,16,.88);padding:3px 5px;border:1px solid var(--line)">CLUTCH <b id="pClV">35%</b><input type="range" id="pCl" min="5" max="120" value="35" style="width:100%"></label>
      </div>
      <div class="fish-thumb-R">
        <div style="display:flex;gap:4px"><button class="alt thumb-pad" id="pNet" style="flex:1">NET</button><button class="ghost thumb-pad" id="pFeed" style="flex:1">FEED</button></div>
        <button class="pk thumb-pad big" id="pAct">HOLD TO CAST</button>
      </div>
    </div>
    <div class="fish-desk-bar">
      <button class="pk" id="dCast">CAST [SPACE]</button>
      <button id="dReel">REEL [R]</button>
      <button class="ghost" id="dUp">ROD UP [↑]</button>
      <button class="ghost" id="dDown">ROD DOWN [↓]</button>
      <button class="ghost" id="dNet">NET [N]</button>
      <button class="ghost" id="dFeed">FEED [F]</button>
      <label style="font-size:10.5px;display:flex;align-items:center;gap:5px;margin-left:6px">CLUTCH <input type="range" id="dCl" min="5" max="120" value="35" style="width:90px"> <b class="yel" id="dClV">35%</b></label>
    </div>
  </div>`;
  host.classList.add('on');
  say((fee > 0 ? `Day ticket: ${baht(fee)}. ` : '') + (s.o.env.closed ? 'Closed season: rod and line only.' : s.o.env.weather === 'rain' ? 'Rain on the water.' : s.hour < 7 ? 'First light.' : s.hour >= 18 ? 'The light is going.' : 'Lines in.'), 2.5);

  const $ = (id) => document.getElementById(id);
  const tryCast = (v) => { if (v && s && s.rig.st === 'idle' && s.o.kit.rig !== 'net' && !(g.bait[s.o.kit.bait.id] > 0)) { say('No bait of that kind left. TACKLE has the rest.'); return; } inp.cast = v; };
  const feed = () => { if (!s) return; if (!(g.bait.ground > 0)) { say('No groundbait: the shop sells it.', 3); return; } g.bait.ground--; swFeed(s, s.rig.st === 'fishing' ? s.rig.fx || s.rig.x : lastX || 7); SND.play('splash', 0.5); say(`Groundbait in. ${g.bait.ground} left.`, 2); };
  const hold = (id, on, off) => { const el = $(id); if (!el) return; el.onpointerdown = (e) => { e.preventDefault(); SND.wake(); on(); }; el.onpointerup = el.onpointerleave = el.onpointercancel = off; };
  hold('dCast', () => tryCast(true), () => { inp.cast = false; });
  hold('dReel', () => { inp.reel = true; }, () => { inp.reel = false; });
  hold('dUp', () => { inp.rod = 1; }, () => { inp.rod = 0; }); hold('dDown', () => { inp.rod = -1; }, () => { inp.rod = 0; });
  hold('pUp', () => { inp.rod = 1; }, () => { inp.rod = 0; }); hold('pDown', () => { inp.rod = -1; }, () => { inp.rod = 0; });
  hold('pAct', () => { if (s && s.rig.st === 'idle') tryCast(true); else inp.reel = true; }, () => { inp.cast = false; inp.reel = false; });
  $('dNet').onclick = $('pNet').onclick = () => { inp.net = true; };
  $('dFeed').onclick = $('pFeed').onclick = feed;
  const setCl = (v) => { v = Math.max(5, Math.min(120, v)); inp.clutch = v / 100; $('dCl').value = v; $('pCl').value = v; $('dClV').textContent = v + '%'; $('pClV').textContent = v + '%'; };
  $('dCl').oninput = (e) => setCl(+e.target.value); $('pCl').oninput = (e) => setCl(+e.target.value); setCl(Math.round(inp.clutch * 100));
  $('flSpeed').onclick = () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % 3]; $('flSpeed').textContent = 'TIME ×' + speed; };
  $('flFill').onclick = () => { fillMode = fillMode === 'zoom' ? 'wide' : 'zoom'; $('flWrap')?.classList.toggle('fish-zoom', fillMode === 'zoom'); $('flFill').textContent = fillMode === 'zoom' ? 'FILL' : 'FIT'; };
  $('flView').onclick = () => { zoom = !zoom; $('flView').textContent = zoom ? 'CAM: IN' : 'CAM: ALL'; };
  $('flSound').onclick = () => { SND.mute(!SND.muted()); $('flSound').textContent = SND.muted() ? 'SOUND OFF' : 'SOUND ON'; };
  $('flTackle').onclick = () => openFishDrawer('tackle', ctxApp);
  $('flTips').onclick = () => { g.tips = !G.tipsOn(g); $('flTips').textContent = g.tips ? 'TIPS ON' : 'TIPS OFF'; if (!g.tips) txt('flCoach', ''); ctxApp.save(); };
  $('flPack').onclick = () => { if (s && s.hooked >= 0) { say('Not with a fish on.'); return; } if (match) { say('The match is still on.'); return; } backToBank(ctxApp); toast('Packed up at the bank.'); };
  host.onkeydown = null;
  keys.cast = tryCast; keys.feed = feed; keys.setCl = setCl;

  const updateRigCrop = (cv, dt) => {
    if (!cv || fillMode !== 'zoom' || !s) return;
    const rect = cv.getBoundingClientRect(), scale = rect.height / R.H, dispW = R.W * scale;
    if (dispW <= rect.width + 2) { cv.style.objectPosition = '50% 50%'; return; }
    const visW = R.W * (rect.width / dispW), maxPan = Math.max(1, R.W - visW), rig = s.rig, hooked = s.hooked >= 0 ? s.fish[s.hooked] : null;
    let targetPx = R.X(1.6), deadzone = false;
    if (hooked && hooked.x < 3.5) targetPx = R.X(1.8);
    else if (rig.st === 'flying') targetPx = R.X(rig.x);
    else if (rig.st === 'fishing') { targetPx = R.X(s.o.kit.rig === 'float' ? rig.fx : rig.x); deadzone = !hooked; }
    else if (hooked) targetPx = R.X(rig.x);
    const desiredPct = (Math.max(0, Math.min(maxPan, targetPx - visW * 0.5)) / maxPan) * 100;
    if (deadzone) { const rel = (targetPx - (cropObjX / 100) * maxPan) / visW; if (rel >= 0.15 && rel <= 0.85) return; }
    cropObjX += (desiredPct - cropObjX) * Math.min(1, dt * 4.5);
    cv.style.objectPosition = `${cropObjX.toFixed(1)}% 50%`;
  };
  const txt = (id, t) => { const el = $(id); if (el && el.textContent !== t) el.textContent = t; };

  lastNow = performance.now();
  const loop = (now) => {
    const cv = $('fishLiveCv');
    if (!cv || !cv.isConnected || !s) { raf = null; return; }
    const dt = Math.max(0, Math.min(0.25, (now - lastNow) / 1000 || 0)); lastNow = now;
    for (let i = splashes.length - 1; i >= 0; i--) if ((splashes[i].age += dt) > 0.9) splashes.splice(i, 1);
    twitch = Math.max(0, twitch - dt);
    if (!card && !modalOn()) {
      const busy = s.hooked >= 0 || s.taker >= 0 || s.rig.st === 'flying' || s.charge > 0 || s.rig.dip > 0.02 || s.T > 0.3 || inp.reel || inp.rod !== 0 || inp.cast || (calm -= dt) > 0; if (s.taker >= 0 || s.hooked >= 0) calm = 2.5;
      acc += dt * (busy ? 1 : speed); let n = Math.min(Math.floor(acc / DT), match ? 600 : 2400); acc -= n * DT; if (acc > 0.5) acc = 0;
      const casts = s.stats.casts; let ran = 0;
      for (let i = 0; i < n && !card; i++) { swimStep(s, inp); ran++; inp.net = false; if (s.events.length) events(ctxApp); }
      if (s.stats.casts > casts) { SND.play('cast'); if (s.o.kit.rig !== 'net' && !s.o.kit.bait.lure) { const b = s.o.kit.bait.id; g.bait[b] = Math.max(0, (g.bait[b] || 0) - (s.stats.casts - casts)); } }
      if (match) { G.stepField(match.field, match.m, ran); if (s.t >= match.end && !card) { endMatch(ctxApp); return; } }
      if (s.hour < s.hour0 - 0.01 && s.t > 3600 && !card) { match = null; stopLoop(); packUp(g); G.nextDay(g, rows, byId); host.classList.remove('on'); ctxApp.save(); renderFishingPrep($('vFishing'), ctxApp); toast('Midnight. You pack up and go home.'); return; }
    }
    if (s.rig.st === 'fishing') lastX = s.rig.fx || s.rig.x;
    const k = s.o.kit, lim = k.line.lb * 4.448 * 0.85 * s.wear, pct = Math.min(100, (s.T / lim) * 100), a = s.hooked >= 0 ? s.fish[s.hooked] : null, rig = s.rig;
    const fill = $('ftFill'); if (fill) { fill.style.width = pct + '%'; fill.style.background = s.T > lim * 0.8 ? 'var(--pink)' : s.slip ? 'var(--yel)' : 'var(--good)'; }
    const cl = $('ftClutch'); if (cl) { cl.style.display = k.reel ? '' : 'none'; cl.style.left = Math.min(98, s.clutch * k.line.lb * 4.448 / lim * 100) + '%'; }
    txt('ftNum', `${s.T.toFixed(1)} / ${lim.toFixed(0)} N`);
    txt('ftLbl', s.T > lim * 0.85 ? 'NEAR BREAK!' : s.slip ? 'CLUTCH GIVING LINE' : a ? (s.T < 0.3 ? 'SLACK' : 'FISH ON!') : rig.st === 'idle' ? 'LINE IDLE' : k.rig === 'net' ? 'NET DOWN' : 'LINE OUT ' + s.out.toFixed(1) + ' m');
    txt('flHour', hm(s.hour));
    txt('flBait', k.rig === 'net' ? 'Lift net' : `${k.bait.name} ×${g.bait[k.bait.id] || 0}`);
    let c = '';
    if (G.tipsOn(g)) {
      if (k.rig === 'net') c = rig.st === 'idle' ? 'CAST lowers the net. Wait for fish to swim over it, then hold REEL to lift.' : 'Hold REEL to lift the net when fish are over it.';
      else if (a) c = a.x < 2.4 && a.y > -0.9 ? (k.rod.pole ? 'Lift it out: ROD UP.' : 'It is at your feet: NET it.') : s.T > lim * 0.8 ? 'Too much pull: lower the rod or loosen the clutch.' : s.T < 0.3 ? 'Slack line: REEL, and keep the rod up.' : s.slip ? 'It is taking line. Let it run; reel when it stops.' : 'Rod up and REEL it towards you.';
      else if (rig.st === 'idle') c = s.charge > 0 ? 'Let go to throw.' : 'Hold CAST and let go: longer is further.';
      else if (rig.st === 'fishing' && k.rig === 'lure') c = s.T > 0.4 ? 'A take: ROD UP and keep winding.' : 'REEL to make it swim. Stop and it sinks. Vary it.';
      else if (rig.st === 'fishing' && !rig.bait) c = 'The bait is gone. REEL in and cast again.';
      else if (rig.st === 'fishing' && (rig.dip > 0.04 || rig.lie || s.T > 0.4)) c = 'Something has it: REEL up the slack and ROD UP to strike.';
      else if (rig.st === 'fishing') c = speed === 1 ? 'Wait and watch the float. TIME makes the wait shorter.' : 'Watch the float.';
    }
    txt('flCoach', c);
    const pa = $('pAct'); if (pa) { const idle = rig.st === 'idle', t = idle ? (k.rig === 'net' ? 'LOWER THE NET' : 'HOLD TO CAST') : (k.rig === 'net' ? 'HOLD TO LIFT' : 'HOLD TO REEL'); if (pa.textContent !== t) { pa.textContent = t; pa.className = (idle ? 'pk' : 'alt') + ' thumb-pad big'; } }
    const mb = $('flMatch'); if (mb) { if (match) { const tb = match.field.map((e) => [e.a.name, e.best]).concat([['You', match.best]]).sort((p, q) => q[1] - p[1]); const t = `MATCH: ${byId[match.m.target].en}\n${Math.max(0, match.end - s.t) / 60 | 0} min left\n` + tb.map((r, i) => `${i + 1} ${r[0].slice(0, 13).padEnd(13)} ${(r[1] ? kg(r[1]) : '-').padStart(8)}`).join('\n'); if (mb.textContent !== t) mb.textContent = t; mb.style.display = ''; } else mb.style.display = 'none'; }
    txt('flSay', now < sayUntil ? sayText : '');
    R.draw(cv.getContext('2d'), { s, env: s.o.env, hour: s.hour, t: now / 1000, dt, sw: s.o.swim, water: w, xray: false, splashes, zoom, twitch });
    updateRigCrop(cv, dt);
    { const env = s.o.env; let boat = 0; for (const p of s.o.traffic) { const d = Math.abs(s.t - p.t); if (d < 25) boat = Math.max(boat, p.loud * (1 - d / 25)); }
      SND.ambient({ flow: Math.min(1, env.current), chop: env.chop, rain: env.weather === 'rain', slip: s.slip ? 1 : 0, reel: inp.reel && rig.st !== 'idle' ? 1 : 0, boat, night: s.hour < 5.5 || s.hour > 19 ? 1 : 0 }); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return true;
}

// ---------------------------------------------------------------- keys, while the swim is on screen
const keys = { cast: null, feed: null, setCl: null };
addEventListener('keydown', (e) => { if (!s || !live() || e.repeat || modalOn()) return; const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'SELECT') return; SND.wake(); const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); keys.cast && keys.cast(true); } else if (k === 'r') inp.reel = true; else if (k === 'arrowup') { e.preventDefault(); inp.rod = 1; } else if (k === 'arrowdown') { e.preventDefault(); inp.rod = -1; } else if (k === 'n') inp.net = true; else if (k === 'f') keys.feed && keys.feed();
  else if (k === 't') document.getElementById('flSpeed')?.click(); else if (k === 'v') document.getElementById('flView')?.click(); else if (k === 'm') document.getElementById('flSound')?.click(); else if (k === '[') keys.setCl && keys.setCl(Math.round(inp.clutch * 100) - 5); else if (k === ']') keys.setCl && keys.setCl(Math.round(inp.clutch * 100) + 5); });
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (k === ' ') inp.cast = false; else if (k === 'r') inp.reel = false; else if (k === 'arrowup' || k === 'arrowdown') inp.rod = 0; });
