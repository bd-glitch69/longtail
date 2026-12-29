// THE EXHAUST SHOP: one bench for making an exhaust by hand, opened from the engine builder in free-build and in the career's workshop. You take hold of a pipe in the picture and pull it, or
// use the dials; the picture, the torque curve, the weight and the sound follow. What an exhaust is and what it does: src/pipework.js. How it is drawn: artbench/pipes.js.
// It works on its own copy and runs its own engine to listen to. The boat hears of it once, when you fit it.
import * as M from '../src/engine-mods.js';
import * as W from '../src/pipework.js';
import { heatHolds } from '../src/heat.js';
import { isDiesel } from '../src/cycle.js';
import { buildBoat, torqueNA } from '../src/sim.js';
import { tell as onCurve } from '../src/dyno.js';
import { EnginePic } from './enginepic.js';
import { copyText } from './slips.js';
import { baht, esc } from './state.js';

const KEY = 'longtail.exhausts', TABS = [['s', 'SHELF'], ['o', 'PIPES'], ['h', 'HEADERS'], ['j', 'JOINING'], ['f', 'LOOKS']], clamp = (x, a, b) => Math.max(a, Math.min(b, x)), copy = (o) => JSON.parse(JSON.stringify(o)), deg = (x, y) => Math.atan2(x, -y) * 180 / Math.PI;
const SHOP = [['', 'As it came'], ['none', 'No exhaust'], ['stub', 'Open stubs'], ['tubes', 'Long tubes'], ['tuned', 'Race pipes'], ['mega', 'Megaphones'], ['horn', 'Temple horns'], ['muff', 'Lorry silencer'], ['chamber', 'Expansion chambers']];
const shelf = () => { try { const L = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(L) ? L.filter((x) => x && W.isMade(x.v) && typeof x.n === 'string').slice(0, 24) : []; } catch (e) { return []; } }, keep = (L) => { try { localStorage.setItem(KEY, JSON.stringify(L.slice(0, 24))); } catch (e) { /* no room: they last until the page is closed */ } };
let F = null, left = null; onCurve(() => { if (F && F.el && F.el.isConnected && F.spec) { F.wasP = null; curves(); } }); // the bench in use; and the one you walked away from

/** o: the engine builder's own order (enginebuild.js). acts: set(mods) puts the exhaust on; quiet() stops the engine running behind; audio() the game's sound; app the screen it was opened from. */
export function openFabricator(o, acts) {
  if (F) return; if (acts.quiet) acts.quiet(); const { d, w, made } = M.exhaustOf(o.id, o.mods);
  F = { o, acts, d, w, from: o.mods && o.mods.exh || '', made, touched: false, tab: 'o', sel: d.o.map((_, i) => i), group: false, multi: false, part: 'c', spots: [], hover: null, dim: 0, back: [], pic: new EnginePic(), on: false, rev: false, rpm: 0, thr: 0, boost: 0, puffs: [], drag: null, last: performance.now(), raf: 0 };
  const el = F.el = document.createElement('div'); el.className = 'fab xsh' + (o.shop ? ' paid' : ''); el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'The exhaust shop');
  el.innerHTML = `<div class="fab-top"><b class="fab-title">EXHAUST SHOP</b><span class="mut sec-txt fab-eng">${esc(M.shape(o.id, o.mods))}</span><span class="fab-acts"><button class="mini ghost" data-f="undo" title="Take back the last thing you did">UNDO</button><button class="mini alt" data-f="daft" title="Something nobody asked for">GO STUPID</button><button class="sm ghost" data-f="leave">LEAVE</button><button class="sm pk" data-f="fit"></button></span></div>
    <div class="fab-main"><div class="fab-see"><div class="fab-tip sec-txt" id="fabTip"></div><div class="fab-pic"><canvas id="fabPic"></canvas><span class="mut sec-txt fab-wait"></span><canvas id="fabOver"></canvas></div>
      <div class="fab-nums"><div class="fab-run"><button class="sm alt" data-f="engine">START</button><button class="sm pk" id="fabRev">HOLD TO REV</button><b class="cy" id="fabRpm"></b></div><canvas id="fabCurve"></canvas><div id="fabStats"></div></div></div>
      <div class="fab-side"><div class="seg fab-tabs">${TABS.map(([k, l]) => `<button class="seg-btn" data-ftab="${k}">${l}</button>`).join('')}</div><div class="fab-body" id="fabBody"></div></div></div>`;
  document.body.appendChild(el); el.focus({ preventScroll: true });
  for (const k of ['keydown', 'keyup']) el.addEventListener(k, (e) => { e.stopPropagation(); if (k === 'keydown' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(text|textarea)$/.test(e.target.type || '')) { e.preventDefault(); undo(); } });
  el.addEventListener('click', press); el.addEventListener('input', slide); el.addEventListener('change', () => { if (F) F.held = null; });
  const rv = el.querySelector('#fabRev'), up = () => { if (F) F.rev = false; }; rv.onpointerdown = (e) => { e.preventDefault(); if (!F.on) engine(true); F.rev = true; }; rv.onpointerup = rv.onpointerleave = rv.onpointercancel = up; rv.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { if (!F.on) engine(true); F.rev = true; } }; rv.onkeyup = rv.onblur = up;
  hands(el.querySelector('#fabOver')); worked(true); panel(); F.raf = requestAnimationFrame(loop);
}
export const fabricatorOpen = () => !!F;
export function closeFabricator() { if (!F) return; const q = F; if (q.on) engine(false); cancelAnimationFrame(q.raf); q.el.remove(); F = null; }

