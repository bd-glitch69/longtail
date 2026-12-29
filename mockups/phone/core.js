// THE PHONE'S SHELL. The game is the same one the PC draws (mockups/app.js holds it, saves it and starts it); this folder is how it looks and moves on a phone. app.html chooses.
// This file is the frame: where you are, Back, the one page, what you came to do, and where you can go. Every screen gives it the same few things and nothing draws a frame of its own.
import * as C from '../../src/career.js';
import { baht, esc } from '../state.js';
import { hm } from '../clock.js';

/** The game itself, handed over by app.js before any screen is loaded. room: what only the shell's owner can do (save files, the menu, leaving). */
export let state = null, ctxApp = null, room = null;
export function bind(o) { state = o.state; ctxApp = o.ctxApp; room = o; state.showHint = false; Object.assign(ctxApp, mine()); }
export const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
export { baht, esc, hm };

// ---- pixel signs, 11 by 11
const px = (rows) => `<svg viewBox="0 0 11 11" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${rows.map((r, y) => [...r].map((ch, x) => (ch === '#' ? `<path d="M${x} ${y}h1v1h-1z"/>` : '')).join('')).join('')}</svg>`;
const SIGN = {
  pier: px(['     #     ', '    ###    ', '   #####   ', '  ##   ##  ', ' ###   ### ', '###########', ' #   #   # ', ' #   #   # ', ' #   #   # ', '# ### ### #', ' #   #   # ']),
  race: px(['##  ##  ## ', '##  ##  ## ', '  ##  ##  #', '  ##  ##  #', '##  ##  ## ', '##  ##  ## ', '#          ', '#          ', '#          ', '#          ', '#          ']),
  boat: px(['       ##  ', '      ##   ', '      ##  #', '      #####', '     ##### ', '    ###    ', '   ###     ', '  ###      ', ' ###       ', '###        ', '##         ']),
  shops: px([' ######### ', '###########', '# # # # # #', '# # # # # #', ' ######### ', ' #       # ', ' # ### # # ', ' # ### # # ', ' # ###   # ', ' # ###   # ', ' ######### ']),
  fish: px(['           ', '           ', '   #####  #', '  ####### #', ' # ########', '###########', ' ##########', '  ####### #', '   #####  #', '           ', '           ']),
  more: px(['           ', '###########', '###########', '           ', '           ', '###########', '###########', '           ', '           ', '###########', '###########']),
};
const NAV = [['pier', 'PIER'], ['race', 'RACE'], ['boat', 'WORKSHOP'], ['shops', 'SHOPS'], ['fish', 'FISH'], ['more', 'MORE']];

// ---- what a screen can ask for
export const act = (label, on, o = {}) => Object.assign({ label, on }, o);
/** A line you can press. */
export const row = (o) => `<${o.go || o.id || o.data ? 'button' : 'div'} class="r ${o.cls || ''}" ${o.go ? `data-go="${esc(o.go)}"` : ''} ${o.id ? `id="${o.id}"` : ''} ${o.data || ''} ${o.off ? 'disabled' : ''}>${o.lead || ''}<span class="m"><b>${o.t}</b>${o.s ? `<small>${o.s}</small>` : ''}</span>${o.v !== undefined ? `<span class="v">${o.v}</span>` : ''}</${o.go || o.id || o.data ? 'button' : 'div'}>`;
export const list = (rows) => `<div class="list">${rows.filter(Boolean).join('')}</div>`;
export const head = (t, n = '') => `<div class="h">${t}${n ? `<span>${n}</span>` : ''}</div>`;
export const pick = (name, L, cur, wrap) => `<div class="pick ${wrap ? 'wrap' : ''}" data-pick="${name}">${L.map(([k, l]) => `<button data-v="${esc(k)}" class="${String(k) === String(cur) ? 'on' : ''}" aria-pressed="${String(k) === String(cur)}">${l}</button>`).join('')}</div>`;
export const tag = (t, c = '') => `<span class="t ${c}">${t}</span>`;
export const onPick = (el, name, fn) => $$(`[data-pick="${name}"] button`, el).forEach((b) => { b.onclick = () => fn(b.dataset.v); });

