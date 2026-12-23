// THE RIVER'S STATION. Every radio is tuned to it, and it goes on whether you are listening or not: walk from the pier to the workshop and it is the same song, a little further on, out of another set.
// This file is the programme, where the radios stand, and the window for them. The sound is src/radio.js, the sets themselves src/radiosets.js. How it is set is remembered on this device, outside the save.
import { createRadio } from '../src/radio.js';
import { CARRY, SETS, drawNotes, drawSet, sizeOf, tuned } from '../src/radiosets.js';
import { esc } from './state.js';
import { pocket, pocketOn, pocketSet } from './pocket.js';

/** small: how much louder it is sent to a set too small for its low notes. */
const SONGS = [
  { f: 'building-love-together', t: 'สร้างความรักกัน', en: 'Building Love Together', sec: 252, small: 1.45 },
  { f: 'lazy-thai-groove', t: 'Lazy Thai Groove', sec: 182.1 },
  { f: 'little-boat', t: 'เรือลำน้อย', en: 'Little Boat', sec: 273.5, small: 0.85 },
  { f: 'thai-psychedelic-funk', t: 'Thai Psychedelic Funk', sec: 146.7 },
  { f: 'fuzzy-thai-groove', t: 'Fuzzy Thai Groove', sec: 57.8 },
], GAP = 3.5, ROUND = SONGS.reduce((n, s) => n + s.sec + GAP, 0);
const song = async (f) => (await fetch(new URL('../sound/radio/' + f + '.mp3', import.meta.url))).blob();

const K = 'longtail.radio', S = { on: true, vol: 0.6, skip: 0 };
try { const o = JSON.parse(localStorage.getItem(K) || '{}'); if (typeof o.on === 'boolean') S.on = o.on; if (o.vol >= 0 && o.vol <= 1) S.vol = +o.vol; if (Number.isFinite(o.skip)) S.skip = o.skip % ROUND; for (const p of ['pier', 'shed', 'shop', 'bank']) if (o.sets && CARRY.includes(o.sets[p])) tuned.sets[p] = o.sets[p]; } catch (e) { /* as it comes */ }
const keep = () => { tuned.on = S.on; try { localStorage.setItem(K, JSON.stringify({ on: S.on, vol: S.vol, skip: S.skip, sets: tuned.sets })); } catch (e) { /* only for this visit */ } };
tuned.here = true; tuned.on = S.on;
const isMuted = () => { try { return localStorage.getItem('longtail.mute') === '1'; } catch (e) { return false; } };

/** What is on the air now, and how far in. at past the end of the song is the quiet before the next. */
function onAir() { let t = (((Date.now() / 1000 + S.skip) % ROUND) + ROUND) % ROUND, i = 0; while (i < SONGS.length - 1 && t >= SONGS[i].sec + GAP) { t -= SONGS[i].sec + GAP; i++; } return { i, s: SONGS[i], at: t }; }

