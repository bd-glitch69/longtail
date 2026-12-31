// QUICK PLAY and THE TOURNAMENT: pick a driver and race. The rules and what is kept are in src/quick.js, the drivers and their boats in src/roster.js. Neither page opens the career.
import * as Q from '../../src/quick.js';
import { KINDS, PAPERS, ROSTER, boatOf, byId } from '../../src/roster.js';
import { afloat, picture } from '../../src/afloat.js';
import { sharp } from '../sharp.js';
import { $, $$, act, at, esc, go, list, page, pick, onPick, redraw, row, sheet, tag } from './core.js';
import { launch } from './live.js';
import { paintTwo } from './race.js';

const COL = { cool: 'cy', weird: 'yel', wacky: 'ora', bizarre: 'pk' }, B = () => Q.open(), seed = () => (Math.random() * 0xffffffff) >>> 0, kw = (s) => Math.round(s.engineKw * (1 + 0.85 * s.boostBar)), kg = (s) => Math.round(s.hullMass + s.engineMass + s.driverMass), wins = (n) => `${n} ${n === 1 ? 'win' : 'wins'}`, water = (o) => `${o.distance} m, ${o.chop > 1.3 ? 'choppy' : 'light'} water`;
/** A name, with somewhere to break the two words that are wider than a tile. */
export const named = (d) => esc(d.name).replace('VanBlumpkinsteen', 'VanBlump&shy;kinsteen').replace('Interdimensional', 'Inter&shy;dimensional');
/** One boat on a strip of evening river. Finished ones are kept, so that picking a driver does not put forty engines together again. */
const shots = new Map(), keep = (d) => (cv) => { const k = document.createElement('canvas'); k.width = cv.width; k.height = cv.height; k.getContext('2d').drawImage(cv, 0, 0); shots.set(d.id, k); };
function still(cv, d) { const { x, w, h } = sharp(cv), k = shots.get(d.id); if (k && k.width === cv.width && k.height === cv.height) { x.drawImage(k, 0, 0, w, h); return; } const y = Math.round(h * 0.6), g = x.createLinearGradient(0, 0, 0, y), s = boatOf(d); g.addColorStop(0, '#2a1746'); g.addColorStop(1, '#b8573a'); x.fillStyle = g; x.fillRect(0, 0, w, y); x.fillStyle = '#17513f'; x.fillRect(0, y, w, h - y); afloat(x, s, w / 2 + 6, y + 2, Math.min(11, (w - 10) / (s.hullLength + 3.4)), h - y); }
/** The small pictures, as they come into sight: nobody waits for the engine of a boat they have not scrolled to. */
let seen = null; export const unseen = () => { if (seen) seen.disconnect(); };
export function paintAll(el) { if (seen) seen.disconnect(); const one = (cv) => { const d = byId[cv.dataset.boat]; picture(cv, () => still(cv, d), keep(d)); }; seen = new IntersectionObserver((L, me) => { for (const e of L) if (e.isIntersecting) { me.unobserve(e.target); one(e.target); } }, { rootMargin: '160px 0px' }); for (const cv of $$('canvas[data-boat]', el)) seen.observe(cv); }

