// What the workshop and free-build share on a phone: the boat that floats at the top, the settings, the engine's pieces, the running engine. Neither knows whose boat it is.
import * as M from '../../src/engine-mods.js';
import { HINTS, PARAMS } from '../../src/presets.js';
import { TUNE_KEYS, shortName } from '../benchui.js';
import { drawDynoCanvas, setDynoLive, wireDyno } from '../workshop.js';
import { EnginePic } from '../enginepic.js';
import { drawEngine } from '../enginebuild.js';
import { openFabricator } from '../fabricator.js';
import { closeHullShop, openHullShop } from '../hullshop.js';
import { TEST_WATER } from '../../src/baseline.js';
import { loadWords } from '../../src/hullwork.js';
import { openIdleTape } from '../idletape.js';
import { Outing, OUT_H, OUT_W } from '../outing.js';
import { $, $$, act, at, baht, ctxApp, esc, head, list, onPick, pick, redraw, row, say, setFull, sheet, state, tag } from './core.js';

/** A full-screen shop is open: Back closes it, whichever way it is pressed. */
function shopOpen(leave) { setFull({ back: leave }); const w = new MutationObserver(() => { if (!document.querySelector('.fab')) { w.disconnect(); setFull(null); } }); w.observe(document.body, { childList: true }); }
/** The hull shop, opened at the thing you came from. shop: null in free-build, where nothing costs anything. */
/** Where the driver and the sand are, once somebody has moved them; pressing it goes to where they are moved. */
export const loadRow = (o) => { const on = loadWords(o).filter((x) => x[2]); return on.length ? list([row({ t: 'Weight moved about', s: on.map((x) => `${x[0]}: <b class="cy">${x[1]}</b>`).join('<br>'), id: 'ldRow' })]) : ''; };
export const wireLoad = (el, open) => { const b = $('#ldRow', el); if (b) b.onclick = () => open('load'); };
export function hullShop(spec, shop, set, tab) { openHullShop({ spec, shop }, { app: ctxApp, quiet: () => engine(false), set }); shopOpen(closeHullShop); const t = tab && document.querySelector(`[data-htab=${tab}]`); if (t) t.click(); }

export const kwOf = (s) => Math.round(s.engineKw * (1 + 0.85 * s.boostBar)), kgOf = (s) => Math.round(s.hullMass + s.engineMass + s.driverMass + (s.ballast || 0));
export const four = (s) => `<div class="four">${[['Power', kwOf(s) + ' kW'], ['Weight', kgOf(s) + ' kg'], ['kW per t', Math.round(1000 * kwOf(s) / kgOf(s))], ['No-slip', Math.round(s.propPitch * s.redline / 60 / (s.gearRatio || 1) * 3.6) + ' km/h']].map(([l, v]) => `<span><small>${l}</small><b>${v}</b></span>`).join('')}</div>`;