// ---- pages
const PAGES = {}; export const page = (name, make) => { PAGES[name] = make; };
let cur = null, here = '', trail = []; const sheets = [], keep = {};
export const at = () => here;
const HOME = (r) => r.split('/')[0], NAVOF = { log: 'more', gazette: 'more', free: 'more', online: 'more', settings: 'more', menu: 'more', quick: 'more', cup: 'more' }, PORCH = ['menu', 'settings', 'quick', 'cup']; /* the pages that belong to the front page: opening one does not step into the career */
/** Go to a page. top: straight from the bottom line, so Back leads to the pier. same: the same page drawn again or another part of it, which is not a place to go back to. */
export function go(to, { top = false, same = false } = {}) {
  if (locked) return; while (sheets.length) dropSheet(); if (cur && cur.leave) cur.leave(); if (to === 'menu') front = true; const porch = to !== 'menu' && PORCH.includes(HOME(to)), begin = front && !PORCH.includes(HOME(to)); if (begin) { front = false; room.enter(); }
  if (here) keep[here] = $('#page').scrollTop; const stay = same || to === here, from = here; if (top) trail = to === 'pier' ? [] : ['pier']; else if (!stay && here && (here !== 'menu' || porch)) { const i = trail.lastIndexOf(to); if (i >= 0) trail.length = i; else trail.push(here); }
  here = to; draw(!stay || from !== to ? 0 : keep[to] || 0); guard(); if (begin) room.entered();
}
export function redraw() { if (locked) return; if (cur && cur.leave) cur.leave(); draw($('#page').scrollTop); }
let front = false; /* the front page is up, and the career has not been stepped into yet */
let locked = false; /** Stop on this page for good: the game has gone on in another tab. */
export function lock(to) { while (sheets.length) dropSheet(); if (cur && cur.leave) cur.leave(); setFull(null); trail = []; here = to; draw(0); locked = true; }
function draw(scroll) {
  if (state.pierIdle && HOME(here) !== 'pier' && HOME(here) !== 'menu') ctxApp.togglePierIdle(); /* her engine is left running at the pier, not carried about */
  const [name, ...rest] = here.split('/'), key = PAGES[here] ? here : PAGES[name + '/' + rest[0]] ? name + '/' + rest[0] : name, make = PAGES[key]; const el = $('#page');
  cur = make ? make(rest.slice(key.split('/').length - 1).join('/')) : { title: 'NOWHERE', html: '<div class="box">There is nothing here.</div>' };
  $('#app').classList.toggle('bare', !!cur.bare); $('#app').classList.toggle('nonav', !!cur.nonav); el.className = cur.flush ? 'flush' : ''; el.innerHTML = cur.html || ''; el.scrollTop = scroll;
  $$('[data-go]', el).forEach((b) => { b.onclick = () => go(b.dataset.go); }); if (cur.wire) cur.wire(el); top(); acts(cur.acts); el.scrollTop = scroll;
  const nav = NAVOF[HOME(here)] || HOME(here), mail = (state.c.trade ? state.c.trade.letters : []).filter((L) => !L.read).length;
  $('#nav').innerHTML = NAV.map(([k, l]) => `<button data-nav="${k}" class="${nav === k ? 'on' : ''}" ${nav === k ? 'aria-current="page"' : ''}>${SIGN[k]}${l}${k === 'shops' && mail ? `<span class="dot">${mail}</span>` : ''}</button>`).join('');
  $$('#nav button').forEach((b) => { b.onclick = () => (b.dataset.nav === 'more' ? moreSheet() : go(b.dataset.nav, { top: true })); });
  try { history.replaceState(history.state, '', location.pathname + location.search + '#/' + here); } catch (e) { /* a page opened from a file */ }
}
export function top() {
  const pg = cur || {}, root = pg.root || NAV.some(([k]) => k === here);
  const html = `${root ? '<span class="t-logo" style="display:flex;align-items:center"><img src="art/logo-white.png" alt="LONG/TAIL"></span>' : '<button class="t-back" aria-label="Back">‹</button>'}<span class="t-name"><b>${pg.title || ''}</b>${pg.sub ? `<small>${pg.sub}</small>` : ''}</span>${pg.purse ? `<span class="t-purse">${pg.purse}</span>` : `<button class="t-purse" id="tDay" aria-label="Money and day. Press to end the day"><b>${baht(state.c.money)}</b><small>DAY ${state.c.day} · ${hm(state.fish.hour)}</small></button>`}`, el = $('#top'); if (el.was === html) return; el.was = html; el.innerHTML = html; /* the game is saved after every press, and says so here: a button that has not changed is not made again under a finger */
  const b = $('.t-back'); if (b) b.onclick = back; const d = $('#tDay'); if (d) d.onclick = () => daySheet && daySheet();
}
const btn = (a, i, n) => `<button class="${a.cls || (i === n - 1 ? 'pk' : 'ghost')} ${i === n - 1 ? 'main' : ''}" data-a="${i}" ${a.id ? `id="${a.id}"` : ''} ${a.off ? 'disabled' : ''}>${a.label}${a.sub ? `<small>${a.sub}</small>` : ''}</button>`;
/** What you came to do: one button, or two with the one that matters on the right. */
export function acts(L) { const A = (L || []).filter(Boolean), el = $('#acts'); el.innerHTML = A.map((a, i) => btn(a, i, A.length)).join(''); $$('button', el).forEach((b) => { const a = A[+b.dataset.a]; b.onclick = () => a.on(b); if (a.wire) a.wire(b); }); }
let moreSheet = () => {}, daySheet = null; export const setMore = (f) => { moreSheet = f; }, setDay = (f) => { daySheet = f; };

