// Screen 3: RACING HUB — Ladder, Visual 16-Boat Championship Bracket + Entry Confirmation Modal, Events & Bets.
import * as C from '../src/career.js';
import * as CH from '../src/champ.js';
import * as RV from '../src/river.js';
import { runHeadless } from '../src/sim.js';
import { afloat } from '../src/afloat.js';
import { sharp } from './sharp.js';
import * as T from '../src/shops.js';
import { worksHtml, wireWorks, setWorksView } from './works.js';
import { baht, esc, todaysWater } from './state.js';
import { saveOutfit } from './logbook.js';

let mainTab = 'champ'; // 'ladder' | 'champ' | 'events'
let chView = 'bracket'; // 'bracket' | 'standings' | 'teams' | 'calendar'
let drawMode = 'main';  // 'main' | 'plate'
let mobRound = 'QF';    // B4: phone round switcher
let betAmt = 0;
let ladPick = null;     // a beaten rival picked for a rematch
const oddsCache = {};
/** What the undercard pays, from running each crew alone on tonight's water (the career screen's own rule). */
function cardOdds(c, U) {
  const k = c.day + ':card' + (c.structural ? 's' : ''); if (oddsCache[k]) return oddsCache[k];
  const t = [U.a, U.b].map((i) => { const sp = JSON.parse(JSON.stringify(C.rivalAt(c, i).spec)), b = runHeadless({ specs: [sp, sp], distance: U.dist, chop: U.cond.chop, wind: U.cond.wind, seed: U.seed, playerRT: 0.2, aiRT: 0.2 }).result.boats[0]; return b.status === 'FINISHED' && b.et ? b.et : 60; });
  const fav = t[0] <= t[1] ? 0 : 1, r = Math.max(t[0], t[1]) / Math.min(t[0], t[1]), dog = Math.round(Math.max(1.2, Math.min(8, 1 + (r - 1) * 25)) * 10) / 10, fv = Math.round(Math.max(0.1, Math.min(0.9, 1 / dog)) * 100) / 100, pays = [0, 0];
  pays[fav] = fv; pays[1 - fav] = dog; return (oddsCache[k] = pays);
}

/** A rival's name for a narrow column: "The Temple School" is "Temple School", never "The". */
const shortName = (n) => { const w = String(n).replace(/^The\s+/i, '').split(' '); return w.length > 2 ? w.slice(0, 2).join(' ') : w.join(' '); };
export function setBracketState(opts) {
  if (opts.mainTab) mainTab = opts.mainTab;
  if (opts.works) setWorksView(opts.works);
  if (opts.view) { mainTab = 'champ'; chView = opts.view; }
  if (opts.draw) drawMode = opts.draw;
}

const kwKg = (c, id) => {
  const sp = CH.teamSpec(c, id);
  return `${Math.round(sp.engineKw * (1 + 0.85 * sp.boostBar))}kW · ${Math.round(sp.hullMass + sp.engineMass + sp.driverMass + (sp.ballast || 0))}kg`;
};

function paintMini(cv, spec) {
  if (!cv) return;
  const { x: ctx, w: MW, h: MH } = sharp(cv);
  ctx.clearRect(0, 0, MW, MH);
  afloat(ctx, spec, MW / 2 + 6, Math.round(MH * 0.62), Math.min(10, (MW - 28) / ((spec.hullLength || 9) + 3)), MH * 0.38);
}

/** The boat on the river, as large as the box it is in allows. */
function paintLane(cv, spec) {
  if (!cv) return; const w = 260, h = Math.max(80, Math.min(230, Math.round(w * (cv.clientHeight || 85) / (cv.clientWidth || 260)))); const { x } = sharp(cv, w, h);
  const y = Math.round(h * 0.62), z = Math.min(24, (w - 26) / ((spec.hullLength || 9) + 3));
  const sky = x.createLinearGradient(0, 0, 0, y); sky.addColorStop(0, '#3a1d4a'); sky.addColorStop(1, '#d46a3a'); x.fillStyle = sky; x.fillRect(0, 0, w, y); x.fillStyle = '#1e3028'; for (let q = 4; q < w; q += 19) x.fillRect(q, y - 5 - ((q * 7) % 9), 11, 5 + ((q * 7) % 9));
  x.fillStyle = '#17513f'; x.fillRect(0, y, w, h - y); x.fillStyle = 'rgba(255,215,160,0.10)'; for (let r = y + 6; r < h; r += 7) for (let q = (r * 17) % 30; q < w; q += 38) x.fillRect(q, r, 15, 1);
  afloat(x, spec, w / 2 + 8, y + 5, z, h - y - 5);
}
/** The two boats number by number. The better figure is lit, where one is better. */
function tapeHtml(a, b) {
  const kw = (s) => s.engineKw * (1 + 0.85 * s.boostBar), kg = (s) => s.hullMass + s.engineMass + s.driverMass + (s.ballast || 0), rows = [['Power', kw, 0, ' kW', 1], ['Weight', kg, 0, ' kg', -1], ['Power for weight', (s) => 1000 * kw(s) / kg(s), 0, ' kW/t', 1], ['Boost', (s) => s.boostBar, 1, ' bar', 0], ['Hull', (s) => s.hullLength, 1, ' m', 0], ['Beam', (s) => s.beam, 2, ' m', 0], ['Propeller', (s) => s.propDiameter * 100, 0, ' cm', 0], ['Red line', (s) => s.redline, 0, '', 0], ['Driver', (s) => s.skill * 100, 0, '', 1]];
  return `<div class="lad-nums">${rows.map(([l, f, d, u, good]) => { const x = f(a), y = f(b), w = !good || !Number.isFinite(x) || !Number.isFinite(y) || +x.toFixed(d) === +y.toFixed(d) ? 0 : Math.sign(x - y) * good; return Number.isFinite(x) && Number.isFinite(y) ? `<div><b class="${w > 0 ? 'good' : ''}">${x.toFixed(d)}${u}</b><small>${l}</small><b class="${w < 0 ? 'good' : ''}">${y.toFixed(d)}${u}</b></div>` : ''; }).join('')}</div>`;
}