// ---- the boat on the water, and her engine. One of them, whichever screen is looking
const out = new Outing(), pic = new EnginePic(); export const live = { on: false, wot: false, pull: false, rpm: 880, thr: 0.08, boost: 0, t: 0 }; let timer = 0, raf = 0, specOf = null;
export function engine(on, key) { // key: somebody pressed the button, so she is started or shut off; without it the sound just goes, as when a race begins
  if (live.on === on) return; const a = ctxApp.getAudio(); live.on = on; live.wot = live.pull = false; clearInterval(timer); if (!on) { live.rpm = 880; live.thr = 0.08; live.boost = 0; if (a) a.stopPreview(key ? { off: true } : null); return; }
  if (a) { a.resume && a.resume(); a.startPreview(specOf(), key ? { crank: true } : null); }
  timer = setInterval(() => { if (!specOf) return; const s = specOf(), b = !live.pull && raf && out.boat /* not one left standing on a page without the water: she would never fire */; let w = live.wot ? 1 : 0.08; if (live.pull) { live.t += 0.03; w = live.t < 0.35 ? 0.1 : live.t < 3.6 ? 1 : 0.05; if (live.t > 4.5) { live.pull = false; const q = $('#dyPull'); if (q) q.textContent = 'DYNO PULL'; } }
    if (b) { live.rpm = b.rpm; live.thr = b.throttle; live.boost = b.boost; } else { live.thr += (w - live.thr) * 0.18; live.rpm = Math.min(s.redline * 1.01, live.rpm + (880 + live.thr * (s.redline * 0.99 - 880) - live.rpm) * (live.pull ? 0.09 : 0.14)); live.boost = s.boostBar > 0 ? Math.max(0, Math.min(s.boostBar, (live.rpm / s.redline - 0.35) * s.boostBar * 1.45 * (0.2 + 0.8 * live.thr))) : 0; }
    if (a) a.updatePreview(b ? out.tel() : { rpm: live.rpm, throttle: live.thr, boost: s.boostBar > 0 ? live.boost / s.boostBar : 0, load: live.thr * 0.75, torque: 100, speed: live.pull ? 18 : 0, immersion: live.pull ? 0.9 : 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut: live.rpm > s.redline, launched: live.pull, blown: false, stalled: false, crashed: false, slow: 1 }, s);
    const g = $('#dyCv'), r = $('#dyRpm'); if (g) { setDynoLive(true, live.rpm, live.boost); drawDynoCanvas(g, s); } if (r) r.textContent = `${Math.round(live.rpm / 10) * 10} rpm${live.boost > 0.05 ? ` · ${live.boost.toFixed(1)} bar` : ''}`; }, 40);
}
/** river: whose water it is; a test run's, unless the page has its own. */
export function float(spec, river) { specOf = spec; cancelAnimationFrame(raf); const loop = () => { const cv = $('#outCv'); if (!cv) { raf = 0; return; } raf = requestAnimationFrame(loop); const s = specOf(); out.frame(cv, s, { on: live.on, rev: live.wot, pull: live.on && live.pull ? { rpm: live.rpm, thr: live.thr, boost: live.boost } : null, ...(river ? river() : { ...TEST_WATER, hour: state.pierTod, wx: state.pierWx }), structural: state.c.structural, scenery: ctxApp.scenery, audio: ctxApp.getAudio() }); const e = $('#dyPic'); if (e) pic.frame(e, s, { on: live.on, rpm: live.rpm, throttle: live.thr, boost: live.boost, blown: false }); const w = $('#outSay'); if (w) { const t = out.words(live.on && live.pull); if (w.t !== t) { w.t = t; w.innerHTML = t; } } }; raf = requestAnimationFrame(loop); }
/** The strip over the workshop's pages: press the picture to go out with her. */
export const strip = (to) => `<div class="scene strip"><canvas id="outCv" width="${OUT_W}" height="${OUT_H}" data-go="${to}" aria-label="On the water"></canvas><div class="over" style="right:8px;top:8px"><button id="stEng">${live.on ? '■ STOP' : '▶ ENGINE'}</button><button data-go="${to}">DYNO ›</button></div></div>`;
export const wireStrip = (el, again) => { const b = $('#stEng', el); if (b) b.onclick = () => { engine(!live.on, true); b.textContent = live.on ? '■ STOP' : '▶ ENGINE'; if (again) again(); }; };
/** Her engine up close, and the graph. acts are the frame's, so REV is under the thumb. */
export function dyno({ title, sub, spec, river, more = '', wire, redraw, purse, up }) {
  const s = spec(); return { title, sub, purse, up, html: `<div class="scene" style="height:clamp(110px,22vh,180px)"><canvas id="outCv" width="${OUT_W}" height="${OUT_H}"></canvas><span class="cap" id="outSay"></span></div><div class="box"><div class="dy2"><canvas id="dyPic" class="dypic"></canvas><small hidden></small><div class="stack" style="flex:1"><b class="ora" id="dyRpm" style="min-height:20px">${live.on ? '' : 'Engine off'}</b><button class="alt" id="dyPull" ${live.on ? '' : 'disabled'}>DYNO PULL</button></div></div><canvas id="dyCv" class="dyno-cv" style="height:190px;width:100%;touch-action:pan-y"></canvas>${more}${list([row({ t: 'Record idle', s: 'Five minutes of this engine ticking over, as a sound file', id: 'dyTape' })])}<p class="note dim">Drag on the graph to read it off. Yellow is what the engine gives, the other two are what the propeller asks for.</p></div>`,
    wire(el) { float(spec, river); setDynoLive(live.on, live.rpm, live.boost); wireDyno($('#dyCv', el), spec); $('#dyPull', el).onclick = (e) => { live.pull = !live.pull; live.t = 0; e.currentTarget.textContent = live.pull ? 'PULLING…' : 'DYNO PULL'; }; $('#dyTape', el).onclick = () => { if (live.on) { engine(false); redraw(); } openIdleTape(ctxApp, spec()); }; if (wire) wire(el); },
    acts: live.on ? [act('STOP', () => { engine(false, true); redraw(); }), act('HOLD TO REV', () => {}, { sub: 'let go and she coasts', wire: hold })] : [act('START ENGINE', () => { specOf = spec; engine(true, true); redraw(); })] };
}
const hold = (b) => { if (!b) return; b.style.touchAction = 'none'; b.onpointerdown = (e) => { e.preventDefault(); live.pull = false; live.wot = true; }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => { live.wot = false; }; b.oncontextmenu = (e) => e.preventDefault(); };