// ---- the drivers
function picker(what, start) {
  const b = B(), d = byId[b.who], s = boatOf(d), cup = what === 'cup';
  const tile = (k) => { const best = b.by[k.id], c = b.cups[k.id]; return `<button class="qk-t ${k.id === d.id ? 'on' : ''}" data-who="${k.id}" aria-pressed="${k.id === d.id}"><canvas width="164" height="66" data-boat="${k.id}"></canvas><b>${named(k)}</b><small>${cup ? (c ? `<span class="yel">★ ${c > 1 ? c + ' ' : ''}won</span>` : 'not won yet') : best ? `best run ${best}` : 'not raced yet'}</small></button>`; };
  return { title: cup ? 'TOURNAMENT' : 'QUICK PLAY', sub: 'Pick a driver', nonav: true, purse: cup ? `<b>${Object.keys(b.cups).length} OF ${ROSTER.length}</b><small>won it</small>` : `<b>BEST ${b.best.n}</b><small>${b.best.n ? esc(byId[b.best.you].name) : 'no run yet'}</small>`,
    html: `<div class="qk-pick"><div class="qk-top qk-hold"><canvas id="qkBig" width="300" height="120"></canvas><div class="qk-who"><div class="qk-n"><b class="${d.name.length > 24 ? 'long' : ''}">${named(d)}</b>${tag(KINDS[d.kind], COL[d.kind])}</div><div class="qk-b">${esc(d.boat)} <span>${kw(s)} kW · ${kg(s)} kg</span></div><p>${esc(d.what)}.</p><p class="q">“${esc(d.say)}”</p>${PAPERS[d.id] ? '<button class="mini" id="qkPapers">READ THE FILE</button>' : ''}</div></div><div class="qk-l"><p class="note" id="qkRule">${cup ? 'Sixteen boats, four races, a new draw every time. Lose one and you are out.' : 'Win and you race again. Every rival’s engine is set to make a race of it: easy at first, then quicker and quicker. Lose once and the run is over.'}</p>${Object.entries(KINDS).map(([k, t]) => `<div class="h"><i class="${COL[k]}">${t}</i></div><div class="qk-g">${ROSTER.filter((x) => x.kind === k).map(tile).join('')}</div>`).join('')}</div></div>`,
    wire(el) { paintTwo($('#qkBig', el), s, null); const F = PAPERS[d.id]; if (F) $('#qkPapers', el).onclick = () => sheet({ title: F.title, html: `<p class="note"><b class="yel">${esc(F.sub.toUpperCase())}</b></p><div class="qk-papers">${F.rows.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div><p class="note q">“${esc(d.say)}”</p>`, acts: [act('IN ORDER', null)] }); paintAll(el); $$('[data-who]', el).forEach((t) => { t.onclick = () => { b.who = t.dataset.who; Q.keep(); redraw(); }; }); }, leave() { if (seen) seen.disconnect(); },
    acts: [act(cup ? 'ENTER THE TOURNAMENT →' : 'START THE RUN →', start, { id: 'qkGo' })] };
}
/** Who is beside you, before the light. */
const versus = (opts, foe, top, low = '') => { const [a, b] = opts.specs, me = B().run && at().startsWith('quick') ? byId[B().run.you] : byId[B().cup.you], line = (d, s) => `<div><b>${named(d)}</b><small>${esc(d.boat)}</small><small>${kw(s)} kW · ${kg(s)} kg</small></div>`; return `<div class="qk-top qk-duel"><canvas id="qkTwo" width="300" height="130"></canvas><div class="qk-vs">${line(me, a)}<i>v</i>${line(foe, b)}</div></div><div class="box">${top}<p class="note"><b>${esc(foe.name)}</b>: ${esc(foe.what)}.</p><p class="note q">“${esc(foe.say)}”</p>${low}</div>`; };
const drawTwo = (el, o) => paintTwo($('#qkTwo', el), o.specs[0], o.specs[1]);

// ---- quick play
function raceQuick() { const b = B(), R = b.run, o = Q.quickOpts(R), foe = byId[R.foe], n = R.n + 1; launch('player', { quick: { page: 'quick', title: `Quick play · race ${n}`, round: `Race ${n}`, driver: byId[R.you].name, foe: foe.name, boats: o.specs.map((s) => s.name), note: water(o), first: !b.best.n && !b.last, opts: o,
  done(w) { const was = R.n, who = byId[R.you].name, old = b.best.n; Q.afterQuick(b, w); Q.keep(); if (w < 0) return { head: 'NOBODY WON THAT', lines: ['The race is run again.'], next: 'RUN IT AGAIN' }; if (w === 0) return { head: `${wins(R.n).toUpperCase()} IN A ROW`, lines: [R.n > old ? 'That is your best run yet.' : `Your best is ${old}.`, `Next: ${byId[R.foe].name} in ${byId[R.foe].boat}.`], next: 'NEXT RACE' };
    return { head: `THE RUN IS OVER: ${wins(was).toUpperCase()}`, lines: [was && was >= old ? `${who} has never gone further.` : `Your best is ${old}.`], next: 'RUN AGAIN' }; } } }); }
