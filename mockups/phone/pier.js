// THE PIER: the river, the week, and what wants doing today. Everything that used to be a card is one line here, and pressing it goes there.
import * as C from '../../src/career.js';
import * as CH from '../../src/champ.js';
import * as T from '../../src/shops.js';
import * as F from '../../src/factory.js';
import { todName } from '../../src/render.js';
import { waterById } from '../../fishing/src/world.js';
import { renderPier, stopPierLoop, triggerPassingBoat, confirmAdvanceDay } from '../pier.js';
import { worksDue, worksLine } from '../works.js';
import { clockOn } from '../clock.js';
import { onPierRadio, openRadio } from '../radio.js';
import { calendarDays, fmtDate, todaysWater, WX } from '../state.js';
import { $, $$, act, baht, ctxApp, esc, go, head, list, page, redraw, row, say, setDay, sheet, state, tag } from './core.js';

/** What is worn, and what mending it costs. */
export function wear() {
  const c = state.c, bill = (w, n) => C.quote(c, 'mend:' + w, n).due;
  return [['Engine', c.engDmg[c.engine] || 0, bill('engine', C.engineRepairCost(c)), 'engine'], ['Hull', c.hullBroken ? 1 : C.structWear(c, 'hull'), bill('hull', c.hullBroken ? C.hullRepairCost(c) : C.structRepairCost(c, 'hull')), c.hullBroken ? 'hull' : 'hullwear'], ['Shaft', C.structWear(c, 'shaft'), bill('shaft', C.structRepairCost(c, 'shaft')), 'shaft'], ['Propeller', C.structWear(c, 'prop'), bill('prop', C.structRepairCost(c, 'prop')), 'prop']];
}
export const nextRival = () => { const c = state.c, i = c.beaten.findIndex((b) => !b); return { i, r: C.rivalAt(c, i < 0 ? C.RIVALS.length - 1 : i) }; };
const word = (n) => (n >= 2 ? 'rough' : n >= 1.3 ? 'choppy' : n < 0.7 ? 'glassy' : 'light chop');
let zen = false, sel = 0;

/** Everything that can be done today, the most pressing first. go: where it leads. do: the words on the big button if it is the first. */
export function today() {
  const c = state.c, ch = CH.ensure(c), W = c.works, L = [], add = (o) => L.push(o), { i, r } = nextRival(), w = wear(), sum = w.reduce((n, x) => n + x[2], 0), fit = C.canRace(c), wage = C.DRIVERS[c.driver].wage;
  if (c.hullBroken || (!fit && !c.stored)) { const need = c.hullBroken ? w[1][2] : sum; add({ t: c.hullBroken ? 'The hull is wrecked' : 'She is not fit to race', s: need <= c.money ? 'Mend her and she races again.' : `You are ${baht(need - c.money)} short. The ferry pays 800 ฿ a day, and the river pays for fish.`, v: baht(need), cls: 'warn', go: need <= c.money ? 'boat/care' : 'fish', big: need <= c.money ? 'MEND HER →' : 'GO FISHING →' }); }
  const due = worksDue(c);
  if (W && W.cur && W.cur.mine) add({ t: `You drive today: round ${W.cur.k + 1}`, s: `Factory League · ${esc(W.cur.place)} · your boat is ready`, v: tag('TODAY', 'pk'), cls: 'hot', go: 'race/works', big: 'TO THE FACTORY RACE →' });
  if (ch.cur && !c.stored) { const nx = CH.nextRace(c); add({ t: nx && nx.mine ? `Your match: ${esc(CH.nameOf(c, nx.b))}` : 'The championship is on', s: `Meeting ${ch.k + 1} · ${esc(ch.cur.info.place)} · ${ch.cur.info.dist} m`, v: tag('NOW', 'pk'), cls: 'hot', go: 'race/champ', big: 'TO MY MATCH →' }); }
  else if (ch.due === c.day && !c.stored) add({ t: 'Championship meeting today', s: `${esc(CH.meetingInfo(ch).place)} · ${CH.meetingInfo(ch).dist} m · enter, or watch from the bank`, v: tag('TODAY', 'pk'), cls: 'hot', go: 'race/champ', big: 'CHAMPIONSHIP DAY →' });
  if (W && W.offer) add({ t: `${esc(F.pack(W.offer.team).name)} offers you a seat`, s: `They want an answer by day ${W.offer.until}`, v: tag('ANSWER', 'yel'), go: 'race/works', big: '' });
  if (W && W.inv && W.inv.yes !== false && W.inv.runs.length < 3) add({ t: `A test at ${esc(F.pack(W.inv.team).name)}`, s: `${W.inv.runs.length} of 3 runs done · until day ${W.inv.until}`, v: tag('TEST', 'yel'), go: 'race/works', big: '' });
  if (!c.stored && fit && i >= 0 && !ch.cur) add({ t: `Race ${esc(r.name)}`, s: `Ladder ${c.beaten.filter(Boolean).length} of 8 beaten · ${r.dist} m · ${r.entry ? baht(r.entry) + ' to enter' : 'free to enter'}`, v: `${baht(C.purseFor(c, i))}<small>to win</small>`, go: 'race/ladder', big: r.entry + wage > c.money ? '' : `RACE ${esc(r.name.toUpperCase())} →` });
  if (C.cup(c) && c.day % 5 === 0 && !c.stored && fit) add({ t: 'The Lantern Cup is tonight', s: 'Four boats, two races, one garland', v: tag('TODAY', 'pk'), go: 'race/cup' });
  const mail = c.trade ? c.trade.letters.filter((x) => !x.read).length : 0; if (mail) add({ t: `${mail} letter${mail > 1 ? 's' : ''} to read`, s: 'From the shops and the factories', v: tag('NEW', 'pk'), go: 'shops/letters' });
  if (!c.hullBroken && sum > 0 && !c.stored) { const x = w.slice().sort((a, b) => b[1] - a[1])[0]; add({ t: `Mend her: ${x[0].toLowerCase()} at ${100 - Math.round(x[1] * 100)}%`, s: 'One press mends everything', v: baht(sum), go: 'boat/care' }); }
  const trap = Object.entries(state.fish.traps).find(([, v]) => c.day > v.day), net = state.fish.keepnet.length; add(trap ? { t: 'A trap is ready to lift', s: esc(waterById(trap[1].water).name), v: tag('READY', 'yel'), go: 'fish' } : { t: net ? `Sell the catch: ${net} fish` : 'Go fishing', s: esc(waterById(state.fish.water).name), v: '', go: 'fish' });
  void due; return L;
}
/** What is coming, that is not today. */
function later() {
  const c = state.c, n = T.nextStep(c), w = worksLine(c), g = state.gazetteEvents[0];
  return [w && !(c.works.cur && c.works.cur.mine) && !c.works.offer && !c.works.inv ? row({ t: 'Factory League', s: esc(w.replace('Factory League: ', '')), go: 'race/works' }) : '', n ? row({ t: 'The shops are watching', s: esc(n.text), go: n.shop ? 'shops/one/' + n.shop : 'shops/list' }) : '', row({ t: 'The River Gazette', s: esc(g ? g.lead : 'Quiet morning below the rice mill.'), go: 'gazette' })];
}