// ---- settings
const meta = (k) => PARAMS.find((p) => p[0] === k), dig = (st) => (st < 0.1 ? 2 : st < 1 ? 1 : 0), wr = (k, v) => { const n = dig(meta(k)[4]), a = (+v).toFixed(n); return Math.abs(+a - v) < 1e-9 ? a : String(+(+v).toFixed(4)); };
/** The propeller first: it is what is changed ten times for once of anything else. */
export const SETS = ['propPitch', 'propDiameter', 'gearRatio', 'shaftAngle', 'shaftLength', 'enginePos'];
export const setRow = (k, { v, lo, hi, back, off }) => { const [, , a, b, st, un] = meta(k); lo = lo === undefined ? a : lo; hi = hi === undefined ? b : hi; const mv = back !== undefined && Math.abs(back - v) > 1e-6; return `<div class="set ${mv ? 'moved' : ''}" data-set="${k}" data-lo="${lo}" data-hi="${hi}" ${back === undefined ? '' : `data-back="${back}"`}><div class="set-h"><button data-what="${k}">${esc(shortName(k))} <i>?</i></button><b>${wr(k, v)} <small>${esc(un)}</small></b></div><div class="set-b"><button class="ghost" data-by="-${st}" ${off ? 'disabled' : ''} aria-label="Less ${esc(shortName(k))}">−</button><input type="range" min="${lo}" max="${hi}" step="${st}" value="${v}" ${off ? 'disabled' : ''} aria-label="${esc(shortName(k))}"><button class="ghost" data-by="${st}" ${off ? 'disabled' : ''} aria-label="More ${esc(shortName(k))}">+</button></div></div>`; };
/** get(k), set(k, v). why: where the value it goes back to is from. */
export function wireSets(el, get, set, why = 'as she was') {
  $$('[data-set]', el).forEach((r) => { const k = r.dataset.set, [, , , , st, un] = meta(k), lo = +r.dataset.lo, hi = +r.dataset.hi, inp = $('input', r), back = r.dataset.back === undefined ? null : +r.dataset.back;
    const put = (v) => { v = Math.max(lo, Math.min(hi, +(+v).toFixed(4))); set(k, v); v = get(k); inp.value = v; $('.set-h b', r).innerHTML = `${wr(k, v)} <small>${esc(un)}</small>`; r.classList.toggle('moved', back !== null && Math.abs(back - v) > 1e-6); };
    inp.oninput = () => put(+inp.value); $$('[data-by]', r).forEach((b) => { b.onclick = () => put(get(k) + +b.dataset.by); });
    $('[data-what]', r).onclick = () => sheet({ title: esc(shortName(k)).toUpperCase(), html: `<p class="note">${esc(HINTS[k] || '')}</p><div class="opt"><span>Type it: ${wr(k, lo)} to ${wr(k, hi)} ${esc(un)}, in steps of ${st}</span><input type="number" inputmode="decimal" id="setN" min="${lo}" max="${hi}" step="${st}" value="${wr(k, get(k))}"></div>`,
      wire(b, close) { $('#setN', b).onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { put($('#setN', b).value); close(); } }; }, acts: [back !== null && Math.abs(back - get(k)) > 1e-6 ? act(`BACK TO ${wr(k, back)}`, () => put(back), { sub: why }) : null, act('SET IT', () => { const v = parseFloat($('#setN') ? $('#setN').value : typed); if (Number.isFinite(v)) put(v); })], gone() { typed = $('#setN').value; } }); });
} let typed = '';
void TUNE_KEYS;

