// THE SHOPS, first page: PARTS & DEALS. Everything anybody can buy, and the part you are looking at tried on your boat before you pay: the picture, the graph, the numbers, and the sound of it.
// Trying a part on is a copy of the boat (tryOn): nothing is fitted, spent or saved until BUY AND FIT.
import * as C from '../src/career.js';
import * as T from '../src/shops.js';
import { baht, esc } from './state.js';
import { shape } from '../src/engine-mods.js';
import * as Y from '../src/readymade.js';
import { drawDynoCanvas, safetyBadge, setDynoLive, wireDyno, wireSell } from './workshop.js';
import { KIND_TABS, TUNE_KEYS, Tank, catStrip, partHead, partRow, shortName } from './benchui.js';

const CATS = [['deals', "TODAY'S DEALS −35%"], ['ready', 'READY-BUILT'], ...KIND_TABS], HEADS = ['ON THE BOAT', 'IN YOUR SHED', 'YOU CAN AFFORD', 'SAVE UP FOR'];
let looking = null, timer = 0, ear = null, tank = null;

const isOn = (c, k, id) => (k === 'ready' ? false : k === 'extra' ? !!c[id] : c[k] === id), isMine = (c, k, id) => (k === 'ready' ? false : k === 'extra' ? !!c[id] : c.owned[k].includes(id)), READY = {}, rec = (k, id) => (k === 'ready' ? READY[id] : k === 'extra' ? C.EXTRAS[id] : C.TABLES[k] && C.TABLES[k][id]);
const priced = (c, k, id) => (k === 'ready' ? { price: READY[id].price, due: READY[id].price, share: 0 } : C.quote(c, `buy:${k}:${id}`, isMine(c, k, id) ? 0 : C.priceOf(c, k, id)));
/** The boat as she would be with this on her: a copy, with the settings held to what the part allows, exactly as buying it would do. */
function tryOn(c, k, id) { if (k === 'ready') return Y.tryReady(c, READY[id].x); const n = Object.assign({}, c, { tune: Object.assign({}, c.tune) }); n[k === 'extra' ? id : k] = k === 'extra' ? true : id; return C.clampTune(n); }

/** What other people have built (src/readymade.js), as rows for this list. */
function readyRows(c) { for (const k of Object.keys(READY)) delete READY[k]; return Y.stock(c).map((x) => { READY[x.key] = { name: Y.nameOf(x), price: x.price, x, note: `From ${x.who}. ${x.why}` }; return { k: 'ready', id: x.key }; }); }
const FOR = { engine: 'WHOLE ENGINE', exh: 'EXHAUST FOR YOUR ENGINE', hull: 'HULL' };
const readyTags = (x) => `<span class="tag ${x.works || x.yard ? 'ora' : 'cy'}">${x.works ? 'OUT OF A FACTORY' : x.yard ? 'RETIRED MARINE ENGINE' : FOR[x.kind]}</span>${x.kind === 'engine' ? `<span class="tag">${Math.round(x.kw)} kW</span><span class="tag">${Math.round(x.kg)} kg</span>` : ''}${x.wear ? `<span class="tag">${Math.round(100 - 100 * x.wear)}% SOUND</span>` : ''}`;
function stock(c, cat) {
  let L = cat === 'ready' ? readyRows(c) : cat === 'deals' ? [...readyRows(c).filter((r) => READY[r.id].x.yard), ...C.deals(c).map(([k, id]) => ({ k, id }))] /* what has washed up at the scrapyard is shown with its deals as well */ : cat === 'extra' ? Object.keys(C.EXTRAS).map((id) => ({ k: 'extra', id })) : Object.entries(C.TABLES[cat]).sort((a, b) => a[1].price - b[1].price).map(([id]) => ({ k: cat, id }));
  if (C.KINDS.includes(cat)) for (const id of c.owned[cat]) if (!L.some((x) => x.id === id) && C.TABLES[cat][id]) L.unshift({ k: cat, id }); /* what the shops made for you, or lent you, is not in the open catalogue */
  L = L.map((x) => Object.assign(x, { o: rec(x.k, x.id), bin: isOn(c, x.k, x.id) ? 0 : isMine(c, x.k, x.id) ? 1 : priced(c, x.k, x.id).due <= c.money ? 2 : 3 }));
  return L.map((x, i) => [x, i]).sort((a, b) => a[0].bin - b[0].bin || a[1] - b[1]).map(([x]) => x);
}

