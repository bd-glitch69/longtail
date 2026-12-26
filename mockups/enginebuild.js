// THE ENGINE BUILDER: one screen for taking an engine apart, used by the free-build garage (everything is free and happens at once) and the career's workshop (you draw it, you hear it, you see the bill, and then you pay).
// It knows how to show an engine and what was pressed. What a change does is src/engine-mods.js; what it means for the boat is the screen's own business: it hands over specWith(mods), and gets back set(mods).
import * as M from '../src/engine-mods.js';
import { torqueOf } from '../src/engine-mods.js';
import { openFabricator } from './fabricator.js';
import { heatHolds, heatWord } from '../src/heat.js';
import { sharp } from './sharp.js';
import { isDiesel } from '../src/cycle.js';
import { baht, esc } from './state.js';

const PIC_W = 320, PIC_H = 132;
let timer = 0, crank = 0, lastT = 0, said = ''; // what the line under the numbers says survives the page being drawn again

// ---- numbers and words
const LINES = [['Power', (s) => s.engineKw, ' kW', 0, 1], ['Torque', torqueOf, ' N m', 0, 1], ['Redline', (s) => s.redline, ' rpm', 0, 0], ['Torque peaks at', (s) => s.peakTorqueRpm, ' rpm', 0, 0], ['Weight', (s) => s.engineMass, ' kg', 0, -1], ['Inertia', (s) => s.inertia, '', 3, 0], ['Block strength', (s) => s.strength, '×', 2, 1]];
const HOT = ['Cooling holds', (s) => (s.heat ? heatHolds(s) : 0), ' kW', 0, 1]; // only on a boat that has heat (src/heat.js)
/** The boat with these changes, and with its heat when the page was told heat is on but the boat came without it (free-build). */
const specOf = (o, m) => { const s = o.specWith(m); return s.heat || !o.heat ? s : Object.assign({}, s, { heat: M.heatOf(o.specWith(null), o.id, m, !!(s.extras && s.extras.intercooler)) }); };
const big = (v, p) => (p ? v.toFixed(p) : Math.round(v).toLocaleString());
function moves(a, b) { return [...LINES, HOT].map(([l, f, u, p, g]) => { const v = f(a), w = f(b), d = +(w - v).toFixed(p); return d ? `<span class="${g === 0 ? 'cy' : d * g > 0 ? 'good' : 'ora'}">${l.toLowerCase()} ${d > 0 ? '+' : '−'}${big(Math.abs(d), p)}${u}</span>` : ''; }).filter(Boolean).join(' · ') || '<span class="mut">no difference</span>'; }

const put = (id, mods, k, v) => { const m = Object.assign({}, mods); delete m[k]; if (v !== M.stockAt(id, k, m)) m[k] = v; return M.cleanMods(id, m); };
const parse = (k, v) => (['n', 'pair', 'bore', 'stroke'].includes(k) ? +v : v);
/** What pressing something would do, in one line. */
function sayOf(o, k, v) {
  const id = o.id, r = M.recipeOf(id), next = put(id, o.mods, k, v), s = M.SLOTS.find((x) => x.k === k), opt = s && s.opts[v], stock = v === M.stockAt(id, k, o.mods), have = o.shop && o.shop.have[k + ':' + v];
  const name = opt ? M.optName(opt, r.kind) : k === 'n' || k === 'pair' || k === 'bore' || k === 'stroke' ? (stock && (k === 'bore' || k === 'stroke') ? `The ${k === 'bore' && r.kind === 'R' ? 'rotor width' : k} it came with` : M.changeWord(id, k, v)) : k === 'lay' ? M.LAYOUTS[v].name : 'As it came';
  const note = opt ? opt.note : k === 'lay' ? M.LAYOUTS[v].note : k === 'pair' ? 'Whole engines on one shaft. Everything adds up, the weight included.' : k === 'n' ? 'The same cylinder, more or fewer times.' : k === 'bore' ? 'Wider: more torque, thinner walls.' : k === 'stroke' ? 'Longer: more torque, fewer revs. Shorter: the other way about.' : '';
  const cost = o.shop && !stock && !have ? M.costOf(id, k, v, o.shop.price, undefined, undefined, true) : 0;
  return `<b class="yel">${esc(name[0].toUpperCase() + name.slice(1))}.</b> ${esc(note)} ${o.shop ? `<b>${stock ? 'Free.' : have ? 'Already paid for.' : baht(cost) + '.'}</b> ` : ''}${at(o, k) === v ? '<span class="mut">On the engine now.</span>' : moves(specOf(o, o.mods), specOf(o, next))}`;
}
const at = (o, k) => M.at(o.id, o.mods, k);