// ---- the design, and what follows from it
const code = () => (F.touched ? W.write(F.d) : F.from), modsNow = () => M.cleanMods(F.o.id, Object.assign({}, F.o.mods, { exh: code() }));
function mark() { F.back.push({ d: copy(F.d), touched: F.touched, from: F.from }); if (F.back.length > 80) F.back.shift(); }
function undo() { const b = F.back.pop(); if (!b) return; Object.assign(F, b); fitSel(); worked(); panel(); }
const fitSel = () => { const n = F.tab === 'h' ? F.d.h.length : F.d.o.length; F.sel = F.sel.filter((i) => i < n); if (!F.sel.length) F.sel = Array.from({ length: n }, (_, i) => i); };
/** Everything that has to follow a change: the numbers now, the picture as soon as it can be put together. */
function worked(first) {
  const { o } = F, mods = modsNow(); F.spec = o.specWith(mods); F.look = F.touched || F.from === 'none' || W.isMade(F.from) ? F.spec : o.specWith(M.cleanMods(o.id, Object.assign({}, o.mods, { exh: W.write(F.d) }))); /* one from the shop is drawn as pipes that can be taken hold of */ if (first) { F.was = F.spec; F.wasD = copy(F.d); } F.boat = null; stats(mods); curves(); if (F.on) { const a = F.acts.audio && F.acts.audio(); if (a) a.updatePreview(null, F.spec); }
  const u = F.el.querySelector('[data-f=undo]'); u.disabled = !F.back.length;
}
/** A thing done to the exhaust. again: it is still the same movement of the hand, and undone with it. */
function change(f, again) { if (!again) mark(); F.touched = true; f(F.d); W.shaped(F.d, F.w); if (!again) fitSel(); worked(); }
const top = (k) => (F.tab === 'h' ? W.DIALS[k].max : W.most(k, F.d.o.length)), dial = (k) => W.DIALS[k], list = () => (F.tab === 'h' ? F.d.h : F.d.o);
/** One dial moved by so many steps on every pipe that is held: they keep their differences. */
const shift = (k, by) => { for (const i of F.sel) { const p = list()[i], m = dial(k); p[k] = m.turn ? (p[k] + by + 36 * 4) % 36 : clamp(p[k] + by, 0, top(k)); } };

/** What her cooling carries with these pieces, or 0 where there is no engine heat. */
const carries = (o, s, mods) => { const h = s.heat || (o.heat ? M.heatOf(o.specWith(null), o.id, mods, !!(s.extras && s.extras.intercooler)) : null); return h ? heatHolds(Object.assign({}, s, { heat: h })) : 0; };
function stats(mods) {
  const { o, spec: s, was: v } = F, b = o.shop ? M.billOf(o.id, mods, o.shop.price, o.shop.have, true).filter((x) => x.k === 'exh') : [], due = b.length ? b[0].cost : 0, kg = W.weight(F.d, F.w) * F.w.pair, kg0 = W.weight(F.wasD, F.w) * F.w.pair;
  const row = (l, x, y, u, p, good) => { const d = +(x - y).toFixed(p); return `<div><small>${l}</small><b>${p ? x.toFixed(p) : Math.round(x).toLocaleString()}${u}</b><i class="${!d ? 'mut' : good === 0 ? 'cy' : d * good > 0 ? 'good' : 'ora'}">${d ? (d > 0 ? '+' : '−') + (p ? Math.abs(d).toFixed(p) : Math.round(Math.abs(d)).toLocaleString()) : '–'}</i></div>`; };
  F.el.querySelector('#fabStats').innerHTML = row('Power', s.engineKw, v.engineKw, ' kW', s.engineKw < 100 ? 1 : 0, 1) + row('Torque', M.torqueOf(s), M.torqueOf(v), ' N m', 0, 1) + row('Pulls best at', s.peakTorqueRpm, v.peakTorqueRpm, ' rpm', 0, 0) + row('The exhaust', kg, kg0, ' kg', 1, -1) + (F.holds = F.holds === undefined ? carries(o, v, o.mods) : F.holds, F.holds ? row('Cooling holds', carries(o, s, mods), F.holds, ' kW', 0, 1) : '') + row('Whole engine', s.engineMass, v.engineMass, ' kg', 0, -1) + (s.boostBar > 0 ? row('Turbo wakes at', s.spoolRpm, v.spoolRpm, ' rpm', 0, -1) : row('Pipes', F.d.o.length * F.w.pair, F.wasD.o.length * F.w.pair, '', 0, 0));
  const fit = F.el.querySelector('[data-f=fit]'), same = code() === (o.mods && o.mods.exh || ''); fit.disabled = same; fit.textContent = same ? 'ON THE ENGINE' : o.shop ? `ADD IT · ${due ? baht(due) : 'FREE'}` : 'FIT IT'; fit.title = o.shop ? 'Puts it on the engine you are drawing up. Nothing is paid until you press BUILD IT. A pipe you have paid for before costs nothing.' : '';
}
function curves() {
  const cv = F.el.querySelector('#fabCurve'), r = Math.min(2, window.devicePixelRatio || 1), Wd = cv.clientWidth || 260, H = cv.clientHeight || 96; cv.width = Wd * r; cv.height = H * r; const c = cv.getContext('2d'); c.scale(r, r); c.clearRect(0, 0, Wd, H);
  const of = (s) => { const b = buildBoat(s, 0), P = []; for (let q = 500; q <= s.redline; q += 50) { const air = s.boostBar > 0 ? clamp((q - 0.55 * s.spoolRpm) / (0.55 * s.spoolRpm), 0, 1) * s.boostBar : 0; P.push([q, torqueNA(b, q) * (1 + 0.85 * air)]); } return P; }, A = F.wasP || (F.wasP = of(F.was)), B = of(F.spec), mx = Math.max(A[A.length - 1][0], B[B.length - 1][0]), my = Math.max(...A.map((p) => p[1]), ...B.map((p) => p[1])) * 1.12, X = (q) => 4 + (Wd - 8) * q / mx, Y = (t) => H - 14 - (H - 26) * t / my;
  c.font = '10px ui-monospace, Menlo, Consolas, monospace'; c.fillStyle = '#ffffff12'; for (let q = 1000; q < mx; q += mx > 7000 ? 2000 : 1000) { c.fillRect(X(q), 4, 1, H - 18); } c.fillStyle = '#9ca2b8'; for (let q = mx > 7000 ? 2000 : 1000; q < mx; q += mx > 7000 ? 4000 : 1000) c.fillText(`${q / 1000}k`, X(q) - 6, H - 3);
  const line = (P, col, wd) => { c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); P.forEach(([q, t], i) => c[i ? 'lineTo' : 'moveTo'](X(q), Y(t))); c.stroke(); }; line(A, '#7b8296', 1.4); line(B, '#ffe14a', 2.2); const top = B.reduce((a, b) => (b[1] > a[1] ? b : a)); c.fillStyle = '#ffe14a'; c.beginPath(); c.arc(X(top[0]), Y(top[1]), 3, 0, 6.3); c.fill();
  c.fillStyle = '#ffe14a'; c.fillText('torque now', 6, 11); c.fillStyle = '#9ca2b8'; c.fillText('before', 74, 11); F.at = { X, Y, B };
}