const kwOf = (s) => s.engineKw * (1 + 0.85 * s.boostBar), kgOf = (s) => s.hullMass + s.engineMass + s.driverMass + (s.ballast || 0);
/** What changes. good: 1 more is better, -1 less is better, 0 it depends. The first three are always shown. */
const LINES = [['Power', kwOf, ' kW', 0, 1], ['Weight', kgOf, ' kg', 0, -1], ['Power for her weight', (s) => kwOf(s) / kgOf(s) * 1000, ' kW/t', 0, 1],
  ['Block strength', (s) => s.strength, '×', 2, 1], ['Redline', (s) => s.redline, ' rpm', 0, 0], ['Turbo lag', (s) => (s.boostBar > 0 ? s.turboLag : 0), ' s', 2, -1], ['Engine inertia', (s) => s.inertia, '', 2, 0],
  ['Speed if the prop never slipped', (s) => s.propPitch * s.redline / 60 / (s.gearRatio || 1) * 3.6, ' km/h', 0, 0], ['Shaft drag', (s) => s.shaftCd, ' Cd', 2, -1], ['Hull length', (s) => s.hullLength, ' m', 2, 0], ['Beam', (s) => s.beam, ' m', 2, 0]];
function previewHtml(c, x) {
  if (!x) return '';
  const { k, id, o } = x, on = isOn(c, k, id), mine = isMine(c, k, id), q = priced(c, k, id), n = tryOn(c, k, id), a = C.buildSpec(c), b = C.buildSpec(n), short = q.due - c.money;
  const rows = LINES.map(([l, f, u, p, g], i) => { const v = f(a), w = f(b), d = w - v, same = Math.abs(d) < 0.5 * 10 ** -p; return same && i > 2 ? '' : `<tr><td class="mut">${l}</td><td class="r">${v.toFixed(p)}${u}</td><td class="r"><b>${w.toFixed(p)}${u}</b></td><td class="r ${same ? 'mut' : g === 0 ? 'cy' : d * g > 0 ? 'good' : 'ora'}">${same ? '–' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(p)}</td></tr>`; }).join('');
  const moved = TUNE_KEYS.filter((t) => Math.abs(n.tune[t] - c.tune[t]) > 1e-9);
  return `<div class="panel hot mk-look" id="mkLook">
    <div class="row-between"><b class="mk-name">${esc(o.name)}</b>${safetyBadge(c, k, id)}</div>
    ${k === 'ready' ? `<div class="sec-txt">${esc(Y.insideOf(o.x).replace(/^./, (q) => q.toUpperCase()))}</div>` : ''}<canvas id="mkBoat" class="ws-preview" width="320" height="110"></canvas>
    <div class="mk-buy"><span>${on ? '<b class="good">ON THE BOAT</b>' : mine ? '<b class="cy">IN YOUR SHED</b> <span class="mut">fitting it is free</span>' : `<b class="yel">${baht(q.due)}</b>${q.share ? ` <span class="good sec-txt">of ${baht(q.price)}: ${esc(q.who)} pays the rest</span>` : ''} <span class="${short > 0 ? 'bad' : 'mut'} sec-txt">${short > 0 ? `${baht(short)} short` : `leaves ${baht(c.money - q.due)}`}</span>`}</span>
      ${on ? '' : `<button class="${mine ? 'alt' : 'pk'}" data-buy="${k}:${id}" ${!mine && short > 0 ? 'disabled' : ''}>${mine ? 'FIT IT' : 'BUY AND FIT'}</button>`}</div>
    <table class="tbl mk-tbl"><tr><th></th><th class="r">Now</th><th class="r">With it</th><th class="r"></th></tr>${rows}</table>
    ${moved.length ? `<div class="ora sec-txt">It does not reach your present set-up: ${moved.map((t) => `${shortName(t).toLowerCase()} would go from ${+(+c.tune[t]).toFixed(3)} to ${+(+n.tune[t]).toFixed(3)}`).join(', ')}.</div>` : ''}
    <div class="dyno-acts"><button class="sm alt" id="mkHear">${ear ? 'STOP' : 'HEAR HER WITH IT'}</button><span class="mut sec-txt">Worked out from the part's numbers. Only the river can say how she runs.</span></div>
    <div class="dyno-box"><canvas id="mkDyno" class="dyno-cv"></canvas></div></div>`;
}

