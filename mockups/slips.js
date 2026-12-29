// LONG/TAIL: a tune as text, to paste to somebody, and two slips side by side. The workshop and the free-build garage both use it.
// A slip here is { id, name, et, d, trap, splits, at, spec, parts?, driver?, chop, wind, water, rt, peak, lim, slip }. Everything shown is read off the run or the boat it was run with:
// a boat is described by its parts AND its numbers, because in free-build any number can be changed without changing the part.
import { loadWords, make as makeWork, read as readWork } from '../src/hullwork.js';
import { TABLES, EXTRAS, cutOf, kwOf } from '../src/career.js';
import { recipeOf, shape, words } from '../src/engine-mods.js';
import { PARAMS } from '../src/presets.js';
import { ENGINE_PROFILES, TURBO_PROFILES, inferEngineId, inferTurboId } from '../src/audio-profiles.js';
import { esc } from './state.js';
import { stamp } from './clock.js';

const TUNE = [['enginePos', 'Engine position'], ['shaftLength', 'Shaft length'], ['shaftAngle', 'Shaft angle'], ['propDiameter', 'Prop diameter'], ['propPitch', 'Prop pitch'], ['gearRatio', 'Reduction']];
const PARTS = [['engine', 'Engine'], ['turbo', 'Turbo'], ['hull', 'Hull'], ['gearbox', 'Gearbox'], ['shaft', 'Shaft'], ['prop', 'Propeller']];
/** What sort of day a driver had: how far from their usual self they drove. */
export const dayWord = (d) => (d > 0.045 ? 'On form' : d < -0.045 ? 'Off day' : 'As usual');
const NUMS = { engine: ['engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'strength'], turbo: ['boostBar', 'turboLag', 'spoolRpm'], hull: ['hullLength', 'hullMass', 'beam'], shaft: ['shaftCd'], driver: ['driverMass', 'skill', 'reckless', 'steady', 'care'] };
const num = (v, n = 3) => String(+(+v).toFixed(n)), same = (a, b) => Math.abs((+a || 0) - (+b || 0)) < 5e-4;
const ID = { hull: 'hullId', shaft: 'shaftId', gearbox: 'gearboxId', prop: 'propId' };
const WORK = { hull: 'hullWork', shaft: 'shaftWork', prop: 'propWork' };
/** A hull, shaft or propeller made to measure: the part it is, or null for one out of the catalogue. */
const madeOf = (sp, k) => { const w = WORK[k] && sp[WORK[k]], d = w && readWork(k, w); return d ? makeWork(k, d) : null; }, noted = (sp, k) => { const m = madeOf(sp, k); return m ? '. ' + m.note.replace(/\.$/, '') : ''; };
/** What a part is called on this slip. */
function partName(s, k) {
  if (s.parts && s.parts[k]) return s.parts[k].name; if (madeOf(s.spec, k)) return madeOf(s.spec, k).name;
  if (k === 'engine') return (ENGINE_PROFILES[inferEngineId(s.spec)] || {}).name || 'as built';
  if (k === 'turbo') return s.spec.boostBar > 0 ? (TURBO_PROFILES[s.spec.turboId || inferTurboId(s.spec)] || {}).name || 'as built' : 'No turbo';
  return (TABLES[k][s.spec[ID[k]]] || {}).name || 'as built';
}
const detail = (sp, k) => (k === 'engine' ? `${Math.round(sp.engineKw)} kW, redline ${num(sp.redline)} rpm` : k === 'turbo' ? (sp.boostBar > 0 ? `+${num(sp.boostBar, 2)} bar, ${kwOf(sp)} kW with it` : '') : k === 'hull' ? `${num(sp.hullLength)} m, ${num(sp.hullMass)} kg` : '');
const full = (s, k) => partName(s, k) + (detail(s.spec, k) ? ` (${detail(s.spec, k)})` : '') + noted(s.spec, k);
const tuneVal = (sp, k) => { const v = sp[k] === undefined ? 1 : sp[k]; return k === 'enginePos' ? `${num(v)} (${Math.round(v * 100)}% from the stern)` : k === 'shaftAngle' ? `${num(v)}°` : k === 'gearRatio' ? `${num(v)}:1` : `${num(v)} m`; };
const extras = (sp) => [...Object.entries(EXTRAS).filter(([id]) => id !== 'limiter' && sp.extras && sp.extras[id]).map(([, x]) => x.name)];
/** What has been done to the engine: { shape, work }, or null for one as it left the shop. */
const work = (sp) => (sp.mods && recipeOf(sp.engineId) && words(sp.engineId, sp.mods).length ? { shape: shape(sp.engineId, sp.mods), work: words(sp.engineId, sp.mods).join(', ') } : null);
const cleanName = (n) => String(n || 'Nameless').replace(/ \*$/, '');
const secs = (x) => (x ? x.toFixed(3) + ' s' : '–'), kmh = (x) => (x ? x.toFixed(1) + ' km/h' : '–'), pc = (x) => (Number.isFinite(x) ? Math.round(x * 100) + '%' : '–');

/** The whole set-up as plain text. */
export function tuneText(s) {
  const sp = s.spec, L = [`LONG/TAIL — ${cleanName(s.name)}`], ex = extras(sp);
  L.push(s.et ? `${s.d} m ET: ${secs(s.et)}${s.trap ? ` (${kmh(s.trap)} at the line)` : ''}` : s.status ? `${s.d} m: ${s.status}` : 'ET: not run yet with this set-up');
  if (s.at) L.push(`Run: ${stamp(s.at)}`);
  for (const [k, l] of PARTS) { L.push(`${l}: ${full(s, k)}`); const w = k === 'engine' && work(sp); if (w) L.push(`Engine rebuilt as: ${w.shape}`, `Engine work: ${w.work}`); }
  for (const [k, l] of TUNE) L.push(`${l}: ${tuneVal(sp, k)}`);
  for (const [l, t, on] of loadWords(sp)) if (on) L.push(`${l}: ${t}`);
  L.push(`Rev limiter: ${sp.limiter ? (sp.cutAt ? `yes, set to ${cutOf(sp)} rpm` : 'yes') : 'no'}`); if (ex.length) L.push(`Extras: ${ex.join(', ')}`);
  L.push(`Driver: ${s.driver ? s.driver.name + ', ' : ''}${num(sp.driverMass)} kg`);
  return L.join('\n');
}
/** Onto the clipboard. A phone on the house network has no clipboard of its own to offer (the page is not https), so the old way is tried next, and if that fails too the text is shown. */
export async function copyText(text, ctxApp, said = 'Tune copied.') {
  let ok = false;
  if (navigator.clipboard && window.isSecureContext) { try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; } }
  if (!ok) { const t = document.createElement('textarea'); t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'; document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); }
  if (ok) { ctxApp.toast(said); return; }
  ctxApp.openModal(`<div class="row-between"><h2>COPY THIS</h2><button class="sm ghost" id="cpClose">CLOSE</button></div><div class="mut sec-txt">This browser would not copy it. Hold on the text, choose select all, and copy.</div><textarea readonly rows="16" style="width:100%;font-size:16px">${esc(text)}</textarea>`);
  document.getElementById('cpClose').onclick = ctxApp.closeModal;
}

/** What is different between the two boats: { rows: [label, a, b], n }. n counts the things somebody changed, not the numbers that followed from them. */
export function setupDiff(A, B) {
  const rows = []; let n = 0; const a = A.spec, b = B.spec, moved = new Set();
  for (const [k, l] of PARTS) if (partName(A, k) !== partName(B, k) || (WORK[k] && (a[WORK[k]] || '') !== (b[WORK[k]] || ''))) { rows.push([l, full(A, k), full(B, k)]); moved.add(k); n++; }
  { const wa = work(a), wb = work(b), t = (w) => (w ? `${w.shape}: ${w.work}` : 'none'); if (t(wa) !== t(wb)) { if (!moved.has('engine')) rows.push(['Engine', full(A, 'engine'), full(B, 'engine')]); rows.push(['Engine work', t(wa), t(wb)]); moved.add('engine'); n++; } }
  const xa = extras(a), xb = extras(b), gone = xa.filter((x) => !xb.includes(x)), come = xb.filter((x) => !xa.includes(x));
  for (const x of gone) { rows.push([x, 'fitted', 'not fitted']); n++; } for (const x of come) { rows.push([x, 'not fitted', 'fitted']); n++; }
  if (!moved.has('engine') && !!a.limiter !== !!b.limiter) { rows.push(['Rev limiter', a.limiter ? 'yes' : 'no', b.limiter ? 'yes' : 'no']); n++; } /* a governed engine brings its own */
  if (a.limiter && b.limiter && !moved.has('engine') && !same(a.cutAt || 1, b.cutAt || 1)) { rows.push(['Rev limit', `${cutOf(a)} rpm`, `${cutOf(b)} rpm`]); n++; }
  const dn = (s) => (s.driver ? s.driver.name : ''); if (dn(A) !== dn(B)) { rows.push(['Driver', dn(A) || '–', dn(B) || '–']); moved.add('driver'); n++; }
  for (const [k, l] of TUNE) if (!same(a[k] === undefined ? 1 : a[k], b[k] === undefined ? 1 : b[k])) { rows.push([l, tuneVal(a, k), tuneVal(b, k)]); n++; }
  { const x = loadWords(a), y = loadWords(b); x.forEach((r, i) => { if (r[1] !== y[i][1]) { rows.push([r[0], r[1], y[i][1]]); n++; } }); }
  const swapped = moved.size + gone.length + come.length;
  for (const [k, list] of Object.entries(NUMS)) { if (moved.has(k) || (k === 'turbo' && !a.boostBar && !b.boostBar)) continue;
    for (const f of list) if (!same(a[f], b[f])) { const p = PARAMS.find((q) => q[0] === f), u = p[5] ? ' ' + p[5] : ''; rows.push([p[1].split(' (')[0], num(a[f]) + u, num(b[f]) + u]); if (!swapped) n++; } }
  return { rows, n };
}
/** The two times against each other: { rows: [label, a, b, difference in words, 1 better / -1 worse / 0], fair, why }. The difference is B's against A's. */
export function timeDiff(A, B) {
  const len = A.d === B.d, out = [], sg = (x, dp, u) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(dp) + u;
  const put = (l, x, y, show, dp, u, lower) => { const both = len && Number.isFinite(x) && Number.isFinite(y) && x > 0 && y > 0, d = both ? +(+y.toFixed(dp) - +x.toFixed(dp)).toFixed(dp) : null; /* from the figures on show, so that the sum is right */ if (x || y) out.push([l, show(x), show(y), d === null ? '' : d === 0 ? 'the same' : sg(d, dp, u), d ? ((d < 0) === lower ? 1 : -1) : 0]); };
  const at = (s, m) => { const q = (s.splits || []).find((x) => x.m === m); return q ? q.t : 0; };
  if (Number.isFinite(A.rt) && Number.isFinite(B.rt)) put('Reaction', A.rt, B.rt, (x) => x.toFixed(3) + ' s', 3, ' s', true);
  if (len) for (const m of [...new Set([...(A.splits || []), ...(B.splits || [])].map((x) => x.m))].filter((m) => m < A.d).sort((p, q) => p - q)) put(`To ${m} m`, at(A, m), at(B, m), secs, 3, ' s', true);
  put(len ? `${A.d} m ET` : 'ET', A.et, B.et, secs, 3, ' s', true); put('Speed at the line', A.trap, B.trap, kmh, 1, ' km/h', false);
  const plain = (l, x, y, show) => { if (Number.isFinite(x) || Number.isFinite(y)) out.push([l, show(x), show(y), '', 0]); };
  plain('Peak revs', A.peak, B.peak, (x) => (Number.isFinite(x) ? Math.round(x).toLocaleString() + ' rpm' : '–')); plain('Time at the redline', A.lim, B.lim, pc); plain('Propeller slip', A.slip, B.slip, pc);
  const why = !len ? `One is over ${A.d} m and the other over ${B.d} m, so the times are not set against each other.` : A.chop !== B.chop || A.wind !== B.wind ? 'The water or the wind was different, so not all of this is the boat.' : A.water !== B.water ? (A.free ? 'The waves were different on each run. Tick COMPARISON PASS and both runs get the same ones.' : 'These were run on different days, so on different waves.') : '';
  return { rows: out, len, why };
}
const label = (s, named = true) => `${s.tag ? s.tag + ' · ' : ''}${secs(s.et) === '–' ? s.status || 'no time' : secs(s.et)} · ${s.d} m${s.at ? ' · ' + stamp(s.at) : ''}${named && (s.opp || !s.at) ? ' · ' + cleanName(s.name) : ''}`;
function verdict(A, B) { if (A.d !== B.d || !A.et || !B.et) return ''; const d = B.et - A.et; return Math.abs(d) < 5e-4 ? 'A dead heat: the same time to the thousandth.' : B.opp ? `${cleanName(B.name)} was ${Math.abs(d).toFixed(3)} s ${d < 0 ? 'quicker' : 'slower'} than you, launch to line.` : `B is ${Math.abs(d).toFixed(3)} s ${d < 0 ? 'quicker' : 'slower'} than A.`; }
export function compareText(A, B) {
  const t = timeDiff(A, B), s = setupDiff(A, B), L = ['LONG/TAIL — two slips', `A: ${cleanName(A.name)}, ${label(A, false)}`, `B: ${cleanName(B.name)}, ${label(B, false)}`]; if (verdict(A, B)) L.push(verdict(A, B)); if (t.why) L.push(t.why);
  L.push('', 'TIMES (A | B | difference)', ...t.rows.map((r) => `${r[0]}: ${r[1]} | ${r[2]}${r[3] ? ' | ' + r[3] : ''}`)); if (A.closed || B.closed) return L.join('\n');
  L.push('', A.opp || B.opp ? 'THE BOATS (A | B)' : 'CHANGED (A -> B)', ...(s.rows.length ? s.rows.map((r) => `${r[0]}: ${r[1]} ${A.opp || B.opp ? '|' : '->'} ${r[2]}`) : ['Nothing: the same boat.'])); return L.join('\n');
}
/** Two slips side by side. list: newest first. a, b: the ids to begin with. */
export function openCompare(ctxApp, list, a, b) {
  if (list.length < 2) { ctxApp.toast('Two finished runs are needed to compare.'); return; }
  let B = list.find((x) => x.id === b) || list[0], A = list.find((x) => x.id === a && x !== B) || list[(list.indexOf(B) + 1) % list.length];
  const draw = () => {
    const t = timeDiff(A, B), s = setupDiff(A, B), two = A.opp || B.opp, shut = A.closed || B.closed, pick = (id, cur) => `<select id="${id}" style="width:100%">${list.map((x, i) => `<option value="${i}" ${x === cur ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}</select>`, td = 'style="overflow-wrap:anywhere"';
    ctxApp.openModal(`<div class="row-between"><h2>COMPARE SLIPS</h2><button class="sm ghost" id="cmClose">CLOSE</button></div>
      <div class="grid-2" style="gap:6px"><label><b class="pk">A</b>${pick('cmA', A)}</label><label><b class="cy">B</b>${pick('cmB', B)}</label></div>
      <div class="panel" style="padding:8px"><b id="cmVerdict" class="${A.d === B.d && A.et && B.et ? (B.et < A.et - 5e-4 ? 'good' : B.et > A.et + 5e-4 ? 'ora' : 'cy') : 'mut'}">${A === B ? 'That is the same slip twice.' : verdict(A, B) || 'No two times to set against each other.'}</b>${t.why && A !== B ? `<div class="mut sec-txt" style="margin-top:3px">${esc(t.why)}</div>` : ''}
        <table class="tbl cm-times" style="margin-top:6px"><tr><th></th><th class="r pk">A</th><th class="r cy">B</th><th class="r">Diff</th></tr>${t.rows.map((r) => `<tr><td class="mut">${esc(r[0])}</td><td class="r">${esc(r[1])}</td><td class="r">${esc(r[2])}</td><td class="r ${r[4] > 0 ? 'good' : r[4] < 0 ? 'ora' : 'mut'}">${esc(r[3])}</td></tr>`).join('')}</table></div>
      ${shut ? '<div class="mut sec-txt">What a rival runs is their own business: only the times are shown.</div>' : `<div class="panel" style="padding:8px"><h3>${two ? 'THE TWO BOATS' : 'WHAT CHANGED'} <small>${s.n ? `${s.n} ${two ? 'difference' : 'thing'}${s.n > 1 ? 's' : ''}` : two ? 'no difference' : 'nothing'}</small></h3>
        ${s.rows.length ? `<table class="tbl" id="cmSetup"><tr><th></th><th class="pk">A</th><th class="cy">B</th></tr>${s.rows.map((r) => `<tr><td class="mut">${esc(r[0])}</td><td ${td}>${esc(r[1])}</td><td ${td}>${esc(r[2])}</td></tr>`).join('')}</table>${s.n > 1 && !two ? '<div class="mut sec-txt" style="margin-top:4px">More than one thing changed, so the time cannot be put down to any one of them.</div>' : ''}` : '<div class="mut sec-txt">The same boat, with the same settings and driver.</div>'}</div>`}
      <div style="display:flex;gap:6px;flex-wrap:wrap">${A.closed ? '' : '<button class="sm alt" id="cmCopyA">COPY TUNE A</button>'}${B.closed ? '' : '<button class="sm alt" id="cmCopyB">COPY TUNE B</button>'}<button class="sm ghost" id="cmCopy">COPY THE COMPARISON</button></div>`);
    const g = (id) => document.getElementById(id); g('cmClose').onclick = ctxApp.closeModal; g('cmA').onchange = (e) => { A = list[+e.target.value]; draw(); }; g('cmB').onchange = (e) => { B = list[+e.target.value]; draw(); };
    if (g('cmCopyA')) g('cmCopyA').onclick = () => copyText(tuneText(A), ctxApp); if (g('cmCopyB')) g('cmCopyB').onclick = () => copyText(tuneText(B), ctxApp); g('cmCopy').onclick = () => copyText(compareText(A, B), ctxApp, 'Comparison copied.');
  };
  draw();
}

// ---- where the slips come from
const bare = (sp) => { const o = Object.assign({}, sp); for (const k of ['name', 'blurb', 'livery', 'key', 'startDamage', 'hullWear', 'skinWear', 'shaftWear', 'propWear']) delete o[k]; o.gearRatio = o.gearRatio || 1; return JSON.stringify(Object.entries(o).filter(([, v]) => v !== undefined).sort((p, q) => (p[0] < q[0] ? -1 : 1))); };
/** The newest run made with exactly this boat, or null. */
export const runWith = (list, spec) => { const k = bare(spec); return list.find((r) => bare(r.spec) === k) || null; };
/** A career test run (state.testRuns), or the pinned baseline. */
export const fromTest = (r) => ({ id: r.id, name: r.snap.spec.name, et: r.et, d: r.d, trap: r.trap, splits: r.splits, at: r.at || null, spec: r.snap.spec, parts: r.snap.parts, driver: r.snap.driver, chop: 1, wind: 0, water: r.condKey, peak: r.peak, lim: r.lim, slip: r.slip });
export function testSlips(runs, base) {
  const out = runs.filter((r) => r.snap && r.snap.spec).map(fromTest); if (!base) return out;
  const same = out.find((x) => x.id === base.run); if (same) same.tag = 'BASELINE'; else out.push({ id: 'base', tag: 'BASELINE', name: base.spec.name, et: base.et, d: base.d, trap: 0, splits: [], at: null, spec: base.spec, parts: base.parts, driver: base.driver, chop: 1, wind: 0, water: `d${base.day}:c1:w0${base.start ? ':s' + base.start : ''}` });
  return out;
}
/** A free-build run from the bench's list. */
export const fromBench = (r) => ({ id: r.id, tag: r.pin ? 'PINNED' : '', name: r.name, et: r.et, d: r.d, trap: r.trap, status: r.et ? '' : r.status || 'did not finish', splits: r.splits || [], at: r.at || null, spec: r.spec, chop: r.chop, wind: r.wind || 0, water: r.equal ? 'equal' : r.id, free: true, peak: r.peak === null ? undefined : r.peak, lim: r.lim === null ? undefined : r.lim, slip: r.slip === null ? undefined : r.slip });

// ---- the slip of the race just run. fr is the race's frozen result (race.js)
/** The time slip's lines, for the page and for the text: [label, near lane, far lane]. */
export function slipRows(fr) {
  const [a, b] = fr.boats, two = (l, f) => [l, f(a, 0), f(b, 1)], rows = [two('Reaction', (x) => (x.foul ? 'RED' : (x.rt ?? 0).toFixed(3)))];
  fr.marks.forEach((m, i) => { if (m < fr.distance) rows.push(two(m + ' m', (x) => (x.splits[i] ? x.splits[i].t.toFixed(3) : '-'))); });
  rows.push(two(fr.distance + ' m ET', (x) => (x.et ? x.et.toFixed(3) + ' s' : x.status || 'DNF')), two('Trap Speed', (x) => (x.trap ? (x.trap * 3.6).toFixed(1) + ' km/h' : '-')), two('Max RPM', (x) => String(Math.round(x.maxRpm))), two('Peak Pitch', (x) => x.maxPitch.toFixed(1) + '°'), two('Engine Damage', (x) => Math.round(x.dmg * 100) + '%'));
  if (a.struct && b.struct) rows.push(two('Blade Peak Load', (x) => Math.round(x.struct.bladePk * 100) + '%'));
  if (a.heat || (b && b.heat)) rows.push(two('Engine Temp', (x) => (x && x.heat ? Math.round(x.heat.peak) + ' °C' + (x.heat.over > 0 ? ` (hot line ${x.heat.hot})` : '') : '-')));
  const wet = fr.river; if (wet && (wet[0] > 5 || (!fr.solo && wet[1] > 5))) rows.push(two('River Aboard', (x, k) => wet[k] + ' kg'));
  if (fr.day && fr.day[0] !== null) rows.push(two('Driver', (x, k) => dayWord(fr.day[k]))); return rows; // what she had shipped by the end of it
}
/** The whole slip as plain text. title: what the page says at the top. */
export function slipText(fr, title, wind = 0) {
  const n = fr.boatNames.map(cleanName), L = [`LONG/TAIL — ${n[0]}${fr.solo ? ', alone' : ' v ' + n[1]}`, `${title}${fr.marginS && !fr.isTest ? ` by ${fr.marginS.toFixed(3)} s` : ''} · ${fr.distance} m`]; if (fr.at) L.push(`Run: ${stamp(fr.at)}`);
  L.push(`Water: chop ${num(fr.chop || 0, 2)}, headwind ${num(wind, 1)} m/s · seed ${fr.seed}`, '', fr.solo ? 'TIME SLIP' : `TIME SLIP (${n[0]} | ${n[1]})`, ...slipRows(fr).map((r) => `${r[0]}: ${r[1]}${fr.solo ? '' : ' | ' + r[2]}`));
  const notes = (fr.isSpec && !fr.solo ? [0, 1] : [0]).flatMap((k) => fr.boats[k].notes.map((x) => x.text)); if (notes.length) L.push('', 'MECHANIC', ...notes); return L.join('\n');
}
/** The two boats of one race as slips to compare, yours first. specs: as they were raced. mine: this run as it is already listed, if it is. closed: the other boat's set-up is not ours to read. */
export function raceSlips(fr, { specs, wind = 0, mine = null, closed = false, team = false, tag = 'OPPONENT' }) {
  const of = (k) => { const x = fr.boats[k], c = x.clues || {}, sp = x.splits.map((q, i) => (q ? { m: fr.marks[i], t: q.t } : null)).filter(Boolean); return { id: 'lane' + k, name: fr.boatNames[k], et: x.et || 0, d: fr.distance, trap: x.trap ? x.trap * 3.6 : 0, status: x.et ? '' : x.status || 'did not finish', splits: sp, at: fr.at, spec: specs[k], chop: fr.chop, wind, water: 'race', free: fr.free, rt: x.foul ? undefined : x.rt ?? undefined, peak: c.peak, lim: c.lim, slip: c.slip }; };
  const me = Object.assign(of(0), mine || {}, { tag: 'YOU', rt: of(0).rt, closed: team }), them = Object.assign(of(1), { tag, opp: true, closed, chop: me.chop, wind: me.wind, water: me.water }); return [me, them];
}
