// The sound check: the first time a phone opens the game with a new engine sound (SOUND in mockups/volume.js), it times itself and picks the simulated engine or the ordinary one. What the player has set by hand in the settings stands.
import { SOUND, byHand, setSimulated, simulated, tested, tryVolume, verdict } from '../volume.js';
import { $, ctxApp, sheet } from './core.js';

/** The most of one core the engines may take. The other half is for a phone that has got warm and slowed down. A judgement, not a measurement. */
const MOST = 0.5;
export const due = () => { const t = tested(); return !t || t.v !== SOUND; };
export function soundTest(after) {
  let w = null, over = false, late = 0; const stop = () => { over = true; clearTimeout(late); if (w) w.terminate(); w = null; document.removeEventListener('visibilitychange', gone); };
  const S = sheet({ title: 'SOUND CHECK', firm: true, html: '<p class="note" id="scSay">New engine sound: your engine is now worked out from the gas going through its pipes. Seeing whether this phone keeps up. It takes about three seconds.</p><div class="it-bar on" id="scBar"><i></i></div>', gone: () => { stop(); if (after) after(); } });
  const say = (t) => { $('#scSay', S.body).textContent = t; $('#scBar', S.body).hidden = true; };
  const again = () => { S.close(); soundTest(after); };
  function gone() { if (!over && document.hidden) { stop(); say('The check was interrupted, so it does not count.'); S.acts([{ label: 'NOT NOW', cls: 'ghost' }, { label: 'CHECK AGAIN', stay: true, on: again }]); } } // a phone doing something else is not a fair test
  function told() {
    const on = simulated(), hear = { label: 'HEAR IT', cls: 'ghost', stay: true, on: (b) => tryVolume('engine', ctxApp, b) };
    S.acts([hear, { label: on ? 'USE THE ORDINARY ONE' : 'USE IT ANYWAY', cls: 'ghost', stay: true, on: () => { setSimulated(!on, ctxApp); say(on ? 'The ordinary engine sound it is. You can change it in the settings.' : 'The simulated engine is on. If the sound crackles, turn it off in the settings.'); told(); } }, { label: 'DONE' }]);
  }
  function result(share) {
    if (over) return; stop(); const ok = share !== null && share <= MOST; verdict(ok, share, ctxApp); const pc = Math.round(share * 100), took = share === null ? 'This phone could not be timed' : `The engines take about ${pc}% of one of this phone's processor cores`;
    if (byHand()) say(`${took}. You chose ${simulated() ? 'the simulated engine' : 'the ordinary sound'} in the settings, so that stays.`);
    else say(ok ? `${took}. That is fine, so the simulated engine is on.` : `${took}${share === null ? '' : ', which is too much to be safe'}, so you have the ordinary engine sound.`);
    told();
  }
  document.addEventListener('visibilitychange', gone);
  try { w = new Worker(new URL('../../src/soundtest-worker.js', import.meta.url), { type: 'module' }); w.onerror = () => result(null); w.onmessage = ({ data: m }) => { if (over) return; if (m.done !== undefined) $('#scBar i', S.body).style.width = Math.round(m.done * 100) + '%'; else result(m.share > 0 ? m.share : null); }; w.postMessage(0); late = setTimeout(() => result(null), 15000); } catch (e) { result(null); }
}