/** Where the radios stand: how loud from where you are, what gets through, which side it is on. */
const NAMES = { pier: 'on the pier', shed: 'in the workshop', shop: 'on the shop counter', bank: 'beside the angler', line: 'at the start line' };
let ctxApp = null, raceEar = () => null;
function near() {
  const has = (id) => !!document.getElementById(id)?.classList.contains('on');
  if (has('vRaceLive')) { const x = raceEar(); if (x === null) return { p: 'line', level: 0, top: 4000, side: 0 }; const d = Math.abs(x + 3); return { p: 'line', level: 0.9 / (1 + Math.pow(d / 26, 1.35)), top: 900 + 5200 / (1 + d / 45), side: Math.max(-0.7, Math.min(0.4, -(x + 3) / 60)), tc: 0.1 }; }
  if (has('vFishLive')) return { p: 'bank', level: 0.62, top: 5200, side: -0.45 };
  const n = ctxApp.curNav(), h = location.hash; if (/^#(\/)?menu$/.test(h)) return { p: 'pier', level: 0.42, top: 2300, side: -0.3 }; // from across the water
  if (n === 'pier' && !/^#\/(settings|gazette|log)/.test(h)) return { p: 'pier', level: 1, top: 9000, side: -0.35 };
  if (n === 'workshop' || n === 'garage') return { p: 'shed', level: document.querySelector('.fab') ? 0.7 : 0.9, top: 7000, side: 0.35 };
  if (n === 'shops') return { p: 'shop', level: 0.75, top: 5200, side: 0.25 };
  if (n === 'fishing') return { p: 'bank', level: 0.62, top: 5200, side: -0.45 };
  return { p: 'pier', level: 0.5, top: 3000, side: -0.4 }; // the tables, the logbook, the paper: read on the pier, a little way off
}

const R = createRadio(), urls = new Map(); let timer = 0, playing = '', cold = false, turning = 0, checked = 0, wet = 1, storm = 1, asked = '';
async function load(f) { if (urls.has(f) || asked === f) return; asked = f; try { const u = URL.createObjectURL(await song(f)); urls.set(f, u); while (urls.size > 2) { const [k, v] = urls.entries().next().value; urls.delete(k); URL.revokeObjectURL(v); } } catch (e) { console.warn('radio: that song did not load', e); await new Promise((r) => setTimeout(r, 5000)); } if (asked === f) asked = ''; }
function step() {
  if (!ctxApp || !R.ctx) return; if (!S.on || isMuted() || document.hidden) { playing = ''; R.rest(); return; }
  const w = near(), a = ctxApp.getAudio(), recording = !!document.getElementById('itHear'), loud = a && a.previewing && a.previewing();
  let level = w.level * 0.3 * S.vol * S.vol * (loud ? 0.55 : 1); if (recording) level = 0; // nothing plays over somebody recording an engine
  if (level < 0.0012) { R.place(0, w.top, w.side, 0.15); if (R.quietFor > 2.5) { playing = ''; R.rest(); } return; }
  if (!R.awake) { R.ctx.resume().catch(() => {}); return; }
  const id = w.p === 'line' ? 'horn' : tuned.sets[w.p], o = onAir(); R.use(id, cold); cold = false; const st = ctxApp.state.pierWx === 'rain' ? 2.6 : 1; if (st !== storm || wet !== id) { storm = st; wet = id; R.storm(st); }
  R.place(level * (SETS[id].lo > 300 ? o.s.small || 1 : 1), w.top, w.side, w.tc); if (Date.now() < turning) return;
  if (o.at >= o.s.sec - 1) { if (playing && o.at >= o.s.sec && !R.el.paused) R.el.pause(); load(SONGS[(o.i + 1) % SONGS.length].f); return; } /* the last second runs out by itself: a song that has ended would begin again if it were asked for */
  if (!urls.has(o.s.f)) { load(o.s.f); return; }
  const now = Date.now(); if (playing !== o.s.f || R.el.paused || now - checked > 6000) { checked = now; playing = o.s.f; R.play(urls.get(o.s.f), () => { const q = onAir(); return q.s === o.s ? Math.min(q.at, o.s.sec - 0.1) : 0; }); }
}
const press = () => { if (!S.on || isMuted() || document.hidden) return; if (!R.ctx || !R.awake || !R.heard) R.wake(); };

/** On or off, by hand. */
export function radioSwitch(on = !S.on) { S.on = on; keep(); if (on) { cold = true; R.wake(); step(); } else R.rest(); }
export const radioOn = () => S.on, radioVol = () => S.vol;
export function radioVolume(v) { S.vol = v; keep(); step(); }
/** Round the dial to the next song, coming in part of the way through it as you would. */
function turn() { if (!S.on) { radioSwitch(true); return; } const o = onAir(); S.skip = (S.skip + o.s.sec - o.at + GAP + 6 + Math.random() * 12) % ROUND; keep(); R.wake(); R.dial(1.1); turning = Date.now() + 650; load(onAir().s.f); playing = ''; }

/** ear: where a race is being heard from, in metres down the course, or null. */
export function startRadio(app, ear) {
  ctxApp = app; raceEar = ear; pocket({ songs: SONGS, get: song, on: () => S.on && !isMuted(), air: onAir, tune: (i, at) => { const o = onAir(), sum = (n) => SONGS.slice(0, n).reduce((q, s) => q + s.sec + GAP, 0); S.skip = (S.skip + sum(i) + Math.min(at, SONGS[i].sec - 0.2) - sum(o.i) - o.at) % ROUND; keep(); playing = ''; step(); } }); for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, press, { capture: true, passive: true });
  document.addEventListener('visibilitychange', step); if (!timer) timer = setInterval(step, 200);
}

// ---- the pictures
/** On the pier it stands on a crate under the lantern. lit: after dark has been painted. */
const CRATE = { x: 57, y: 176, w: 31, h: 8 };
export function drawPierRadio(c, t, still, lit) {
  const id = tuned.sets.pier, [w] = sizeOf(id), x = CRATE.x + Math.round((CRATE.w - w) / 2), y = CRATE.y - CRATE.h, o = { on: S.on, t: still ? 0 : t, lit };
  if (!lit) { c.fillStyle = '#7a5a34'; c.fillRect(CRATE.x, y, CRATE.w, CRATE.h); c.fillStyle = '#a27c4a'; c.fillRect(CRATE.x, y, CRATE.w, 1); c.fillRect(CRATE.x, y + 4, CRATE.w, 1); c.fillStyle = '#4c3519'; c.fillRect(CRATE.x, y + 3, CRATE.w, 1); c.fillRect(CRATE.x + 3, y + 1, 2, 7); c.fillRect(CRATE.x + CRATE.w - 5, y + 1, 2, 7); }
  drawSet(c, id, x, y, o); if (S.on && !still && (lit === undefined || lit)) drawNotes(c, x + w / 2, y - sizeOf(id)[1] - 3, t, 0.6);
}
/** Was that press on the radio? For a picture W by H that fills its canvas and is cut at the sides (fx, fy: which part stays, 0 to 1). */
export function onPierRadio(ev, cv, W, H, fx = 0.5, fy = 0.5) { const r = cv.getBoundingClientRect(), k = Math.max(r.width / W, r.height / H), x = (ev.clientX - r.left - (r.width - W * k) * fx) / k, y = (ev.clientY - r.top - (r.height - H * k) * fy) / k, m = Math.max(3, 8 / k); return x > CRATE.x - m && x < CRATE.x + CRATE.w + m && y > CRATE.y - 24 - m && y < CRATE.y + m; }
/** The shelf over the workbench. k: how many screen pixels to one of its own. */
export function drawShelfRadio(c, W, k) { const id = tuned.sets.shed, [w, h] = sizeOf(id), x = Math.round(W / k) - w - 12, y = 24; c.save(); c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#5a4028'; c.fillRect(x - 4, y, w + 8, 2); c.fillStyle = '#3a2817'; c.fillRect(x - 1, y + 2, 1, 4); c.fillRect(x + w, y + 2, 1, 4); void h; drawSet(c, id, x, y, { on: S.on, t: 1.3 }); c.restore(); }
export const shelfKey = () => tuned.sets.shed + S.on;

// ---- its window
export function openRadio(app = ctxApp) {
  const w = near(), p = w.p, here = p === 'line' ? 'pier' : p, id = () => tuned.sets[here];
  app.openModal(`<div class="row-between"><h2>RADIO</h2><button class="sm ghost" id="rdClose">CLOSE</button></div>
    <div class="rd-top"><canvas id="rdPic" width="64" height="34"></canvas><div class="rd-now"><b id="rdSong"></b><span class="mut" id="rdSay"></span></div></div>
    <div class="rd-acts"><button class="alt" id="rdOn"></button><button class="ghost" id="rdDial">TURN THE DIAL</button></div>
    <label class="rd-vol"><span>Volume</span><input type="range" id="rdVol" min="0" max="1" step="0.05" value="${S.vol}"></label>
    <label class="mut sec-txt" style="display:flex;align-items:center;gap:10px;min-height:44px"><input type="checkbox" id="rdPocket" style="width:22px;height:22px;flex:none"${pocketOn() ? ' checked' : ''}><span>Keep playing when the phone is locked</span></label>
    <div class="mut sec-txt">Which one is ${NAMES[here]}?</div>
    <div class="rd-sets">${CARRY.map((k) => `<button class="rd-set" data-set="${k}"><canvas width="32" height="26" data-pic="${k}"></canvas><span><b>${esc(SETS[k].name)}</b><small>${SETS[k].year} · ${esc(SETS[k].say)}</small></span></button>`).join('')}</div><p class="mut sec-txt note">Each place keeps its own. They are all tuned to the same station.</p>`);
  const $ = (q) => document.getElementById(q), own = $('rdPic'); if (!own) return;
  const show = () => { if (!own.isConnected) return; const o = onAir(), quiet = o.at >= o.s.sec; $('rdSong').textContent = !S.on ? 'Off' : quiet ? 'Between songs' : o.s.t; $('rdSay').textContent = !S.on ? `The ${SETS[id()].name.toLowerCase()} ${NAMES[here]}` : isMuted() ? 'All the sound is off in the settings' : quiet ? '' : o.s.en || ''; $('rdOn').textContent = S.on ? 'SWITCH IT OFF' : 'SWITCH IT ON'; for (const b of document.querySelectorAll('.rd-set')) { const on = b.dataset.set === id(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
  for (const cv of document.querySelectorAll('[data-pic]')) { const [a] = sizeOf(cv.dataset.pic); drawSet(cv.getContext('2d'), cv.dataset.pic, (32 - a) / 2, 25, { on: true, t: 1.3 }); }
  $('rdClose').onclick = () => app.closeModal(); $('rdPocket').onchange = (e) => pocketSet(e.target.checked); $('rdOn').onclick = () => { radioSwitch(); show(); }; $('rdDial').onclick = () => { turn(); show(); }; $('rdVol').oninput = (e) => radioVolume(+e.target.value);
  for (const b of document.querySelectorAll('.rd-set')) b.onclick = () => { if (tuned.sets[here] === b.dataset.set) return; tuned.sets[here] = b.dataset.set; keep(); if (!S.on) radioSwitch(true); else { cold = true; R.wake(); step(); } show(); };
  show(); let n = 0; const loop = (now) => { if (!own.isConnected) return; requestAnimationFrame(loop); if (n++ % 20 === 0) show(); if (n % 3) return; const c = own.getContext('2d'), [a, b] = sizeOf(id()); c.clearRect(0, 0, 64, 34); c.fillStyle = '#5a4028'; c.fillRect(4, 32, 56, 2); drawSet(c, id(), (64 - a) / 2, 32, { on: S.on, t: now / 1000 }); if (S.on) drawNotes(c, 32 + a / 2 - 2, 31 - b, now / 1000, 0.7); }; requestAnimationFrame(loop);
}
/** For checks: what is on, how loud, and from which set. */
export const radioState = () => ({ on: S.on, vol: S.vol, air: onAir().s.f, at: onAir().at, set: R.set, awake: R.awake, el: R.el && { t: R.el.currentTime, paused: R.el.paused }, level: R.level && R.level.gain.value, near: ctxApp && near(), R });
