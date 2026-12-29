// Screen 2: WORKSHOP — Fast test-and-tune loop with your boat on the river, in the day's weather & light (outing.js),
// DYNO PULL sweep, safe conflict-guarded RESTORE + 1-step UNDO, pinned BASELINE comparison and RPM crosshair guide.
import * as C from '../src/career.js';
import { buildBoat, torqueNA, topOf, propLoad } from '../src/sim.js';
import { tell } from '../src/dyno.js';
import { initStruct } from '../src/struct.js';
import { line as shakeLine } from './shakedown.js';
import { ticketOf } from '../src/reach.js';
import { DISTANCES, PARAMS, SCREWS, liveryEditor, liveryInput } from '../src/presets.js';
import { todName } from '../src/render.js';
import * as T from '../src/shops.js';
import { propMan } from '../src/propman.js';
import * as BL from '../src/baseline.js';
import { baht, esc, todaysWater } from './state.js';
import { clockOn, hm } from './clock.js';
import { OUT_H, OUT_W, Outing } from './outing.js';
import { copyText, openCompare, runWith, testSlips, tuneText } from './slips.js';
import { saveOutfit, fitOutfit, outfitMissing } from './logbook.js';
import { cleanMods, shape, spinOf } from '../src/engine-mods.js';
import { builderHtml, hushBuilder, stopBuilder, wireBuilder } from './enginebuild.js';
import { EnginePic, wireEngine } from './enginepic.js';
import { openHullShop } from './hullshop.js';
import { openIdleTape } from './idletape.js';
import { wireMute } from './volume.js';
import { KIND_TABS, SCREW_KEYS, TUNE_KEYS, catStrip, dynoPanel, loadLine, partHead, partRow, say, sayLine, shortName, showTune, tuneRow, wireTune } from './benchui.js';

let pvRaf = null;
const out = new Outing(), pic = new EnginePic();
let propBusy = '', propSaid = '';
let draft = null; /* { engine, mods }: an engine drawn in the builder and not built yet. The dyno and the sound are the drawn one; the boat is not */
/** The career with the drawn engine in her, or the career itself when nothing is drawn. */
const drawn = (c) => (draft && draft.engine === c.engine ? Object.assign({}, c, { mods: Object.assign({}, c.mods, { [c.engine]: draft.mods }) }) : c);
let mineCat = 'all'; /* which of your own parts are on show */
let engineOn = false, wot = false, pulling = false, pullT = 0;
let dynoRpm = 900, dynoThr = 0.08, dynoBoost = 0, dynoTimer = null;
let hoverRpm = null; // B3: vertical RPM guide across torque & prop curves

/** The free-build garage runs its own engine on the same dyno graph: it sets the live dot here. */
export function setDynoLive(on, rpm, boost) { engineOn = !!on; if (on) { dynoRpm = rpm; dynoBoost = boost; } }
export function stopWorkshopLoop() {
  stopBuilder();
  if (pvRaf) { cancelAnimationFrame(pvRaf); pvRaf = null; }
  if (dynoTimer) { clearInterval(dynoTimer); dynoTimer = null; }
  engineOn = false; wot = false; pulling = false; pullT = 0; dynoThr = 0.08;
}

export function safetyBadge(c, kind, id) {
  if (!c.structural || !['hull', 'shaft', 'prop'].includes(kind)) return '';
  const cc = { ...c, [kind]: id };
  const sp = C.buildSpec(cc), b = buildBoat(sp, 0), st = initStruct(b);
  if (kind === 'shaft') {
    return `<span class="tag cy">SHAFT · ${(st.Tcap / 1000).toFixed(2)} kN·m</span>`;
  }
  if (kind === 'hull') return `<span class="tag cy">${st.mat.name} · ${(st.Mcap / 1000).toFixed(0)} kN·m</span>`;
  return `<span class="tag cy">${st.blades} BL · ${(st.bladeCap / 1000).toFixed(1)} kN</span>`;
}