// ---- the engine, a line to a piece. o: { id, name, mods, base (what the numbers are set against), specWith(mods), shop: null or { have, price } }
const LINES = [['Power', (s) => s.engineKw, ' kW', 0, 1], ['Torque', M.torqueOf, ' N m', 0, 1], ['Redline', (s) => s.redline, ' rpm', 0, 0], ['Torque peak', (s) => s.peakTorqueRpm, ' rpm', 0, 0], ['Weight', (s) => s.engineMass, ' kg', 0, -1], ['Inertia', (s) => s.inertia, '', 3, 0], ['Block strength', (s) => s.strength, '×', 2, 1]], num = (v, p) => (p ? v.toFixed(p) : Math.round(v).toLocaleString());
const moves = (a, b, max = 9) => LINES.map(([l, f, u, p, g]) => { const d = +(f(b) - f(a)).toFixed(p); return d ? `<span class="${g === 0 ? 'cy' : d * g > 0 ? 'good' : 'ora'}">${l.toLowerCase()} ${d > 0 ? '+' : '−'}${num(Math.abs(d), p)}${u}</span>` : ''; }).filter(Boolean).slice(0, max).join(' · ') || '<span class="dim">no difference</span>';
const put = (id, m0, k, v) => { const m = Object.assign({}, m0); delete m[k]; if (v !== M.stockAt(id, k, m)) m[k] = v; return M.cleanMods(id, m); };
export const billDue = (o) => (o.shop ? M.billOf(o.id, o.mods, o.shop.price, o.shop.have).reduce((n, x) => n + x.cost, 0) : 0);
let grp = 'block'; const GN = { block: 'BLOCK', bottom: 'BOTTOM', top: 'BREATHING', fire: 'FUEL', cool: 'COOLING' };
/** The engine: her picture, then one group of pieces at a time, so nothing has to be looked for. */
export function builder(o, water) {
  const { id, mods } = o, r = M.recipeOf(id), w = M.whole(id, mods), at = (k) => M.at(id, mods, k), a = o.specWith(o.base || null), b = o.specWith(mods), mm = (k) => `${w[k].toFixed(1)} mm${at(k) ? ` (${at(k) > 0 ? '+' : ''}${at(k)}%)` : ''}`, moved = (k) => at(k) !== M.stockAt(id, k, mods);
  const line = (k, l, v) => row({ t: l, v: `<span class="${moved(k) ? '' : 'dim'}" style="font-weight:${moved(k) ? 700 : 400}">${v}</span>`, data: `data-slot="${k}"`, cls: 'slim' });
  const blk = [line('n', r.kind === 'R' ? 'Rotors' : 'Cylinders', at('n')), M.choices(id, 'lay', mods).length > 1 ? line('lay', 'Layout', esc(M.LAYOUTS[at('lay')].name)) : '', line('bore', r.kind === 'R' ? 'Rotor width' : 'Bore', mm('bore')), r.kind === 'R' ? '' : line('stroke', 'Stroke', mm('stroke')), line('pair', 'On the shaft', M.PAIRS[at('pair')])];
  const slots = (g) => M.SLOTS.filter((s) => s.group === g && M.choices(id, s.k, mods).length).map((s) => { const v = at(s.k); return line(s.k, esc(M.slotLabel(s, r.kind)), s.k === 'exh' && M.isMade(v) ? 'Made by hand' : v && s.opts[v] ? esc(M.optName(s.opts[v], r.kind)) : 'As it came'); });
  return `<div class="card eng"><div class="over"><button id="stEng">${live.on ? '■ STOP' : '▶ ENGINE'}</button><button data-go="${water}">DYNO ›</button></div><canvas id="ebCv" width="320" height="132"></canvas><b class="yel">${esc(M.shape(id, mods))}</b> <span class="dim small">${mods ? 'was the ' : ''}${esc(o.name)}</span><div class="small" style="margin-top:3px">${o.draft || mods ? moves(a, b) : `${num(b.engineKw, 0)} kW · ${num(M.torqueOf(b), 0)} N m · ${num(b.redline, 0)} rpm · ${num(b.engineMass, 0)} kg`}</div></div>
    <div class="two-b"><button class="alt" id="ebFab">EXHAUST SHOP</button><button class="ghost" id="ebMore">MORE…</button></div>
    ${pick('eg', M.GROUPS.filter(([g]) => g === 'block' || slots(g).length).map(([g]) => [g, GN[g]]), grp)}${list([...(grp === 'block' ? blk : []), grp === (M.SLOTS.find((s) => s.k === 'exh') || {}).group && w.blower ? row({ t: 'Blower', s: 'Built in, off the crank. It stays: without it she has no way to breathe. A turbo or another blower goes on top.' }) : '', ...slots(grp)])}`;
}
let et = 0, crank = 0;
export function wireBuilder(el, o, set, paint) {
  const { id, mods } = o, r = M.recipeOf(id), at = (k) => M.at(id, mods, k), cv = $('#ebCv', el); clearInterval(et); et = setInterval(() => { if (!cv.isConnected) { clearInterval(et); return; } crank += 18 * (live.on ? 0.7 + Math.min(1, live.rpm / 9000) * 2.2 : 0.45); drawEngine(cv, id, mods, crank, paint); }, 40); drawEngine(cv, id, mods, crank, paint);
  const fab = () => { openFabricator(o, { set, quiet: () => engine(false), audio: ctxApp.getAudio, app: ctxApp }); { const f = document.querySelector('.fab'), v = document.querySelector('#fabOver'); v.addEventListener('pointerdown', () => f.classList.add('pulling')); for (const e of ['pointerup', 'pointercancel']) v.addEventListener(e, () => f.classList.remove('pulling')); } shopOpen(() => { const b = document.querySelector('.fab [data-f=leave]'); if (b) b.click(); }); };
  wireStrip(el); onPick(el, 'eg', (v) => { grp = v; redraw(); }); $('#ebFab', el).onclick = fab;
  $('#ebMore', el).onclick = () => sheet({ title: 'THE WHOLE ENGINE', html: `<div class="vs head"><span class="dim">${esc(o.baseWord || 'Stock')}</span><span></span><span class="dim">${o.draft ? 'As drawn' : 'Now'}</span></div><div class="vs">${LINES.map(([l, f, u, p, g]) => { const x = f(o.specWith(o.base || null)), y = f(o.specWith(mods)), d = +(y - x).toFixed(p); return `<span>${num(x, p)}</span><span>${l}</span><span class="${!d ? '' : g === 0 ? 'cy' : d * g > 0 ? 'good' : 'ora'}">${num(y, p)}${u}</span>`; }).join('')}</div>${mods ? `<p class="note dim">Changed: ${esc(M.words(id, mods).join(' · '))}.</p>` : ''}${list([row({ t: 'Surprise me', s: 'An engine nobody has thought about', id: 'ebW' }), row({ t: 'Back to stock', s: 'As it left the shop', id: 'ebS', off: !mods })])}`,
    wire(b, close) { $('#ebW', b).onclick = () => { close(); set(M.wild(id, Math.random)); }; $('#ebS', b).onclick = () => { close(); set(null); }; } });
  $$('[data-slot]', el).forEach((x) => { x.onclick = () => { const k = x.dataset.slot, s = M.SLOTS.find((q) => q.k === k), label = $('b', x).textContent, stock = M.stockAt(id, k, mods), L = M.choices(id, k, mods), opts = s && k !== 'crank' ? ['', ...L] : L, now = o.specWith(mods), one = (v) => M.whole(id, put(id, mods, k, v));
    const name = (v) => (s ? (v && s.opts[v] ? M.optName(s.opts[v], r.kind) : 'As it came') : k === 'lay' ? M.LAYOUTS[v].name : k === 'pair' ? M.PAIRS[v] : k === 'n' ? String(v) : `${one(v)[k].toFixed(1)} mm${v ? ` (${v > 0 ? '+' : ''}${v}%)` : ''}`), note = (v) => (s && s.opts[v] ? s.opts[v].note : k === 'lay' ? M.LAYOUTS[v].note : '');
    const cost = (v) => (!o.shop || v === stock ? 0 : o.shop.have[k + ':' + v] ? -1 : M.costOf(id, k, v, o.shop.price));
    sheet({ title: label.toUpperCase(), html: list(opts.map((v) => { const c = cost(v), on = at(k) === v; return row({ t: esc(name(v)), s: `${note(v) ? esc(note(v)) + '<br>' : ''}${on ? '' : moves(now, o.specWith(put(id, mods, k, v)), 5)}`, v: on ? tag('ON IT', 'yel') : !o.shop ? '' : c < 0 ? '<span class="good">YOURS</span>' : c ? baht(c) : '<span class="dim">free</span>', data: `data-opt="${v}"`, cls: 'plain ' + (on ? 'on' : '') }); })) + (k === 'exh' ? list([row({ t: 'Make your own', s: 'Any length, any width, any number, any end', id: 'ebF2' })]) : ''),
      wire(b, close) { $$('[data-opt]', b).forEach((q, i) => { q.onclick = () => { close(); const v = opts[i]; if (v !== at(k)) { set(put(id, mods, k, v)); say(`${label}: ${name(v)}.`); } }; }); const f = $('#ebF2', b); if (f) f.onclick = () => { close(); fab(); }; const on = $('.r.on', b); if (on) b.scrollTop = Math.max(0, on.offsetTop - 160); } }); }; });
}