export function openEntryConfirmModal(ctxApp) {
  const { state, openModal, closeModal, toast, refreshHeader } = ctxApp;
  const c = state.c, h = CH.ensure(c);
  if (h.cur) { toast('A meeting is under way: finish it first.'); return; }
  const info = CH.meetingInfo(h), days = h.due - c.day;
  const seeds = CH.standings(c).map(x => x.id);
  const rank = seeds.indexOf(CH.YOU);
  const opp = seeds[15 - rank];
  const d = C.DRIVERS[c.driver];
  const rc = CH.running(c);
  const sponsor = CH.sponsorPay(h, CH.YOU, rank);
  const upfront = CH.ENTRY + rc.meeting;
  const netUpfront = sponsor - upfront;

  openModal(`
    <h2>ENTER CHAMPIONSHIP MEETING ${h.k + 1}?</h2>
    ${days > 0 ? `<div class="panel badb" style="padding:7px 9px;font-size:11px">The meeting is in <b>${days} day${days === 1 ? '' : 's'}</b> (day ${h.due}). You can enter on the day. These are the costs as they stand now.</div>` : ''}
    <div class="mut" style="font-size:11px">${esc(info.place)} · ${info.dist} m · 16-boat knockout (seeded #${rank + 1} vs. ${esc(CH.nameOf(c, opp))})</div>
    <table class="tbl">
      <tr><th colspan="2">Committed Costs (deducted on entry / per race)</th><th class="r">Amount</th></tr>
      <tr><td>Entry fee</td><td class="mut">one-time</td><td class="r bad">-${baht(CH.ENTRY)}</td></tr>
      <tr><td>Upkeep, haulage &amp; mechanic</td><td class="mut">${baht(rc.upkeep)} / ${baht(rc.haul)} / ${baht(rc.mech)}</td><td class="r bad">-${baht(rc.meeting)}</td></tr>
      <tr><td>Fuel per race</td><td class="mut">${rc.raceFuel ? 'race fuel (≥2 bar)' : 'standard'}</td><td class="r bad">-${baht(rc.fuel)} / race</td></tr>
      <tr><td>Driver fee (${esc(d.name)})</td><td class="mut">paid win or lose</td><td class="r bad">${d.wage ? '-' + baht(d.wage) + ' / race' : 'FREE'}</td></tr>
      <tr><th colspan="2">Guaranteed &amp; Potential Returns</th><th class="r">Amount</th></tr>
      <tr><td>Sponsor turn-up pay</td><td class="mut">seeded #${rank + 1}</td><td class="r good">+${baht(sponsor)}</td></tr>
      <tr><td>Prize ladder</td><td class="mut">W / F / SF / QF / Plate W</td><td class="r yel">${baht(CH.PRIZE.W)} / ${baht(CH.PRIZE.F)} / ${baht(CH.PRIZE.SF)} / ${baht(CH.PRIZE.QF)} / ${baht(CH.PRIZE.PW)}</td></tr>
      <tr class="me"><td colspan="2"><b>Net on entry (before race fuel/wages)</b></td><td class="r"><b class="${netUpfront >= 0 ? 'good' : 'bad'}">${netUpfront >= 0 ? '+' : ''}${baht(netUpfront)}</b></td></tr>
    </table>
    <div class="panel badb" style="padding:7px 9px;font-size:10.5px">
      <b class="ora">CONSEQUENCES:</b> Entering commits today to the knockout meeting. Hull, engine, shaft and prop wear carry from round to round unless mended in the Workshop. First-round losers drop into the Plate bracket (at least 2 races).
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end">
      <button class="ghost" id="mCancel">CANCEL</button>
      ${days > 0 ? `<button class="alt" id="mFerry">WORK THE FERRY UNTIL THE DAY (+${baht(800 * days)})</button>` : `<button class="alt" id="mWatch">WATCH FROM BANK (FREE)</button>
      <button class="pk" id="mConfirm" ${c.money < Math.max(0, -netUpfront) ? 'disabled' : ''}>CONFIRM &amp; ENTER</button>`}
    </div>
  `);
  document.getElementById('mCancel').onclick = closeModal;
  const on = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
  const done = (msg) => { closeModal(); ctxApp.save(); toast(msg); mainTab = 'champ'; chView = 'bracket'; ctxApp.go('race'); };
  on('mFerry', () => { while (c.day < h.due) C.ferryDay(c); ctxApp.save(); openEntryConfirmModal(ctxApp); });
  on('mWatch', () => { CH.openMeeting(c, false); done('You are watching this one from the bank.'); });
  on('mConfirm', () => { CH.openMeeting(c, true); done(`Entered. Sponsor ${baht(sponsor)} in, ${baht(upfront)} out.`); });
}