// ---- the page
/** o: { id: recipe, name, mods, was: the mods to compare with, wasWord, specWith(mods), shop: null or { have, price, money, lent, dirty } } */
export function builderHtml(o) {
  const { id, mods } = o, r = M.recipeOf(id), w = M.whole(id, mods), a = specOf(o, o.was || null), b = specOf(o, mods), hw = b.heat ? heatWord(b) : null, bill = o.shop ? M.billOf(id, mods, o.shop.price, o.shop.have, true) : [], due = bill.reduce((n, x) => n + x.cost, 0), list = M.words(id, mods);
  const chip = (k, v, label, title = '') => { const on = at(o, k) === v, stock = v === M.stockAt(id, k, mods), have = o.shop && o.shop.have[k + ':' + v], cost = o.shop && !stock && !have ? M.costOf(id, k, v, o.shop.price, undefined, undefined, true) : 0;
    return `<button class="mini eb-chip ${on ? 'pk on' : 'ghost'}" data-eb="${k}:${v}" aria-pressed="${on}" title="${esc(title)}">${esc(label)}${cost ? ` <small>${cost >= 10000 ? Math.round(cost / 1000) + 'k' : (cost / 1000).toFixed(1) + 'k'}</small>` : have && !on ? ' <small class="good">YOURS</small>' : ''}</button>`; };
  const line = (label, body) => `<div class="eb-row"><span class="eb-lab">${esc(label)}</span><div class="eb-chips">${body}</div></div>`;
  const step = (k, label, mm) => { const L = M.choices(id, k, mods), i = L.indexOf(at(o, k)), v = L[i]; return line(label, `<button class="step-btn ghost" data-ebs="${k}:${i > 0 ? L[i - 1] : v}" ${i > 0 ? '' : 'disabled'} aria-label="Less ${esc(label)}">−</button><b class="eb-mm ${v ? 'yel' : ''}">${mm.toFixed(1)} mm${v ? ` <small>${v > 0 ? '+' : ''}${v}%</small>` : ''}</b><button class="step-btn ghost" data-ebs="${k}:${i < L.length - 1 ? L[i + 1] : v}" ${i < L.length - 1 ? '' : 'disabled'} aria-label="More ${esc(label)}">+</button>${v ? chip(k, 0, 'AS IT CAME') : ''}`); };
  const lays = M.choices(id, 'lay', mods), block = [line(r.kind === 'R' ? 'Rotors' : 'Cylinders', M.choices(id, 'n', mods).map((n) => chip('n', n, String(n))).join('')), lays.length > 1 ? line('Layout', lays.map((l) => chip('lay', l, M.LAYOUTS[l].name)).join('')) : '',
    step('bore', r.kind === 'R' ? 'Rotor width' : 'Bore', w.bore), r.kind === 'R' ? '' : step('stroke', 'Stroke', w.stroke), line('On the shaft', M.choices(id, 'pair', mods).map((n) => chip('pair', n, M.PAIRS[n])).join(''))];
  const slots = (g) => M.SLOTS.filter((s) => s.group === g).map((s) => { const L = M.choices(id, s.k, mods); if (!L.length) return ''; const free = s.k === 'crank' ? [] : ['']; return (s.k === 'exh' && w.blower ? line('Blower', '<span class="mut sec-txt">Built in, off the crank. It stays: without it she has no way to breathe. A turbo or another blower goes on top.</span>') : '') + line(M.slotLabel(s, r.kind), [...free, ...L].map((v) => chip(s.k, v, v ? M.optName(s.opts[v], r.kind) : 'As it came')).join('') + (s.k === 'exh' ? `<button class="mini eb-chip ${M.isMade(at(o, 'exh')) ? 'pk on' : 'alt'}" data-ebfab title="Any length, any width, any number, any end. It does not have to be a good idea">${M.isMade(at(o, 'exh')) ? 'HAND-MADE: WORK ON IT' : 'MAKE YOUR OWN'}</button>` : '')); }).join('');
  return `<div class="panel eb" id="ebBox"><h3><span>ENGINE BUILDER</span><span class="h-acts"><button class="mini pk" data-ebfab title="Make an exhaust by hand">EXHAUST SHOP</button><button class="mini alt" id="ebWild" title="An engine nobody has thought about">SURPRISE ME</button><button class="mini ghost" id="ebStock" ${mods ? '' : 'disabled'}>BACK TO STOCK</button></span></h3>
    <div class="eb-name"><b>${esc(M.shape(id, mods))}</b> <span class="mut">${mods ? 'was the ' : ''}${esc(o.name)}</span></div>
    <div class="eb-top"><canvas id="ebPic" class="ws-preview" width="${PIC_W}" height="${PIC_H}" title="Slowed down. The order they fire in is the real one."></canvas>
      <table class="tbl eb-tbl"><tr><th></th><th class="r">${esc(o.wasWord || 'Stock')}</th><th class="r">${o.shop && o.shop.dirty ? 'As drawn' : 'Now'}</th><th class="r"></th></tr>${(b.heat ? [...LINES, HOT] : LINES).map(([l, f, u, p, g]) => { const v = f(a), x = f(b), d = +(x - v).toFixed(p); return `<tr><td class="mut">${l}</td><td class="r">${big(v, p)}</td><td class="r"><b>${big(x, p)}${u}</b></td><td class="r ${!d ? 'mut' : g === 0 ? 'cy' : d * g > 0 ? 'good' : 'ora'}">${d ? (d > 0 ? '+' : '−') + big(Math.abs(d), p) : '–'}</td></tr>`; }).join('')}</table></div>
    ${hw ? `<div class="sec-txt">${esc(hw.t)}</div>` : ''}
    ${o.shop ? (o.shop.lent ? `<div class="ora sec-txt">This engine is on loan from ${esc(o.shop.lent)}. You can draw what you like, but they would like it back in one piece.</div>` : `<div class="eb-bill"><span>${o.shop.dirty ? (due ? `<b class="yel">${baht(due)}</b> <span class="mut sec-txt">${esc(bill.map((x) => `${M.changeWord(id, x.k, x.v, mods)} ${baht(x.cost)}`).join(' · '))}</span>` : '<b class="good">Nothing to pay.</b> <span class="mut sec-txt">You own every piece of it.</span>') : '<span class="mut sec-txt">This is the engine on your boat. Press anything to draw another. Nothing is spent until you build it, and a piece you have paid for stays yours.</span>'}</span>
      ${o.shop.dirty ? `<button class="sm ghost" id="ebDrop">FORGET IT</button><button class="pk" id="ebBuild" ${due <= o.shop.money ? '' : 'disabled'}>${due <= o.shop.money ? 'BUILD IT' : baht(due - o.shop.money) + ' SHORT'}</button>` : ''}</div>`) : ''}
    <div class="tune-say eb-say" id="ebSay" aria-live="polite">${said || '<span class="mut">Rest on a piece, or press it, to see what it does to the numbers.</span>'}</div>
    ${M.GROUPS.map(([g, l]) => `<div class="eb-grp"><div class="part-head h1">${l} <span></span></div>${g === 'block' ? block.join('') : ''}${slots(g)}</div>`).join('')}
    ${list.length ? `<div class="mut sec-txt eb-list">Changed: ${esc(list.join(' · '))}.</div>` : ''}</div>`;
}