// ---- sheets: { title, side, html, wire(el, close), acts, locked, tall }
export function sheet(o) {
  const el = document.createElement('div'); el.className = 'sh' + (o.tall ? ' tall' : ''); el.setAttribute('role', 'dialog'); el.innerHTML = `<div class="sh-in"><div class="sh-h"><b>${o.title || ''}</b>${o.side || ''}${o.locked ? '' : '<button class="x" aria-label="Close">✕</button>'}</div><div class="sh-body">${o.html || ''}</div><div class="sh-foot"></div></div>`;
  if (Date.now() - saidAt > 400) $('#say').classList.remove('on'); /* what was said a while ago makes room */ $('#sheets').appendChild(el); const S = Object.assign({ el }, o); sheets.push(S); veil(); const close = () => { const i = sheets.indexOf(S); while (i >= 0 && sheets.length > i) dropSheet(); };
  S.acts = (L) => { const A = (L || []).filter(Boolean), f = $('.sh-foot', el); f.innerHTML = A.map((a, i) => btn(a, i, A.length)).join(''); $$('button', f).forEach((b) => { b.onclick = () => { const a = A[+b.dataset.a]; if (!a.stay) close(); if (a.on) a.on(b); }; }); };
  S.body = $('.sh-body', el); S.close = close; S.acts(o.acts); if (!o.locked) { $('.x', el).onclick = close; el.addEventListener('click', (e) => { if (e.target === el && !o.firm) close(); }); }
  $$('[data-go]', S.body).forEach((b) => { b.onclick = () => { close(); go(b.dataset.go); }; }); if (o.wire) o.wire(S.body, close, S); guard(); return S;
}
const veil = () => $('#modalBackdrop').classList.toggle('on', sheets.length > 0); /* the fishing stands still under a sheet */
function dropSheet() { const s = sheets.pop(); veil(); if (!s) return; if (s.gone) s.gone(); s.el.remove(); }

