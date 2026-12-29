// Screen: THE SHOPS. Parts and deals (market.js), letters, the agreements you have, and sixteen yards and specialists: what each has seen you do, what it will do about it, and what only it makes.
import * as C from '../src/career.js';
import * as CH from '../src/champ.js';
import * as T from '../src/shops.js';
import * as F from '../src/factory.js';
import { baht, esc } from './state.js';
import { marketHtml, stopMarketLoop, wireMarket } from './market.js';

let tab = null, kind = 'all', open = null;
export function setShops(o = {}) { if (o.tab) tab = o.tab; if (o.shop) { tab = 'shops'; open = o.shop; } }
export const unread = (c) => (c.trade ? c.trade.letters.filter((L) => !L.read).length : 0);

const plate = (s) => `<span style="display:inline-block;background:${s.col[0]};color:${s.col[1]};font-weight:700;font-size:10px;letter-spacing:.06em;padding:2px 6px;border:1px solid #0006">${esc(s.mark)}</span>`;
const LABEL = { benefit: 'What you get', lasts: 'How long', asks: 'What they ask', owner: 'Whose it is', ends: 'When it runs out', leave: 'Leaving early' };
/** An offer in full: every term, what it would clash with, and two buttons. */
function offerHtml(c, o) {
  const s = T.shopById[o.shop], L = T.terms(c, o), hit = T.conflicts(c, o), have = !!o.part && c.owned[o.part[0]].includes(o.part[1]);
  return `<div class="panel hot" style="background:#080b12" data-offer="${o.id}"><h3>${esc(s.name)} OFFERS <small>${plate(s)}</small></h3>
    <table class="tbl">${Object.entries(LABEL).map(([k, l]) => `<tr><td class="mut" style="white-space:nowrap;vertical-align:top">${l}</td><td>${esc(L[k])}</td></tr>`).join('')}</table>
    ${o.why && o.why.length ? `<div class="sec-txt" style="margin-top:5px"><b class="yel">Why you:</b> ${o.why.map((e) => `day ${e.d}, ${esc(e.t)}`).join('; ')}.</div>` : ''}
    <div class="sec-txt ${hit.length || have ? 'bad' : 'mut'}" style="margin:5px 0">${have ? 'You have one of these already, so there is nothing to say yes to.' : hit.length ? `It clashes with ${hit.map(esc).join(' and ')}. End that first.` : 'It clashes with nothing you have.'}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="pk sm" data-yes="${o.id}" ${hit.length || have || c.stored ? 'disabled' : ''}>SAY YES</button><button class="ghost sm" data-no="${o.id}">NO, THANK YOU</button></div></div>`;
}
/** How an agreement you have is going. */
function dealHtml(c, d) {
  const s = T.shopById[d.shop], left = d.to - c.day;
  const run = d.kind === 'proptest' ? d.pair.map((p) => `<div class="row-between" style="gap:6px;flex-wrap:wrap;border-top:1px solid #ffffff14;padding:4px 0"><span><b>${esc((C.PROPS[p.id] || {}).name || '')}</b> <span class="mut">${p.runs.length} of ${d.need}${p.runs.length ? ' · ' + p.runs.map((x) => x.toFixed(3)).join(', ') + ' s' : ''}</span></span>${c.prop === p.id ? '<span class="tag cy">FITTED</span>' : p.runs.length < d.need ? `<button class="sm alt" data-fitprop="${p.id}">FIT IT</button>` : '<span class="tag good">DONE</span>'}</div>`).join('') + `<div class="mut sec-txt">Three clean TEST RUNS on each${d.dist ? `, over ${d.dist} m` : ', all over the same distance'}. Then the quicker one is yours.</div>`
    : d.need ? `<div class="sec-txt">Races: <b class="${d.runs >= d.need ? 'good' : 'yel'}">${d.runs} of ${d.need}</b>${d.kind === 'loan' && c[d.part[0]] !== d.part[1] ? ' <span class="ora">It is not on the boat.</span>' : ''}</div>` : '';
  return `<div class="panel" style="background:#080b12"><div class="row-between" style="gap:6px;flex-wrap:wrap"><div>${plate(s)} <b>${esc(T.dealTitle(d))}</b></div><span class="mut sec-txt">${d.kind === 'gift' ? 'yours; do not sell it before day ' + d.to : `until day ${d.to} (${Math.max(0, left)} day${left === 1 ? '' : 's'})`}</span></div>
    ${run}${d.given ? `<div class="sec-txt good">Paid for you so far: ${baht(d.given)}${d.cap ? ` of ${baht(d.cap)}` : ''}</div>` : ''}
    ${d.kind === 'gift' ? '' : `<div style="margin-top:5px"><button class="ghost sm" data-end="${d.id}">${d.kind === 'loan' || d.kind === 'proptest' ? 'HAND IT BACK' : 'END IT'}</button></div>`}</div>`;
}
const factsOf = (k, p) => (k === 'hull' ? `${p.hullLength} m · ${p.hullMass} kg · beam ${p.beam} m · ${p.mat}` : k === 'engine' ? `${p.engineKw} kW · ${p.engineMass} kg · ${p.redline} rpm · block ×${p.strength}${p.diesel ? ' · diesel' : ''}` : k === 'prop' ? `${C.REACH.prop(p).d.join(' to ')} m · cast for ${p.pMax} m of pitch · ${p.blades} blades` : k === 'shaft' ? `${C.REACH.shaft(p).join(' to ')} m · drag ${p.shaftCd}` : `${C.REACH.gearbox(p).join(' to ')}:1 · ${p.mass} kg`);
function shopHtml(c, s) {
  const t = T.trust(c, 'you', s.id), lv = T.levelOf(t), R = T.relOf(c, 'you', s.id), pl = T.placesOf(c, s.id), S = c.trade.shops[s.id], next = T.LEVEL_AT[lv + 1], from = T.LEVEL_AT[lv], backs = c.trade.deals.filter((d) => d.shop === s.id && d.status === 'on' && d.crew !== 'you');
  const o = c.trade.offers.find((x) => x.shop === s.id && x.status === 'open'), stock = s.kind === 'hull' ? s.makes.filter((id) => C.HULLS[id] && !C.HULLS[id].special) : [];
  return `<div class="panel hot"><div class="row-between" style="gap:6px;flex-wrap:wrap"><div>${plate(s)} <b style="font-size:14px">${esc(s.name)}</b> <span class="mut">${esc(T.KIND_WORDS[s.kind])} · ${esc(s.who)} · ${esc(s.place)}</span></div><button class="ghost sm" data-close="1">ALL SHOPS</button></div>
      <div style="font-size:12px;margin-top:4px">${esc(s.style)}. <span class="mut">${esc(s.note)}</span></div></div>
    ${o ? offerHtml(c, o) : ''}
    <div class="panel"><h3>WHAT ${esc(s.who.toUpperCase())} THINKS OF YOU <small>${lv === 0 ? 'you are a stranger' : lv === 3 ? 'you are one of its own' : 'it ' + T.LEVELS[lv]}</small></h3>
      <div class="bar-meter"><i style="width:${next ? Math.round(100 * Math.min(1, (t - from) / (next - from))) : 100}%"></i></div>
      <div class="mut sec-txt" style="margin:3px 0">${next ? `Next: it ${T.LEVELS[lv + 1] === 'one of its own' ? 'counts you as one of its own' : T.LEVELS[lv + 1]}.` : 'They would put your name forward to a factory.'} It looks most at ${s.eye.pace >= s.eye.rely && s.eye.pace >= s.eye.tech ? 'pace against stronger boats' : s.eye.rely >= s.eye.tech ? 'boats that come home' : 'clean test work'}.${R && (R.kept || R.broken) ? ` Agreements kept: ${R.kept}${R.broken ? `, not kept: ${R.broken}` : ''}.` : ''}</div>
      ${R && R.ev.length ? R.ev.slice().reverse().slice(0, 6).map((e) => `<div class="sec-txt" style="border-top:1px solid #ffffff12;padding:3px 0"><span class="yel">DAY ${e.d}</span> ${esc(e.t)}${e.v < 0 ? ' <span class="bad">it counts against you</span>' : ''}</div>`).join('') : '<div class="mut sec-txt">It has not seen you race anybody yet.</div>'}
      <div class="mut sec-txt" style="margin-top:4px">Recent results fade by half in ${T.FORM_HALF} days. Agreements you kept do not.</div></div>
    <div class="panel"><h3>${s.kind === 'hull' ? 'ON THE SLIP' : 'ON THE BENCH'} <small>${S.demand > 0.5 ? 'very busy: longer waits and higher prices' : S.demand > 0.15 ? 'busy' : 'quiet'}</small></h3>
      ${T.designs(c, s.id).map((x) => `<div class="part-row"><div style="min-width:0"><b>${esc(x.p.name)}</b><div class="part-stats"><span class="tag">${factsOf(x.kind, x.p)}</span></div><div class="mut sec-txt" style="font-style:italic">${esc(x.p.note || '')}</div>${x.locked ? `<div class="ora sec-txt">${esc(x.locked)}</div>` : ''}</div>
        <div class="part-acts">${x.lent ? '<span class="tag cy">ON LOAN TO YOU</span>' : x.have ? '<span class="tag good">YOURS</span>' : x.onOrder ? '<span class="tag yel">ORDERED</span>' : `<button class="sm" data-order="${x.id}" ${x.locked || c.money < x.q.due ? 'disabled' : ''}>${baht(x.q.due)}</button><span class="mut sec-txt">${x.q.share ? `${baht(x.price)}, less ${baht(x.q.share)} from ${esc(x.q.who)} · ` : ''}${x.days} days</span>`}</div></div>`).join('')}
      ${stock.length ? `<div class="mut sec-txt" style="margin-top:5px">It also builds ${stock.map((id) => esc(C.HULLS[id].name)).join(', ')}: those are under PARTS &amp; DEALS.</div>` : ''}</div>
    <div class="panel"><h3>WHO IT BACKS <small>${pl.used} of ${pl.all} places taken</small></h3>
      ${backs.map((d) => `<div class="sec-txt" style="border-top:1px solid #ffffff12;padding:3px 0"><b class="boat-link" style="cursor:pointer" data-crew="${d.crew}">${esc(CH.nameOf(c, d.crew))}</b>: ${esc(T.dealTitle(d))}, until day ${d.to}. <span class="mut">${esc(d.why)}</span></div>`).join('') || '<div class="mut sec-txt">Nobody just now.</div>'}
      ${S.built.length ? `<div class="mut sec-txt" style="margin-top:5px">Built lately: ${S.built.slice(-4).reverse().map((b) => `No. ${b.no}, ${esc((C.HULLS[b.hull] || {}).name || '')}, for ${b.who === 'you' ? 'you' : esc(CH.nameOf(c, b.who))}`).join('; ')}.</div>` : ''}</div>`;
}
export function renderShops(host, ctxApp) {
  const { state, toast, openModal, closeModal } = ctxApp, c = state.c; T.sync(c); const again = () => { ctxApp.save(); ctxApp.refreshHeader(); renderShops(host, ctxApp); };
  const tr = c.trade, deals = T.dealsOf(c), offers = tr.offers.filter((o) => o.status === 'open'); let body = '';
  if (!tab) tab = unread(c) ? 'letters' : 'parts'; /* a letter you have not read comes first; otherwise the counter */
  if (tab === 'parts') body = marketHtml(ctxApp);
  else if (tab === 'letters') {
    body = tr.letters.map((L) => { const s = L.shop ? T.shopById[L.shop] : null, o = L.offer && offers.find((x) => x.id === L.offer), was = L.offer && !o && tr.offers.find((x) => x.id === L.offer);
      return `<div class="panel ${L.read ? '' : 'hot'}"><div class="row-between" style="gap:6px;flex-wrap:wrap"><b>${esc(L.subject)}</b><span class="mut sec-txt">${esc(L.from)}${s ? `, ${esc(s.name)}` : ''} · day ${L.day}</span></div>
        <div class="gaz" style="white-space:pre-wrap;margin:6px 0;font-size:12.5px;line-height:1.5">${esc(L.text)}</div>
        ${o ? offerHtml(c, o) : was ? `<div class="mut sec-txt">${{ taken: 'You said yes.', declined: 'You said no.', lapsed: 'The offer ran out.' }[was.status] || ''}</div>` : ''}${L.inv && c.works.inv || L.job && c.works.offer ? '<button class="sm pk" data-works="1">TO THE FACTORY PAGE →</button>' : ''}</div>`; }).join('') || '<div class="panel"><div class="mut">No letters. The shops write when they have seen something.</div></div>';
    if (tr.letters.some((L) => !L.read)) { for (const L of tr.letters) L.read = true; ctxApp.save(); ctxApp.refreshHeader(); }
  } else if (tab === 'deals') {
    const past = tr.deals.filter((d) => d.crew === 'you' && d.status !== 'on').slice(-8).reverse();
    body = `${offers.map((o) => offerHtml(c, o)).join('')}<div class="panel"><h3>YOUR AGREEMENTS <small>${deals.length || 'none yet'}</small></h3>${deals.map((d) => dealHtml(c, d)).join('') || '<div class="mut sec-txt">You owe nobody anything and nobody is paying for you.</div>'}</div>
      ${tr.ledger.length ? `<div class="panel"><h3>WHO PAID <small>every bill a shop has shared</small></h3><table class="tbl"><tr><th>Day</th><th>Bill</th><th class="r">Normally</th><th class="r">They paid</th><th class="r">You paid</th></tr>${tr.ledger.slice(-12).reverse().map((l) => `<tr><td>${l.d}</td><td>${esc(T.shopById[l.shop].name)}: ${esc(l.tag === 'tune' ? 'prop man' : l.tag.startsWith('mend') ? 'mending the ' + l.tag.split(':')[1] : 'a new ' + l.tag.split(':')[1])}</td><td class="r">${baht(l.price)}</td><td class="r good">${baht(l.share)}</td><td class="r">${baht(l.price - l.share)}</td></tr>`).join('')}</table></div>` : ''}
      ${past.length ? `<div class="panel"><h3>FINISHED</h3>${past.map((d) => `<div class="sec-txt" style="border-top:1px solid #ffffff12;padding:3px 0">${esc(T.shopById[d.shop].name)}: ${esc(d.kind === 'proptest' && d.kept ? 'a propeller test; you kept ' + ((C.PROPS[d.kept] || {}).name || 'one') : T.dealTitle(d))}. <span class="${d.status === 'kept' ? 'good' : d.status === 'broken' ? 'bad' : 'mut'}">${d.status === 'kept' ? 'kept' : d.status === 'broken' ? 'not kept' : 'finished'}, day ${d.ended}</span></div>`).join('')}</div>` : ''}`;
  } else if (open) body = shopHtml(c, T.shopById[open]);
  else {
    const list = T.SHOPS.filter((s) => kind === 'all' || s.kind === kind).map((s) => ({ s, t: T.trust(c, 'you', s.id) })).sort((a, b) => b.t - a.t);
    body = `<div class="seg" style="flex-wrap:wrap">${[['all', 'ALL 16'], ['hull', 'YARDS'], ['prop', 'PROPS'], ['engine', 'ENGINES'], ['machine', 'MACHINE']].map(([k, l]) => `<button class="seg-btn ${kind === k ? 'on' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
      <div class="grid-2 g3">${list.map(({ s, t }) => { const pl = T.placesOf(c, s.id), mine = deals.filter((d) => d.shop === s.id), lv = T.levelOf(t); return `<div class="panel" data-shop="${s.id}" style="cursor:pointer"><div class="row-between" style="gap:4px"><b>${esc(s.name)}</b>${plate(s)}</div><div class="mut sec-txt">${esc(s.style)}</div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px"><span class="tag ${['', 'cy', 'good', 'yel'][lv]}">${lv === 0 ? 'a stranger' : T.LEVELS[lv]}</span>${mine.length ? '<span class="tag pk">AGREEMENT</span>' : ''}${offers.some((o) => o.shop === s.id) ? '<span class="tag yel">OFFER</span>' : ''}<span class="tag">${pl.used}/${pl.all} places</span></div></div>`; }).join('')}</div>`;
  }
  const n = T.nextStep(c);
  host.innerHTML = `<div class="race-hub-bg"><div class="pad wide" style="display:flex;flex-direction:column;gap:8px;padding-bottom:24px">
    <div class="seg">${[['parts', 'PARTS &amp; DEALS'], ['shops', 'THE SHOPS'], ['deals', `AGREEMENTS (${deals.length})`], ['letters', `LETTERS${unread(c) ? ` (${unread(c)})` : ''}`]].map(([k, l]) => `<button class="seg-btn ${tab === k ? 'on' : ''}" data-stb="${k}">${l}</button>`).join('')}</div>
    ${c.stored ? `<div class="panel badb sec-txt">You drive for ${esc(F.pack(c.works.me.team).name)}. Private agreements wait until you leave, but nobody here forgets you.</div>` : n && tab !== 'letters' && tab !== 'parts' ? `<div class="panel cyb" style="font-size:12px">${esc(n.text)}</div>` : ''}${body}</div></div>`;
  const all = (q, fn) => host.querySelectorAll(q).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); fn(b); }; });
  stopMarketLoop(); if (tab === 'parts') { const at = (fn) => () => { const y = host.scrollTop; fn(); host.scrollTop = y; }; wireMarket(host, ctxApp, at(again), at(() => renderShops(host, ctxApp))); }
  all('[data-stb]', (b) => { tab = b.dataset.stb; open = null; renderShops(host, ctxApp); }); all('[data-kind]', (b) => { kind = b.dataset.kind; renderShops(host, ctxApp); }); all('[data-shop]', (b) => { open = b.dataset.shop; renderShops(host, ctxApp); host.scrollTop = 0; }); all('[data-close]', () => { open = null; renderShops(host, ctxApp); });
  all('[data-yes]', (b) => { const r = T.accept(c, b.dataset.yes); toast(r.say); if (r.ok) { tab = 'deals'; open = null; } again(); }); all('[data-no]', (b) => { if (T.decline(c, b.dataset.no)) toast('Declined. No harm done.'); again(); });
  all('[data-order]', (b) => { const D = T.designs(c, open).find((x) => x.id === b.dataset.order); if (!D) return; openModal(`<h2>ORDER ${esc(D.p.name.toUpperCase().replace(/^(?!THE )/, 'THE '))}?</h2><table class="tbl"><tr><td>Normal price</td><td class="r">${baht(D.price)}</td></tr>${D.q.share ? `<tr><td>${esc(D.q.who)} pays</td><td class="r good">-${baht(D.q.share)}</td></tr>` : ''}<tr class="me"><td><b>You pay today</b></td><td class="r"><b>${baht(D.q.due)}</b></td></tr><tr><td>Wallet after</td><td class="r">${baht(c.money - D.q.due)}</td></tr></table><div class="mut sec-txt" style="margin:6px 0">Ready on day ${c.day + D.days}. It goes in your shed, and you fit it from the workshop.</div><div style="display:flex;justify-content:flex-end;gap:6px"><button class="ghost sm" id="orNo">NOT YET</button><button class="pk sm" id="orYes">ORDER IT</button></div>`);
    document.getElementById('orNo').onclick = closeModal; document.getElementById('orYes').onclick = () => { closeModal(); toast(T.order(c, open, D.id).say); again(); }; });
  all('[data-end]', (b) => { const d = deals.find((x) => x.id === b.dataset.end); if (!d) return; openModal(`<h2>END THIS AGREEMENT?</h2><div class="sec-txt">${esc(T.shopById[d.shop].name)}: ${esc(T.dealTitle(d))}.</div><div class="sec-txt" style="margin:6px 0">${esc(T.terms(c, Object.assign({ until: d.to }, d)).leave)}</div><div style="display:flex;justify-content:flex-end;gap:6px"><button class="ghost sm" id="enNo">KEEP IT</button><button class="pk sm" id="enYes">END IT</button></div>`); document.getElementById('enNo').onclick = closeModal; document.getElementById('enYes').onclick = () => { closeModal(); toast(T.endDeal(c, d.id).say); again(); }; });
  all('[data-fitprop]', (b) => { if (C.buy(c, 'prop', b.dataset.fitprop)) toast('Fitted. Three clean test runs from the workshop.'); again(); }); all('[data-works]', () => ctxApp.go('race', { mainTab: 'works' })); all('[data-crew]', (b) => ctxApp.openTeam(b.dataset.crew));
}
