// Loads the phone's screens round the game that app.js has already made, and gives app.js the few things it asks of a shell.
import { bind, closeModal, lock, openModal, redraw, say, start, at, top } from './core.js';
import { due, soundTest } from './soundtest.js';
export async function load(o) {
  bind(o); /* the screens read the game as they are loaded, so it is put in their hands first */
  const [live, bench, free, online, fishing, pier, race] = await Promise.all([import('./live.js'), import('./bench.js'), import('./free.js'), import('./online.js'), import('../fishing.js'), import('../pier.js'), import('../race.js'), import('./pier.js'), import('./race.js'), import('./boat.js'), import('./shops.js'), import('./fish.js'), import('./more.js'), import('./quick.js'), import('./duel.js')]);
  const busy = () => document.querySelector('#full.on'); addEventListener('hashchange', () => { const w = /watch=([0-9a-f]{8})/.exec(location.hash); if (w && !busy()) online.watchLink(w[1]); }); /* a link opened in a tab that already has the game */
  return { soundCheck() { if (due() && !location.hash.includes('watch=')) soundTest(); }, say, openModal, closeModal, top, lock, redraw, start(first) { const w = /watch=([0-9a-f]{8})/.exec(location.hash); start(first); if (w) online.watchLink(w[1]); }, race: live.launch, challenge: (ch) => { free.take(ch); if (busy()) return say('A challenge has come. It is in free-build when you are done here.'); if (at()) return free.show(); start('free/challenge'); },
    /** Everything that moves or makes a noise stops: a race is about to begin, or the page is being left. */
    quiet() { bench.engine(false); pier.stopPierLoop(); race.stopRaceLoop(); fishing.stopFishingLoop(); if (o.state.pierIdle) o.ctxApp.togglePierIdle(); },
    /** The fish have been read in: the pages that count them are drawn again. */
    fishCame() { if (/^(pier|fish|log|more|menu)/.test(at()) && !document.querySelector('#sheets .sh, #full.on')) redraw(); } };
}
