// THE BOAT LOGBOOK: the boat's own history, kept in the career save as `book`, under an id that does not change when she is renamed.
// Renames, hull, engine and turbo swaps, repaints, cups and best runs are written down as they happen (noteBook, called before every save).
// Nothing is made up for a career that began before the book did: it starts from the day it was first opened, and says so.
import * as C from '../src/career.js';
import { afloat } from '../src/afloat.js';
import { sharp } from './sharp.js';
import { cleanLivery } from '../src/presets.js';
import { esc, baht } from './state.js';
import * as RV from '../src/river.js';
import { sellWarning } from '../src/shops.js';

function paintHullThumb(cv, hullId, livery) {
  if (!cv) return;
  const { x: ctx, w: MW, h: MH } = sharp(cv);
  ctx.fillStyle = '#241a2b'; ctx.fillRect(0, 0, MW, MH * 0.6);
  ctx.fillStyle = '#17513f'; ctx.fillRect(0, MH * 0.6, MW, MH * 0.4);
  const h = C.HULLS[hullId] || C.HULLS.sampan;
  const sp = {
    hullLength: h.hullLength, hullMass: h.hullMass, beam: h.beam, engineKw: 40, engineMass: 120,
    driverMass: 65, enginePos: 0.22, /* without a place for the engine there is no balance point, and nothing is drawn */ shaftLength: 3.0, shaftAngle: 9, propDiameter: 0.25, propPitch: 0.24,
    livery: cleanLivery({ ...livery }),
  };
  afloat(ctx, sp, MW * 0.54, Math.round(MH * 0.64), 8, MH * 0.36, { noDriver: true });
}

const clone = (x) => JSON.parse(JSON.stringify(x)), EV_MAX = 50, PAINT_MAX = 6;
const cleanName = (t) => String(t || '').replace(/[^A-Za-z0-9 _.,!?()\-\u0E00-\u0E7F]/g, '').slice(0, 24).trim();
const seenOf = (c) => ({ name: c.name, hull: c.hull, engine: c.engine, turbo: c.turbo, paint: JSON.stringify(cleanLivery(clone(c.livery || {}))), cups: c.cups || 0 });
/** The book, made the first time it is needed. A career already under way gets a book that starts today, marked so. */
/** A saved outfit: the six parts and the tune as they are now, with what she was worth at the time. Kept in the boat's book, six at most;
 *  one the game saved for you (a meeting won) gives way before one you saved yourself. */