let dynoSeen = null; tell(() => { if (dynoSeen && dynoSeen[0].isConnected) drawDynoCanvas(...dynoSeen); }); /* an engine nobody has run before is drawn by the hump on its card, and again when its own curve is in */
export function drawDynoCanvas(cv, spec) {
  if (!cv || !cv.isConnected) return; dynoSeen = [cv, spec];
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const Wd = Math.max(240, Math.round(cv.clientWidth || 360)), Hd = Math.max(110, Math.round(cv.clientHeight || 200)); /* as tall as the room it is given */
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) {
    cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr);
  }
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font = '10.5px ui-monospace, Menlo, Consolas, monospace';

  const b = buildBoat(spec, 0), rmax = spec.redline * 1.2, o = { thrust: 0, Q: 0, J: 0 };
  const L = 40, R = 10, T = 50, B = 24, pw = Wd - L - R, ph = Hd - T - B;
  const eng = (rpm, boost) => torqueNA(b, rpm) * (1 + 0.85 * boost);
  const tmax = Math.max(50, topOf(b) * (1 + 0.85 * spec.boostBar) * 1.2);
  const X = (rpm) => L + rpm / rmax * pw;
  const Y = (t) => T + ph - Math.min(1, Math.max(0, t / tmax)) * ph;

  c.fillStyle = '#090b12'; c.fillRect(0, 0, Wd, Hd);
  const tstep = [10, 20, 50, 100, 200, 500, 1000, 2000].find(q => tmax / q <= 4) || 2000;
  const rstep = rmax > 7000 ? 2000 : 1000;
  c.strokeStyle = '#1b2030'; c.lineWidth = 1; c.beginPath();
  for (let t = 0; t <= tmax; t += tstep) { const y = Math.round(Y(t)) + 0.5; c.moveTo(L, y); c.lineTo(L + pw, y); }
  for (let r = 0; r <= rmax; r += rstep) { const x = Math.round(X(r)) + 0.5; c.moveTo(x, T); c.lineTo(x, T + ph); }
  c.stroke();

  c.fillStyle = '#9aa1b8'; c.textAlign = 'right';
  for (let t = 0; t <= tmax; t += tstep) c.fillText(String(t), L - 4, Y(t) + 3);
  c.textAlign = 'center';
  for (let r = rstep; r <= rmax; r += rstep) c.fillText(String(r / 1000) + 'k', X(r), T + ph + 13);
  c.fillText('RPM', L + pw / 2, Hd - 2);
  c.textAlign = 'left';

  c.fillStyle = 'rgba(255,46,74,0.12)';
  c.fillRect(X(spec.redline), T, L + pw - X(spec.redline), ph);
  c.strokeStyle = '#c2364a'; c.setLineDash([3, 3]);
  c.beginPath(); c.moveTo(X(spec.redline), T); c.lineTo(X(spec.redline), T + ph); c.stroke();
  if (spec.limiter && spec.cutAt > 0) { c.strokeStyle = '#ff9d2e'; c.beginPath(); c.moveTo(X(C.cutOf(spec)), T); c.lineTo(X(C.cutOf(spec)), T + ph); c.stroke(); c.fillStyle = '#ff9d2e'; c.textAlign = spec.cutAt > 1.05 ? 'right' : 'left'; c.fillText('LIMIT', X(C.cutOf(spec)) + (spec.cutAt > 1.05 ? -3 : 3), T + 24); c.textAlign = 'left'; } /* where the limiter has been turned to */
  c.setLineDash([]);

  const plot = (f, col, lw) => {
    c.save(); c.beginPath(); c.rect(L, T - 1, pw, ph + 2); c.clip();
    c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
    for (let x = 0; x <= pw; x += 2) {
      const rpm = x / pw * rmax, y = T + ph - Math.max(0, f(rpm) / tmax) * ph;
      if (x === 0) c.moveTo(L + x, y); else c.lineTo(L + x, y);
    }
    c.stroke(); c.restore();
  };
  if (spec.boostBar > 0) plot(r => eng(r, 0), '#6d768a', 1.2);
  plot(r => eng(r, spec.boostBar), '#ffe14a', 2);
  plot(r => propLoad(spec, r, 0, o).Q, '#ff2e93', 1.8);
  plot(r => propLoad(spec, r, 20, o).Q, '#19e3ff', 1.8);

  // B3: Shared vertical RPM guide across torque & prop curves
  const guideRpm = hoverRpm !== null ? hoverRpm : (engineOn ? dynoRpm : null);
  if (guideRpm !== null) {
    const gr = Math.max(0, Math.min(rmax, guideRpm));
    const gx = X(gr);
    const tq = eng(gr, spec.boostBar);
    const p0 = propLoad(spec, gr, 0, o).Q;
    const p72 = propLoad(spec, gr, 20, o).Q;
    c.strokeStyle = 'rgba(255,255,255,0.42)'; c.lineWidth = 1; c.setLineDash([2, 2]);
    c.beginPath(); c.moveTo(gx, T); c.lineTo(gx, T + ph); c.stroke(); c.setLineDash([]);
    const dot = (y, col) => { c.fillStyle = col; c.beginPath(); c.arc(gx, Y(y), 3.5, 0, 6.3); c.fill(); };
    dot(tq, '#ffe14a'); dot(p0, '#ff2e93'); dot(p72, '#19e3ff');
    const lbl = `${Math.round(gr)} rpm · ENG ${Math.round(tq)} · P0 ${Math.round(p0)} · P72 ${Math.round(p72)} N·m`;
    c.fillStyle = 'rgba(8,10,16,0.88)';
    c.fillRect(L + 2, T + 2, Math.min(pw - 4, lbl.length * 6.3 + 8), 15);
    c.fillStyle = '#f0ede2';
    c.fillText(lbl, L + 6, T + 13);
  }

  if (engineOn) {
    const rx = X(Math.min(rmax, dynoRpm)), ry = Y(eng(dynoRpm, dynoBoost));
    c.fillStyle = dynoRpm > spec.redline ? '#ff3b3b' : '#ffe14a'; c.strokeStyle = '#fff'; c.lineWidth = 1.6;
    c.beginPath(); c.arc(rx, ry, 5, 0, 6.3); c.fill(); c.stroke();
  }
  c.fillStyle = '#ffe14a'; c.fillRect(8, 10, 12, 2); c.fillText('ENG TORQUE (N·m)', 24, 14);
  c.fillStyle = '#ff2e93'; c.fillRect(156, 10, 12, 2); c.fillText('PROP @ 0', 172, 14);
  c.fillStyle = '#19e3ff'; c.fillRect(8, 26, 12, 2); c.fillText('PROP @ 72 km/h', 24, 30);
  c.fillStyle = '#c2364a'; c.textAlign = 'right'; c.fillText('RED ' + spec.redline + (spinOf(spec.engineId) > 1 ? ' (ENGINE ' + Math.round(spec.redline * spinOf(spec.engineId)) + ')' : ''), Wd - 8, 30);
  c.fillStyle = '#7e869c'; c.fillText('CALCULATED LOAD CURVES · ENGINE PREVIEW', Wd - 8, 43);
}

/** The upright line that reads all the curves off at one engine speed, wherever the pointer is on the graph. */
export function wireDyno(cv, getSpec) {
  if (!cv) return;
  cv.onpointermove = (e) => { const r = cv.getBoundingClientRect(), L = 40 / (cv.clientWidth || r.width), R = 10 / (cv.clientWidth || r.width), f = (e.clientX - r.left) / Math.max(1, r.width); hoverRpm = Math.max(0, Math.min(1, (f - L) / Math.max(0.01, 1 - L - R))) * getSpec().redline * 1.2; drawDynoCanvas(cv, getSpec()); };
  cv.onpointerleave = () => { hoverRpm = null; drawDynoCanvas(cv, getSpec()); };
  hoverRpm = null; drawDynoCanvas(cv, getSpec());
  if (window.ResizeObserver) new ResizeObserver(() => drawDynoCanvas(cv, getSpec())).observe(cv); /* it is drawn to fit its place, so a new size is a new drawing */
}
/** Selling a spare to the scrap man, wherever the button is: a part a shop would mind losing asks twice. */
export function wireSell(host, ctxApp, again) {
  const c = ctxApp.state.c;
  host.querySelectorAll('[data-sell]').forEach((b) => { b.onclick = (e) => { e.stopPropagation();
    const [k, id] = b.dataset.sell.split(':'), warn = T.sellWarning(c, k, id);
    if (warn && !(b.dataset.armed && Date.now() - b.dataset.armed > 700)) { if (!b.dataset.armed) { b.dataset.armed = Date.now(); b.textContent = `YES, SELL FOR ${baht(C.sellValue(c, k, id))}`; b.closest('.part-row').children[0].insertAdjacentHTML('beforeend', `<div class="ora sec-txt" style="margin-top:3px">${esc(warn)} Press again to sell it to the scrap man.</div>`); } return; }
    if (C.sell(c, k, id)) { ctxApp.refreshHeader(); ctxApp.toast(`Sold spare ${C.TABLES[k][id].name}.`); again(); } }; });
}

/** A1: Safe Restore — check every value against fitted part ranges BEFORE mutating anything. */
function attemptSafeRestore(tr, ctxApp, host) {
  const { state, openModal, closeModal, toast } = ctxApp;
  const c = state.c;
  const conflicts = [];
  for (const k of TUNE_KEYS) {
    if (tr.tune[k] === undefined) continue;
    const r = C.tuneRange(c, k);
    if (r && (tr.tune[k] < r[0] - 1e-6 || tr.tune[k] > r[1] + 1e-6)) {
      const lbl = shortName(k);
      conflicts.push(`${lbl}: saved ${tr.tune[k]} outside current fitted range (${r[0]}–${r[1]})`);
    }
  }
  if (conflicts.length) {
    openModal(`
      <h2>RESTORE CONFLICT</h2>
      <div class="mut sec-txt">The currently fitted parts do not allow all six values from that saved run. Nothing was changed and no parts were bought.</div>
      <div class="panel badb" style="padding:8px">
        ${conflicts.map(line => `<div style="font-size:12px;margin:2px 0">• ${esc(line)}</div>`).join('')}
      </div>
      <div style="display:flex;justify-content:flex-end;gap:6px">
        <button class="ghost sm" id="rcClose">CANCEL</button>
      </div>
    `);
    document.getElementById('rcClose').onclick = closeModal;
    return;
  }
  state.prevTuneUndo = { ...c.tune };
  C.putTune(c, tr.tune);
  renderWorkshop(host, ctxApp);
  toast(`Restored setup from ${tr.et.toFixed(3)} s run. Undo available.`);
}

