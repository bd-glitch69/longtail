// RACE A FRIEND: two people, two devices, the same lights. Who is at the pier, calling one of them out, the two of you on the line, and what is said there. How two devices keep one race is in src/duel.js, how a note travels in src/board.js.
import { ROSTER, KINDS, boatOf, byId } from '../../src/roster.js';
import { DISTS, Follow, HZ, cleanDeal, evened, fair, optsOf, seal } from '../../src/duel.js';
import { Board, lastName } from '../../src/board.js';
import { $, $$, act, at, ctxApp, esc, go, head, list, onPick, page, pick, redraw, row, say, sheet, tag } from './core.js';
import { launch } from './live.js';
import { named, paintAll, unseen } from './quick.js';
import { paintTwo } from './race.js';

const COL = { cool: 'cy', weird: 'yel', wacky: 'ora', bizarre: 'pk' }, KEY = 'longtail.live.who', wins = (n) => `${n} ${n === 1 ? 'win' : 'wins'}`;
const SHOUTS = ['That thing floats?', 'Bring a towel.', 'Is that smoke meant to be there?', 'See you at the finish.', 'I could walk faster.', 'After you.', 'Lucky.', 'Again. AGAIN.'];
const kept = () => { try { const k = localStorage.getItem(KEY); return byId[k] ? k : 'pong'; } catch (e) { return 'pong'; } }, me0 = () => (byId[kept()] ? kept() : ROSTER[0].id);
let me = me0(), room = null, calling = null, racing = null, asked = null, joining = false, trouble = '';
const quiet = () => document.querySelector('#full.on, #sheets .sh'), here = () => /^duel/.test(at()), draw = () => { if (at() === 'duel' && !quiet()) redraw(); };

const board = new Board({
  who(L) { if (calling && !L.some((p) => p.id === calling.id)) calling = null; if (room) { const there = L.some((p) => p.id === room.id); if (there) room.away = 0; else if (!room.away) { const r = room; r.away = Date.now(); setTimeout(() => { if (room === r && r.away && !racing) gone(`${r.name} has left the pier.`); }, 6000); } } draw(); },
  lost(t) { trouble = t; room = null; calling = null; draw(); },
  note(from, name, m) {
    if (m.k === 'call') { if (room || racing || calling && calling.id !== from || quiet() || !here()) { board.note(from, { k: 'no', busy: true }); return; } if (calling) { calling = null; if (board.me.id < from) return; begin(from, name, false); tell({ k: 'yes', d: me }); return; } /* you called each other at once */
      if (at() !== 'duel') go('duel', { same: true }); asked = from; let said = false; const s = sheet({ title: `${esc(name.toUpperCase())} IS CALLING YOU OUT`, html: '<p class="note">The same lights for both of you. Go before green and the race is theirs.</p>', gone: () => { asked = null; setTimeout(() => { if (!said) board.note(from, { k: 'no' }); }, 0); /* the sheet goes before its button is heard */ }, acts: [act('NOT NOW', null), act('COME ON THEN →', () => { said = true; begin(from, name, false); tell({ k: 'yes', d: me }); go('duel', { same: true }); })] }); void s; return; }
    if (m.k === 'yes' && calling && calling.id === from) { calling = null; begin(from, name, true); if (byId[m.d]) room.foe = m.d; draw(); return; }
    if (m.k === 'no' && calling && calling.id === from) { calling = null; say(m.busy ? `${name} is busy.` : `${name} says not now.`); draw(); return; }
    if (!room || room.id !== from) return; const r = room; r.heard = performance.now();
    if (m.k === 'set' && !r.host) { r.even = !!m.even; r.dist = DISTS.includes(m.dist) ? m.dist : 200; r.ready = false; draw(); }
    else if (m.k === 'pick' && byId[m.d]) { r.foe = m.d; r.foeReady = false; r.ready = false; draw(); }
    else if (m.k === 'ready') { r.foeReady = !!m.on; draw(); arrange(); }
    else if (m.k === 'work') { r.working = true; draw(); }
    else if (m.k === 'deal' && !r.host) { const D = cleanDeal(m.D); if (D && D.b === me) start(D, 1, m.gap); }
    else if (m.k === 'shout' && SHOUTS[m.i]) { r.said = SHOUTS[m.i]; say(`${name}: “${SHOUTS[m.i]}”`); draw(); }
    else if (m.k === 'bye') { if (racing) racing.left(); else gone(`${name} has gone home.`); }
    else if (racing && m.n === racing.D.n) { if (m.k === 'beat') racing.F.heard(m.t | 0); else if (m.k === 'went') racing.F.gone(m.t | 0); else if (m.k === 'quit') racing.left(); else if (m.k === 'end') { racing.theirs = m; compare(); } }
    else if (m.k === 'end' && r.last && m.n === r.last.n) { r.last.theirs = m; compare(r.last); }
  },
});
const tell = (m) => (room ? board.note(room.id, m) : null);
/** For what must arrive: the launch and the deal. A phone's line can drop for a second. */
async function insist(m) { const r = room; for (let i = 0; i < 30 && room === r && r; i++) { const x = await board.note(r.id, m); if (x && !x.gone && !x.err) return true; await new Promise((ok) => setTimeout(ok, 300)); } return false; }
function begin(id, name, host) { room = { id, name, host, foe: '', ready: false, foeReady: false, even: true, dist: 200, score: [0, 0], n: 0, heard: performance.now(), away: 0, said: '', working: false }; board.busy(true); board.clock(); if (host) tell({ k: 'pick', d: me }); /* whoever answers says it with the answer: a note that came before it would find nobody */ if (host) tell({ k: 'set', even: true, dist: 200 }); }
function gone(t) { room = null; racing = null; board.busy(false); if (t) say(t); draw(); }
function leaveRoom() { tell({ k: 'bye' }); gone(''); }