/** acts: { set(mods), build(), drop(), quiet() to stop the engine that is running, audio() the game's sound }. live(): null, or { rpm } when the engine is running. look: { engine } the paint. */
export function wireBuilder(host, o, acts, live = () => null, look = {}) {
  const box = host.querySelector('#ebBox'); stopBuilder(); if (!box) return; const say = box.querySelector('#ebSay'), go = (k, v) => { said = sayOf(o, k, v); acts.set(put(o.id, o.mods, k, v)); };
  box.querySelectorAll('[data-eb]').forEach((b) => { const i = b.dataset.eb.indexOf(':'), k = b.dataset.eb.slice(0, i), v = parse(k, b.dataset.eb.slice(i + 1));
    b.onclick = () => { if (at(o, k) !== v) go(k, v); else say.innerHTML = sayOf(o, k, v); }; b.onpointerenter = (e) => { if (e.pointerType === 'mouse') say.innerHTML = sayOf(o, k, v); }; });
  box.querySelectorAll('[data-ebs]').forEach((b) => { const [k, v] = b.dataset.ebs.split(':'); b.onclick = () => go(k, +v); });
  const q = (s) => box.querySelector(s); box.querySelectorAll('[data-ebfab]').forEach((b) => { b.onclick = () => openFabricator(o, { set: (m) => { said = `<b class="yel">Out of the exhaust shop.</b> ${esc(M.words(o.id, m).find((x) => x.startsWith('exhaust')) || 'The one it came with')}. ${moves(o.specWith(o.mods), o.specWith(m))}`; acts.set(m); }, quiet: acts.quiet, audio: acts.audio, app: acts.app }); });
  q('#ebWild').onclick = () => { const m = M.wild(o.id, Math.random); said = `<b class="yel">Out of the hat.</b> ${esc(M.words(o.id, m).join(' · ') || 'Exactly as it came. Try again.')}`; acts.set(m); };
  q('#ebStock').onclick = () => { said = '<b class="yel">As it left the shop.</b>'; acts.set(null); };
  if (q('#ebBuild')) q('#ebBuild').onclick = () => { said = ''; acts.build(); }; if (q('#ebDrop')) q('#ebDrop').onclick = () => { said = ''; acts.drop(); };
  const cv = q('#ebPic'); lastT = performance.now(); const tick = () => { if (!cv.isConnected) { stopBuilder(); return; } const n = performance.now(), dt = Math.min(0.1, (n - lastT) / 1000), l = live(); lastT = n; crank += dt * 360 * (l ? 0.7 + Math.min(1, l.rpm / 9000) * 2.2 : 0.45); drawEngine(cv, o.id, o.mods, crank, look.engine); }; tick(); timer = setInterval(tick, 40);
}
export function stopBuilder() { clearInterval(timer); timer = 0; }
/** Another boat, another bench: the last thing said was about something else. */
export const hushBuilder = () => { said = ''; };