export function openTeamProfile(id, ctxApp) {
  const { state, openModal, closeModal } = ctxApp;
  const c = state.c, h = CH.ensure(c), me = id === CH.YOU;
  const def = me ? null : CH.seatOf(c, id);
  const t = me ? c : CH.teamOf(h, id);
  const sp = CH.teamSpec(c, id);
  const st = CH.statsOf(c, id);
  const rank = CH.standings(c).findIndex(r => r.id === id) + 1;
  const isFav = h.fav === id;

  let A = null; try { if (!me && c.river) A = RV.appraise(c, id); } catch (e) { A = null; }
  const boatHtml = !A ? '' : `<div class="panel" style="padding:7px 9px;margin-top:6px">
      <h3>THE BOAT · "${esc(A.boat)}" <small>its own record, which goes with it if it is sold</small></h3>
      <div style="font-size:10.5px;display:flex;flex-direction:column;gap:2px">${RV.boatLines(A.B).map((l) => `<div>${esc(l)}</div>`).join('')}</div>
      <div class="mut sec-txt" style="margin-top:5px">Everything on her, as she floats: hull, engine, turbo, shaft, gearbox, prop${A.extras.length ? ', ' + esc(A.extras.map((e) => e.name.toLowerCase()).join(', ')) : ''}, her set-up and her paint. The parts would fetch about ${baht(A.worth)} second-hand.${A.why.length ? ' ' + esc(A.owner) + ' will want more than that: ' + esc(A.why.join(', ')) + '.' : ''} You have ${baht(c.money)}.</div>
      ${A.blocked ? `<div class="ora sec-txt" style="margin-top:4px">${esc(A.blocked)}</div>` : `<div style="display:flex;gap:6px;align-items:center;margin-top:5px;flex-wrap:wrap"><input type="text" inputmode="numeric" id="tpOffer" placeholder="your offer, baht" style="width:11em"><button class="sm pk" id="tpBuy">MAKE AN OFFER FOR THE BOAT</button><span class="sec-txt" id="tpSay"></span></div>`}
    </div>`;
  const backs = c.trade ? T.dealsOf(c, id) : [], dealHtml = !backs.length ? '' : `<div class="panel" style="padding:7px 9px;margin-top:6px"><h3>${me ? 'YOUR AGREEMENTS' : 'WHO BACKS THEM'} <small>its lettering is on the boat</small></h3>${backs.map((d) => { const s = T.shopById[d.shop]; return `<div style="font-size:11px;padding:2px 0"><span style="background:${s.col[0]};color:${s.col[1]};font-weight:700;font-size:9.5px;padding:1px 5px">${esc(s.mark)}</span> <b>${esc(s.name)}</b> ${esc(T.dealTitle(d))}, until day ${d.to}. <span class="mut">${esc(d.why || '')}</span></div>`; }).join('')}</div>`;
  openModal(`
    <div class="row-between">
      <div>
        <h2>${esc(me ? c.name : def.team)}</h2>
        <div class="mut" style="font-size:10.5px">Ranked #${rank} of 16 · "${esc(sp.name)}"${def ? ` · Driver: ${esc(def.driver)} · Owner: ${esc(def.owner || def.team)}` : ''}</div>
      </div>
      ${me ? '' : `<button class="sm ${isFav ? 'pk on' : 'ghost'}" id="tpFav">${isFav ? '♥ FOLLOWING' : '♡ FOLLOW'}</button>`}
    </div>
    <canvas id="tpPrev" width="320" height="90" style="width:100%;height:auto;aspect-ratio:320/90;image-rendering:pixelated;background:linear-gradient(#d46a3a 0 62%,#17513f 62%);border:1px solid var(--line)"></canvas>
    ${dealHtml}
    ${def ? `<div class="gaz"><small>${esc(def.team)}</small>${esc(def.say)}</div><div class="mut" style="font-size:10.5px">${esc(def.creed)}</div>` : ''}
    <div class="grid-2" style="gap:6px">
      <div class="panel" style="padding:7px 9px">
        <h3>PARTS</h3>
        <div style="font-size:10.5px;display:flex;flex-direction:column;gap:2px">
          <div><span class="mut">Hull:</span> ${C.HULLS[t.hull].name}</div>
          <div><span class="mut">Engine:</span> ${C.ENGINES[t.engine].name}</div>
          <div><span class="mut">Turbo:</span> ${C.TURBOS[t.turbo].name}</div>
          <div><span class="mut">Shaft:</span> ${C.SHAFTS[t.shaft].name}</div>
          <div><span class="mut">Prop:</span> ${C.PROPS[t.prop].name}</div>
        </div>
      </div>
      <div class="panel" style="padding:7px 9px">
        <h3>RECORD</h3>
        <div style="font-size:10.5px;display:flex;flex-direction:column;gap:2px">
          <div><span class="mut">Races / Wins:</span> ${st.races} / ${st.wins}</div>
          <div><span class="mut">Meetings Won:</span> ${st.mw}</div>
          <div><span class="mut">DNF / Blown:</span> ${st.dnf} / ${st.blown}</div>
          <div><span class="mut">Driver Skill:</span> ${(sp.skill * 100).toFixed(0)} · Nerve ${(sp.reckless * 100).toFixed(0)} · Steady ${(sp.steady * 100).toFixed(0)} · Care ${(sp.care * 100).toFixed(0)}</div>
          <div><span class="mut">Money:</span> ${me ? baht(c.money) : baht(t.money)}</div>
        </div>
      </div>
    </div>
    ${boatHtml}
    <div style="display:flex;justify-content:flex-end"><button class="ghost" id="tpClose">CLOSE</button></div>
  `);
  paintMini(document.getElementById('tpPrev'), sp);
  document.getElementById('tpClose').onclick = closeModal;
  const buyB = document.getElementById('tpBuy'), offerI = document.getElementById('tpOffer');
  if (offerI) offerI.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') buyB.click(); };
  if (buyB) buyB.onclick = () => { const n = parseInt(String(offerI.value).replace(/[^0-9]/g, ''), 10) || 0, r = RV.buyBoat(c, id, n);
    if (!r.ok) { const sy = document.getElementById('tpSay'); sy.className = 'sec-txt ora'; sy.textContent = r.say; return; }
    // how she was set up when she changed hands is kept as a saved outfit (workshop, SAVED OUTFITS), so she can be put back together as she raced
    if (r.asBought && c.book) { const L = c.book.outfits = c.book.outfits || []; L.unshift({ id: c.day + '-b-' + r.key, name: `"${A.boat}" as bought`.slice(0, 40), day: c.day, auto: false, parts: r.asBought.parts, tune: r.asBought.tune, kw: r.asBought.kw, fin: null }); while (L.length > 6) L.pop(); }
    ctxApp.save(); ctxApp.refreshHeader(); closeModal(); ctxApp.toast(r.say); if (ctxApp.rerenderBracket) ctxApp.rerenderBracket(); };
  const fav = document.getElementById('tpFav');
  if (fav) fav.onclick = () => { h.fav = h.fav === id ? null : id; closeModal(); ctxApp.rerenderBracket(); };
}