// ---- Back: the same everywhere. The sheet, then the place you came from, then the pier. The phone's own Back does exactly this too
let guarded = false; const inside = () => sheets.length || trail.length || full;
function guard() { if (!guarded && inside()) { try { history.pushState({ g: 1 }, ''); guarded = true; } catch (e) { /* a page opened from a file */ } } }
let full = null; /** Something that has the whole screen: a race, the fishing. back() is asked when Back is pressed. */
export function setFull(o) { full = o; if (o) $('#say').classList.remove('on'); $('#full').classList.toggle('on', !!o); if (o) guard(); }
export function back() { if (locked) return;  if (sheets.length) { if (!sheets[sheets.length - 1].locked) dropSheet(); } else if (full) full.back(); else if (trail.length) { const to = trail.pop(); if (cur && cur.leave) cur.leave(); here = to; draw(keep[to] || 0); } else if (cur && cur.up) { if (cur.leave) cur.leave(); here = cur.up; draw(keep[here] || 0); } else if (here !== 'pier' && here !== 'menu') { if (cur && cur.leave) cur.leave(); here = 'pier'; draw(0); } }
addEventListener('popstate', () => { if (!guarded || locked || /^#(c|watch)=/.test(location.hash)) return; /* a link opened in this same tab is not Back */ guarded = false; if (!inside()) { history.back(); return; } back(); try { history.replaceState(null, '', location.pathname + location.search + '#/' + here); } catch (e) { /* a page opened from a file */ } guard(); }); // the entry gone back to still has an older address
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.fab')) back(); });

// ---- telling
let sayT = 0, saidAt = 0; export function say(t) { const el = $('#say'); saidAt = Date.now(); el.textContent = t; el.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => el.classList.remove('on'), Math.min(5000, Math.max(2600, t.length * 55))); }

/** The game's own windows (openModal) as sheets. Its heading is the sheet's, its CLOSE is the ✕, and its last line of buttons is held at the bottom, however long the rest is. */
const PIN = '#fmSell,#fxGo'; // what the sheet is for, when it is not on the last line
export function openModal(html, locked) {
  const was = sheets[sheets.length - 1], keepY = was && was.modal ? was.body.scrollTop : 0, wasT = was && was.modal ? $('.sh-h b', was.el).textContent : ''; while (sheets.length && sheets[sheets.length - 1].modal) dropSheet(); const isX = (x) => /^(CLOSE|✕|×)$/.test(x.textContent.trim()), firm = locked && />\s*CLOSE\s*</.test(html), S = sheet({ modal: true, locked: locked && !firm, firm, html }), b = S.body; /* firm: it has a way out, but a touch beside it is not one */
  if ($('#itHear', b)) { $('.it-rows', b).after($('#itHear', b)); }  /* the recorder: listening is part of setting it, recording is what it is for */
  const h = $('h2', b); if (h) { $('.sh-h b', S.el).innerHTML = h.innerHTML; const line = h.closest('.row-between'); if (line) { $$('button', line).filter((x) => !isX(x)).forEach((x) => { $('.sh-h', S.el).insertBefore(x, $('.sh-h .x', S.el)); }); } h.remove(); if (line && /^[\d,.\s฿-]*$/.test([...line.children].filter((k) => k.style.display !== 'none').map((k) => k.textContent).join('').replace('CLOSE', ''))) line.style.display = 'none'; }
  $$('button', b).filter(isX).forEach((x) => { x.style.display = 'none'; const p = x.parentElement; if (p !== b && !p.textContent.replace(x.textContent, '').trim() && !$('canvas,input,select', p)) p.style.display = 'none'; });
  $$('.row-between', b).filter((x) => !x.textContent.trim() || (x.children.length && [...x.children].every((k) => k.style.display === 'none'))).forEach((x) => { x.style.display = 'none'; });
  $$('button', b).forEach((x) => { if (x.textContent.trim() === 'WATCH FROM BANK (FREE)') x.textContent = 'WATCH (FREE)'; });
  const pin = $(PIN, b); if (pin) { pin.classList.add('main'); pin.style.cssText = ''; $('.sh-foot', S.el).appendChild(pin); }
  const rows = [...b.children].filter((x) => x.style.display !== 'none'), last = rows[rows.length - 1]; let foot = last && last.matches('div') && !last.matches('.panel,.list') && $('button', last) && [...last.children].every((k) => k.matches('button,span,small,b')) ? last : null; if (pin) foot = null; else if (!foot && last && last.matches('button')) foot = last;
  if (foot) { const f = $('.sh-foot', S.el), L = foot.matches('button') ? [foot] : $$('button', foot).filter((x) => x.style.display !== 'none'); L.sort((x, y) => x.classList.contains('pk') - y.classList.contains('pk')); L.forEach((x, i) => { x.classList.remove('sm', 'lg'); if (i === L.length - 1) x.classList.add('main'); f.appendChild(x); }); if (foot.isConnected && !foot.matches('button')) { if (foot.textContent.trim()) foot.classList.add('note'); else foot.remove(); } }
  if ($('#itSay', b)) $('.sh-foot', S.el).prepend($('#itBar', b), $('#itSay', b)); /* how the tape is going, over its button */
  if (keepY && $('.sh-h b', S.el).textContent === wasT) b.scrollTop = keepY; return S;
}
export const closeModal = () => { while (sheets.length && sheets[sheets.length - 1].modal) dropSheet(); };

// ---- the rest of what the game's own screens expect of their shell
const PLACE = { quick: () => 'quick', cup: () => 'cup', menu: () => 'menu', pier: () => 'pier', workshop: () => (/^boat/.test(here) ? here : 'boat'), journal: () => 'log', garage: () => 'free', online: () => (/^online/.test(here) ? here : 'online'), fishing: () => 'fish', shops: (o) => (o.shop ? 'shops/one/' + o.shop : o.tab === 'letters' ? 'shops/letters' : o.tab === 'deals' ? 'shops/deals' : o.tab === 'shops' ? 'shops/list' : 'shops'), race: (o) => (o.mainTab === 'works' ? 'race/works' : o.mainTab === 'champ' || o.view ? 'race/champ' : o.mainTab === 'ladder' ? 'race/ladder' : /^race\/(champ|ladder)/.test(here) ? here.split('/').slice(0, 2).join('/') : 'race') };
/** What the game's own screens expect of their shell, answered by this one. */
const mine = () => ({ go: (s, o = {}) => go((PLACE[s] || (() => 'pier'))(o)), openModal, closeModal, toast: say, refreshHeader: top, curNav: () => ({ boat: 'workshop', free: 'garage', log: 'journal', fish: 'fishing', shops: 'shops', race: 'race', online: 'online' })[HOME(here)] || 'pier', notifyReview: () => {}, setZenPier: () => {}, openGazette: () => go('gazette'), openFreebuild: () => go('free'), togglePierIdle });
function togglePierIdle() { const a = ctxApp.getAudio(), on = state.pierIdle = !state.pierIdle; if (!a) return; if (!on) { a.stopPreview({ off: true }); return; } a.resume(); const sp = C.buildSpec(state.c); a.startPreview(sp, { crank: true }); a.updatePreview({ rpm: 920, throttle: 0.08, boost: 0, load: 0.05, torque: 10, speed: 0, immersion: 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut: false, launched: false, blown: false, stalled: false, crashed: false, slow: 1 }, sp); }
/** Begin at the page the address names, or at this one. */
export function start(at) { let first = at || (/^#\//.test(location.hash) ? location.hash.slice(2) : '') || 'pier'; if (!PAGES[first] && !PAGES[first.split('/')[0]] || first === 'elsewhere') first = 'pier'; trail = first !== 'pier' && first !== 'menu' ? ['pier'] : []; go(first, { same: true }); addEventListener('hashchange', () => { if (!/^#\//.test(location.hash)) return; const h = location.hash.slice(2); if (h && h !== here) go(h); }); document.documentElement.dataset.ready = '1'; }