/** Both are ready: the caller's device looks for water that is fair to the two boats, and sends the deal. */
function arrange() {
  const r = room; if (!r || !r.host || !r.ready || !r.foeReady || r.working || !r.foe || racing) return; r.working = true; tell({ k: 'work' }); draw();
  const E = r.even ? evened(me, r.foe, r.dist) : { pa: 1, pb: 1 }, D = { a: me, b: r.foe, pa: E.pa, pb: E.pb, dist: r.dist, seed: 1, n: ++r.n, hour: [17.6, 9, 18.6, 13, 21.5, 6.4][Math.floor(Math.random() * 6)] }, it = fair(D, Math.random, r.even ? 6 : 1), until = performance.now() + 5000;
  const go1 = () => { if (room !== r) return; if (!r.ready || !r.foeReady) { r.working = false; draw(); return; } let x = it.next(); if (!x.done && performance.now() < until) { setTimeout(go1, 0); return; } while (!x.done) x = it.next(); const F = x.value.D; F.at = Math.round(board.now() + 3600); insist({ k: 'deal', D: F, gap: x.value.gap }); start(cleanDeal(F), 0, x.value.gap); }; setTimeout(go1, 30);
}
function start(D, side, gap) {
  const r = room, o = optsOf(D, side), F = new Follow(JSON.parse(JSON.stringify(o))), t0 = performance.now(); let beat = 0, ended = false; r.working = false; r.ready = false; r.foeReady = false; r.said = ''; r.n = D.n; r.heard = t0;
  const over = (t, mine) => { if (ended) return; ended = true; if (mine >= 0) r.score[mine]++; racing = null; live.over = true; live.done = true; if (t) say(t); if (r.away) setTimeout(() => { if (room === r && r.away) gone(`${r.name} has left the pier.`); }, 2500); };
  const live = { over: false, done: false, due: (race) => Math.floor((board.now() - D.at) * HZ / 1000) - race.tick,
    follow(race) { const now = performance.now(); if (F.mine === null && now - beat > 200 && race.tick > 0) { beat = now; tell({ k: 'beat', n: D.n, t: race.tick }); } if (F.foe === null && race.tick > 0 && now - Math.max(r.heard, t0 + 4000) > 8000) { over(`Nothing has been heard from ${r.name}. The race is off.`, -1); return null; } return F.step(race); },
    went(t) { F.mine = t; insist({ k: 'went', n: D.n, t }); }, quit() { insist({ k: 'quit', n: D.n }); over('', 1); } };
  racing = { D, F, live, left: () => over(`${r.name} has left. The race is yours.`, 0) }; const A = racing;
  launch('player', { quick: { page: 'duel', live, title: `You v ${r.name}`, round: `Race ${D.n}`, driver: byId[me].name, foe: r.name, boats: o.specs.map((s) => s.name), note: `${D.dist} m, light water`, first: !r.score[0] && !r.score[1], opts: o,
    done(w, R, race) { ended = true; live.done = true; racing = null; if (w >= 0) r.score[w]++; r.last = { n: D.n, h: seal(race), w, theirs: A.theirs || null, name: r.name }; insist({ k: 'end', n: D.n, h: r.last.h, w }); compare(r.last); const rt = (k) => (R.boats[k].rt === null ? 'never left' : R.boats[k].foul ? 'left before green' : `left ${R.boats[k].rt.toFixed(3)} s after green`);
      const [x, y] = R.boats, close = w >= 0 && !x.foul && !y.foul && x.total && y.total && x.et && y.et, stolen = close && (x.et - y.et) * (w === 0 ? 1 : -1) > 0; // the quicker boat lost: it was won at the light
      return { head: w < 0 ? 'NOBODY WON THAT' : w === 0 ? `YOU BEAT ${r.name.toUpperCase()}` : `${r.name.toUpperCase()} BEAT YOU`, lines: [`You ${rt(0)}.`, `${r.name} ${rt(1)}.`, stolen ? (w === 0 ? 'Theirs was the quicker boat. You won it at the light.' : 'Yours was the quicker boat. It was lost at the light.') : '', `You ${r.score[0]}, ${r.name} ${r.score[1]}.`].filter(Boolean), next: 'BACK TO THE LINE' }; } } });
  void gap;
}
/** Each device tells the other how it ended. They always agree; if they ever do not, nobody should be told they lost a boat. */
function compare(L) { if (!L || !L.theirs || L.told) return; L.told = true; L.same = L.theirs.h === L.h; if (!L.same) { console.error('live race: the two devices disagree', L); say(`This device and ${L.name}’s do not agree about that race. It does not count.`); if (room && L.w >= 0) room.score[L.w]--; } }