// ---- the picture: every cylinder, to scale with its neighbours, going up and down and firing when it really fires
const FIRE = { nitro: '#e6ff5a', meth: '#79b4ff', gas: '#6fd6ff', moon: '#ffc9ee', soot: '#ff6a1a' }, METAL = { ship: '#5d5652', alloy: '#c3cad4', billet: '#e2e8f0', mag: '#a9a38c' };
const beside = (n) => { for (let s = 2; s < n; s++) { let a = s, b = n; while (b) [a, b] = [b, a % b]; if (a === 1) return s; } return 1; }; // neighbours do not fire one after the other
export function drawEngine(cv, id, mods, deg, paint) {
  const c = sharp(cv).x, w = M.whole(id, mods), one = Object.assign({}, mods, { pair: 1 }), f = M.firing(id, one), step = f.cyc / w.n, secW = PIC_W / w.pair, fire = FIRE[w.fuel] || (isDiesel(w.kind) ? '#ff9a4a' : '#ffc24a'), metal = METAL[w.mat] || (/^#[0-9a-fA-F]{6}$/.test(paint) ? paint : '#8b93a1');
  c.clearRect(0, 0, PIC_W, PIC_H); c.fillStyle = '#0a0d16'; c.fillRect(0, 0, PIC_W, PIC_H); c.fillStyle = '#ffffff08'; for (let y = 11; y < PIC_H; y += 12) c.fillRect(0, y, PIC_W, 1); for (let x = 11; x < PIC_W; x += 12) c.fillRect(x, 0, 1, PIC_H);
  const phase = (e, i) => { let p = (deg - f.angles[i] - e * step * 0.42) % f.cyc; return p < 0 ? p + f.cyc : p; };
  /** One cylinder standing on the crank at 0,0, pointing up. s: pixels to a millimetre. */
  const cyl = (p, s, tall) => { const B = w.bore * s, S = w.stroke * s, top = -tall, low = top + 5 + S * (1 - Math.cos(p * Math.PI / 180)) / 2, ph = Math.max(4, B * 0.42), hot = p < 100 ? 1 - p / 100 : 0;
    c.fillStyle = metal; c.globalAlpha = 0.34; c.fillRect(-B / 2 - 2, top, B + 4, S + ph + 7); c.globalAlpha = 1; c.fillStyle = '#141926'; c.fillRect(-B / 2, top + 3, B, S + ph + 4); c.fillStyle = metal; c.fillRect(-B / 2 - 2, top - 3, B + 4, 5);
    if (hot > 0) { c.globalAlpha = hot; c.fillStyle = fire; c.fillRect(-B / 2, top + 3, B, Math.max(2, low - top - 2)); c.globalAlpha = 1; }
    c.strokeStyle = '#8f99ab'; c.lineWidth = Math.max(1, B * 0.12); c.beginPath(); c.moveTo(0, low + ph * 0.7); c.lineTo(S * 0.42 * Math.sin(p * Math.PI / 180), -S * 0.42 * Math.cos(p * Math.PI / 180)); c.stroke(); c.fillStyle = '#d7dee9'; c.fillRect(-B / 2 + 0.5, low, B - 1, ph); c.fillStyle = '#6b7486'; c.fillRect(-B / 2 + 0.5, low + 2, B - 1, 1);
    const len = { none: 0, stub: 5, tubes: 14, mega: 12, horn: 14, muff: 9, chamber: 13, tuned: 12 }[w.exh] ?? 9, wide = { mega: 3.2, horn: 5, chamber: 4, muff: 3 }[w.exh] || 1; c.strokeStyle = w.exh === 'horn' ? '#e8c15a' : '#c98a5a'; c.lineWidth = Math.max(1.2, B * 0.14); c.beginPath(); c.moveTo(B * 0.25, top - 3); c.lineTo(B * 0.25, top - 3 - len); c.stroke();
    if (wide > 1) { c.fillStyle = c.strokeStyle; c.beginPath(); c.moveTo(B * 0.25 - 1, top - 3 - len * 0.4); c.lineTo(B * 0.25 - wide, top - 3 - len); c.lineTo(B * 0.25 + wide, top - 3 - len); c.lineTo(B * 0.25 + 1, top - 3 - len * 0.4); c.fill(); }
    if (w.intake === 'stacks' || w.intake === 'slide') { c.fillStyle = '#e8eef5'; c.beginPath(); c.moveTo(-B * 0.25 - 1, top - 3); c.lineTo(-B * 0.25 - 3, top - 10); c.lineTo(-B * 0.25 + 3, top - 10); c.lineTo(-B * 0.25 + 1, top - 3); c.fill(); }
    const out = p > 150 && p < 270 ? 1 - (p - 150) / 120 : 0; if (out > 0 && w.exh !== 'muff') { c.globalAlpha = out * 0.8; c.fillStyle = w.fuel === 'soot' ? '#3a3638' : fire; c.fillRect(B * 0.25 - 1.5 - wide / 3, top - 5 - len - (1 - out) * 9, 3 + wide / 1.5, 3 + 3 * out); c.globalAlpha = 1; } };
  for (let e = 0; e < w.pair; e++) { const X = e * secW + secW / 2;
    if (w.lay === 'rotor') { const pitch = w.bore * 1.5 + 60, s = Math.min(0.72, (secW - 14) / (w.n * pitch)), R = Math.min(46, pitch * s * 0.46);
      for (let i = 0; i < w.n; i++) { const p = phase(e, i), x = X + (i - (w.n - 1) / 2) * pitch * s, y = PIC_H / 2, a = deg / 3 * Math.PI / 180 + i * 1.05; c.fillStyle = metal; c.beginPath(); c.ellipse(x, y, R, R * 1.18, 0, 0, 6.3); c.fill(); c.fillStyle = '#141926'; c.beginPath(); c.ellipse(x, y, R * 0.88, R * 1.06, 0, 0, 6.3); c.fill();
        if (p < 100) { c.globalAlpha = 1 - p / 100; c.fillStyle = fire; c.beginPath(); c.ellipse(x + R * 0.45, y, R * 0.4, R * 0.7, 0, 0, 6.3); c.fill(); c.globalAlpha = 1; }
        c.fillStyle = '#d7dee9'; c.beginPath(); const ox = x + R * 0.1 * Math.cos(deg * Math.PI / 180), oy = y + R * 0.1 * Math.sin(deg * Math.PI / 180); for (let q = 0; q < 3; q++) { const t = a + q * 2.0944, m = t + 1.0472; c[q ? 'lineTo' : 'moveTo'](ox + R * 0.86 * Math.cos(t), oy + R * 0.92 * Math.sin(t)); c.quadraticCurveTo(ox + R * 0.72 * Math.cos(m), oy + R * 0.76 * Math.sin(m), ox + R * 0.86 * Math.cos(t + 2.0944), oy + R * 0.92 * Math.sin(t + 2.0944)); } c.fill(); c.fillStyle = '#6b7486'; c.beginPath(); c.arc(ox, oy, R * 0.22, 0, 6.3); c.fill(); }
      continue; }
    const need = w.stroke * 1.75 + w.bore * 0.5; // from the crank to the top of a cylinder, in millimetres
    if (w.lay === 'radial') { const s = Math.min(0.3, (PIC_H / 2 - 13) / need, (secW / 2 - 13) / need), y = PIC_H / 2 + 2; for (let i = 0; i < w.n; i++) { const p = phase(e, i), k = i * beside(w.n) % w.n; c.save(); c.translate(X, y); c.rotate(k * 2 * Math.PI / w.n); cyl(p, s * 0.86, need * s); c.restore(); } c.fillStyle = metal; c.beginPath(); c.arc(X, y, 7, 0, 6.3); c.fill(); continue; }
    const rows = w.lay === 'inline' ? 1 : 2, cols = rows === 1 ? w.n : Math.ceil(w.n / 2), pitch = w.bore * 1.18, room = rows === 1 ? PIC_H - 34 : PIC_H / 2 - 19, s = Math.min(0.46, (secW - 16) / (cols * pitch), room / need), y = rows === 1 ? PIC_H / 2 + need * s / 2 + 5 : PIC_H / 2, seat = [0, 0], hop = beside(cols), end = cols * pitch * s / 2;
    c.fillStyle = metal; c.globalAlpha = 0.6; c.fillRect(X - end - 3, y - 3, end * 2 + 6, 6); c.globalAlpha = 1;
    for (let i = 0; i < w.n; i++) { const b = rows === 1 ? 0 : f.banks[i] ? 1 : 0, j = seat[b]++, x = X + ((j * hop) % cols - (cols - 1) / 2) * pitch * s; c.save(); c.translate(x, y); if (b) c.scale(1, -1); cyl(phase(e, i), s, need * s); c.restore(); }
    c.fillStyle = '#3b4252'; c.fillRect(X - end - 5, y - 1.5, end * 2 + 10, 3); }
  if (w.pair > 1) { c.fillStyle = '#e8c15a'; for (let e = 1; e < w.pair; e++) c.fillRect(e * secW - 3, PIC_H / 2 - 6, 6, 12); }
}
