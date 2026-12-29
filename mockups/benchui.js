// What the workshop, the shops' counter and the free-build garage have in common: one row for a setting, one row for a part, one engine panel, one tank to float a boat in.
// Nothing here knows whose boat it is or what anything costs: the screens say that.
import { REACH } from '../src/career.js';
import { loadWords } from '../src/hullwork.js';
import { engineBig, enginePlace } from './enginepic.js';
import { PARAMS, SCREWS, HINTS } from '../src/presets.js';
import { DEG } from '../src/sim.js';
import { Mooring } from '../src/afloat.js';
import { esc } from './state.js';
import { sharp } from './sharp.js';
import { muteWord, muted } from './volume.js';

/** The six you set the boat up with, in the order they are always shown. */
/** Where the driver and the sand are, said under the set-up when somebody has moved them. */
export const loadLine = (o) => { const on = loadWords(o).filter((x) => x[2]); return on.length ? `<div class="mut sec-txt" style="padding-top:4px">${on.map((x) => `${x[0]}: <b class="cy">${x[1]}</b>`).join(' · ')}. Moved in the hull shop.</div>` : ''; };
export const TUNE_KEYS = ['enginePos', 'shaftLength', 'shaftAngle', 'propDiameter', 'propPitch', 'gearRatio'];
/** The engine's own screws, in the career workshop: what they may be comes from what is fitted (src/career.js: screw). */
export const SCREW_KEYS = SCREWS.map((s) => s[0]);
export const KIND_TABS = [['hull', 'HULLS'], ['engine', 'ENGINES'], ['turbo', 'TURBOS'], ['prop', 'PROPS'], ['gearbox', 'GEARBOXES'], ['shaft', 'SHAFTS'], ['extra', 'EXTRAS']];

const meta = (k) => PARAMS.find((p) => p[0] === k) || SCREWS.find((p) => p[0] === k) || [k, k, 0, 1, 0.01, ''];
export const shortName = (k) => meta(k)[1].split(' (')[0];
export const places = (step) => (step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0);
/** A setting as it is written, without its unit. A finer number than the slider's step is shown as it is, never rounded away. */
const written = (k, v) => { const n = places(meta(k)[4]), a = (+v).toFixed(n); return Math.abs(+a - v) < 1e-9 ? a : String(+(+v).toFixed(4)); };

/** One setting: name, less, slider, more, the number itself (which can be typed), and what it is.
 *  id: a prefix, so that two screens never share an element's name. stock: what the fitted part says it should be, or null.
 *  back: for a setting no part decides, { v, why }: the value the arrow goes back to, and in words where that value is from. */