// ---- the controls
const chip = (on, attr, label, title = '', more = '') => `<button class="mini eb-chip ${on ? 'pk on' : 'ghost'}" ${attr} aria-pressed="${on}" title="${esc(title)}">${more}${esc(label)}</button>`, block = (l, h, n = '') => `<div class="fab-blk"><div class="part-head h1">${l} <span class="mut">${n}</span></div>${h}</div>`, chips = (h) => `<div class="eb-chips">${h}</div>`;
const MIXED = '<small>mixed</small>', ui = (k, v) => (k === 'dir' ? (v + 18) % 36 : v), unui = (k, v) => (k === 'dir' ? (v + 18) % 36 : v);
function dialRow(k) { const L = list(), v = L[F.sel[0]][k], m = dial(k), mixed = F.sel.some((i) => L[i][k] !== v); return `<label class="fab-dial"><span>${m.name}</span><input type="range" min="0" max="${top(k)}" step="1" value="${ui(k, v)}" data-fd="${k}" aria-label="${m.name}"><b id="fv_${k}">${m.say(v, F.w)}${mixed ? MIXED : ''}</b></label>`; }
function picker(n, what) {
  const all = F.sel.length === n, eq = (f) => { const q = Array.from({ length: n }, (_, i) => i).filter(f); return q.length === F.sel.length && q.every((i) => F.sel.includes(i)); };
  return n < 2 ? '' : chips(chip(all, 'data-sel="all"', 'ALL') + (n > 2 ? chip(eq((i) => i % 2 === 0), 'data-sel="odd"', 'EVERY OTHER') + chip(eq((i) => i % 2 === 1), 'data-sel="even"', 'THE REST') : '') + Array.from({ length: n }, (_, i) => chip(!all && F.sel.includes(i), `data-sel="${i}"`, String(i + 1), `${what} ${i + 1}. Hold Shift to add it to the others`)).join('') + (n > 2 ? chip(F.multi, 'data-f="multi"', '+ SEVERAL', 'Then press one after another to hold them together') : ''));
}
function panel() {
  if (!F) return; const { d, tab } = F, body = F.el.querySelector('#fabBody'), at = body.scrollTop, kept = body.dataset.tab === tab; F.el.querySelectorAll('[data-ftab]').forEach((b) => b.classList.toggle('on', b.dataset.ftab === tab)); let h = '';
  const metal = (on, key) => chips(W.METALS.map((m, i) => chip(on(i), `data-metal="${key}:${i}"`, m.name, m.note)).join(''));
  if (tab === 'o') { const p = d.o[F.sel[0]], one = (k) => F.sel.every((i) => d.o[i][k] === p[k]);
    h = block('WHICH PIPE', picker(d.o.length, 'Pipe') || '<div class="fab-row" style="align-items:center"><span class="mut sec-txt" style="flex:1">There is only the one.</span><button class="mini ghost eb-chip" data-ftab="j">MORE PIPES</button></div>', F.sel.length > 1 ? 'they move together' : '') + block('WHERE IT GOES', ['rise', 'dir', 'kink', 'run', 'dia'].map(dialRow).join(''), top('rise') < dial('rise').max ? `${d.o.length} pipes: up to ${dial('rise').say(top('rise'))} each. Fewer can be taller` : '')
      + block('THE END OF IT', chips(W.TIPS.map((t, i) => chip(one('tip') && p.tip === i, `data-tip="${i}"`, t.name, t.note)).join('')) + (one('tip') && W.TIPS[p.tip].note ? `<div class="mut sec-txt">${esc(W.TIPS[p.tip].note)}</div>` : '') + dialRow('size'))
      + (d.o.length > 1 ? block('ALL OF THEM AT ONCE', chips([['up', 'STAIRS UP'], ['down', 'STAIRS DOWN'], ['crown', 'CROWN'], ['fan', 'FAN'], ['mix', 'ALL DIFFERENT ENDS'], ['same', 'ALL LIKE THIS ONE']].map(([k, l]) => `<button class="mini ghost eb-chip" data-shape="${k}">${l}</button>`).join(''))) : ''); }
  else if (tab === 's') h = block('START FROM', chips(SHOP.filter(([k]) => k !== 'chamber' || (F.w.kind === '2' && !F.w.race)).map(([k, l]) => chip(!F.touched && F.from === k, `data-shop="${k}"`, l, k ? 'From the shop, exactly as it is sold. Change anything and it is yours' : 'The one the engine came with')).join(''))) + shelfHtml();
  else if (tab === 'h') { const p = d.h[F.sel[0]]; h = block('WHICH HEADER', picker(d.h.length, 'Header') || '<span class="mut sec-txt">One cylinder, one header.</span>', F.sel.length > 1 ? 'they move together' : '') + block('SHAPE', ['len', 'dia', 'bend'].map(dialRow).join('') + (d.h.length > 1 ? chips('<button class="mini ghost eb-chip" data-shape="same">ALL LIKE THIS ONE</button>') : '')) + block('METAL', metal((i) => F.sel.every((q) => d.h[q].mat === i), 'h') + `<div class="mut sec-txt">${esc(W.METALS[p.mat].note)}</div>`)
      + `<div class="mut sec-txt fab-note">Long and thin pulls low down. Short and wide pulls high up. Where headers join, equal lengths help each other${F.spec.boostBar > 0 ? '; with a turbo in the way they matter much less, and big ones are slow to fill' : ''}.</div>`; }
  else if (tab === 'j') { const n = W.groups(d.join, F.w).length, most = Math.max(1, Math.min(4, Math.floor(W.MAX_OUT / n)));
    h = block('HOW THE HEADERS JOIN', chips(W.JOINS.map(([k, l, t]) => chip(d.join === k, `data-join="${k}"`, l, t)).join('')) + `<div class="mut sec-txt">${esc(W.JOINS.find((j) => j[0] === d.join)[2])}</div>`) + block('AND THEN SPLIT AGAIN INTO', chips([1, 2, 3, 4].filter((q) => q <= most).map((q) => chip(d.split === q, `data-split="${q}"`, q === 1 ? 'One pipe' : `${q} pipes`)).join('')), `${d.o.length} pipe${d.o.length > 1 ? 's' : ''} out`) + block('METAL OF THE COLLECTORS, PIPES AND ENDS', metal((i) => d.mat === i, 'c') + `<div class="mut sec-txt">${esc(W.METALS[d.mat].note)}</div>`); }
  else { const k = F.part, f = d['f' + k]; h = block('PAINT WHICH PART', chips([['h', 'HEADERS'], ['c', 'COLLECTORS AND PIPES'], ['t', 'ENDS']].map(([q, l]) => chip(k === q, `data-part="${q}"`, l)).join(''))) + block('FINISH', chips(W.FINS.map((x, i) => chip(f === i, `data-fin="${k}:${i}"`, x[1])).join('')) + (W.FINS[f][2] ? `<div class="fab-inks">${W.INKS.map((c, i) => `<button class="fab-ink ${d['i' + k] === i ? 'on' : ''}" data-ink="${k}:${i}" style="background:${c}" aria-label="Colour ${i + 1}" aria-pressed="${d['i' + k] === i}"></button>`).join('')}</div>` : ''))
    + block('WELDS', chips(W.WELDS.map((l, i) => chip(d.weld === i, `data-weld="${i}"`, l)).join(''))) + block('WHAT HAS HAPPENED TO IT', [['heat', 'Heat colour', ['cold', 'new', 'straw', 'straw', 'gold', 'bronze', 'purple', 'blue', 'blue', 'cooked']], ['soot', 'Soot', ['clean', 'a wipe', 'a wipe', 'grey', 'grey', 'dirty', 'dirty', 'black', 'black', 'a chimney']], ['rust', 'Rust', ['none', 'a freckle', 'freckles', 'spots', 'spots', 'patches', 'patches', 'bad', 'bad', 'a wreck']]].map(([k, l, T]) => `<label class="fab-dial"><span>${l}</span><input type="range" min="0" max="9" step="1" value="${d[k]}" data-fw="${k}" aria-label="${l}"><b id="fv_${k}">${T[d[k]]}</b></label>`).join(''))
    + '<div class="mut sec-txt fab-note">Heat starts at the engine and creeps along the pipe. Titanium takes the most colour; paint blisters; copper goes green instead of brown. Looks only, and none of it is catching. No finish makes her faster.</div>'; }
  body.innerHTML = h; body.dataset.tab = tab; body.scrollTop = kept ? at : 0; if (!F.toldAt) hint();
}
function shelfHtml() {
  const L = shelf(); return block('YOUR OWN, FOR ANY ENGINE', `<div class="fab-shelf" style="margin-top:0">${L.length ? chips(L.map((x, i) => `<span class="fab-kept"><button class="mini ghost eb-chip" data-own="${i}">${esc(x.n)}</button><button class="mini ghost eb-chip" data-lose="${i}" aria-label="Throw ${esc(x.n)} away" title="Throw it away">×</button></span>`).join('')) : ''}
    ${left ? chips('<button class="mini alt eb-chip" data-f="last">THE ONE YOU LEFT</button>') : ''}<div class="fab-row"><input type="text" id="fabName" maxlength="24" placeholder="A name for this one"><button class="mini" data-f="keep">KEEP IT</button></div></div>`) + block('FROM A FRIEND, OR FOR ONE', `<div class="fab-row"><input type="text" id="fabCode" placeholder="A code" spellcheck="false" autocomplete="off"><button class="mini ghost" data-f="paste">USE</button><button class="mini alt" data-f="copy">COPY THIS ONE</button></div>`);
}
/** What a hand can do here, when there is nothing else to say. */
function hint() { const e = F.el.querySelector('#fabTip'), n = list().length, many = F.group && F.sel.length > 1 ? `${F.sel.length === n ? 'All' : F.sel.length} held: they move together. ` : ''; e.textContent = F.tab !== 'o' && F.tab !== 'h' ? 'Press a pipe in the picture to work on it.' : many + (F.tab === 'h' ? 'Pull a dot: up or down for length, sideways for curve.' : many ? 'Pull any of them.' : 'Pull a dot to move that pipe. The diamond swings its end.'); }
const tell = (t) => { const e = F && F.el.querySelector('#fabTip'); if (e) { e.innerHTML = t; F.toldAt = performance.now(); } };
/** Another design on the bench: from the shop, the shelf or a friend. */
function bring(v, words) { mark(); const w = F.w; F.d = W.isMade(v) ? W.read(v, w) : W.plan(v, w); F.touched = W.isMade(v); F.from = W.isMade(v) ? '' : v; F.sel = list().map((_, i) => i); worked(); panel(); if (words) tell(words); }