export function saveOutfit(c, name, auto) {
  const bk = c.book; if (!bk) return null; const L = bk.outfits = bk.outfits || [], parts = {}; for (const k of C.KINDS) parts[k] = c[k];
  const spec = C.buildSpec(c), rc = bk.recent || [], et = (c.rec && c.rec.et) || {};
  const o = { id: c.day + '-' + L.length + '-' + Math.floor(Math.random() * 1e6).toString(36), name: String(name || 'Outfit').slice(0, 40), day: c.day, auto: !!auto, parts, mods: C.modsOf(c), tune: Object.assign({}, c.tune), kw: Math.round(spec.engineKw * (1 + 0.85 * spec.boostBar)), fin: rc.length ? [rc.filter(Boolean).length, rc.length] : null, best: Object.assign({}, et) };
  L.unshift(o); while (L.length > 6) { const i = L.map((x) => x.auto).lastIndexOf(true); L.splice(i >= 0 && i > 0 ? i : L.length - 1, 1); }
  return o;
}
/** Which of an outfit's parts are no longer in the shed. */
export const outfitMissing = (c, o) => C.KINDS.filter((k) => o.parts[k] && !(c.owned[k] || []).includes(o.parts[k]));
/** Fit a saved outfit: every part is one you own, so it costs nothing; the tune goes back with it. False if a part is gone or a wreck is on the slip. */
export function fitOutfit(c, o) {
  if (outfitMissing(c, o).length || (c.hullBroken && o.parts.hull !== c.hull)) return false;
  for (const k of C.KINDS) if (o.parts[k] && c[k] !== o.parts[k]) C.buy(c, k, o.parts[k]);
  if (o.mods !== undefined && !C.modBill(c, o.mods).length) C.rebuild(c, o.mods); /* the engine as it was then, out of pieces already paid for */
  C.putTune(c, o.tune); C.clampTune(c); c.log.push(`Day ${c.day}. Refitted as "${o.name}".`); return true;
}
export function ensureBook(c, uid) {
  if (c.book && c.book.origin && Array.isArray(c.book.events)) return c.book;
  const rec = c.rec || { et: {} }, bests = {}; for (const d in rec.et || {}) if (rec.et[d]) bests[d] = { et: rec.et[d], before: true };
  c.book = { uid, origin: { day: c.day, name: c.name, hull: c.hull, engine: c.engine, livery: cleanLivery(clone(c.livery || {})), migrated: !(c.day === 1 && !c.wins && !c.losses) }, bests, events: [], paints: [], seen: seenOf(c) };
  return c.book;
}
/** Write down what has changed since the last look. Cheap, and safe to call before every save. Returns how many lines were added. */
export function noteBook(c) {
  const B = c.book; if (!B) return 0; const now = seenOf(c), was = B.seen || now; let n = 0;
  const add = (k, from, to) => { B.events.push({ d: c.day, k, from, to }); if (B.events.length > EV_MAX) B.events.splice(0, B.events.length - EV_MAX); n++; };
  if (now.name !== was.name) add('name', was.name, now.name);
  for (const k of ['hull', 'engine', 'turbo']) if (now[k] !== was[k]) add(k, was[k], now[k]);
  if (now.cups > was.cups) add('cup', was.cups, now.cups);
  if (now.paint !== was.paint) { const last = B.events[B.events.length - 1];
    if (!(last && last.k === 'paint' && last.d === c.day)) { add('paint'); try { B.paints.push({ d: c.day, l: JSON.parse(was.paint) }); } catch (e) { /* an old coat that cannot be read is not kept */ } if (B.paints.length > PAINT_MAX) B.paints.splice(0, B.paints.length - PAINT_MAX); } } /* a day's repainting is one line, and the coat kept is the one she wore that morning */
  const rec = c.rec || { et: {} }; for (const d in rec.et || {}) { const et = rec.et[d]; if (et && (!B.bests[d] || et < B.bests[d].et - 1e-9)) { B.bests[d] = { et, day: c.day, engine: c.engine }; n++; } }
  B.seen = now; return n;
}
const partName = (k, id) => { const t = k === 'hull' ? C.HULLS : k === 'engine' ? C.ENGINES : C.TURBOS; return t[id] ? t[id].name : String(id); };
const evText = (e) => e.k === 'name' ? `Renamed: "${esc(e.from)}" became "${esc(e.to)}".` : e.k === 'paint' ? 'Repainted.' : e.k === 'cup' ? `Won the Lantern Cup${e.to > 1 ? ' (her ' + e.to + (['', '', 'nd', 'rd'][e.to] || 'th') + ')' : ''}.`
  : `${e.k === 'hull' ? 'New hull' : e.k === 'engine' ? 'Engine swap' : 'Turbo'}: ${esc(partName(e.k, e.from))} came out, ${esc(partName(e.k, e.to))} went in.`;