const pickMe = (id) => { me = id; try { localStorage.setItem(KEY, id); } catch (e) { /* only for now */ } if (room) { room.ready = false; tell({ k: 'pick', d: id }); tell({ k: 'ready', on: false }); } };
const stay = () => setTimeout(() => { if (!here() && !racing && board.me) { if (room) leaveRoom(); calling = null; board.leave(); } }, 0);

page('duel/pick', () => ({ title: 'YOUR DRIVER', sub: room ? `against ${esc(room.name)}` : 'for racing a friend', nonav: true, html: `<div class="qk-l">${Object.entries(KINDS).map(([k, t]) => `<div class="h"><i class="${COL[k]}">${t}</i></div><div class="qk-g">${ROSTER.filter((d) => d.kind === k).map((d) => `<button class="qk-t ${d.id === me ? 'on' : ''}" data-who="${d.id}" aria-pressed="${d.id === me}"><canvas width="164" height="66" data-boat="${d.id}"></canvas><b>${named(d)}</b><small>${esc(d.boat)}</small></button>`).join('')}</div>`).join('')}</div>`,
  wire(el) { paintAll(el); $$('[data-who]', el).forEach((t) => { t.onclick = () => { pickMe(t.dataset.who); go('duel', { same: true }); }; }); const on = $('.qk-t.on', el); if (on) on.scrollIntoView({ block: 'center' }); }, leave() { unseen(); stay(); }, acts: [act('BACK', () => go('duel', { same: true }))] }));