export function marketHtml(ctxApp) {
  const { state } = ctxApp, c = state.c, cat = CATS.some(([k]) => k === state.wsCat) ? state.wsCat : 'deals', L = stock(c, cat), deals = new Set(C.deals(c).map((d) => d.join(':')));
  const now = L.find((x) => `${x.k}:${x.id}` === looking) || L.find((x) => x.bin >= 2) || L[0]; looking = now ? `${now.k}:${now.id}` : null; let last = -1;
  const rows = L.map(({ k, id, o, bin }) => { const head = bin === last ? '' : partHead(bin, HEADS[bin], L.filter((x) => x.bin === bin).length); last = bin;
    const lent = k === 'extra' || k === 'ready' ? null : C.onLoan(c, k, id), q = priced(c, k, id), sellV = C.sellValue(c, k, id);
    return head + partRow({ k, id, o, fitted: bin === 0, see: true, seen: looking === `${k}:${id}`,
      tags: k === 'ready' ? readyTags(o.x) : `${deals.has(`${k}:${id}`) && bin > 1 ? '<span class="tag yel">-35% DEAL</span>' : ''}${lent ? `<span class="tag cy">ON LOAN FROM ${esc(T.shopById[lent].name.toUpperCase())}</span>` : o.barn ? '<span class="tag ora">RETIRED MARINE ENGINE</span>' : o.special ? '<span class="tag ora">MADE FOR YOU</span>' : ''}${bin > 1 && q.share ? `<span class="tag good">${baht(q.price)}: ${esc(q.who)} PAYS ${baht(q.share)}</span>` : ''}`,
      acts: `${bin === 0 ? '<span class="tag good">FITTED</span>' : bin === 1 ? '<span class="tag cy">YOURS</span>' : `<b class="${bin === 2 ? 'yel' : 'mut'}">${baht(q.due)}</b>`}<button class="sm ghost" data-see="${k}:${id}">PREVIEW</button>${sellV ? `<button class="sm ghost" data-sell="${k}:${id}" title="Sell to the scrap man">SELL ${baht(sellV)}</button>` : ''}` }); }).join('');
  return `<div class="mk">${previewHtml(c, now)}<div class="panel mk-list"><div class="part-tabs">${catStrip(CATS, cat)}</div>${cat === 'engine' && C.recipeId(c.engine) ? `<div class="eb-link"><span><b>${esc(C.ENGINES[c.engine].name)}</b> <span class="mut">${C.modsOf(c) ? 'rebuilt as a ' + esc(shape(C.recipeId(c.engine), C.modsOf(c))) + '. ' : ''}Cylinders, cams, cranks, pistons, pipes and fuel are fitted in your own workshop.</span></span><button class="sm pk" id="mkBuild">WORK ON THE ENGINE YOU HAVE</button></div>` : ''}${cat === 'ready' ? `<div class="eb-link"><span class="mut">Built by other people, for less than having it made. New stock in ${Y.daysLeft(c)} day${Y.daysLeft(c) === 1 ? '' : 's'}. An engine arrives as it is described and can be taken apart like any other.</span></div>` : ''}${rows || '<div class="mut">Nothing here today.</div>'}</div></div>`;
}

/** Stop the picture and the sound. Called whenever a screen is left. */
export function stopMarketLoop() { clearInterval(timer); timer = 0; hush(); }
function hush() { if (!ear) return; clearInterval(ear.timer); if (ear.audio) ear.audio.stopPreview(); ear = null; setDynoLive(false); const b = document.getElementById('mkHear'); if (b) b.textContent = 'HEAR HER WITH IT'; }
/** Tick over, one long pull, and off: a listen, not a measurement. The same easing as the workshop's engine. */
function hear(ctxApp, spec) {
  hush(); const audio = ctxApp.getAudio(); ear = { audio, spec, t: 0, thr: 0.08, rpm: 880, boost: 0 }; if (audio) { audio.resume(); audio.startPreview(spec); }
  ear.timer = setInterval(() => { const E = ear, s = E.spec, cv = document.getElementById('mkDyno'); E.t += 0.03; if (E.t > 6.2 || !cv) { hush(); if (cv) drawDynoCanvas(cv, s); return; }
    const want = E.t > 1.4 && E.t < 4.8 ? 1 : 0.08; E.thr += (want - E.thr) * 0.18; E.rpm += (880 + E.thr * (s.redline * 0.99 - 880) - E.rpm) * 0.09; E.boost = s.boostBar > 0 ? Math.max(0, Math.min(s.boostBar, (E.rpm / s.redline - 0.35) * s.boostBar * 1.45 * (0.2 + 0.8 * E.thr))) : 0;
    if (E.audio) E.audio.updatePreview({ rpm: E.rpm, throttle: E.thr, boost: s.boostBar > 0 ? E.boost / s.boostBar : 0, load: E.thr * 0.75, torque: 100, speed: 0, immersion: 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut: E.rpm > s.redline, launched: false, blown: false, stalled: false, crashed: false, slow: 1 }, s);
    setDynoLive(true, E.rpm, E.boost); drawDynoCanvas(cv, s); }, 30);
}