function buildBracketGrid(c, m, mode) {
  const h = c.champ;
  const ORDER = [1, 16, 8, 9, 5, 12, 4, 13, 3, 14, 6, 11, 7, 10, 2, 15];
  const nx = CH.nextRace(c);
  const byRd = (rd) => m.races.filter(r => r.rd === rd);
  const winOf = (r) => r ? (r.w === 0 ? r.a : r.b) : null;
  const loseOf = (r) => r ? (r.w === 0 ? r.b : r.a) : null;
  const seedNum = (id) => id ? m.seeds.indexOf(id) + 1 : '';

  const mkSlot = (id, rec, place) => {
    const laneIdx = rec ? (rec.a === id ? 0 : 1) : place; /* the pair is drawn in seed order, and your own race is always run with you as the first boat */
    const isWin = rec && rec.w === laneIdx;
    const isMe = id === CH.YOU;
    const isFav = id && id === h.fav;
    let et = '';
    if (rec && rec.x && rec.x[laneIdx]) {
      const x = rec.x[laneIdx];
      et = x[3] ? 'RED' : x[0] ? x[0].toFixed(2) + 's' : String(x[4] || 'DNF').slice(0, 6);
    } else if (rec && rec.wo && !isWin) {
      et = 'W/O';
    }
    return `<div class="brk-slot ${isWin ? 'win' : ''} ${isMe ? 'me' : ''} ${isFav ? 'fav' : ''}">
      <span class="sd">${seedNum(id)}</span>
      <span class="nm" ${id ? `data-team="${id}"` : ''}>${id ? (isFav ? '♥ ' : '') + esc(CH.nameOf(c, id)) : '<span class="mut">TBD</span>'}</span>
      <span class="et">${et}</span>
    </div>`;
  };

  const mkCard = (rd, idx, a, b, rec) => {
    const isNext = nx && nx.rd === rd && nx.i === idx;
    const hasMe = a === CH.YOU || b === CH.YOU;
    const hasFav = h.fav && (a === h.fav || b === h.fav);
    let foot = `<span class="mut">${rec ? (rec.up ? '<b class="pk">UPSET</b>' : rec.m ? `+${rec.m.toFixed(2)}s` : 'done') : isNext ? '<b class="yel">NEXT ON DECK</b>' : 'waiting'}</span>`;
    if (rec && rec.sp) {
      foot += `<button class="ghost" data-replay="${rd}:${idx}">REPLAY</button>`;
    } else if (isNext) {
      foot += `<button class="${hasMe ? 'pk' : 'alt'}" data-watch-next="1">${hasMe ? 'RACE' : 'WATCH LIVE'}</button>`;
    }
    return `<div class="brk-match ${isNext ? 'next' : ''} ${hasMe ? 'mine' : ''} ${hasFav ? 'fav' : ''}">
      ${mkSlot(a, rec, 0)}
      ${mkSlot(b, rec, 1)}
      <div class="brk-foot">${foot}</div>
    </div>`;
  };

  const r1 = byRd('R1');
  let cols;
  if (mode === 'plate') {
    const pq = byRd('PQ'), ps = byRd('PS'), pf = byRd('PF');
    const pqPairs = Array.from({ length: 4 }, (_, i) => [loseOf(r1[i * 2]), loseOf(r1[i * 2 + 1])]);
    const psPairs = Array.from({ length: 2 }, (_, i) => [winOf(pq[i * 2]), winOf(pq[i * 2 + 1])]);
    const pfPair = [winOf(ps[0]), winOf(ps[1])];
    cols = [['PQ', 'Plate QF (4)', pqPairs, pq], ['PS', 'Plate SF (2)', psPairs, ps], ['PF', 'Plate Final', [pfPair], pf]];
  } else {
    const qf = byRd('QF'), sf = byRd('SF'), fn = byRd('F');
    const r1Pairs = Array.from({ length: 8 }, (_, i) => [m.seeds[ORDER[i * 2] - 1], m.seeds[ORDER[i * 2 + 1] - 1]]);
    const qfPairs = Array.from({ length: 4 }, (_, i) => [winOf(r1[i * 2]), winOf(r1[i * 2 + 1])]);
    const sfPairs = Array.from({ length: 2 }, (_, i) => [winOf(qf[i * 2]), winOf(qf[i * 2 + 1])]);
    const fnPair = [winOf(sf[0]), winOf(sf[1])];
    cols = [['R1', 'Round 1 (16)', r1Pairs, r1], ['QF', 'Quarter-Finals (8)', qfPairs, qf], ['SF', 'Semi-Finals (4)', sfPairs, sf], ['F', 'Final', [fnPair], fn]];
  }

  if (!cols.some(([code]) => code === mobRound)) mobRound = cols[0][0];

  return `
    <div class="round-nav">
      ${cols.map(([code, lbl]) => `<button class="seg-btn ${mobRound === code ? 'on' : ''}" data-mrd="${code}">${code}</button>`).join('')}
    </div>
    <div class="brk-scroll"><div class="brk-grid ${mode === 'plate' ? 'plate' : ''}" data-mrd-active="${mobRound}">
      ${cols.map(([code, lbl, prs, recs]) => `
        <div class="brk-col ${mobRound === code ? 'mob-on' : ''}">
          <div class="brk-col-hdr">${lbl}</div>
          <div class="brk-matches">${prs.map(([a, b], i) => mkCard(code, i, a, b, recs[i])).join('')}</div>
        </div>`).join('')}
    </div></div>`;
}