page('quick', () => {
  const b = B(), R = b.run; if (!R) { const P = picker('quick', () => { b.run = Q.newRun(b.who, seed()); b.last = b.last || null; Q.keep(); go('quick', { same: true }); }); if (b.last) P.html = P.html.replace('<p class="note" id="qkRule">', `<div class="card hot" id="qkLast"><b>${esc(byId[b.last.you].name)}: ${wins(b.last.n)}</b><p class="note">${esc(byId[b.last.foe].name)} ended it.${b.last.record ? ' That was a new best.' : ''}</p></div><p class="note" id="qkRule">`); return P; }
  const o = Q.quickOpts(R), foe = byId[R.foe]; return { title: 'QUICK PLAY', sub: `Race ${R.n + 1} · ${water(o)}`, nonav: true, purse: `<b>${wins(R.n).toUpperCase()}</b><small>best ${b.best.n}</small>`, html: versus(o, foe, '', list([row({ t: 'End this run', s: `Pick another driver. ${R.n ? `Your ${wins(R.n)} will be kept.` : ''}`, id: 'qkEnd', cls: 'plain' })])),
    wire(el) { drawTwo(el, o); $('#qkEnd', el).onclick = () => { const stop = () => { b.last = null; b.run = null; Q.keep(); go('quick', { same: true }); }; if (!R.n) return stop(); sheet({ title: 'END THIS RUN?', html: `<p class="note">${esc(byId[R.you].name)} has ${wins(R.n)}. You can leave this page and come back to the run instead.</p>`, acts: [act('END IT', stop), act('KEEP GOING', null)] }); }; }, acts: [act('RACE →', raceQuick, { id: 'qkRace' })] };
});

// ---- the tournament
let look = -1;
function raceCup() { const b = B(), K = b.cup, i = Q.mine(K), foe = byId[Q.pairOf(K, i)[1]], o = Q.cupOpts(K); launch('player', { quick: { page: 'cup', title: `Tournament · ${Q.ROUNDS[K.rd]}`, round: Q.ROUNDS[K.rd], driver: byId[K.you].name, foe: foe.name, boats: o.specs.map((s) => s.name), note: water(o), first: !Object.keys(b.cups).length && K.rd === 0, opts: o,
  done(w, R) { Q.afterCup(b, w, R); Q.keep(); look = -1; if (w < 0) return { head: 'NOBODY WON THAT', lines: ['The race is run again.'], next: 'BACK' }; if (K.end === 'won') return { head: 'YOU WON THE TOURNAMENT', lines: [`${byId[K.you].name} beat all comers in ${byId[K.you].boat}.`, `Drivers who have won it: ${Object.keys(b.cups).length} of ${ROSTER.length}.`], next: 'SEE THE BOARD' }; if (w === 0) return { head: `${Q.ROUNDS[K.rd].toUpperCase()} WON`, lines: [`On to the ${Q.ROUNDS[K.rd + 1].toLowerCase()}.`], next: 'BACK TO THE BOARD' }; return { head: `OUT IN THE ${Q.ROUNDS[K.rd].toUpperCase()}`, lines: [`${foe.name} goes on without you.`], next: 'BACK TO THE BOARD' }; } } }); }