export function openLogbook(ctxApp) {
  const { state, openModal, closeModal } = ctxApp;
  const c = state.c, rec = c.rec || { et: {} }, B = ensureBook(c, state.boatUid); noteBook(c);
  const timeline = [];
  for (let i = c.log.length - 1; i >= 0 && timeline.length < 40; i--) { const L = c.log[i]; if (/RIVER GAZETTE/.test(L)) continue; const d = /^Day (\d+)\.\s*(.*)$/.exec(L.trim()); timeline.push(d ? { day: d[1], text: d[2] } : { day: '', text: L.trim() }); }
  const dists = Object.keys(rec.et || {}).map(Number).filter((d) => rec.et[d]).sort((a, b) => a - b), O = B.origin, evs = [...B.events].reverse();
  const names = [O.name, ...B.events.filter((e) => e.k === 'name').map((e) => e.to)].filter((n, i, a) => a.indexOf(n) === i && n !== c.name);
  const shed = RV.shedBooks(c), shedHtml = !shed.length ? '' : `<div class="panel" style="padding:7px 9px;margin:6px 0">
      <h3>HULLS WITH A PAST <small>built for you or bought from other crews, each with its own record; and any twins of the same model</small></h3>
      ${shed.map(({ hull, B, spare, fitted }, n) => { const O = B ? RV.backOffer(c, B.key) : null, model = (C.HULLS[hull] || {}).name || hull; return `<div style="border-top:1px solid var(--line);padding:5px 0">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${B && B.livery ? `<canvas data-thumb="${n}" width="96" height="34" style="width:96px;image-rendering:pixelated;border:1px solid var(--line)"></canvas>` : ''}
          <div><b>${B ? '"' + esc(B.name) + '"' : 'Your own ' + esc(model)}</b> <span class="tag">${esc(model)}</span> ${fitted ? '<span class="tag cy">ON YOUR BOAT</span>' : spare < 0 ? '<span class="tag">IN USE FOR THIS MODEL</span>' : '<span class="tag ora">WAITING</span>'}</div></div>
        ${B ? `<div style="font-size:10.5px;display:flex;flex-direction:column;gap:2px;margin-top:3px">${RV.boatLines(B).map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '<div class="mut sec-txt">No record: it was yours from the start.</div>'}
        <div style="margin-top:4px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          ${spare >= 0 ? `<button class="sm pk" data-swap="${spare}">USE THIS ONE</button>` : ''}
          ${B && B.livery ? `<button class="sm ghost" data-paint="${esc(B.key)}">PAINT MY BOAT AS SHE CAME</button>` : ''}
          ${O ? `<button class="sm alt" data-back="${esc(B.key)}" ${O.blocked ? 'disabled' : ''}>SELL THE BARE HULL ${O.first ? '' : 'BACK '}TO ${esc(O.to.toUpperCase())} · ${baht(O.price)}</button>${O.blocked ? `<span class="mut sec-txt">${esc(O.blocked)}</span>` : ''}` : ''}
        </div>
      </div>`; }).join('')}
      <div class="mut sec-txt" style="margin-top:4px">Selling a hull back leaves you the engine and everything else. Her set-up as bought is in the workshop under PARTS, SAVED OUTFITS.</div>
    </div>`;
  openModal(`
    <div class="row-between" style="flex-wrap:wrap;gap:6px">
      <div>
        <h2>BOAT LOGBOOK · ${esc(c.name.toUpperCase())}</h2>
        <div class="mut sec-txt">${esc(B.uid || '')}${names.length ? ' · once called ' + names.map((n) => '"' + esc(n) + '"').join(', ') : ''}</div>
      </div>
      <button class="sm ghost" id="lbClose">CLOSE</button>
    </div>
    ${shedHtml}
    <div class="panel hot" style="padding:8px;background:#080b12">
      <h3>AS SHE STANDS (DAY ${c.day})</h3>
      <canvas id="lbNow" width="160" height="58" style="width:100%;max-width:420px;image-rendering:pixelated;border:1px solid var(--line)"></canvas>
      <div class="mut sec-txt" style="margin-top:4px">${esc(C.HULLS[c.hull].name)} · ${esc(C.ENGINES[c.engine].name)} · ${esc(C.TURBOS[c.turbo].name)} · ${c.wins} won, ${c.losses} lost${c.cups ? ' · ' + c.cups + ' Lantern Cup' + (c.cups === 1 ? '' : 's') : ''}</div>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><input type="text" id="lbName" maxlength="24" value="${esc(c.name)}" style="flex:1;min-width:140px"><button class="sm alt" id="lbRename">RENAME HER</button></div>
      <div class="mut sec-txt" style="margin-top:3px">A new name is free. The book keeps the old one, and everything she did under it.</div>
    </div>
    <div class="panel" style="padding:8px">
      <h3>${O.migrated ? 'WHEN THIS BOOK WAS OPENED' : 'THE DAY SHE WAS LAUNCHED'} <small>day ${O.day}</small></h3>
      <canvas id="lbThen" width="160" height="58" style="width:100%;max-width:300px;image-rendering:pixelated;border:1px solid var(--line)"></canvas>
      <div class="mut sec-txt" style="margin-top:4px">"${esc(O.name)}" · ${esc(partName('hull', O.hull))} · ${esc(partName('engine', O.engine))}${O.migrated ? '. She was already racing by then; what came before was not written down, and is not guessed at.' : ''}</div>
    </div>
    <div class="panel" style="padding:8px">
      <h3>BEST RUNS BY DISTANCE</h3>
      ${dists.length ? `<table class="tbl"><tr><th>Dist</th><th>Best ET</th><th>Set</th></tr>${dists.map((d) => { const b = B.bests[d]; return `<tr><td>${d} m</td><td><b>${rec.et[d].toFixed(3)} s</b></td><td class="mut">${b && b.day ? 'day ' + b.day + ', on the ' + esc(partName('engine', b.engine)) : 'before the book'}</td></tr>`; }).join('')}
        <tr><td>Top speed</td><td>${rec.top || 0} km/h</td><td></td></tr></table><div class="mut sec-txt" style="margin-top:3px">A best stays hers through an engine swap.</div>` : '<div class="mut sec-txt">No timed runs yet.</div>'}
      ${(B.recent && B.recent.length) || B.repairs ? `<table class="tbl" style="margin-top:6px"><tr><th>Starts and repairs</th><th></th></tr>${B.recent && B.recent.length ? `<tr><td>Finished</td><td><b>${B.recent.filter(Boolean).length} of her last ${B.recent.length}</b> starts</td></tr>` : ''}${B.repairs ? `<tr><td>Repairs paid</td><td><b>${B.repairs.toLocaleString()} ฿</b> since day ${B.repairsFrom || 1}</td></tr>` : ''}</table>` : ''}
    </div>
    <div class="panel" style="padding:8px">
      <h3>WHAT WAS DONE TO HER <small>names, hulls, engines, turbos, paint, cups · newest first</small></h3>
      ${evs.map((e) => `<div style="display:grid;grid-template-columns:64px 1fr;gap:8px;padding:4px 0;border-top:1px solid #ffffff12;font-size:11.5px"><span class="yel">DAY ${e.d}</span><div>${evText(e)}</div></div>`).join('') || '<div class="mut sec-txt">Nothing yet. A rename, a new engine or a coat of paint is written here on the day it happens.</div>'}
    </div>
    ${B.paints.length ? `<div class="panel" style="padding:8px"><h3>OLD COATS OF PAINT <small>the last ${PAINT_MAX}</small></h3><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px">${B.paints.map((p, i) => `<div><canvas data-lbpaint="${i}" width="160" height="58" style="width:100%;image-rendering:pixelated;border:1px solid var(--line)"></canvas><div class="mut" style="font-size:10px">worn until day ${p.d}</div></div>`).join('')}</div></div>` : ''}
    <div class="panel" style="padding:8px">
      <h3>THE CAREER'S LOG <small>newest first</small></h3>
      ${timeline.map(e => `<div style="display:grid;grid-template-columns:64px 1fr;gap:8px;padding:4px 0;border-top:1px solid #ffffff12;font-size:11.5px">
        <span class="yel">${e.day ? 'DAY ' + e.day : ''}</span><div>${esc(e.text)}</div>
      </div>`).join('') || '<div class="mut sec-txt">Nothing yet.</div>'}
    </div>
  `);
  paintHullThumb(document.getElementById('lbNow'), c.hull, c.livery);
  paintHullThumb(document.getElementById('lbThen'), O.hull, O.livery);
  document.querySelectorAll('[data-lbpaint]').forEach((cv) => paintHullThumb(cv, c.hull, B.paints[+cv.dataset.lbpaint].l));
  document.getElementById('lbClose').onclick = closeModal;
  const again = () => { ctxApp.save(); ctxApp.refreshHeader(); closeModal(); openLogbook(ctxApp); };
  document.querySelectorAll('[data-back]').forEach((b) => b.onclick = () => { const BB = c.river.boats[b.dataset.back], O = BB && RV.backOffer(c, BB.key), warn = O ? sellWarning(c, 'hull', O.hull) : '';
    if (warn && !(b.dataset.armed && Date.now() - b.dataset.armed > 700)) { if (!b.dataset.armed) { b.dataset.armed = Date.now(); b.textContent = `YES, SELL FOR ${baht(O.price)}`; b.insertAdjacentHTML('afterend', `<div class="ora sec-txt">${esc(warn)} Press again to sell it.</div>`); } return; }
    const r = RV.sellBack(c, b.dataset.back); ctxApp.toast(r.say); if (r.ok) again(); });
  document.querySelectorAll('[data-swap]').forEach((b) => b.onclick = () => { const r = RV.swapHull(c, +b.dataset.swap); ctxApp.toast(r.say); if (r.ok) again(); });
  document.querySelectorAll('[data-paint]').forEach((b) => b.onclick = () => { const X = RV.bookByKey(c, b.dataset.paint); if (!X || !X.livery) return; c.livery = cleanLivery(Object.assign({}, c.livery, X.livery)); ctxApp.toast(`Painted as "${X.name}" came.`); again(); });
  shed.forEach(({ hull, B }, n) => { const cv = document.querySelector(`[data-thumb="${n}"]`); if (cv && B && B.livery) paintHullThumb(cv, hull, cleanLivery(Object.assign({}, c.livery, B.livery))); });
  const inp = document.getElementById('lbName'); inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') document.getElementById('lbRename').click(); };
  document.getElementById('lbRename').onclick = () => { const n = cleanName(inp.value); if (!n) { ctxApp.toast('She needs a name.'); return; } if (n === c.name) return;
    const old = c.name; c.name = n; ctxApp.save(); ctxApp.toast(`"${old}" is now "${n}".`); ctxApp.go(ctxApp.curNav()); openLogbook(ctxApp); };
}
