// The shakedown run: 400 metres alone, driven by you. It opens the 800 metres and the mile to the boat you drove (src/reach.js has the times and the rule).
// Career only, and kept in the save. In free-build anything may be run over any distance.
import { careerKey, earned, OPENS, QUICK, SHAKE, ticketOf } from '../src/reach.js';
import { esc } from './state.js';

const NAME = { 800: 'the 800 metres', 1600: 'the mile' }, up = (t) => t[0].toUpperCase() + t.slice(1);

/** After the run: the ticket is written down, and what to say about it comes back. */
export function judge(r, c) {
  const got = earned(r), T = c.tickets || (c.tickets = {}), k = careerKey(c), had = +T[k] || 0;
  if (got > had) T[k] = got;
  const now = Math.max(got, had), kmh = Math.round(r.maxSpeed * 3.6), did = r.et ? `${r.et.toFixed(2)} s.` : `She went at ${Math.round(r.dist)} m, doing up to ${kmh} km/h.`;
  const news = got === 1600 ? `Quick enough: the 800 metres and the mile are open to this boat.${r.et ? '' : ' Nobody asked her to last.'}` : got === 800 ? `The 800 metres are open to this boat. The mile takes ${OPENS[1600]} s${r.et ? '' : ', or more speed before she goes'}.` : `Not yet: ${OPENS[800]} s opens the 800 metres, ${OPENS[1600]} s the mile.`;
  return { got, now, text: `${did} ${news}${had > got ? ` What she earned before still stands: ${NAME[had]}.` : ''}` };
}
export const verdictHtml = (v) => (v ? `<div class="panel ${v.got ? 'hot' : ''} sd-said"><b class="${v.got ? 'good' : 'ora'}">SHAKEDOWN RUN</b> ${esc(v.text)}</div>` : '');

/** One line for the workshop: what this boat may race, and the button. */
export const line = (t, id, off) => `<div class="sd-line"><span class="mut sec-txt">${t === 1600 ? 'This boat has earned every distance, the mile too.' : `${t ? 'This boat has earned the 800 metres, not the mile.' : 'The 800 metres and the mile have to be earned.'} A shakedown run is ${SHAKE} m alone: ${t ? '' : `${OPENS[800]} s opens the 800, `}${OPENS[1600]} s the mile.`}</span>${t === 1600 ? '' : `<button class="mini alt" id="${id}" ${off ? 'disabled' : ''}>SHAKEDOWN RUN</button>`}</div>`;

/** Before a long race: true if it can start. If not, it says what is missing and offers the run. */
export function mayRace({ d, c, ctx, start }) {
  if (!QUICK[d]) return true;
  if (ticketOf(c) >= d) return true;
  ctx.openModal(`<div class="row-between"><h2>${up(NAME[d]).toUpperCase()} ${d === 800 ? 'HAVE' : 'HAS'} TO BE EARNED</h2></div>
    <p>Take her out alone for a shakedown run of ${SHAKE} metres. Do it in <b class="yel">${OPENS[d]} seconds</b> and ${NAME[d]} ${d === 800 ? 'are' : 'is'} open to this boat for good.</p>
    <p class="mut sec-txt">Only her pace counts. If she is quick and goes off with a bang, she is still quick. Another hull, engine or turbo makes her another boat.</p>
    <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="pk" id="sdGo">SHAKEDOWN RUN →</button><button class="ghost" id="sdNo">NOT NOW</button></div>`);
  document.getElementById('sdNo').onclick = ctx.closeModal; document.getElementById('sdGo').onclick = () => { ctx.closeModal(); start(); };
  return false;
}