function press(e) {
  const b = e.target.closest('button'); if (!b || !F) return; const D = b.dataset, d = F.d, all = (L) => L.map((_, i) => i);
  if (D.ftab) { F.tab = D.ftab; F.group = F.multi = false; F.hover = null; if (F.tab === 'o') F.sel = all(d.o); else if (F.tab === 'h') F.sel = all(d.h); panel(); return; }
  if (D.sel) { const n = list().length, i = +D.sel; F.sel = D.sel === 'all' ? all(list()) : D.sel === 'odd' ? all(list()).filter((q) => q % 2 === 0) : D.sel === 'even' ? all(list()).filter((q) => q % 2) : F.multi || e.shiftKey || e.ctrlKey || e.metaKey ? (F.sel.length === n ? [i] : F.sel.includes(i) && F.sel.length > 1 ? F.sel.filter((q) => q !== i) : [...new Set([...F.sel, i])]) : [i]; F.group = F.sel.length > 1; panel(); return; }
  if (D.part) { F.part = D.part; panel(); return; }
  if (D.tip) change(() => F.sel.forEach((i) => { d.o[i].tip = +D.tip; })); else if (D.metal) { const [k, i] = D.metal.split(':'); change(() => { if (k === 'c') d.mat = +i; else F.sel.forEach((q) => { d.h[q].mat = +i; }); }); }
  else if (D.join) change(() => { d.join = D.join; }); else if (D.split) change(() => { d.split = +D.split; }); else if (D.fin) { const [k, i] = D.fin.split(':'); change(() => { d['f' + k] = +i; }); } else if (D.ink) { const [k, i] = D.ink.split(':'); change(() => { d['i' + k] = +i; }); } else if (D.weld) change(() => { d.weld = +D.weld; });
  else if (D.shape) change(() => shapes(D.shape)); else if (D.shop !== undefined) { bring(D.shop); return; } else if (D.own) { const x = shelf()[+D.own]; if (x) bring(x.v, `<b class="yel">${esc(x.n)}</b>, on this engine.`); return; } else if (D.lose) { const L = shelf(); L.splice(+D.lose, 1); keep(L); panel(); return; }
  else if (D.f) { act(D.f); return; } else return; panel();
}
function shapes(k) {
  const L = list(), n = L.length, a = L[F.sel[0]], mid = (n - 1) / 2, put = (key, f) => L.forEach((p, i) => { p[key] = dial(key).turn ? (Math.round(f(p, i)) + 144) % 36 : clamp(Math.round(f(p, i)), 0, top(key)); }), hi = top('rise');
  if (k === 'same') { const s = copy(a); L.forEach((p) => Object.assign(p, s)); } else if (k === 'up' || k === 'down') { const st = Math.min(3, 18 / n, (hi - 4) / n) * (k === 'up' ? -1 : 1), base = clamp(a.rise, 4 + Math.abs(st) * mid, hi - 2 - Math.abs(st) * mid); put('rise', (p, i) => base + (i - mid) * st); }
  else if (k === 'crown') { const st = Math.min(4, 16 / Math.max(1, mid), (hi - 2) / Math.max(1, mid)); put('rise', (p, i) => clamp(a.rise, Math.min(18, hi), Math.min(32, hi)) - Math.abs(i - mid) * st); } else if (k === 'fan') put('dir', (p, i) => (n > 1 ? (i / (n - 1) - 0.5) * Math.min(18, 3 * n) : 0)); else if (k === 'mix') L.forEach((p, i) => { p.tip = (a.tip + 1 + i * 3) % W.TIPS.length; p.size = clamp(p.size, 6, 35); });
}
function act(k) {
  if (k === 'undo') undo(); else if (k === 'multi') { F.multi = !F.multi; panel(); } else if (k === 'daft') { mark(); F.d = W.daft(F.w, Math.random); F.touched = true; fitSel(); F.sel = list().map((_, i) => i); worked(); panel(); tell(`<b class="yel">${esc(W.describe(F.d).replace('hand-made, ', '').replace(/^./, (c) => c.toUpperCase()))}.</b> ${(W.weight(F.d, F.w) * F.w.pair).toFixed(0)} kg of it.`); }
  else if (k === 'engine') engine(!F.on); else if (k === 'leave') { if (F.touched && code() !== (F.o.mods && F.o.mods.exh || '')) left = W.write(F.d); closeFabricator(); } else if (k === 'fit') { const m = modsNow(), acts = F.acts; left = null; closeFabricator(); acts.set(m); }
  else if (k === 'last') bring(left); else if (k === 'keep') { const n = F.el.querySelector('#fabName').value.trim() || W.describe(F.d).replace('hand-made, ', '').slice(0, 24), L = shelf().filter((x) => x.n !== n); L.unshift({ n, v: W.write(F.d) }); keep(L); panel(); tell(`<b class="yel">${esc(n)}</b> is on the shelf, for any engine.`); }
  else if (k === 'copy') { copyText(W.write(F.d), F.acts.app, 'Exhaust copied. Send it to somebody who deserves it.'); } else if (k === 'paste') { const v = F.el.querySelector('#fabCode').value.trim().toUpperCase(); if (W.isMade(v)) bring(v, 'Theirs, on your engine.'); else tell('<span class="ora">That is not an exhaust code. They start with X1.</span>'); }
}
function slide(e) {
  const t = e.target, D = t.dataset; if (!F || (!D.fd && !D.fw)) return; const again = F.held === t; F.held = t;
  if (D.fw) { change((d) => { d[D.fw] = +t.value; }, again); panelValue(D.fw); return; } const now = list()[F.sel[0]][D.fd], v = unui(D.fd, +t.value); let by = v - now; if (dial(D.fd).turn) by = ((by + 54) % 36) - 18; if (by) change(() => shift(D.fd, by), again); show(D.fd);
}
function panelValue(k) { const T = { heat: ['cold', 'new', 'straw', 'straw', 'gold', 'bronze', 'purple', 'blue', 'blue', 'cooked'], soot: ['clean', 'a wipe', 'a wipe', 'grey', 'grey', 'dirty', 'dirty', 'black', 'black', 'a chimney'], rust: ['none', 'a freckle', 'freckles', 'spots', 'spots', 'patches', 'patches', 'bad', 'bad', 'a wreck'] }, e = F.el.querySelector('#fv_' + k); if (e) e.textContent = T[k][F.d[k]]; }
/** The dials as they now stand, without building the panel again under somebody's finger. */
function show(...keys) { const L = list(); for (const k of keys) { const e = F.el.querySelector('#fv_' + k), v = L[F.sel[0]][k], r = F.el.querySelector(`[data-fd=${k}]`); if (e) e.innerHTML = dial(k).say(v, F.w) + (F.sel.some((i) => L[i][k] !== v) ? MIXED : ''); if (r && F.held !== r) r.value = ui(k, v); } }