export function tuneRow(k, { id, min, max, value, last = false, off = '', stock = null, back = null }) {
  const [, label, dMin, dMax, step, unit] = meta(k), lo = min === undefined ? dMin : min, hi = max === undefined ? dMax : max, d = off ? 'disabled' : '', to = stock !== null ? stock : back ? Math.max(lo, Math.min(hi, back.v)) : null, tol = stock !== null ? step * 1.01 : 1e-6, away = to !== null && Math.abs(to - value) > tol;
  const why = to === null ? '' : `${stock !== null ? "The fitted part's own number" : back.why}: ${written(k, to)} ${unit}. Press to go back to it.`;
  return `<div class="tune-row tr2 ${last ? 'last' : ''} ${off ? 'off' : ''}" data-tr="${k}" ${off ? `title="${esc(off)}"` : ''}>
    <label for="${id}_${k}" title="${esc(label)}">${esc(shortName(k))}</label>
    <div class="tr-mid"><button class="step-btn ghost" data-ts="${k}:-${step}" ${d} aria-label="Less ${esc(shortName(k))}">−</button><input id="${id}_${k}" data-tk="${k}" type="range" autocomplete="off" min="${lo}" max="${hi}" step="${step}" value="${value}" ${d}><button class="step-btn ghost" data-ts="${k}:${step}" ${d} aria-label="More ${esc(shortName(k))}">+</button></div>
    <span class="tr-num"><input type="number" data-tn="${k}" min="${lo}" max="${hi}" step="${step}" value="${written(k, value)}" ${d} aria-label="${esc(shortName(k))}, typed"><small>${esc(unit)}</small></span>
    ${to !== null ? `<button class="qbtn ghost tr-stock ${away ? 'on' : ''}" data-tb="${k}:${to}" data-tol="${tol}" title="${esc(why)}" aria-label="Put ${esc(shortName(k))} back" ${away && !off ? '' : 'disabled'}>↺</button>` : '<span></span>'}<button class="qbtn ghost" data-tq="${k}" aria-label="What ${esc(shortName(k))} does">?</button>
  </div>`;
}
/** The line under a group of sliders: what the one you are on does. It has its own place, so nothing jumps when it changes. */
export const sayLine = (id) => `<div class="tune-say" id="${id}Say" aria-live="polite"></div>`;
export function say(host, id, k, before = '') {
  const el = host.querySelector(`#${id}Say`); if (!el) return;
  const r = host.querySelector(`#${id}_${k}`), span = r ? ` <span class="mut">${written(k, r.min)} to ${written(k, r.max)} ${esc(meta(k)[5])}</span>` : '';
  el.innerHTML = `${before ? `<span class="good">${before}</span> ` : ''}<b class="yel">${esc(shortName(k))}.</b> ${esc(HINTS[k] || '')}${span}`;
}
/** Put a value on its row without drawing the row again (a slider that is being dragged must not be replaced under the finger). */
export function showTune(host, k, value) {
  const row = host.querySelector(`[data-tr="${k}"]`); if (!row) return;
  const r = row.querySelector('[data-tk]'), n = row.querySelector('[data-tn]'), b = row.querySelector('[data-tb]');
  if (+r.value !== +value) r.value = value; if (document.activeElement !== n) n.value = written(k, value);
  if (b) { const away = Math.abs(+b.dataset.tb.split(':')[1] - value) > +b.dataset.tol; b.disabled = !away; b.classList.toggle('on', away); }
  host.querySelectorAll('[data-tr]').forEach((x) => x.classList.toggle('last', x === row));
}
/** get(k): the value now. set(k, v, exact): the screen clamps it, keeps it and calls showTune. exact: put back to the very number, not to the slider's nearest step. */
export function wireTune(host, id, get, set) {
  const all = (q, fn) => host.querySelectorAll(q).forEach(fn);
  all('[data-tk]', (i) => { i.oninput = () => set(i.dataset.tk, +i.value); });
  all('[data-ts]', (b) => { b.onclick = () => { const [k, d] = b.dataset.ts.split(':'); set(k, +(get(k) + +d).toFixed(4)); }; });
  all('[data-tn]', (i) => { i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); }; i.onchange = () => { const k = i.dataset.tn, v = parseFloat(i.value); if (Number.isFinite(v)) set(k, v); i.value = written(k, get(k)); }; });
  all('[data-tb]', (b) => { b.onclick = () => { const [k, v] = b.dataset.tb.split(':'); set(k, +v, true); }; });
  all('[data-tq]', (b) => { b.onclick = () => say(host, id, b.dataset.tq); });
  all('[data-tr]', (r) => { r.onpointerenter = (e) => { if (e.pointerType === 'mouse' && !e.buttons) say(host, id, r.dataset.tr); }; });
}

export function partStats(kind, o) {
  if (kind === 'hull') return [`${o.hullLength}m`, `${o.hullMass}kg`, `beam ${o.beam}m`, o.mat];
  if (kind === 'engine') return [`${o.engineKw}kW`, `${o.engineMass}kg`, `${o.redline}rpm`, `blk ×${o.strength}`];
  if (kind === 'turbo') return o.boostBar ? [`+${o.boostBar}bar`, `lag ${o.turboLag}s`, `spool ${Math.round(o.spool * 100)}%`] : ['N/A'];
  if (kind === 'prop') return [`${REACH.prop(o).d.join('–')}m`, `cast for ${o.pMax}m pitch`, `${o.blades}bl`];
  if (kind === 'gearbox') return o.gMin === o.gMax ? ['1:1 only'] : [`${REACH.gearbox(o).join('–')}:1`, `${o.mass}kg`];
  if (kind === 'shaft') return [`Cd ${o.shaftCd}`, `${REACH.shaft(o).join('–')}m`];
  return [];
}
/** The strip of kinds over any list of parts. */
export const catStrip = (cats, cur) => `<div class="cat-strip">${cats.map(([k, l, n]) => `<button class="seg-btn ${cur === k ? 'on' : ''}" data-cat="${k}">${l}${n === undefined ? '' : ` <span class="mut">${n}</span>`}</button>`).join('')}</div>`;
export const partHead = (cls, text, n) => `<div class="part-head h${cls}">${text} <span>${n}</span></div>`;
/** One part, the same on every screen. tags and acts are the screen's own; see: a press anywhere on the row looks at it. */
export function partRow({ k, id, o, fitted = false, tags = '', acts = '', see = false, seen = false }) {
  return `<div class="part-row ${fitted ? 'fitted' : ''} ${see ? 'see' : ''} ${seen ? 'seen' : ''}" ${see ? `data-see="${k}:${id}"` : ''}>
    <div style="min-width:0"><div class="part-name"><b>${esc(o.name)}</b>${tags}</div>
      <div class="part-stats">${partStats(k, o).map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</div>
      ${o.note ? `<div class="mut sec-txt" style="font-style:italic">${esc(o.note)}</div>` : ''}</div>
    <div class="part-acts">${acts}</div></div>`;
}