page('pier', () => {
  const c = state.c, D = calendarDays(state, 7), L = today(), first = L.find((x) => x.big), f = fmtDate(c.day); todaysWater(state);
  const col = { pk: 'var(--pink)', ora: 'var(--ora)', cy: 'var(--cyan)', yel: 'var(--yel)', good: 'var(--good)' }, d = D[sel] || D[0], NAME = { CHAMP: 'championship', CUP: 'Lantern Cup', MATCH: 'fishing match', WORKS: 'factory round', TESTS: 'factory tests', SEATS: 'factory seats', 'NEW SEASON': 'new season' };
  return { title: esc(c.name), sub: `${f.short} · ${todName(state.pierTod)} · ${WX[state.pierWx]}`,
    html: `<div class="scene" id="pr" style="height:clamp(118px,25vh,220px)"><div class="over" style="left:8px;bottom:8px"><button id="prIdle">${state.pierIdle ? '● ENGINE IDLING' : '○ START ENGINE'}</button></div><div class="over" style="right:8px;bottom:8px;display:flex;gap:6px"><button id="prRadio" aria-label="The radio">♪</button><button id="prView">THE VIEW</button></div></div>
      <div class="week">${D.map((x, i) => `<button data-d="${i}" class="${i === sel ? 'on' : ''}" aria-label="${x.full}"><small>${i ? x.short.split(' ')[0] : 'NOW'}</small><i>${x.evts.map(([, k]) => `<u style="background:${col[k] || '#fff'}"></u>`).join('')}</i></button>`).join('')}</div>
      <div class="week-say" id="wkSay">${sel ? d.short : 'Today'}: ${d.evts.length ? `<b>${d.evts.map(([l]) => NAME[l] || l.toLowerCase()).join(', ')}</b>` : 'nothing on'} · ${WX[d.wx]}, ${word(d.chop)}${d.closed ? ' · closed season' : ''}</div>
      <div class="box" style="padding-top:4px">${head('TODAY')}${list(L.map((x) => row(x)))}${head('NEWS')}${list(later())}</div>`,
    wire(el) {
      const back = document.createElement('div'); back.style.cssText = 'position:absolute;inset:0;visibility:hidden;pointer-events:none;overflow:hidden'; back.id = 'realPier'; $('#pr', el).appendChild(back); renderPier(back, ctxApp); const cv = $('#pierCanvas', back); cv.style.visibility = 'visible'; $('#pr', el).prepend(cv); cv.onclick = (e) => { if (zen) { zen = false; redraw(); } else if (onPierRadio(e, cv, 480, 270)) openRadio(ctxApp); else triggerPassingBoat(); };
      $('#prIdle').onclick = () => { ctxApp.togglePierIdle(); $('#prIdle').textContent = state.pierIdle ? '● ENGINE IDLING' : '○ START ENGINE'; }; $('#prRadio').onclick = () => openRadio(ctxApp); $('#prView').onclick = view; $$('[data-d]', el).forEach((b) => { b.onclick = () => { sel = +b.dataset.d; redraw(); }; });
    },
    leave: stopPierLoop, acts: [act('END THE DAY', dayEnd), first ? act(first.big, () => go(first.go), { id: 'main' }) : act('TO THE RACES →', () => go('race', { top: true }))] };
});
/** What the picture can do: it was four buttons on top of it. */
function view() {
  const set = (o) => { Object.assign(state, o); state.previewOverride = state.pierTod !== state.actualTod || state.pierWx !== state.actualWx; }, on = (h) => Math.abs(state.pierTod - h) < 0.1;
  sheet({ title: 'THE VIEW', html: `<div class="opt"><span>See the pier at another hour. It changes nothing but the light.</span><div class="pick" id="vT">${[[6.4, 'DAWN'], [12, 'NOON'], [17.6, 'SUNSET'], [22.5, 'NIGHT']].map(([h, l]) => `<button data-h="${h}" class="${on(h) ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    ${list([row({ t: state.pierWx === 'rain' ? 'Stop the rain' : 'Make it rain', id: 'vR' }), row({ t: 'Send a boat past', id: 'vP' }), row({ t: 'Put everything away and sit on the river', s: 'Press the picture and it all comes back', id: 'vZ' }), state.previewOverride ? row({ t: "Back to today's river", id: 'vB' }) : ''])}`,
  wire(b, close) { const again = () => { close(); redraw(); }; $$('[data-h]', b).forEach((x) => { x.onclick = () => { set({ pierTod: +x.dataset.h }); again(); }; }); $('#vR', b).onclick = () => { set({ pierWx: state.pierWx === 'rain' ? 'clear' : 'rain' }); again(); }; $('#vP', b).onclick = () => { triggerPassingBoat(); close(); }; $('#vZ', b).onclick = () => { close(); zenOn(); }; const x = $('#vB', b); if (x) x.onclick = () => { set({ pierTod: state.actualTod, pierWx: state.actualWx }); again(); }; } });
}
function zenOn() { const app = $('#app'), cv = $('#pierCanvas'); app.classList.add('zen'); const off = () => { app.classList.remove('zen'); redraw(); }; cv.onclick = off; say('Press the picture and it all comes back.'); }
/** The two ways a day goes by, with what it would miss. */
export function dayEnd() {
  if (clockOn() && state.fish.hour < 6) { state.fish.hour = 6; ctxApp.save(); go('pier', { same: true }); say('Morning. You slept what was left of the night.'); return; } /* only just past midnight: the night is still to be slept */
  const c = state.c, t = calendarDays(state, 2)[1], fm = state.fish.matches, wk = Math.floor((c.day - 1) / 7) + 1, miss = [worksDue(c), CH.ensure(c).cur || c.champ.due === c.day ? 'the championship meeting' : '', c.cup && c.cup.day === c.day ? 'the Lantern Cup' : '', (c.day - 1) % 7 === 6 && !(fm && fm[0] && fm[0].week === wk) ? 'the fishing match' : ''].filter(Boolean), next = () => { ctxApp.save(); go('pier', { same: true }); };
  sheet({ title: `END DAY ${c.day}?`, html: `${miss.length ? `<div class="card badb note">Today still has <b>${esc(miss.join(' and '))}</b>. It goes ahead without you.</div>` : ''}<p class="note">Tomorrow is ${esc(t.full)}: ${WX[t.wx]}, ${word(t.chop)}${t.evts.length ? `, and <b>${t.evts.map((e) => ({ CHAMP: 'a championship meeting', CUP: 'the Lantern Cup', MATCH: 'the fishing match', WORKS: 'a factory round' }[e[0]] || e[0].toLowerCase())).join(' and ')}</b>` : ''}.</p>`,
    acts: [act('WORK THE FERRY', () => { C.ferryDay(c); next(); say('A day on the ferry: +800 ฿.'); }, { cls: 'alt', sub: '+800 ฿' }), act('SLEEP', () => { c.day++; c.log.push(`Day ${c.day}. Slept at the pier.`); next(); say(`Morning: ${fmtDate(c.day).full}.`); }, { sub: 'till morning' })] });
}
setDay(dayEnd); void confirmAdvanceDay;