export function renderWorkshop(host, ctxApp) {
  todaysWater(ctxApp.state);
  const { state, refreshHeader, toast, startRace, getAudio, openLogbook } = ctxApp;
  const c = state.c; if (draft && (draft.engine !== c.engine || state.wsTab !== 'engine')) { draft = null; hushBuilder(); }
  const spec = C.buildSpec(c);
  const kw = Math.round(spec.engineKw * (1 + 0.85 * spec.boostBar));
  const mass = Math.round(spec.hullMass + spec.engineMass + spec.driverMass + (spec.ballast || 0));
  const kwt = Math.round((kw / mass) * 1000);
  const noSlip = Math.round((spec.propPitch * spec.redline / 60 / (spec.gearRatio || 1)) * 3.6);
  const wxTag = `${clockOn() && !state.previewOverride ? hm(state.pierTod) + ' · ' : ''}${todName(state.pierTod).toUpperCase()}${state.pierWx === 'rain' ? ' · RAIN' : state.pierWx === 'overcast' ? ' · CLOUD' : ''}`;

  const bill = (what, cost) => C.quote(c, 'mend:' + what, cost); /* what the repair costs, what a shop pays of it, and what is left for you */
  const condItems = [
    ['ENG', c.engDmg[c.engine] || 0, bill('engine', C.engineRepairCost(c)), 'engine'],
    ['HULL', c.hullBroken ? 1 : C.structWear(c, 'hull'), bill('hull', c.hullBroken ? C.hullRepairCost(c) : C.structRepairCost(c, 'hull')), c.hullBroken ? 'hull' : 'hullwear'],
    ['SHAFT', C.structWear(c, 'shaft'), bill('shaft', C.structRepairCost(c, 'shaft')), 'shaft'],
    ['PROP', C.structWear(c, 'prop'), bill('prop', C.structRepairCost(c, 'prop')), 'prop'],
  ].map(([l, x, q, a]) => [l, x, q.due, a, q]);
  const mendTotal = condItems.reduce((s, x) => s + x[2], 0);
  const like = (a, b) => a.d === b.d && a.condKey === b.condKey; /* a time is only measured against times over the same course on the same day's water */
  const base = BL.baselineOf(c);
  /* parts, driver and settings: the baseline is a whole boat. Written again as you move a slider */
  const baseLine = () => { const diffs = base ? BL.changes(base, c, shortName) : []; return base ? `<span class="ws-ell" title="${esc(diffs.length ? 'Changed since: ' + diffs.join(' · ') : 'It races in the other lane on test runs, unless you ask for an empty lane, until you pin another.')}"><b class="cy">BASELINE</b> ${esc(BL.words(base))} <span class="mut">· ${base.et.toFixed(3)} s over ${base.d} m</span></span>${diffs.length ? `<span class="ora" title="${esc(diffs.join(' · '))}">${diffs.length} change${diffs.length > 1 ? 's' : ''} since</span>` : '<span class="good">same boat as today</span>'}` : '<span class="mut"><b class="cy">NO BASELINE YET.</b> Your first finished test run becomes it.</span>'; };

  /* what is worn, small, under the boat; the whole of it with the reasons is on the PARTS page */
  const condStrip = `<div class="cond-strip">${condItems.map(([lbl, w, cost, act, q]) => { const left = Math.max(0, Math.round((1 - w) * 100)), cls = left < 50 ? 'bad' : left < 85 ? 'warn' : '';
    return `<div title="${esc(q.share ? `Normally ${baht(q.price)}; ${q.who} pays ${baht(q.share)}` : cost && c.money < cost ? `${baht(cost - c.money)} short` : '')}"><span>${lbl} <b class="${left < 50 ? 'bad' : left < 85 ? 'ora' : 'good'}">${left}%</b></span><div class="bar-meter"><i class="${cls}" style="width:${left}%"></i></div>${q.price ? `<button class="mini ghost" data-mend="${act}" ${c.money >= cost ? '' : 'disabled'}>MEND ${cost ? baht(cost) : 'FREE'}</button>` : '<small class="mut">sound</small>'}</div>`; }).join('')}</div>`;

  const tabs = `<div class="seg ws-tabs">${[['tune', 'TUNE &amp; DYNO'], ['parts', 'PARTS'], ['engine', 'ENGINE'], ['crew', 'CREW'], ['livery', 'LIVERY']].map(([k, l]) => `<button class="seg-btn ${state.wsTab === k ? 'on' : ''}" data-wtab="${k}">${l}</button>`).join('')}<button class="seg-btn" id="wsHullShop" title="A hull, a shaft and a propeller made to measure">HULL SHOP</button></div>`;
  let bodyHtml = '', bench = null;
  if (state.wsTab === 'engine') { const rid = C.recipeId(c.engine), have = C.modsOf(c), mods = draft ? draft.mods : have, lent = C.onLoan(c, 'engine', c.engine);
    if (rid) bench = { id: rid, name: C.ENGINES[c.engine].name, mods, was: draft ? have : null, wasWord: draft ? 'On the boat' : 'Stock', specWith: (m) => C.buildSpec(Object.assign({}, c, { mods: { [c.engine]: m } })), shop: { have: (c.modBox || {})[c.engine] || {}, price: C.ENGINES[c.engine].price, money: c.money, lent: lent ? T.shopById[lent].name : '', dirty: !!draft } };
    bodyHtml = bench ? builderHtml(bench) : '<div class="panel mut">This engine does not come apart.</div>';
  } else if (state.wsTab === 'parts') {
    const mine = [...C.KINDS.flatMap((k) => c.owned[k].filter((id) => C.TABLES[k][id]).map((id) => ({ k, id, o: C.TABLES[k][id], on: c[k] === id }))), ...Object.entries(C.EXTRAS).filter(([id]) => c[id]).map(([id, o]) => ({ k: 'extra', id, o, on: true }))];
    const n = (k) => mine.filter((x) => x.k === k).length, kinds = KIND_TABS.filter(([k]) => mineCat === 'all' || mineCat === k);
    bodyHtml = `
      <div class="panel">
        <div class="part-tabs">${catStrip([['all', 'ALL', mine.length], ...KIND_TABS.map(([k, l]) => [k, l, n(k)])], mineCat)}</div>
        ${kinds.map(([k, l]) => { const rows = mine.filter((x) => x.k === k).sort((a, b) => b.on - a.on || a.o.price - b.o.price);
          return `${partHead(rows.length ? 1 : 3, l, rows.length)}${rows.map(({ id, o, on }) => { const lent = k === 'extra' ? null : C.onLoan(c, k, id), sellV = C.sellValue(c, k, id);
            return partRow({ k, id, o, fitted: on, tags: `${lent ? `<span class="tag cy">ON LOAN FROM ${esc(T.shopById[lent].name.toUpperCase())}</span>` : o.barn ? '<span class="tag ora">RETIRED MARINE ENGINE</span>' : o.special ? '<span class="tag ora">MADE FOR YOU</span>' : ''}${k === 'engine' && C.modsOf(c, id) ? `<span class="tag yel">REBUILT: ${esc(shape(C.recipeId(id), C.modsOf(c, id)).toUpperCase())}</span>` : ''}${safetyBadge(c, k, id)}`,
              acts: `<button class="sm ${on ? 'ghost' : 'alt'}" data-fit="${k}:${id}" ${on ? 'disabled' : ''}>${on ? 'FITTED' : 'FIT'}</button>${k === 'engine' && on && C.recipeId(id) ? '<button class="sm pk" data-wtab="engine">TAKE IT APART</button>' : ''}${sellV ? `<button class="sm ghost" data-sell="${k}:${id}" title="Sell to the scrap man">SELL ${baht(sellV)}</button>` : ''}` }); }).join('')}<button class="mini ghost ws-more" data-shopfor="${k}">${rows.length ? 'MORE' : 'GET'} ${l} IN THE SHOPS →</button>`; }).join('')}
      </div>
      <div class="ws-under">
        <div class="panel">
          <h3>SAVED OUTFITS <small>a boat you can go back to</small></h3>
          ${((c.book || {}).outfits || []).map((o) => { const miss = outfitMissing(c, o), wreck = c.hullBroken && o.parts.hull !== c.hull, same = C.KINDS.every((k) => c[k] === o.parts[k]), d = Object.keys(o.best || {})[0];
            return `<div class="cond-row" style="grid-template-columns:1fr auto auto;align-items:start"><span><b>${esc(o.name)}</b><br><span class="mut sec-txt">${esc(C.HULLS[o.parts.hull].name)} · ${esc(C.ENGINES[o.parts.engine].name)} · ${o.kw} kW · saved day ${o.day}${o.fin ? ` · finished ${o.fin[0]} of ${o.fin[1]}` : ''}${d ? ` · ${d} m in ${(+o.best[d]).toFixed(3)} s` : ''}</span><br>
              <span class="sec-txt ${miss.length || wreck ? 'bad' : 'good'}">${miss.length ? 'no longer in the shed: ' + miss.map((k) => esc(C.TABLES[k][o.parts[k]].name)).join(', ') : wreck ? 'mend the wrecked hull first' : same ? 'fitted now (the tune may differ)' : 'every part is in your shed: fitting it is free'}</span></span>
              <button class="sm alt" data-ofit="${o.id}" ${miss.length || wreck ? 'disabled' : ''}>FIT</button><button class="sm ghost" data-odel="${o.id}" title="Forget this outfit">×</button></div>`; }).join('') || '<div class="mut sec-txt">Nothing saved. Save the boat as she is before you change her: an old outfit is the way back.</div>'}
          <div style="display:flex;gap:4px;margin-top:6px"><input type="text" id="wsOutName" maxlength="40" placeholder="${esc(C.ENGINES[c.engine].name)} · day ${c.day}" style="flex:1;min-width:0"><button class="sm pk" id="wsOutSave" ${c.book ? '' : 'disabled'}>SAVE OUTFIT</button></div>
        </div>
        <div class="panel">
          <h3>CONDITION <small>${mendTotal ? baht(mendTotal) + ' to mend all' : 'all sound'}</small></h3>
          <div class="ws-cond">
            ${condItems.map(([lbl, w, cost, act, q]) => {
              const left = Math.max(0, Math.round((1 - w) * 100));
              const cls = left < 50 ? 'bad' : left < 85 ? 'warn' : '';
              return `<div class="cond-row">
                <span>${lbl}</span>
                <div class="bar-meter"><i class="${cls}" style="width:${left}%"></i></div>
                <span style="text-align:right;color:${left < 50 ? 'var(--bad)' : left < 85 ? 'var(--ora)' : 'var(--good)'}">${left}%</span>
                <button class="sm ghost" data-mend="${act}" ${q.price && c.money >= cost ? '' : 'disabled'}>${q.price ? (cost ? baht(cost) : 'FREE') : 'OK'}</button>
              </div>${q.share ? `<div class="good sec-txt" style="text-align:right;margin:-2px 0 3px">normally ${baht(q.price)}; ${esc(q.who)} pays ${baht(q.share)}</div>` : ''}${cost && c.money < cost ? `<div class="bad sec-txt" style="text-align:right;margin:-2px 0 3px">${baht(cost - c.money)} short for the ${lbl.toLowerCase()}</div>` : ''}`;
            }).join('')}
          </div>
          ${(() => { const cant = condItems.filter((it) => it[2] && c.money < it[2]).sort((a, b) => a[2] - b[2])[0]; if (!cant) return ''; const net = state.fish && state.fish.keepnet ? state.fish.keepnet.length : 0;
            return `<div class="panel" style="background:#080b12;border-left:3px solid var(--ora);padding:6px 8px;margin-top:6px"><div class="sec-txt">The cheapest repair you cannot pay for is the ${cant[0].toLowerCase()}: <b class="ora">${baht(cant[2] - c.money)} short</b>. A day on the ferry pays 800 ฿. The river pays for fish${net ? `, and there ${net === 1 ? 'is 1 fish' : 'are ' + net + ' fish'} in your keepnet to sell` : ''}.</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:5px"><button class="sm alt" id="wsToFish">GO FISHING →</button><button class="sm ghost" id="wsToPier">BACK TO THE PIER (FERRY)</button></div></div>`; })()}
          ${(() => { const bk = c.book || {}, rc = bk.recent || []; return rc.length || bk.repairs ? `<div class="mut sec-txt" style="margin-top:6px">${rc.length ? `Finished <b class="${rc.filter(Boolean).length / rc.length < 0.6 ? 'bad' : 'good'}">${rc.filter(Boolean).length} of her last ${rc.length}</b> starts. ` : ''}${bk.repairs ? `Repairs paid since day ${bk.repairsFrom || 1}: <b class="ora">${baht(bk.repairs)}</b>.` : ''}</div>` : ''; })()}
          ${mendTotal > 0 ? `<button class="sm alt" id="wsMendAll" style="width:100%;margin-top:6px" ${c.money >= mendTotal ? '' : 'disabled'}>MEND ALL (${baht(mendTotal)})</button>` : ''}
        </div>
      </div>`;
  } else if (state.wsTab === 'crew') {
    bodyHtml = `
      <div class="panel">
        <h3>DRIVERS <small>paid per race · XP improves skill · who is for hire changes each season</small></h3>
        ${Object.entries(C.DRIVERS).filter(([id, d]) => !d.gone || c.driver === id).map(([id, d]) => {
          const sk = C.driverSkill(c, id), active = c.driver === id;
          return `<div class="part-row ${active ? 'fitted' : ''}">
            <div style="min-width:0">
              <b>${esc(d.name)}</b>${d.age ? ` <span class="tag">${d.age}</span>` : ''} <span class="tag">${d.driverMass}kg</span> <span class="tag cy">SKILL ${(sk * 100).toFixed(0)}</span> <span class="tag ora">NERVE ${(d.reckless * 100).toFixed(0)}</span> <span class="tag" title="How alike their runs are">STEADY ${(d.steady * 100).toFixed(0)}</span> <span class="tag" title="How kindly they treat an engine">CARE ${(d.care * 100).toFixed(0)}</span>
              <div class="mut sec-txt" style="font-style:italic">${esc(d.note)}</div>
            </div>
            <button class="sm ${active ? 'ghost' : 'alt'}" data-drv="${id}" ${active ? 'disabled' : ''}>${active ? 'DRIVING' : d.wage ? baht(d.wage) + '/R' : 'FREE'}</button>
          </div>`;
        }).join('')}
      </div>`;
  } else if (state.wsTab === 'livery') {
    bodyHtml = `<div class="panel"><h3>LIVERY <small>free · the boat on the left wears it as you change it</small></h3><div id="wsLivBox">${liveryEditor(c.livery)}</div></div>`;
  } else {
    const runs = state.testRuns.slice(0, 6);
    /* what the arrows go back to: the pinned baseline's set-up, or with nothing pinned, how she was set when you first came in */
    if (!state.tuneMark || state.tuneMark.c !== c) state.tuneMark = { c, tune: { ...c.tune } };
    const back = (k) => (base && Number.isFinite(base.tune[k]) ? { v: base.tune[k], why: 'As on your baseline run' } : { v: state.tuneMark.tune[k], why: 'As she was when you first came into the workshop' });
    bodyHtml = `
      <div class="panel ws-tune">
        <h3><span>SET-UP</span><span class="h-acts">${state.prevTuneUndo ? '<button class="mini ghost" id="wsUndoRestore">UNDO RESTORE</button>' : ''}<button class="mini alt" id="wsCopyTune" title="The whole set-up as text, to paste anywhere">COPY TUNE</button></span></h3>
        ${TUNE_KEYS.map((k) => { const r = C.tuneRange(c, k); return tuneRow(k, { id: 'wt', min: r ? r[0] : undefined, max: r ? r[1] : undefined, value: c.tune[k], last: state.lastTunedKey === k, back: back(k) }); }).join('')}
        <div class="ora sec-txt ws-twist" id="wsTwist">${esc(C.twisted(c))}</div>${loadLine(c.tune)}
        <h3 class="ws-screws"><span>TURBO &amp; REVS</span></h3>
        ${SCREW_KEYS.map((k) => { const s = C.screw(c, k); return tuneRow(k, { id: 'wt', min: s.lo, max: s.hi, value: s.v, last: state.lastTunedKey === k, stock: s.stock, off: s.off }); }).join('')}
        ${sayLine('wt')}
      </div>
      <label class="ws-lane"><span>IN THE OTHER LANE</span><select id="wsLane"><option value="" ${c.testAlone ? '' : 'selected'}>${base ? 'Your baseline' : 'The same boat, until you have a baseline'}</option><option value="none" ${c.testAlone ? 'selected' : ''}>Nobody: the river to yourself</option></select></label>
      <label class="ws-lane"><span>RUN OVER</span><select id="wsDist"><option value="0">The next race on the ladder: ${C.rivalAt(c, c.beaten.findIndex((x) => !x) < 0 ? C.RIVALS.length - 1 : c.beaten.findIndex((x) => !x)).dist} m</option>${DISTANCES.map((d) => `<option value="${d}" ${c.testDist === d ? 'selected' : ''}>${d} m</option>`).join('')}</select></label>
      ${shakeLine(ticketOf(c), 'wsShake', c.stored)}
      <button class="pk lg ws-test" id="wsTestBtn" ${c.stored ? 'disabled' : ''}><span>TEST RUN <span class="kbd">[SPACE]</span></span>${clockOn() ? '<small>half an hour</small>' : ''}</button>
      <div class="panel ws-runs">
        <h3><span>TEST RUNS</span><span class="h-acts"><button class="mini alt" id="wsCompare" ${testSlips(state.testRuns, base).length > 1 ? '' : 'disabled'} title="Two runs side by side">COMPARE SLIPS</button></span></h3>
        <div class="ws-base row-between" id="wsBase">${baseLine()}</div>
        ${runs.length ? `<table class="tbl runs"><tr><th>ET</th><th>vs last</th><th>Trap</th><th class="wide">20 / 100 / 200 m</th><th>When</th><th class="grow">Set-up</th><th></th></tr>
          ${runs.map((tr, i) => {
            const prev = state.testRuns.slice(i + 1).find((x) => like(x, tr)), delta = prev ? tr.et - prev.et : 0;
            const isBest = !state.testRuns.some((x) => like(x, tr) && x.et < tr.et - 0.0005), isBase = !!base && base.run === tr.id, improved = prev && delta < -0.001, sp = tr.splits ? tr.splits.map((x) => x.t.toFixed(2)).join(' / ') : '';
            return `<tr class="${isBest ? 'best-run' : improved ? 'imp-run' : ''}" title="${esc(`${tr.d} m${sp ? ' · splits ' + sp : ''} · ${tr.set}`)}">
              <td><b class="${isBest || improved ? 'good' : ''}">${tr.et.toFixed(3)}</b>${isBest ? ' <span class="good">★</span>' : ''}</td>
              <td class="${!prev ? 'mut' : delta < -0.001 ? 'good' : delta > 0.001 ? 'ora' : 'mut'}">${prev ? (delta > 0 ? '+' : '') + delta.toFixed(3) : '–'}</td>
              <td>${tr.trap.toFixed(0)}</td><td class="wide mut">${sp || '–'}</td>
              <td class="mut">${tr.at ? hm(tr.at.hour) : 'Day ' + (tr.snap ? tr.snap.day : c.day)} · ${tr.d} m</td>
              <td class="grow mut"><span class="ws-ell">${esc(tr.set)}</span></td>
              <td class="r"><button class="mini ghost ${isBase ? 'on' : ''}" data-pin="${i}" title="${isBase ? 'This run is the baseline' : 'Race this boat, as she was on this run, in the other lane'}">${isBase ? 'BASE' : 'PIN'}</button>${tr.tune ? `<button class="mini ghost" data-restore="${i}" title="Put this run's settings back">RESTORE</button>` : ''}<button class="mini ghost" data-copyrun="${i}" title="This run's set-up as text">COPY</button></td></tr>`; }).join('')}
        </table><div class="mut sec-txt runs-key">★ and green: the quickest over that distance on that day's water. Rest on a row for its splits.</div>` : '<div class="mut sec-txt">Nothing run yet. Set her up, press TEST RUN, and the last six times are kept here.</div>'}
      </div>`;
  }
  if (c.stored) bodyHtml = '<div class="panel badb sec-txt">She is in storage while you drive for a factory. You can look her over and mend her, but she does not go on the water until you leave them.</div>' + bodyHtml;
  const oldMain = host.querySelector('.ws-main'), place = state.wsTab + ':' + mineCat, keepAt = oldMain && oldMain.dataset.place === place ? oldMain.scrollTop : 0, hostAt = host.scrollTop; /* fitting a part half way down the list leaves you half way down the list */
  const tq = C.tuneQuote(c);
  host.innerHTML = `
  <div class="ws-bg">
    <div class="ws-layout wb t-${['parts', 'engine', 'crew', 'livery'].includes(state.wsTab) ? state.wsTab : 'tune'}">
      <aside class="ws-hero">
        <div class="panel hot ws-boat">
          <div class="row-between ws-name">
            <span class="ws-ell"><button class="boat-link" id="wsLogBtn" title="Open boat logbook">${esc(c.name)} ↗</button> <span class="mut sec-txt">${esc(C.HULLS[c.hull].name)}</span></span>
            <span class="tag ${state.pierWx === 'rain' ? 'cy' : ''}">${wxTag}</span>
          </div>
          <canvas id="wsPreview" class="ws-preview ws-river" width="${OUT_W}" height="${OUT_H}"></canvas><div class="sec-txt ws-water" id="wsWater"></div>
          <div class="ws-kpis">
            <div class="kpi-box"><small>Power</small><b id="wsKw">${kw} kW</b></div>
            <div class="kpi-box"><small>Mass</small><b>${mass} kg</b></div>
            <div class="kpi-box"><small>kW/t</small><b id="wsKwt">${kwt}</b></div>
            <div class="kpi-box" title="How fast she would go if the propeller never slipped, at the redline"><small>No-slip</small><b id="wsNoSlip">${noSlip} km/h</b></div>
          </div>
          ${condStrip}
        </div>
        ${dynoPanel({ cv: 'wsDyno', pic: 'wsEnginePic', eng: 'wsEngBtn', rev: 'wsWotBtn', pull: 'wsPullBtn', rpm: 'wsRpm' }, { on: engineOn, pulling,
          extra: `<button class="sm ghost" id="wsPropMan" ${!propBusy && c.money >= tq.due && C.canRace(c) ? '' : 'disabled'} title="He tries eighteen propellers on the test water and fits the quickest">${propBusy || `PROP MAN (${tq.due ? baht(tq.due) : 'FREE: ' + esc(tq.who)})`}</button><button class="sm ghost" id="wsTape" title="Five minutes of this engine ticking over, as a file">RECORD IDLE</button>`,
          under: propSaid ? `<div class="good sec-txt" style="margin-top:5px">${esc(propSaid)}</div>` : '' })}
      </aside>
      <div class="ws-main">${tabs}${bodyHtml}</div>
    </div>
  </div>`;

  { const m = host.querySelector('.ws-main'); m.dataset.place = place; m.scrollTop = keepAt; host.scrollTop = hostAt; }
  // Wire handlers
  host.querySelector('#wsLogBtn')?.addEventListener('click', () => openLogbook && openLogbook());
  host.querySelectorAll('[data-wtab]').forEach(b => b.onclick = () => { state.wsTab = b.dataset.wtab; renderWorkshop(host, ctxApp); });
  if (host.querySelector('#wsHullShop')) host.querySelector('#wsHullShop').onclick = () => openHullShop({ spec: C.buildSpec(c), shop: { money: c.money, price: (k, w) => C.workPrice(c, k, w), stop: c.hullBroken } }, { app: ctxApp,
    set: (w, pos, load) => { for (const [k, v] of Object.entries(w)) if (!C.commission(c, k, v)) { toast('Not enough money for that.'); break; } C.putTune(c, { ...c.tune, enginePos: pos, seatAt: undefined, ballast: undefined, ballastAt: undefined, ...load }); refreshHeader(); ctxApp.save(); if (Object.keys(w).length) toast('Built, and on the boat.'); renderWorkshop(host, ctxApp); } });
  if (bench) wireBuilder(host, bench, { set: (m) => { const have = C.modsOf(c), now = cleanMods(bench.id, m); draft = JSON.stringify(now) === JSON.stringify(have) ? null : { engine: c.engine, mods: now }; renderWorkshop(host, ctxApp); const a = getAudio(); if (engineOn && a) a.updatePreview(null, C.buildSpec(drawn(c))); },
    build: () => { if (!draft || !C.rebuild(c, draft.mods)) { toast('Not enough money for that.'); return; } draft = null; propSaid = ''; refreshHeader(); ctxApp.save(); toast(`Built. She is now a ${shape(bench.id, C.modsOf(c))}.`); renderWorkshop(host, ctxApp); },
    drop: () => { draft = null; renderWorkshop(host, ctxApp); },
    quiet: () => { if (!engineOn) return; const a = getAudio(); engineOn = false; clearInterval(dynoTimer); dynoTimer = null; wot = false; pulling = false; dynoThr = 0.08; if (a) a.stopPreview(); renderWorkshop(host, ctxApp); }, audio: getAudio, app: ctxApp }, () => (engineOn ? { rpm: dynoRpm } : null), { engine: c.livery.engine }); else stopBuilder();
  host.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { mineCat = b.dataset.cat; renderWorkshop(host, ctxApp); });
  host.querySelectorAll('[data-shopfor]').forEach(b => b.onclick = () => ctxApp.go('shops', { tab: 'parts', cat: b.dataset.shopfor }));
  host.querySelector('#wsUndoRestore')?.addEventListener('click', () => {
    if (!state.prevTuneUndo) return;
    c.tune = { ...state.prevTuneUndo }; state.prevTuneUndo = null;
    C.clampTune(c); renderWorkshop(host, ctxApp); toast('Undid last restore.');
  });

  host.querySelectorAll('[data-fit]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.fit.split(':'); if (C.buy(c, k, id)) { refreshHeader(); toast(`Fitted ${C.TABLES[k][id].name}.`); renderWorkshop(host, ctxApp); } else if (k === 'hull' && c.hullBroken) toast('Mend the wrecked hull before you take her off the slip.'); }); /* yours already: fitting it costs nothing */
  wireSell(host, ctxApp, () => renderWorkshop(host, ctxApp));
  host.querySelector('#wsOutSave')?.addEventListener('click', () => { const nm = host.querySelector('#wsOutName').value.trim() || `${C.ENGINES[c.engine].name} · day ${c.day}`; if (saveOutfit(c, nm)) { ctxApp.save(); toast('Outfit saved: parts and tune.'); renderWorkshop(host, ctxApp); } });
  host.querySelectorAll('[data-ofit]').forEach((b) => b.onclick = () => { const o = ((c.book || {}).outfits || []).find((x) => x.id === b.dataset.ofit); if (o && fitOutfit(c, o)) { refreshHeader(); ctxApp.save(); toast(`Refitted as "${o.name}". It cost nothing.`); renderWorkshop(host, ctxApp); } });
  host.querySelectorAll('[data-odel]').forEach((b) => b.onclick = () => { const bk = c.book; if (bk && bk.outfits) { bk.outfits = bk.outfits.filter((x) => x.id !== b.dataset.odel); ctxApp.save(); renderWorkshop(host, ctxApp); } });
  const paid = (m0) => { const bk = c.book; if (bk && c.money < m0) { if (!bk.repairs) bk.repairsFrom = c.day; bk.repairs = (bk.repairs || 0) + (m0 - c.money); } };
  host.querySelector('#wsToFish')?.addEventListener('click', () => ctxApp.go('fishing'));
  host.querySelector('#wsToPier')?.addEventListener('click', () => ctxApp.go('pier'));
  host.querySelectorAll('[data-mend]').forEach(b => b.onclick = () => { const m0 = c.money; if (C.repair(c, b.dataset.mend)) { paid(m0); refreshHeader(); toast('Repaired.'); renderWorkshop(host, ctxApp); } });
  host.querySelector('#wsMendAll')?.addEventListener('click', () => { const m0 = c.money; for (const [, , , act] of condItems) C.repair(c, act); paid(m0); refreshHeader(); toast('Boat mended to 100%.'); renderWorkshop(host, ctxApp); });
  host.querySelectorAll('[data-drv]').forEach(b => b.onclick = () => { c.driver = b.dataset.drv; toast(`Hired ${C.DRIVERS[c.driver].name}.`); renderWorkshop(host, ctxApp); });
  host.querySelectorAll('[data-pin]').forEach(b => b.onclick = () => { if (!BL.pin(c, state.testRuns[+b.dataset.pin])) return; ctxApp.save(); renderWorkshop(host, ctxApp); toast('Pinned: this boat is the baseline until you pin another.'); });
  const slips = () => testSlips(state.testRuns, base);
  host.querySelector('#wsCopyTune')?.addEventListener('click', () => { const n = BL.snapshot(c), r = runWith(slips(), n.spec); copyText(tuneText(r || { name: c.name, spec: n.spec, parts: n.parts, driver: n.driver }), ctxApp); });
  host.querySelector('#wsCompare')?.addEventListener('click', () => openCompare(ctxApp, slips()));
  host.querySelectorAll('[data-copyrun]').forEach(b => b.onclick = () => { const r = slips().find((x) => x.id === state.testRuns[+b.dataset.copyrun].id); if (r) copyText(tuneText(r), ctxApp); });
  host.querySelectorAll('[data-restore]').forEach(b => b.onclick = () => attemptSafeRestore(state.testRuns[+b.dataset.restore], ctxApp, host));

  const applyTuneVal = (k, val) => {
    const own = SCREW_KEYS.includes(k), [, , dMin, dMax, , unit] = [...PARAMS, ...SCREWS].find(p => p[0] === k), r = own ? null : C.tuneRange(c, k), oldV = own ? C.screw(c, k).v : c.tune[k];
    const nextV = own ? C.turn(c, k, val) : Math.max(r ? r[0] : dMin, Math.min(r ? r[1] : dMax, +(Math.round(val * 1000) / 1000)));
    if (!own) c.tune[k] = nextV; state.lastTunedKey = k; propSaid = ''; showTune(host, k, nextV);
    if (Math.abs(nextV - oldV) > 1e-9) state.lastTuneDelta = { k, txt: `${oldV} → ${nextV} ${unit}` };
    say(host, 'wt', k, state.lastTuneDelta && state.lastTuneDelta.k === k ? esc(state.lastTuneDelta.txt) : '');
    const sp = C.buildSpec(c), ns = host.querySelector('#wsNoSlip'), bl = host.querySelector('#wsBase');
    drawDynoCanvas(host.querySelector('#wsDyno'), sp);
    { const p = Math.round(sp.engineKw * (1 + 0.85 * sp.boostBar)), a = host.querySelector('#wsKw'), b = host.querySelector('#wsKwt'), t = host.querySelector('#wsTwist'); if (a) a.textContent = `${p} kW`; if (b) b.textContent = Math.round(p / mass * 1000); if (t) t.textContent = C.twisted(c); }
    if (ns) ns.textContent = Math.round((sp.propPitch * sp.redline / 60 / (sp.gearRatio || 1)) * 3.6) + ' km/h';
    if (bl) bl.innerHTML = baseLine();
  };
  wireTune(host, 'wt', (k) => (SCREW_KEYS.includes(k) ? C.screw(c, k).v : c.tune[k]), applyTuneVal);
  if (host.querySelector('#wtSay')) say(host, 'wt', TUNE_KEYS.includes(state.lastTunedKey) || SCREW_KEYS.includes(state.lastTunedKey) ? state.lastTunedKey : 'propPitch');

  const livBox = host.querySelector('#wsLivBox');
  if (livBox) {
    const onLiv = (e) => { const r = liveryInput(c.livery, e.target); if (r === 'rebuild') renderWorkshop(host, ctxApp); };
    livBox.addEventListener('input', onLiv);
    livBox.addEventListener('click', (e) => { if (e.target.dataset.scheme !== undefined) onLiv(e); });
  }

  { const ln = host.querySelector('#wsLane'); if (ln) ln.onchange = () => { if (ln.value === 'none') c.testAlone = true; else delete c.testAlone; ctxApp.save(); ln.blur(); }; } /* let go of the list, or the space bar would open it again instead of running */
  { const sh = host.querySelector('#wsShake'); if (sh) sh.onclick = () => { state.wsScrollY = host.scrollTop; startRace('test', { shake: true }); }; }
  { const ds = host.querySelector('#wsDist'); if (ds) ds.onchange = () => { if (+ds.value) c.testDist = +ds.value; else delete c.testDist; ctxApp.save(); ds.blur(); }; }
  host.querySelector('#wsTestBtn')?.addEventListener('click', () => {
    state.wsScrollY = host.scrollTop;
    state.wsFocusSlider = state.lastTunedKey;
    startRace('test');
  });
  host.querySelector('#wsPropMan')?.addEventListener('click', () => {
    if (propBusy) return; propBusy = 'He is putting the boat on the test water...'; renderWorkshop(host, ctxApp);
    propMan(c, (n, of) => { propBusy = `The prop man is on the test water: run ${n + 1} of ${of}...`; const b = document.getElementById('wsPropMan'); if (b) b.textContent = propBusy; }, (r) => {
      propBusy = ''; const pr = C.PROPS[c.prop]; if (r && r.keep) { state.lastTunedKey = 'propPitch'; state.lastTuneDelta = null; }
      propSaid = !r ? '' : r.broke ? 'He found a better one, but you cannot pay him today.' : r.keep ? `He tried eighteen and fitted ${r.keep.propDiameter} m by ${r.keep.propPitch} m: ${r.best.toFixed(2)} s over ${r.dist} m on the test water${r.before < 1e9 ? ', from ' + r.before.toFixed(2) + ' s' : ''}. ${r.paid.share ? `${r.paid.who} paid ${baht(r.paid.share)}; you paid ${baht(r.paid.due)}.` : `He charged ${baht(r.paid.due)}.`} He only cuts the blank you own (${pr.name}).` : 'He tried eighteen and none was better than what you have. He charged nothing.';
      refreshHeader(); if (document.getElementById('vWorkshop').classList.contains('on')) renderWorkshop(host, ctxApp); ctxApp.save(); if (propSaid) toast(propSaid); });
  });

  wireEngine(host); wireDyno(host.querySelector('#wsDyno'), () => C.buildSpec(drawn(c)));

  // Engine audition & live DYNO PULL
  const startDynoTick = () => {
    clearInterval(dynoTimer);
    dynoTimer = setInterval(() => {
      const sp = C.buildSpec(drawn(c));
      let thrT = 0.08;
      if (pulling) {
        pullT += 0.03;
        if (pullT < 0.35) thrT = 0.1;
        else if (pullT < 3.6) thrT = 1.0;
        else if (pullT < 4.5) thrT = 0.05;
        else { pulling = false; const pb = document.getElementById('wsPullBtn'); if (pb) { pb.classList.remove('pk', 'on'); pb.classList.add('alt'); pb.textContent = 'DYNO PULL'; } }
      } else if (wot) thrT = 1.0;
      const river = !pulling && !!out.boat; if (river) { dynoRpm = out.boat.rpm; dynoThr = out.boat.throttle; dynoBoost = out.boat.boost; } else { // out on the water it is the simulation's engine; only the dyno pull is worked out here
      dynoThr += (thrT - dynoThr) * 0.18;
      const tgt = 880 + dynoThr * (sp.redline * 0.99 - 880);
      dynoRpm = Math.min(sp.redline * 1.01, dynoRpm + (tgt - dynoRpm) * (pulling ? 0.09 : 0.14)); // a slower engine fitted while a fast one screamed does not start at the fast one's revs
      dynoBoost = sp.boostBar > 0 ? Math.max(0, Math.min(sp.boostBar, ((dynoRpm / sp.redline) - 0.35) * sp.boostBar * 1.45 * (0.2 + 0.8 * dynoThr))) : 0; }
      const aud = getAudio();
      if (aud) aud.updatePreview(river ? out.tel() : { rpm: dynoRpm, throttle: dynoThr, boost: sp.boostBar > 0 ? dynoBoost / sp.boostBar : 0, load: dynoThr * 0.75, torque: 100, speed: pulling ? 18 : 0, immersion: pulling ? 0.9 : 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut: dynoRpm > sp.redline, launched: pulling, blown: false, stalled: false, crashed: false, slow: 1 }, sp);
      drawDynoCanvas(document.getElementById('wsDyno'), sp); { const ro = document.getElementById('wsRpm'); if (ro) ro.textContent = `${Math.round(dynoRpm * spinOf(sp.engineId))} rpm${dynoBoost > 0.05 ? ' · ' + dynoBoost.toFixed(2) + ' bar' : ''}`; }
    }, 30);
  };
  host.querySelector('#wsTape')?.addEventListener('click', () => { if (engineOn) { engineOn = false; clearInterval(dynoTimer); dynoTimer = null; wot = false; pulling = false; dynoThr = 0.08; const a = getAudio(); if (a) a.stopPreview(); renderWorkshop(host, ctxApp); } openIdleTape(ctxApp, C.buildSpec(drawn(c))); });
  wireMute(host.querySelector('#wsEngBtnSnd'), ctxApp);
  host.querySelector('#wsEngBtn')?.addEventListener('click', () => {
    engineOn = !engineOn;
    const aud = getAudio();
    if (engineOn) { dynoRpm = 880; dynoThr = 0.08; dynoBoost = 0; pulling = false; if (aud) aud.startPreview(C.buildSpec(drawn(c)), { crank: true }); startDynoTick(); }
    else { clearInterval(dynoTimer); dynoTimer = null; wot = false; pulling = false; dynoThr = 0.08; if (aud) aud.stopPreview({ off: true }); }
    renderWorkshop(host, ctxApp);
  });
  const wotBtn = host.querySelector('#wsWotBtn');
  if (wotBtn) {
    wotBtn.onpointerdown = (e) => { e.preventDefault(); pulling = false; wot = true; };
    wotBtn.onpointerup = wotBtn.onpointerleave = wotBtn.onpointercancel = () => { wot = false; };
  }
  host.querySelector('#wsPullBtn')?.addEventListener('click', (e) => {
    if (!engineOn) { host.querySelector('#wsEngBtn').click(); pulling = true; pullT = -0.7; renderWorkshop(host, ctxApp); return; } // started first, and given a moment to catch
    pulling = !pulling; pullT = 0; wot = false;
    e.currentTarget.classList.toggle('pk', pulling);
    e.currentTarget.classList.toggle('on', pulling);
    e.currentTarget.classList.toggle('alt', !pulling);
    e.currentTarget.textContent = pulling ? 'PULLING…' : 'DYNO PULL';
  });

  // Restore scroll & focus slider when returning from Test Run (A3)
  if (state.wsFocusSlider) {
    const fKey = state.wsFocusSlider;
    state.wsFocusSlider = null;
    requestAnimationFrame(() => {
      host.scrollTop = state.wsScrollY || 0;
      const sl = host.querySelector('#wt_' + fKey);
      if (sl) sl.focus({ preventScroll: true });
    });
  }

  if (pvRaf) { cancelAnimationFrame(pvRaf); pvRaf = null; }
  const loop = () => {
    const pv = document.getElementById('wsPreview'); if (!pv || !pv.isConnected) { pvRaf = null; return; } pvRaf = requestAnimationFrame(loop);
    const now = C.buildSpec(drawn(c));
    out.frame(pv, now, { on: engineOn, rev: wot, pull: engineOn && pulling ? { rpm: dynoRpm, thr: dynoThr, boost: dynoBoost } : null, ...BL.TEST_WATER, hour: state.pierTod, wx: state.pierWx, structural: c.structural, scenery: ctxApp.scenery, audio: getAudio() });
    pic.frame(document.getElementById('wsEnginePic'), now, { on: engineOn, rpm: dynoRpm, throttle: dynoThr, boost: dynoBoost, blown: !pulling && !!out.boat && (out.boat.blown || out.boat.stalled) });
    const l = document.getElementById('wsWater'), t = out.words(engineOn && pulling); if (l && l.said !== t) { l.said = t; l.innerHTML = t; }
  };
  pvRaf = requestAnimationFrame(loop);
}