page('duel', () => {
  if (!board.me) return { title: 'RACE A FRIEND', sub: 'both of you, live', nonav: true, purse: ' ', html: `<div class="box">${trouble ? `<p class="note bad">${esc(trouble)}</p>` : ''}<p class="note">You each open the game on your own screen, on the same Wi-Fi. You see who is at the pier, you call one of them out, and you both get the same lights.</p>${head('WHAT DO THEY CALL YOU?')}<input id="dlName" class="dl-name" maxlength="18" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Your name" value="${esc(lastName())}"></div>`,
    wire(el) { const i = $('#dlName', el); i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { i.blur(); $('#dlJoin').click(); } }; }, leave: stay,
    acts: [act(joining ? 'ONE MOMENT…' : 'GO DOWN TO THE PIER →', async () => { if (joining) return; const n = $('#dlName').value; joining = true; const r = await board.join(n); joining = false; trouble = r.err || ''; draw(); }, { id: 'dlJoin' })] };
  const mine = byId[me];
  if (!room) return { title: 'THE PIER', sub: `You are ${esc(board.me.name)}`, nonav: true, purse: `<b>${board.who.length || 'NOBODY'}</b><small>${board.who.length ? 'at the pier' : 'else yet'}</small>`, html: `<div class="qk-top"><canvas id="qkBig" width="300" height="120"></canvas></div><div class="box">${list([row({ t: named(mine), s: esc(mine.boat), v: 'CHANGE', go: 'duel/pick', cls: 'plain' })])}${head('WHO IS HERE')}${board.who.length ? list(board.who.map((p) => row({ t: esc(p.name), s: calling && calling.id === p.id ? 'waiting for an answer…' : p.busy ? 'racing somebody' : 'at the pier', v: calling && calling.id === p.id ? 'CALLED' : p.busy ? '' : 'CALL OUT', data: `data-call="${esc(p.id)}"`, off: !!p.busy, cls: 'plain' }))) : '<p class="note">Nobody yet. Get them to open the game on their own screen and come down here too.</p>'}</div>`,
    wire(el) { paintTwo($('#qkBig', el), boatOf(mine), null); $$('[data-call]', el).forEach((b) => { b.onclick = async () => { const p = board.who.find((x) => x.id === b.dataset.call); if (!p) return; calling = { id: p.id }; draw(); const x = await board.note(p.id, { k: 'call' }); if (x.gone || x.err) { calling = null; say(`${p.name} has just left.`); draw(); } }; }); }, leave: stay, acts: [] };
  const r = room, foe = byId[r.foe], lead = foe && r.even ? evened(me, r.foe, r.dist).lead : 0, set = (o) => { Object.assign(r, o); r.ready = false; r.foeReady = false; tell({ k: 'set', even: r.even, dist: r.dist }); tell({ k: 'ready', on: false }); redraw(); }, state1 = r.working ? '<b class="yel">Finding water that is fair to you both…</b>' : r.foeReady ? `<b class="yel">${esc(r.name)} is ready.</b>` : `${esc(r.name)} is not ready yet.`;
  return { title: `YOU v ${esc(r.name.toUpperCase())}`, sub: r.host ? 'you called them out' : 'they called you out', nonav: true, purse: `<b>${r.score[0]} – ${r.score[1]}</b><small>so far</small>`,
    html: `<div class="qk-top qk-duel"><canvas id="qkTwo" width="300" height="130"></canvas><div class="qk-vs"><div><b>${named(mine)}</b><small>${esc(mine.boat)}</small></div><i>v</i><div><b>${foe ? named(foe) : '…'}</b><small>${foe ? esc(foe.boat) : ''}</small></div></div></div><div class="box"><p class="note" id="dlState">${state1}${r.said ? ` “${esc(r.said)}”` : ''}</p>${list([row({ t: 'Change your driver', s: named(mine), go: 'duel/pick', cls: 'plain' })])}
      ${r.host ? `${head('THE RACE')}${pick('dist', DISTS.map((d) => [d, `${d} m`]), r.dist)}${pick('even', [[1, 'EVEN BOATS'], [0, 'AS THEY COME']], r.even ? 1 : 0)}` : `${head('THE RACE')}<p class="note">${r.dist} m, ${r.even ? 'even boats' : 'boats as they come'}. ${esc(r.name)} chooses.</p>`}<p class="note dim">${r.even ? Math.abs(lead) > 0.12 ? `These two are too far apart to be made level. ${esc(lead > 0 ? mine.boat : foe.boat)} is still about ${Math.abs(lead).toFixed(1)} s quicker.` : 'Both engines are set so that the boats are as level as they can be. What is left is who goes first.' : 'No help for the slow one.'}</p>
      ${head('SAY SOMETHING')}<div class="dl-say">${SHOUTS.map((s, i) => `<button data-say="${i}">${esc(s)}</button>`).join('')}</div>${list([row({ t: 'Leave', s: 'Back to the pier', id: 'dlOut', cls: 'plain' })])}</div>`,
    wire(el) { paintTwo($('#qkTwo', el), boatOf(mine), foe ? boatOf(foe) : null); onPick(el, 'dist', (v) => set({ dist: +v })); onPick(el, 'even', (v) => set({ even: v === '1' })); $$('[data-say]', el).forEach((b) => { b.onclick = () => { tell({ k: 'shout', i: +b.dataset.say }); say(`You: “${SHOUTS[+b.dataset.say]}”`); }; }); $('#dlOut', el).onclick = leaveRoom; }, leave: stay,
    acts: [act(r.working ? 'STAND BY…' : r.ready ? 'READY. TAP TO UNDO' : 'I AM READY →', () => { if (r.working) return; const a = ctxApp.getAudio && ctxApp.getAudio(); if (a) a.resume(); r.ready = !r.ready; tell({ k: 'ready', on: r.ready }); redraw(); arrange(); }, { id: 'dlReady', off: r.working || !foe })] };
});
/** The front page asks whether there is a board where this game came from. */
export const boardHere = () => board.there();
void asked; void tag;