/** The other races of the round, run while you look at the board. */
let busy = 0; function runOthers() {
  const b = B(), K = b.cup, mine = ++busy; if (!K) return; const i = Q.waiting(K)[0], done = () => { Q.keep(); if (mine === busy && at() === 'cup' && !document.querySelector('#full.on, #sheets .sh')) redraw(); };
  if (i === undefined) { if ((K.end === 'lost' || K.res[K.rd][Q.mine(K)]) && Q.onward(K)) done(); return; }
  const it = Q.running(K, i), slice = () => { if (mine !== busy || b.cup !== K) return; const t = performance.now(); let r; do r = it.next(); while (!r.done && performance.now() - t < 8); if (r.done) done(); else setTimeout(slice, 0); }; setTimeout(slice, 60);
}
const time = (m, k) => (m.why[k] ? m.why[k].toLowerCase() : m.t[k].toFixed(2) + ' s');
function board(K, rd) {
  const n = 8 >> rd, L = K.res[rd], now = rd === K.rd; return `<div class="qk-m">${Array.from({ length: n }, (_, i) => { const m = L[i], P = m ? [m.a, m.b] : now ? Q.pairOf(K, i) : [null, null], me = P.includes(K.you), side = (id, k) => `<div class="${m ? (m.w === k ? 'w' : 'l') : ''} ${id === K.you ? 'me' : ''}"><b>${id ? named(byId[id]) : '…'}</b><span>${m ? time(m, k) : ''}</span></div>`; return `<div class="qk-r ${me ? 'my' : ''}">${side(P[0], 0)}${side(P[1], 1)}</div>`; }).join('')}</div>`;
}
page('cup', () => {
  const b = B(), K = b.cup; if (!K) return picker('cup', () => { b.cup = Q.newCup(b.who, seed()); Q.keep(); look = -1; go('cup', { same: true }); });
  const i = Q.mine(K), ran = i >= 0 && !!K.res[K.rd][i], over = !!K.end, last = K.res[3][0], rd = look >= 0 && look <= K.rd ? look : K.rd, champ = last && byId[[last.a, last.b][last.w]], up = !over && !ran, o = up ? Q.cupOpts(K) : null, foe = up ? byId[Q.pairOf(K, i)[1]] : null, me = byId[K.you];
  const head = K.end === 'won' ? `<div class="card hot" id="cupEnd"><b class="yel">★ ${esc(me.name)} WINS THE TOURNAMENT</b><p class="note">“${esc(me.say)}”</p></div>` : over ? `<div class="card badb" id="cupEnd"><b>You are out.</b><p class="note">${champ ? `${esc(champ.name)} won it in ${esc(champ.boat)}.` : 'The others are still racing.'}</p></div>` : '';
  const rounds = pick('rd', ['LAST 16', 'QUARTERS', 'SEMIS', 'FINAL'].map((t, k) => [k, k <= K.rd ? t : `<span class="dim">${t}</span>`]), rd), html = `${up ? versus(o, foe, '') : `<div class="qk-top"><canvas id="qkBig" width="300" height="120"></canvas></div><div class="box">${head || '<p class="note">Your race is run. The others are finishing the round.</p>'}</div>`}<div class="box" style="padding-top:0"><div class="h">THE BOARD</div>${rounds}${board(K, rd)}${over ? '' : list([row({ t: 'Leave the tournament', s: 'Pick another driver and start again', id: 'cupQuit', cls: 'plain' })])}</div>`;
  return { title: 'TOURNAMENT', sub: over ? (K.end === 'won' ? 'Won' : 'Over for you') : `${Q.ROUNDS[K.rd]}${up ? ` · ${water(o)}` : ''}`, nonav: true, purse: `<b class="nm">${esc(me.name.split(/,| the /)[0])}</b><small>${esc(me.boat)}</small>`, html,
    wire(el) { if (up) drawTwo(el, o); else paintTwo($('#qkBig', el), boatOf(K.end === 'lost' && champ ? champ : me), null); onPick(el, 'rd', (k) => { if (+k <= K.rd) { look = +k; redraw(); } }); const q = $('#cupQuit', el); if (q) q.onclick = () => sheet({ title: 'LEAVE THE TOURNAMENT?', html: '<p class="note">This one will be lost. You can close the game and come back to it instead.</p>', acts: [act('LEAVE IT', () => { b.cup = null; Q.keep(); go('cup', { same: true }); }), act('STAY', null)] }); runOthers(); }, leave() { busy++; },
    acts: [over ? act('NEW TOURNAMENT →', () => { b.cup = null; Q.keep(); go('cup', { same: true }); }, { id: 'cupNew' }) : act(up ? 'RACE →' : 'THE OTHERS ARE RACING…', raceCup, { id: 'cupRace', off: !up })] };
});