/** The engine panel: the buttons first, then the graph, which takes whatever height is left. ids: { cv, eng, rev, pull, rpm }. */
/** ids.pic: the engine itself, live, beside the graph (enginepic.js). */
export function dynoPanel(ids, { on, pulling, extra = '', under = '' }) {
  return `<div class="panel ws-dyno"><div class="dyno-acts">
      <button class="${on ? 'pk on' : ''}" id="${ids.eng}">${on ? 'STOP ENGINE' : 'START ENGINE'}</button>
      <button class="sm pk" id="${ids.rev}" title="Hold it and she goes, let go and she coasts" ${on ? '' : 'disabled'}>HOLD: REV</button>
      <button class="sm ${pulling ? 'pk on' : 'alt'}" id="${ids.pull}" title="Flat out against a load, once through the revs. Starts her first if she is off">${pulling ? 'PULLING…' : 'DYNO PULL'}</button><button class="sm ${muted() ? 'alt' : 'ghost'}" id="${ids.eng}Snd" title="All of the game's sound, on or off. The same switch as the one in a race">${muteWord()}</button>${extra}<span class="ora sec-txt dyno-rpm" id="${ids.rpm}"></span></div>
    ${under}<div class="dyno-two${engineBig()}">${enginePlace(ids.pic)}<div class="dyno-box"><canvas id="${ids.cv}" class="dyno-cv"></canvas></div></div></div>`;
}

/** A boat afloat in a plain stretch of river, for the garage and for trying a part on. */
export class Tank {
  constructor() { this.m = new Mooring({ W: 320, y0: 68, H: 110, x: 160, y: 80, pz: 8, nx: 128, nz: 32, dx: 0.21, dz: 0.18 }); }
  paint(cv, s, { rpm = 0, thr = 0, boost = 0 } = {}) {
    if (!cv || !cv.isConnected || !s) return; const pc = sharp(cv).x, ppm = Math.min(22, 300 / (s.hullLength + 4.5)), t = performance.now() / 1000, f = rpm ? Math.min(1.15, rpm / Math.max(1000, s.redline)) : 0, amp = rpm ? 0.3 + f * 1.3 + thr * 0.8 : 0;
    const body = Object.assign({}, s, { livery: 0, name: 0 }); /* paint and a name do not make her another boat */ this.m.x = 160 + 1.2 * ppm; this.m.update(t, s, JSON.stringify(body), ppm, 0.5, { churn: rpm ? 0.1 + 0.9 * thr * f : 0 });
    pc.clearRect(0, 0, 320, 110); pc.fillStyle = '#17513f'; pc.fillRect(0, 68, 320, 42); this.m.water(pc, 230);
    this.m.draw(pc, t, { alpha: s.shaftAngle * DEG, rpm, speed: Math.max(0, 5 + 5 * Math.sin(t * 0.8) + 3 * Math.sin(t * 2.3)), fire: thr > 0.55 ? (thr - 0.45) * 1.4 : 0, boost, noDriver: false }, { sx: Math.sin(t * (55 + f * 85)) * amp * 0.5, sy: Math.cos(t * (72 + f * 95)) * amp * 0.6 });
  }
}