// ---- by hand: the pipes in the picture
/** From the drawing to the screen. */
const seen = () => { const v = F.pic.view, r = F.over.width / Math.max(1, F.over.clientWidth); return v && ((p) => [(v.X + (p[0] - v.x0) * v.s) / r, (v.Y + (p[1] - v.y0) * v.s) / r]); };
const touchy = () => window.matchMedia && window.matchMedia('(pointer: coarse)').matches, swing = (o) => { const a = (W.DIALS.dir.of(o.dir) + W.DIALS.kink.of(o.kink)) * Math.PI / 180; return [Math.sin(a), -Math.cos(a)]; };
/** Where the things to pull are on the screen: one numbered dot for each pipe, and the diamond of the one that is held. They stand clear of each other, with a line back to their own pipe. */
function spots(S, sh, Wd, H) {
  const kind = F.tab, L = [], R = touchy() ? 12 : 9.5; if (kind !== 'o' && kind !== 'h') return L; const n = list().length;
  for (const p of sh.pipes || []) { if (p.kind !== kind) continue; const on = F.sel.includes(p.i), a = S(kind === 'o' ? p.tip || p.line[p.line.length - 1] : p.line[p.line.length >> 1]); L.push({ p, at: 'end', a, x: a[0], y: a[1], R, on });
    if (kind === 'o' && on && F.sel.length === 1 && F.d.o[p.i]) { const b = S(p.bend), e = swing(F.d.o[p.i]), q = [b[0] + e[0] * 34, b[1] + e[1] * 34]; L.push({ p, at: 'elbow', a: q, b, x: q[0], y: q[1], R: R * 0.8, on, n }); } }
  for (let k = 0; k < 24; k++) { let moved = false; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const A = L[i], B = L[j], far = A.R + B.R + 3; let dx = B.x - A.x, dy = B.y - A.y, m = Math.hypot(dx, dy); if (m >= far) continue; if (m < 0.5) { dx = Math.cos(j * 2.4); dy = Math.sin(j * 2.4); m = 1; } const by = (far - m) / 2 + 0.1; dx *= by / m; dy *= by / m; A.x -= dx; A.y -= dy; B.x += dx; B.y += dy; moved = true; }
    for (const q of L) { q.x = clamp(q.x, q.R + 2, Wd - q.R - 2); q.y = clamp(q.y, q.R + 2, H - q.R - 2); } if (!moved) break; }
  for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) { const A = L[j], B = L[i], far = A.R + B.R + 3; if (Math.hypot(B.x - A.x, B.y - A.y) < far - 4) B.x = A.x + far + B.R > Wd ? A.x - far : A.x + far; } // squeezed against the edge: side by side
  return L;
}
/** How far a point is from a pipe, its end included, on the screen. */
function away(p, S, q) { let m = 1e9; const L = p.tip ? [...p.line, p.tip] : p.line; let a = S(L[0]); for (let i = 1; i < L.length; i++) { const b = S(L[i]), dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); m = Math.min(m, Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1])); a = b; } return m; }
function hands(cv) {
  F.over = cv; const spot = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, scale = () => F.pic.view.s * cv.clientWidth / Math.max(1, cv.width);
  /** What a hand there would take hold of: a dot first, then the pipe itself. The ones being worked on come before the others, and the ones in front before the ones behind. */
  const under = (q, touch) => { const S = seen(), L = F.pic.e && F.pic.e.sh.pipes; if (!S || !L) return null; let best = null, far = touch ? 14 : 5; for (const h of F.spots) { const m = Math.hypot(h.x - q[0], h.y - q[1]) - h.R; if (m < far) { far = m; best = h; } } if (best) return best;
    const s = scale(); far = touch ? 18 : 8; for (const p of L) { const m = Math.max(0, away(p, S, q) - p.r * s) + (F.tab === 'o' || F.tab === 'h' ? (p.kind === F.tab ? 0 : 5) : 0) + (p.far ? 3 : 0); if (m < far) { far = m; best = { p, at: 'line' }; } } return best; };
  cv.onpointerdown = (e) => { if (F.drag) return; const q = spot(e), g = under(q, e.pointerType !== 'mouse'); if (!g) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); const tab = g.p.kind, i = g.p.i;
    if (F.tab !== tab) { F.tab = tab; F.sel = [i]; F.group = F.multi = false; } else if (e.shiftKey || F.multi) { F.sel = F.group || F.sel.length < list().length ? [...new Set([...F.sel, i])] : [i]; F.group = F.sel.length > 1; } else if (!F.sel.includes(i) || !F.group) { F.sel = [i]; F.group = false; } F.toldAt = 0; panel();
    const S = seen(), o = tab === 'o' ? S(g.at === 'elbow' ? g.p.bend : g.p.from) : null, a = g.a || q; let arm = o && [a[0] - o[0], a[1] - o[1]]; if (arm && Math.hypot(...arm) < 14) { const d = W.DIALS.dir.of(F.d.o[i].dir) * Math.PI / 180; arm = [Math.sin(d) * 14, -Math.cos(d) * 14]; } // a stub too short to say which way it points
    const end = tab === 'o' && S(g.p.line[g.p.line.length - 1]), from = tab === 'o' && S(g.p.from), long = tab === 'o' ? W.DIALS.rise.of(F.d.o[i].rise) : 0; F.hover = null; F.drag = { g, i, q, now: q, id: e.pointerId, moved: false, d0: copy(F.d), arm, long, pull: long ? clamp(long / Math.max(1, Math.hypot(end[0] - from[0], end[1] - from[1])), 0, 3 / scale()) : 0 }; };
  cv.onpointermove = (e) => { const q = spot(e), D = F.drag; if (!D) { if (e.pointerType === 'mouse') { F.hover = under(q, false); cv.style.cursor = F.hover ? 'grab' : ''; } return; } if (e.pointerId !== undefined && D.id !== undefined && e.pointerId !== D.id) return; const by = [q[0] - D.q[0], q[1] - D.q[1]]; if (!D.moved && Math.hypot(...by) < 4) return; const again = D.moved; D.moved = true; cv.style.cursor = 'grabbing'; D.now = q;
    change((d) => { const L = F.tab === 'h' ? d.h : d.o, W0 = F.tab === 'h' ? D.d0.h : D.d0.o, was = W0[D.i]; F.sel.forEach((k) => Object.assign(L[k], copy(W0[k])));
      if (F.tab === 'h') { shift('len', Math.round(by[1] / 7)); shift('bend', Math.round(by[0] / 6)); return; }
      const v = [D.arm[0] + by[0], D.arm[1] + by[1]], turn = ((Math.round((deg(v[0], v[1]) - deg(D.arm[0], D.arm[1])) / 10) + 54) % 36) - 18;
      if (D.g.at === 'elbow') { shift('kink', clamp(was.kink + turn, 0, 35) - was.kink); return; }
      const long = D.long + (Math.hypot(...v) - Math.hypot(...D.arm)) * D.pull; let r = 0; while (r < top('rise') && Math.abs(W.DIALS.rise.of(r + 1) - long) <= Math.abs(W.DIALS.rise.of(r) - long)) r++; shift('dir', turn); shift('rise', r - was.rise); }, again); show('rise', 'dir', 'kink', 'len', 'bend'); };
  cv.onpointerleave = () => { if (F) F.hover = null; };
  cv.onpointerup = cv.onpointercancel = (e) => { const D = F && F.drag; if (!D || (e && e.pointerId !== undefined && D.id !== undefined && e.pointerId !== D.id)) return; F.drag = null; F.over.style.cursor = ''; if (D.moved) panel(); };
}
/** What the pull has come to, beside the hand. */
function said() { const D = F.drag, p = list()[D.i], s = (k) => dial(k).say(p[k], F.w); if (!p) return ''; return F.tab === 'h' ? `${s('len')} · curve ${s('bend')}` : D.g.at === 'elbow' ? `elbow ${s('kink')}` : `${s('rise')}${p.rise >= top('rise') ? ' (most)' : ''} · ${s('dir')}`; }
function over(dt) {
  const cv = F.over, r = Math.min(2, window.devicePixelRatio || 1), Wd = Math.round(cv.clientWidth * r), H = Math.round(cv.clientHeight * r); if (cv.width !== Wd || cv.height !== H) { cv.width = Wd; cv.height = H; } const c = cv.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, Wd, H); const S = seen(), e = F.pic.e; if (!S || !e) return;
  const D = F.drag, w = Wd / r, h = H / r, s = F.pic.view.s / r, P = e.sh.pipes || [], hand = F.tab === 'o' || F.tab === 'h', n = hand ? list().length : 0; F.spots = spots(S, e.sh, w, h);
  // the pipe in hand stands out, and while it is being pulled everything else steps back
  F.dim = clamp(F.dim + (D && D.moved ? dt : -dt) * 7, 0, 1); if (F.dim > 0) { c.globalAlpha = 0.6 * F.dim; c.fillStyle = '#0b0e17'; c.fillRect(0, 0, w, h); c.globalAlpha = 1; }
  const line = (p, wd) => { c.lineWidth = wd; c.beginPath(); (p.tip ? [...p.line, p.tip] : p.line).forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](...S(q))); c.stroke(); }, lit = P.filter((p) => hand && p.kind === F.tab && F.sel.includes(p.i) && (F.sel.length < n || (D && D.moved))), near = F.hover && !D && !lit.includes(F.hover.p) ? F.hover.p : null; c.lineJoin = c.lineCap = 'round';
  if (near) { c.strokeStyle = '#ffffff'; line(near, 2 * near.r * s + 5); } c.strokeStyle = '#19e3ff'; for (const p of lit) line(p, 2 * p.r * s + 6);
  c.globalCompositeOperation = 'destination-out'; if (near) line(near, 2 * near.r * s + 1.5); for (const p of lit) line(p, 2 * p.r * s + 1.5); c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#19e3ff55'; for (const p of lit) if (p.far && p.kind === 'h') line(p, 2 * p.r * s); // it runs behind the engine: show where
  // what comes out of it
  if (F.on && F.rpm > 300 && e.sh.tips) { const f = F.rpm / F.spec.redline, dz = isDiesel(F.w.kind); for (const [x, y, a, b] of e.sh.tips) { if (Math.random() < dt * (6 + 26 * f) * Math.min(1, 10 / e.sh.tips.length + 0.3)) { const p = S([x, y]), hot = !dz && Math.random() < 0.15 + 0.6 * F.thr * f, v = (40 + 120 * f) * Math.max(0.6, s); F.puffs.push({ x: p[0], y: p[1], vx: a * v + (Math.random() - 0.5) * 14, vy: b * v + (Math.random() - 0.5) * 14, t: 0, life: hot ? 0.16 : 0.5 + Math.random() * 0.6, hot, z: (hot ? 3 : 2.4) * Math.max(0.7, s), dz }); } } }
  F.puffs = F.puffs.slice(-260).filter((p) => (p.t += dt) < p.life); for (const p of F.puffs) { p.x += p.vx * dt; p.y += p.vy * dt; if (!p.hot) { p.vx *= 1 - 2 * dt; p.vy = p.vy * (1 - 2 * dt) - 16 * dt; } const u = p.t / p.life, z = p.z * (p.hot ? 1.2 - u : 1 + 2.2 * u); c.globalAlpha = p.hot ? 1 - u : (p.dz ? 0.5 : 0.24) * (1 - u); c.fillStyle = p.hot ? (u < 0.4 ? '#ffe9a8' : '#ff7a1a') : p.dz ? '#3a3638' : '#b9bfcc'; c.fillRect(p.x - z / 2, p.y - z / 2, z, z); } c.globalAlpha = 1;
  // the dots and the diamond
  c.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const q of F.spots) { const mine = D && D.moved && q.on && q.p.i === D.i; if (D && D.moved && (!q.on || (q.at === 'elbow') !== (D.g.at === 'elbow'))) continue; const hot = mine || (F.hover && F.hover.p === q.p && (F.hover.at === 'line' ? q.at === 'end' : F.hover.at === q.at)), t = q.b || q.a; if (q.b || Math.hypot(q.x - t[0], q.y - t[1]) > 4) { c.strokeStyle = '#0a0c14'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(t[0], t[1]); c.stroke(); c.strokeStyle = q.at === 'elbow' ? '#ffe14a' : q.on ? '#19e3ff' : '#dfe6ee'; c.lineWidth = 1.5; c.stroke(); }
    const R = q.R + (hot ? 2 : 0); c.lineWidth = 2; c.strokeStyle = '#0a0c14'; c.fillStyle = q.at === 'elbow' ? '#ffe14a' : q.on ? '#19e3ff' : '#dfe6ee'; c.beginPath(); if (q.at === 'elbow') { c.moveTo(q.x, q.y - R * 1.15); c.lineTo(q.x + R * 1.15, q.y); c.lineTo(q.x, q.y + R * 1.15); c.lineTo(q.x - R * 1.15, q.y); c.closePath(); } else c.arc(q.x, q.y, R, 0, 6.3); c.fill(); c.stroke(); if (q.at !== 'elbow' && n > 1) { c.fillStyle = '#0a0c14'; c.fillText(String(q.p.i + 1), q.x, q.y + 0.5); } }
  if (D && D.moved) { const t = said(); c.font = 'bold 12px ui-monospace, Menlo, Consolas, monospace'; const tw = c.measureText(t).width || 80, x = clamp(D.now[0], tw / 2 + 10, Math.max(tw / 2 + 10, w - tw / 2 - 10)), own = F.spots.find((q) => q.p.i === D.i && q.at === (D.g.at === 'elbow' ? 'elbow' : 'end')), ys = [D.now[1], own && Math.abs(own.x - x) < tw / 2 + 24 ? own.y : D.now[1]], hi = Math.min(...ys), y = hi > 56 ? hi - 38 : Math.max(...ys) + 40; /* clear of the hand and of the dot */ c.fillStyle = '#0a0c14e6'; c.fillRect(x - tw / 2 - 7, y - 11, tw + 14, 22); c.strokeStyle = '#ffe14a'; c.lineWidth = 1; c.strokeRect(x - tw / 2 - 7, y - 11, tw + 14, 22); c.fillStyle = '#ffe14a'; c.fillText(t, x, y + 0.5); }
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
}