export function renderBracket(host, ctxApp) {
  todaysWater(ctxApp.state);
  const { state, startRace, toast } = ctxApp;
  const c = state.c, h = CH.ensure(c);
  const nextIdx = c.beaten.findIndex(b => !b);
  const dflt = nextIdx < 0 ? C.RIVALS.length - 1 : nextIdx;
  const focus = ladPick !== null && C.unlocked(c, ladPick) ? ladPick : dflt;
  const days = h.due - c.day, fit = C.canRace(c);
  const nx = CH.nextRace(c);

  let bodyHtml = '';
  if (mainTab === 'ladder') {
    const R = C.rivalAt(c, focus);
    const mySpec = C.buildSpec(c);
    const cond = C.conditions(c, focus);
    const need = R.entry + C.DRIVERS[c.driver].wage + betAmt;
    bodyHtml = `<div class="lad-body">
      <div class="panel lad-top">
        <h3>8-RIVAL LADDER <small>${c.beaten.filter(Boolean).length} / ${C.RIVALS.length} beaten</small></h3>
        <div class="ladder-track">
          ${C.RIVALS.map((_, i) => C.rivalAt(c, i)).map((rv, i) => `
            <div class="lad-node ${i === focus ? 'next' : c.beaten[i] ? 'beaten' : 'locked'}" ${C.unlocked(c, i) ? `data-lad="${i}" style="cursor:pointer"` : ''}>
              <b>${i + 1}. ${esc(shortName(rv.name))}</b><br>
              <span style="font-size:9px">${c.beaten[i] ? (i === focus ? 'REMATCH' : 'BEATEN ✓') : i === dflt ? 'NEXT' : 'LOCKED'}</span>
            </div>`).join('')}
        </div>
      </div>
      ${(() => { const lost = ((c.book || {}).lost || []).slice(0, 3); if (!lost.length) return ''; const hh = CH.ensure(c);
        const next = (L) => { const ri = C.RIVALS.findIndex((rv, ri2) => rv.name === L.to || C.rivalAt(c, ri2).name === L.to); if (ri >= 0) return C.unlocked(c, ri) ? 'on this ladder, any day you like' : 'on this ladder, once you reach them'; if (/cup/i.test(L.at)) return 'the next Lantern Cup'; if (/challenger|stranger|daily/i.test(L.at)) return 'strangers do not come back'; return `Championship meeting ${hh.k + 1}, day ${hh.due}, if the draw allows`; };
        return `<div class="panel lad-side"><h3>UNFINISHED BUSINESS <small>the last ${lost.length === 1 ? 'crew' : lost.length + ' crews'} to beat you</small></h3>
          <table class="tbl"><tr><th>Day</th><th>Who</th><th>Where</th><th>By</th><th>Next chance</th></tr>${lost.map((L) => `<tr><td>${L.day}</td><td><b>${esc(L.to)}</b>${L.boat ? `<br><span class="mut">${esc(L.boat)}</span>` : ''}</td><td>${esc(L.at)} · ${L.d} m</td><td class="bad">${L.by ? L.by.toFixed(3) + ' s' : esc(L.why)}</td><td class="mut">${esc(next(L))}</td></tr>`).join('')}</table></div>`; })()}
      <div class="panel hot lad-tape">
        <h3>TALE OF THE TAPE — ${c.beaten[focus] ? 'REMATCH' : 'NEXT RIVAL'} <small>${R.dist} m · ${cond.words}${state.actualWx === 'clear' ? '' : ', ' + (state.actualWx === 'rain' ? 'rain' : 'cloudy')}</small></h3>
        <div class="grid-2 lad-lanes" style="margin-bottom:8px">
          <div style="background:#070a12;border:1px solid #ff2e9366;padding:8px">
            <div class="pk" style="font-weight:700;font-size:11px">LANE 1: YOU</div>
            <canvas id="ladMe" width="220" height="72" style="width:100%;height:auto;image-rendering:pixelated"></canvas>
            <div style="font-size:11px"><b>${esc(c.name)}</b> · ${Math.round(mySpec.engineKw * (1 + 0.85 * mySpec.boostBar))} kW · ${Math.round(mySpec.hullMass + mySpec.engineMass + mySpec.driverMass + (mySpec.ballast || 0))} kg</div>
          </div>
          ${tapeHtml(mySpec, R.spec)}
          <div style="background:#070a12;border:1px solid #19e3ff66;padding:8px">
            <div class="cy" style="font-weight:700;font-size:11px">LANE 2: ${esc(R.name.toUpperCase())}</div>
            <canvas id="ladOpp" width="220" height="72" style="width:100%;height:auto;image-rendering:pixelated"></canvas>
            <div style="font-size:11px"><b>${esc(R.boat)}</b> · ${Math.round(R.spec.engineKw * (1 + 0.85 * R.spec.boostBar))} kW · ${Math.round(R.spec.hullMass + R.spec.engineMass + R.spec.driverMass + (R.spec.ballast || 0))} kg</div>
            <div style="font-size:10px"><span class="mut">Driver:</span> ${esc(R.driver || R.name)}${R.owner && R.owner !== R.driver ? ` · <span class="mut">Owner:</span> ${esc(R.owner)}` : ''}</div>
            ${R.out ? `<div class="ora" style="font-size:10px">Laid up: ${esc(R.out)}. No race until they mend it, before the next meeting.</div>` : ''}
            <div class="mut" style="font-size:10px;font-style:italic">${esc(R.say)}</div>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">
          <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">
            <span class="tag yel">PURSE ${baht(C.purseFor(c, focus))}</span>
            <span class="tag">ENTRY ${baht(R.entry)}</span>
            <span class="mut" style="font-size:10px;margin-left:6px">SIDE BET:</span>
            ${[0, 500, 2000, 10000].filter(b => b <= c.money).map(b => `<button class="sm ${betAmt === b ? 'pk on' : 'ghost'}" data-bet="${b}">${b ? baht(b) : 'NONE'}</button>`).join('')}
          </div>
          <button class="pk lg" id="ladRaceBtn" ${c.money >= need && fit ? '' : 'disabled'}>RACE NOW →</button>
        </div>
        <div class="mut" style="font-size:10px;margin-top:4px">${fit ? (c.money >= need ? 'A race takes the day.' : `You need ${baht(need)} for the entry, the driver and the bet.`) : c.stored ? 'Your boat is in storage while you drive for a factory.' : 'Your boat is not fit to race: mend it in the workshop.'}
        </div>
      </div></div>`;
  } else if (mainTab === 'works') {
    bodyHtml = worksHtml(c);
  } else if (mainTab === 'events') {
    const K = C.cup(c), chg = C.challenger(c), u = C.undercard(c), wage = C.DRIVERS[c.driver].wage;
    const pays = u.done ? [0, 0] : cardOdds(c, u), stake = Math.min(betAmt || 500, u.cap, Math.max(0, c.money));
    bodyHtml = `
      <div class="grid-2">
        <div class="panel hot">
          <h3>THE LANTERN CUP <small>every 5th day · 4-boat knockout</small></h3>
          <div style="font-size:11px;margin-bottom:6px">${K.stage === 'none' ? `Next cup starts in <b class="yel">${K.inDays} day${K.inDays === 1 ? '' : 's'}</b> (Day ${c.day + K.inDays}). ${c.cups ? `You have won it ${c.cups === 1 ? 'once' : c.cups + ' times'}.` : 'You have not won it yet.'}` : K.stage === 'final' ? `<b class="pk">THE FINAL IS TODAY: ${esc(K.R.name)}</b>, ${K.R.dist} m, ${esc(K.cond.words)}. Winner takes ${baht(K.R.purse)}. Race anything else first and you forfeit.` : `<b class="pk">SEMI-FINAL TODAY: ${esc(K.R.name)}</b>, ${K.R.dist} m, ${esc(K.cond.words)}. Entry ${baht(K.R.entry)}; the cup is worth ${baht(K.prize)}; the final is tomorrow. The other semi: ${esc(K.others[0].name)} v ${esc(K.others[1].name)}.`}</div>
          ${K.stage === 'none' ? '' : `<button class="sm pk" id="evCup" ${fit && c.money >= K.R.entry + wage ? '' : 'disabled'}>RACE THE ${K.stage === 'final' ? 'FINAL' : 'SEMI-FINAL'} →</button>`}
        </div>
        <div class="panel cyb">
          <h3>TODAY'S CHALLENGER <small>one day only</small></h3>
          <div style="font-size:11px;margin-bottom:6px"><b>${esc(chg.name)}</b> — "${esc(chg.boat)}" · ${chg.dist} m · Purse <b class="yel">${baht(chg.purse)}</b> · Entry ${baht(chg.entry)}</div>
          ${chg.wants ? `<div class="sec-txt" style="margin-bottom:6px">They would sooner have raced you over <b class="yel">${chg.wants === 1600 ? 'the mile' : chg.wants + ' m'}</b>, for more money, but this boat has not earned it. <button class="mini alt" id="evShake" ${fit ? '' : 'disabled'}>SHAKEDOWN RUN</button></div>` : ''}
          <button class="sm pk" id="evDaily" ${fit && c.money >= chg.entry + wage ? '' : 'disabled'}>RACE CHALLENGER →</button>
        </div>
      </div>
      <div class="panel pkb">
        <h3>TONIGHT'S UNDERCARD <small>watch &amp; bet · does NOT use up your day</small></h3>
        <div class="row-between" style="flex-wrap:wrap;gap:8px">
          <div><b>${esc(C.rivalAt(c, u.a).name)}</b> vs. <b>${esc(C.rivalAt(c, u.b).name)}</b> · ${u.dist} m · ${u.cond.words}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            ${u.done ? '<span class="mut">Run tonight already.</span>' : stake <= 0 ? '<span class="mut">No money to put on it.</span>' : `<span class="mut" style="font-size:10px">STAKE ${baht(stake)} (max ${baht(u.cap)}):</span>
            ${[u.a, u.b].map((ri, k) => `<button class="sm alt" data-card="${k}">BACK ${esc(C.rivalAt(c, ri).name.toUpperCase())} · pays ${pays[k]} to 1</button>`).join('')}`}
          </div>
        </div>
        ${u.done ? '' : `<div style="margin-top:6px;display:flex;gap:4px;align-items:center;flex-wrap:wrap"><span class="mut" style="font-size:10px">STAKE:</span>${[500, 1000, 2000].filter((b) => b <= c.money).map((b) => `<button class="sm ${(betAmt || 500) === b ? 'pk on' : 'ghost'}" data-bet="${b}">${baht(b)}</button>`).join('')}</div>`}
      </div>`;
  } else {
    // CHAMPIONSHIP
    let chBody = '';
    if (chView === 'bracket') {
      const m = h.cur || h.done[h.done.length - 1], nextInfo = CH.meetingInfo(h);
      const gate = h.cur ? '' : `<div class="panel hot on-deck"><div><span class="tag yel">MEETING ${h.k + 1}</span> <b style="margin-left:6px">${esc(nextInfo.place)}</b> <span class="mut">${nextInfo.dist} m · ${esc(nextInfo.words)} ·</span> ${days > 0 ? `in <b class="yel">${days} day${days === 1 ? '' : 's'}</b>` : '<b class="pk">TODAY</b>'}</div><div><button class="${days > 0 ? 'alt' : 'pk'}" id="brConfirm">${days > 0 ? 'COSTS &amp; ENTRY' : 'ENTER OR WATCH →'}</button></div></div>`;
      chBody = !m ? gate + '<div class="panel"><div class="mut" style="font-size:11.5px">No meeting has been held yet this season. The meetings go ahead whether you turn up or not.</div></div>' : `
        ${nx ? `
        <div class="panel hot on-deck">
          <div>
            <span class="tag ${nx.mine ? 'yel' : 'cy'}">${CH.ROUND_NAMES[nx.rd]}</span>
            <b style="margin-left:6px">${esc(CH.nameOf(c, nx.a))}</b> <span class="mut">(${kwKg(c, nx.a)})</span>
            <span class="mut">vs.</span>
            <b>${esc(CH.nameOf(c, nx.b))}</b> <span class="mut">(${kwKg(c, nx.b)})</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:5px">
            <button class="${nx.mine ? 'pk' : 'alt'}" id="brWatch">${nx.mine ? 'RACE MY MATCH →' : 'WATCH LIVE →'}</button>
            <button class="ghost sm" id="brSim1">${nx.mine ? 'RUN IT WITHOUT WATCHING' : 'SKIP TO THE RESULT'}</button>
            ${nx.mine ? '' : '<button class="ghost sm" id="brSimRound">RUN THE ROUND</button>'}
          </div>
        </div>` : h.cur ? `<div class="panel hot on-deck"><div><b class="yel">MEETING COMPLETE.</b> <span class="mut">Close it to book the points and the prize money.</span></div><div><button class="pk" id="brClose">CLOSE THE MEETING →</button></div></div>` : gate}
        <div class="panel">
          <div class="row-between" style="margin-bottom:6px;flex-wrap:wrap;gap:6px">
            <h3 style="margin:0;border:0;padding:0">MEETING ${m.k + 1} · ${esc(m.info.place)} <small>${m.info.dist} m · ${esc(m.info.words)}</small></h3>
            <div class="seg">
              <button class="seg-btn ${drawMode === 'main' ? 'on' : ''}" data-draw="main">MAIN DRAW (16)</button>
              <button class="seg-btn ${drawMode === 'plate' ? 'on' : ''}" data-draw="plate">PLATE DRAW (8)</button>
            </div>
          </div>
          ${buildBracketGrid(c, m, drawMode)}
          <div class="mut" style="font-size:9.5px;margin-top:4px">Gold border = YOU · Pink border = Followed team (♥ ${h.fav ? esc(CH.nameOf(c, h.fav)) : 'none'}) · Click any team name for profile.</div>
        </div>`;
    } else if (chView === 'standings') {
      const rows = CH.standings(c);
      chBody = `<div class="panel"><h3>SEASON ${h.s} STANDINGS <small>after ${h.k} of ${CH.MEETINGS} meetings</small></h3>
        <table class="tbl">
          <tr><th>#</th><th>Team</th><th>Spec</th><th class="r">Pts</th><th class="r">Places</th></tr>
          ${rows.map((r, i) => `<tr class="${r.id === CH.YOU ? 'me' : r.id === h.fav ? 'fav' : ''}">
            <td>${i + 1}</td>
            <td><span data-team="${r.id}" style="cursor:pointer;text-decoration:underline dotted">${r.id === h.fav ? '♥ ' : ''}${esc(CH.nameOf(c, r.id))}</span></td>
            <td class="mut" style="font-size:10px">${kwKg(c, r.id)}</td>
            <td class="r"><b>${r.pts}</b></td>
            <td class="r mut" style="font-size:10px">${(h.places[r.id] || []).join(' ')}</td>
          </tr>`).join('')}
        </table></div>`;
    } else if (chView === 'teams') {
      const rows = CH.standings(c);
      chBody = `<div class="panel"><h3>THE SIXTEEN</h3>
        <div class="grid-2">${rows.map((r, i) => `<div class="panel" style="padding:7px 9px;background:#070a12">
          <div class="row-between"><b>${i + 1}. ${esc(CH.nameOf(c, r.id))}</b><button class="sm ghost" data-team="${r.id}">PROFILE</button></div>
          <div class="mut" style="font-size:10px">${esc(CH.boatOf(c, r.id))} · ${kwKg(c, r.id)}</div>
        </div>`).join('')}</div></div>`;
    } else {
      chBody = `<div class="panel"><h3>SEASON ${h.s} CALENDAR <small>${CH.MEETINGS} meetings</small></h3>
        <table class="tbl">
          <tr><th>#</th><th>Venue</th><th>Dist</th><th class="r">Day / Status</th></tr>
          ${Array.from({ length: CH.MEETINGS }, (_, k) => {
            const info = CH.meetingInfo(h, k);
            const done = h.done.find(m => m.s === h.s && m.k === k);
            const win = done && done.seeds.find(id => done.placed[id] === 'W');
            return `<tr class="${k === h.k ? 'me' : ''}"><td>${k + 1}</td><td>${esc(info.place)}</td><td>${info.dist} m</td><td class="r">${done ? 'Won: ' + esc(CH.nameOf(c, win)) : k === h.k ? (h.cur ? '<b class="pk">UNDER WAY</b>' : days <= 0 ? '<b class="yel">TODAY</b>' : 'Day ' + h.due) : 'Day ' + (h.due + 7 * (k - h.k))}</td></tr>`;
          }).join('')}
        </table>
        ${h.cur ? '' : '<div style="margin-top:8px"><button class="alt" id="brConfirm">MEETING COSTS &amp; ENTRY</button></div>'}
      </div>`;
    }

    bodyHtml = `
      <div class="seg">
        ${[['bracket', 'BRACKET'], ['standings', 'STANDINGS'], ['teams', '16 TEAMS'], ['calendar', 'CALENDAR']].map(([k, l]) => `<button class="seg-btn ${chView === k ? 'on' : ''}" data-cview="${k}">${l}</button>`).join('')}
      </div>
      ${chBody}`;
  }

  host.innerHTML = `
  <div class="race-hub-bg">
 <div class="pad wide" style="display:flex;flex-direction:column;gap:8px;padding-bottom:24px">
      <div class="row-between" style="flex-wrap:wrap;gap:6px">
        <div class="seg">
          <button class="seg-btn ${mainTab === 'ladder' ? 'on' : ''}" data-mtab="ladder">LADDER (${c.beaten.filter(Boolean).length}/${C.RIVALS.length})</button>
          <button class="seg-btn ${mainTab === 'champ' ? 'on' : ''}" data-mtab="champ">CHAMPIONSHIP</button>
          <button class="seg-btn ${mainTab === 'events' ? 'on' : ''}" data-mtab="events">EVENTS &amp; BETS</button>
          <button class="seg-btn ${mainTab === 'works' ? 'on' : ''}" data-mtab="works">FACTORY LEAGUE</button>
        </div>
        ${h.cur || mainTab === 'works' ? '' : '<button class="ghost sm" id="brQuickConfirm">MEETING COSTS &amp; ENTRY</button>'}
      </div>
      ${bodyHtml}
    </div>
  </div>`;

  // Wire handlers
  if (mainTab === 'works') wireWorks(host, ctxApp, () => renderBracket(host, ctxApp));
  host.querySelectorAll('[data-mtab]').forEach(b => b.onclick = () => { mainTab = b.dataset.mtab; renderBracket(host, ctxApp); });
  host.querySelectorAll('[data-cview]').forEach(b => b.onclick = () => { chView = b.dataset.cview; renderBracket(host, ctxApp); });
  host.querySelectorAll('[data-draw]').forEach(b => b.onclick = () => { drawMode = b.dataset.draw; renderBracket(host, ctxApp); });
  host.querySelectorAll('[data-mrd]').forEach(b => b.onclick = () => { mobRound = b.dataset.mrd; renderBracket(host, ctxApp); });
  host.querySelectorAll('[data-bet]').forEach(b => b.onclick = () => { betAmt = +b.dataset.bet; renderBracket(host, ctxApp); });
  host.querySelectorAll('[data-team]').forEach(el => el.onclick = () => openTeamProfile(el.dataset.team, ctxApp));
  host.querySelectorAll('[data-go-race]').forEach(b => b.onclick = () => startRace(b.dataset.goRace));
  const again = () => { ctxApp.save(); renderBracket(host, ctxApp); };
  const myRace = (n) => { if (!CH.canStart(c, CH.YOU)) { CH.runNext(c); toast('Your boat cannot start, so the race goes to them. Mend it in the workshop.'); again(); return; } startRace('player', { champNx: n }); };
  const wBtn = host.querySelector('#brWatch');
  if (wBtn && nx) wBtn.onclick = () => (nx.mine ? myRace(nx) : startRace('spectator'));
  const sim1 = host.querySelector('#brSim1');
  if (sim1) sim1.onclick = () => {
    if (nx && nx.mine && !confirm('Let the river run your race with nobody at the tiller? Uncle Lek launches for you.')) return;
    const r = nx && nx.mine && CH.canStart(c, CH.YOU) && CH.canStart(c, (CH.readyRace(c) || nx).b) ? CH.runNext(c, runHeadless({ ...CH.raceOpts(c, nx), playerRT: 0.3 }).race) : CH.runNext(c);
    if (r && r.rec) toast(`${CH.ROUND_NAMES[r.rec.rd]}: ${CH.nameOf(c, r.rec.w === 0 ? r.rec.a : r.rec.b)} beat ${CH.nameOf(c, r.rec.w === 0 ? r.rec.b : r.rec.a)} (${r.rec.why}).`);
    again();
  };
  const simR = host.querySelector('#brSimRound');
  if (simR) simR.onclick = () => { const rd = nx.rd; let n = 0; for (let g = 0; g < 16; g++) { const q = CH.nextRace(c); if (!q || q.rd !== rd || q.mine) break; CH.runNext(c); n++; } toast(`${n} race${n === 1 ? '' : 's'} run.`); again(); };
  const cl = host.querySelector('#brClose');
  if (cl) cl.onclick = () => { const s0 = h.s, k0 = h.k, mine = CH.finishMeeting(c); if (mine && mine.place === 'W') saveOutfit(c, `Won meeting ${k0 + 1}, season ${s0}`, true); /* the boat that won is kept as an outfit to go back to */ let msg = !mine ? '' : mine.place === 'OUT' ? 'The meeting is over. You watched.' : `You ${CH.PLACE_WORDS[mine.place]}: ${mine.pts} points and ${baht(mine.prize)}.`;
    if (h.s !== s0) { const L = h.hist[h.hist.length - 1]; msg += ` SEASON ${s0} IS OVER: ${CH.nameOf(c, L.champ).toUpperCase()} ${L.champ === CH.YOU ? 'ARE' : 'IS'} CHAMPION OF THE RIVER.`; }
    toast(msg); again(); };
  host.querySelectorAll('[data-lad]').forEach(el => el.onclick = () => { ladPick = +el.dataset.lad; renderBracket(host, ctxApp); });
  const evS = host.querySelector('#evShake'); if (evS) evS.onclick = () => startRace('test', { shake: true });
  const evD = host.querySelector('#evDaily'); if (evD) evD.onclick = () => startRace('player', { daily: true, bet: 0 });
  const evC = host.querySelector('#evCup'); if (evC) evC.onclick = () => startRace('player', { cup: true });
  host.querySelectorAll('[data-card]').forEach(b => b.onclick = () => { const U = C.undercard(c), pays = cardOdds(c, U), stake = Math.min(betAmt || 500, U.cap, c.money); if (U.done || stake <= 0) return; startRace('spectator', { card: { pick: +b.dataset.card, stake, pays } }); });
  const cf1 = host.querySelector('#brConfirm'), cf2 = host.querySelector('#brQuickConfirm');
  if (cf1) cf1.onclick = () => openEntryConfirmModal(ctxApp);
  if (cf2) cf2.onclick = () => openEntryConfirmModal(ctxApp);

  host.querySelectorAll('[data-replay]').forEach(b => b.onclick = () => {
    const [rd, idx] = b.dataset.replay.split(':');
    const m = h.cur || h.done[h.done.length - 1];
    const rec = m.races.filter(r => r.rd === rd)[+idx];
    if (rec && rec.sp) startRace('spectator', { replayRec: rec, info: m.info });
  });

  const lr = host.querySelector('#ladRaceBtn');
  if (lr) lr.onclick = () => { const Rn = C.rivalAt(c, focus); if (Rn.out) { toast(`${Rn.name} cannot race today: ${Rn.out}. They mend it before the next meeting.`); return; } startRace('player', { rivalIdx: focus, bet: betAmt }); };

  if (mainTab === 'ladder') {
    paintLane(host.querySelector('#ladMe'), C.buildSpec(c));
    paintLane(host.querySelector('#ladOpp'), C.rivalAt(c, focus).spec);
  }
}