/** again(): the game is saved and the page drawn afresh. redraw(): only drawn. */
export function wireMarket(host, ctxApp, again, redraw) {
  const { state, toast } = ctxApp, c = state.c, all = (q, fn) => host.querySelectorAll(q).forEach(fn); stopMarketLoop();
  const look = (key, bring) => { looking = key; redraw(); if (bring && window.innerWidth < 1000) host.querySelector('#mkLook')?.scrollIntoView({ block: 'start' }); };
  all('[data-cat]', (b) => { b.onclick = () => { state.wsCat = b.dataset.cat; looking = null; redraw(); }; });
  all('[data-see]', (b) => { b.onclick = (e) => { e.stopPropagation(); look(b.dataset.see, true); }; });
  wireSell(host, ctxApp, again);
  { const b = host.querySelector('#mkBuild'); if (b) b.onclick = () => { state.wsTab = 'engine'; ctxApp.go('workshop'); }; }
  const [k, id] = (looking || ':').split(':'); if (!rec(k, id)) return; const spec = C.buildSpec(tryOn(c, k, id));
  all('[data-buy]', (b) => { b.onclick = () => {
    const o = rec(k, id), mine = isMine(c, k, id), q = priced(c, k, id);
    const go = () => { if (k === 'ready') { const why = Y.cantBuy(c, o.x); if (Y.buyReady(c, id)) { looking = null; toast(`Fitted: ${o.name}.`); again(); } else toast(why || 'That has gone.'); } else if (C.buy(c, k, id)) { toast(`Fitted ${o.name}.`); again(); } else if (k === 'hull' && c.hullBroken) toast('Mend the wrecked hull before you take her off the slip.'); };
    /* a purchase that takes a real bite of the wallet is shown first: what it costs, what is left, and that buying fits it */
    if (mine || q.due < 3000 || q.due < c.money * 0.25) { go(); return; }
    ctxApp.openModal(`<h2>BUY ${esc(o.name.toUpperCase())}?</h2>
      <table class="data">${q.share ? `<tr><td>Normal price</td><td class="r">${baht(q.price)}</td></tr><tr><td>${esc(q.who)} pays</td><td class="r good">${baht(q.share)}</td></tr>` : ''}<tr><td>${q.share ? 'You pay' : 'Price'}</td><td class="r bad">-${baht(q.due)}</td></tr><tr><td>Wallet now</td><td class="r">${baht(c.money)}</td></tr><tr class="me"><td><b>Wallet after</b></td><td class="r"><b class="${c.money - q.due < 1000 ? 'bad' : 'yel'}">${baht(c.money - q.due)}</b></td></tr></table>
      <div class="mut sec-txt" style="margin:6px 0">${k === 'extra' ? 'It is fitted for good.' : 'Buying fits it at once. What it replaces stays in your shed, and you can fit it again for nothing.'}</div>
      <div style="display:flex;justify-content:flex-end;gap:6px"><button class="ghost sm" id="buyNo">NOT YET</button><button class="pk sm" id="buyYes">BUY AND FIT</button></div>`);
    document.getElementById('buyNo').onclick = ctxApp.closeModal; document.getElementById('buyYes').onclick = () => { ctxApp.closeModal(); go(); };
  }; });
  const h = host.querySelector('#mkHear'); if (h) h.onclick = () => { if (ear) { hush(); drawDynoCanvas(host.querySelector('#mkDyno'), spec); } else { hear(ctxApp, spec); h.textContent = 'STOP'; } };
  wireDyno(host.querySelector('#mkDyno'), () => spec);
  if (!tank) tank = new Tank(); const paint = () => { const cv = document.getElementById('mkBoat'); if (!cv) { clearInterval(timer); return; } tank.paint(cv, spec, ear ? { rpm: ear.rpm, thr: ear.thr, boost: ear.boost } : {}); }; paint(); timer = setInterval(paint, 50);
}