// ---- an engine to listen to: the garage's own arithmetic (garage.js: stepEngine), out of gear
function engine(on) {
  const a = F.acts.audio && F.acts.audio(); F.on = on; F.rev = false; F.rpm = on ? 850 : 0; F.thr = 0.08; F.boost = 0; F.boat = null; if (a) { if (on) { a.resume(); a.startPreview(F.spec, { crank: true }); } else a.stopPreview({ off: true }); } const b = F.el.querySelector('[data-f=engine]'); b.textContent = on ? 'STOP' : 'START'; b.classList.toggle('on', on); if (!on) F.el.querySelector('#fabRpm').textContent = '';
}
function turn(dt) {
  const s = F.spec, b = F.boat || (F.boat = buildBoat(s, 0)), h = 1 / 240; let cut = false, Te = 0; F.owe = Math.min(0.1, (F.owe || 0) + dt);
  for (; F.owe >= h; F.owe -= h) { F.thr += ((F.rev ? 1 : 0.08) - F.thr) * 0.14; cut = F.rpm > s.redline; const thr = cut ? 0 : F.thr, fric = b.Tpk * (0.05 + 0.09 * F.rpm / s.redline);
    if (s.boostBar > 0) { const tg = s.boostBar * clamp((F.rpm * (0.35 + 0.65 * thr) - s.spoolRpm * 0.55) / (s.spoolRpm * 0.6), 0, 1) * thr, tau = tg > F.boost ? Math.max(0.05, s.turboLag) : 0.2 * s.turboLag + 0.05; F.boost += (tg - F.boost) * h / tau; } else F.boost = 0;
    Te = torqueNA(b, F.rpm) * (1 + 0.85 * F.boost) * thr - fric; if (F.rpm < 850) Te += Math.min(b.Tpk * 0.6, (850 - F.rpm) * 0.4); F.rpm = clamp(F.rpm + Te * (F.rev ? 0.45 : 1) / Math.max(0.03, s.inertia) * h * 60 / (Math.PI * 2), 550, s.redline * 1.15); }
  const a = F.acts.audio && F.acts.audio(); if (a) a.updatePreview({ rpm: F.rpm, throttle: F.thr, boost: s.boostBar > 0 ? F.boost / s.boostBar : 0, load: 0.7 * F.thr, torque: Te, speed: 0, immersion: 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut, launched: false, blown: false, stalled: false, crashed: false, slow: 1 }, s);
  F.el.querySelector('#fabRpm').textContent = `${Math.round(F.rpm / 10) * 10} rpm${F.boost > 0.05 ? ' · ' + F.boost.toFixed(2) + ' bar' : ''}`;
}
function loop(now) {
  if (!F) return; F.raf = requestAnimationFrame(loop); const dt = clamp((now - F.last) / 1000, 0, 0.1); F.last = now; if (F.on) turn(dt);
  F.pic.frame(F.el.querySelector('#fabPic'), F.look, { on: F.on, rpm: F.rpm, throttle: F.thr, boost: F.boost, blown: false, quick: true, hold: !!(F.drag && F.drag.moved) }); over(dt);
  if (F.toldAt && now - F.toldAt > 7000) { F.toldAt = 0; hint(); }
}
