// HAND-MADE EXHAUSTS: what one is, how it is written down, and what it does to an engine. Data and arithmetic only: no DOM, no drawing, no simulation. Its one import is the table of what burns what.
//
// An exhaust is a list of header pipes (one for each cylinder), a way of joining them, a list of outlet pipes, and how it is all finished. It is kept as one short word, so a save, a link
// and another player's boat carry it exactly as they carry any other choice of part (src/engine-mods.js: the slot 'exh').
//
// WHAT IT DOES TO THE ENGINE is worked out against the exhaust the engine came with, so a copy of that one changes nothing. The directions are the real ones: long thin pipes pull low down,
// short fat ones high up; pipes that join in equal lengths help each other; every bend, narrow place and silencer is in the way; metal weighs what it weighs. The sizes of the effects are
// invented for this game. This is not a gas-flow simulation and has not been checked against one.
// Finish, soot, rust, welds and heat colour are looks and nothing else.

import { isDiesel } from './cycle.js';
const D36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', dig = (c) => D36.indexOf(c), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mean = (a) => a.reduce((n, x) => n + x, 0) / Math.max(1, a.length);
/** As much as a boat can carry: so many pipes out, so many metres of them in all, and so much on the ends of them. A V12 with a temple horn on every cylinder is well inside it. */
export const MAX_OUT = 16, METRES = 9, ENDS = 26;

// ---- what there is to choose from. The order is what a saved exhaust remembers: only ever add to the end.
export const JOINS = [['s', 'Every pipe on its own', 'No help from the neighbours. Sounds like it.'], ['p', 'In pairs', 'Two and two: a wide, easy pull.'], ['b', 'One for each bank', 'Each side of the engine into one. In a straight engine, each half.'], ['f', 'All into one', 'Every pipe into one collector. Likes equal lengths.']];
/** kg: against mild steel. baht: for each piece. rough: how much it gets in the way of the gas. */
export const METALS = [
  { k: 'steel', name: 'Mild steel', note: 'Cheap, honest, rusts.', kg: 1, baht: 1, rough: 0 }, { k: 'stainless', name: 'Stainless', note: 'Goes gold, then blue.', kg: 0.94, baht: 2.2, rough: -0.01 }, { k: 'titan', name: 'Titanium', note: 'Half the weight, every colour there is.', kg: 0.55, baht: 6.5, rough: -0.01 },
  { k: 'iron', name: 'Cast iron', note: 'Off a pier. Heavy as one.', kg: 2.5, baht: 0.7, rough: 0.05 }, { k: 'copper', name: 'Copper', note: 'From a still. Goes green.', kg: 1.3, baht: 2.6, rough: 0 }, { k: 'drain', name: 'Drainpipe', note: 'Light, thin, rough inside. It was on a school.', kg: 0.62, baht: 0.25, rough: 0.07 } ];
/** r: in the way of the gas. tq, pt: what it does to the pull and to where the pull peaks. kg and baht at size 1. x, a: what it does to the sound. */
export const TIPS = [
  { k: 'open', name: 'Open end', r: 0, kg: 0, baht: 0 },
  { k: 'slash', name: 'Slash cut', r: 0, pt: 1.005, kg: 0.1, baht: 250, x: { raspGain: 1.08 } },
  { k: 'flap', name: 'Rain flap', r: 0.03, kg: 0.3, baht: 300, x: { raspGain: 0.95 } },
  { k: 'mega', name: 'Megaphone', r: -0.06, tq: 1.005, pt: 1.09, kg: 0.7, baht: 900, x: { megaphoneQ: 1.65, megaphoneFreq: 1.15, raspGain: 1.3, exhaustGain: 1.12, waveSteep: 1.15, exhCrackle: 1.3 } },
  { k: 'cone', name: 'Reverse cone', r: 0, tq: 1.012, pt: 1.06, kg: 0.9, baht: 1300, x: { megaphoneQ: 1.45, megaphoneFreq: 1.05, raspGain: 1.18, exhaustGain: 1.06, exhCrackle: 1.15 } },
  { k: 'horn', name: 'Temple horn', r: 0.1, kg: 2.2, baht: 1100, x: { megaphoneQ: 2.3, megaphoneFreq: 0.62, pipeRefl: 1.5, pipeLen: 1.3, raspGain: 0.8, exhaustGain: 1.05 }, a: { harmonicSmooth: 0.1 } },
  { k: 'can', name: 'Silencer', r: 0.62, kg: 1.8, baht: 350, x: { bodyBright: 0.5, raspGain: 0.35, exhCrackle: 0.1, exhaustGain: 0.72, overrunPop: 0.25, megaphoneFreq: 0.6, waveSteep: 0.5 }, a: { pipeDamp: 0.16 } },
  { k: 'chamber', name: 'Expansion chamber', r: 0.12, kg: 1, baht: 900, two: { tq: 1.1, pt: 1.09 }, x: { pipeRefl: 1.25, raspGain: 1.2 }, a: { expansionChamber: 0.15 } },
  { k: 'fish', name: 'Fishtail', r: 0.06, pt: 1.01, kg: 0.5, baht: 600, x: { raspGain: 1.25, bodyBright: 1.12 } },
  { k: 'pig', name: 'Pig\'s tail', r: 0.3, kg: 1.4, baht: 700, x: { pipeRefl: 1.6, megaphoneFreq: 0.8, raspGain: 1.15, pipeLen: 1.25 } },
  // three that are silencers inside as well as out: what each is made of is in src/silencer.js. x and a are for the ordinary sound, and chosen by ear and by guess like the rest
  { k: 'tin', name: 'Biscuit tin', note: 'Empty. The biscuits were very good. It hums to itself.', r: 0.42, kg: 0.8, baht: 120, x: { bodyBright: 0.7, raspGain: 0.6, exhCrackle: 0.35, exhaustGain: 0.88, overrunPop: 0.5, megaphoneFreq: 0.7, waveSteep: 0.7, pipeRefl: 1.35 } },
  { k: 'purr', name: 'Packed silencer', note: 'A tube of holes in a can of steel wool. Straight through, and it purrs.', r: 0.18, kg: 2.4, baht: 1200, x: { bodyBright: 0.55, raspGain: 0.25, exhCrackle: 0.15, exhaustGain: 0.78, overrunPop: 0.3, megaphoneFreq: 0.75, waveSteep: 0.35 }, a: { pipeDamp: 0.12 } },
  { k: 'box', name: 'Chambered lorry box', note: 'Two rooms, a cupboard, and no way straight through. Ask the lorry.', r: 0.9, pt: 0.985, kg: 4.6, baht: 1500, x: { bodyBright: 0.4, raspGain: 0.2, exhCrackle: 0.05, exhaustGain: 0.58, overrunPop: 0.12, megaphoneFreq: 0.5, waveSteep: 0.3 }, a: { pipeDamp: 0.2 } } ];
/** The ends that are silencers. */
export const HUSH = new Set(['can', 'tin', 'purr', 'box']);
/** [finish in artbench/kit.js, name, takes a colour, baht]. '' is the colour of the exhaust the engine came with; 'bare' is the metal it is made of. */
export const FINS = [['', 'As it came', 0, 0], ['bare', 'Bare metal', 0, 0], ['chrome', 'Chrome', 0, 900], ['steel', 'Polished', 0, 250], ['burnt', 'Burnt titanium', 0, 1100], ['rainbow', 'Rainbow', 0, 1500], ['black', 'Heat-proof black', 0, 150], ['matte', 'Matte paint', 1, 150], ['paint', 'Gloss paint', 1, 250], ['anodised', 'Anodised', 1, 700], ['tinted', 'Coloured chrome', 1, 1200], ['brass', 'Brass', 0, 600], ['copper', 'Copper', 0, 600], ['cast', 'Rough cast', 0, 0], ['rust', 'Rusted through', 0, 0]];
export const INKS = ['#ff2e93', '#ff3b3b', '#ff7a1a', '#ffcf20', '#fff3a0', '#7be04a', '#1f9d55', '#19e3ff', '#3a7bd5', '#22307a', '#8a5cff', '#c94be0', '#f4f0e6', '#9aa3b0', '#4a4f5a', '#17181f', '#7a4a2a', '#e8c15a'];
export const WELDS = ['Welds like a row of coins', 'Tidy enough', 'Done standing in the river', 'Pigeon was here'];

// ---- the steps every size comes in: one letter each
export const DIALS = {
  len: { name: 'Length', max: 35, of: (i) => 0.2 + 0.08 * i, base: 10, say: (i, w) => `${Math.round(headLen(i, w) * 100)} cm` }, dia: { name: 'Width', max: 35, of: (i) => 0.46 + 0.06 * i, base: 9, say: (i, w) => `${Math.round(port(w) * (0.46 + 0.06 * i))} mm` },
  bend: { name: 'Curve', max: 34, of: (i) => (i - 17) / 17, base: 17, say: (i) => (i === 17 ? 'plain' : `${i > 17 ? '+' : '−'}${Math.abs(i - 17)}`) },
  run: { name: 'Leaves at', max: 34, of: (i) => (i - 17) / 12, base: 17, say: (i) => (i === 17 ? 'where it is' : i < 17 ? `${17 - i} back` : `${i - 17} forward`) }, rise: { name: 'Length', max: 35, of: (i) => Math.round(3 + 1.76 * Math.pow(i, 1.5)), base: 12, say: (i) => { const m = outLen(i); return m < 1 ? `${Math.round(m * 100)} cm` : `${m.toFixed(2)} m`; } },
  dir: { name: 'Angle', max: 35, of: (i) => i * 10, base: 32, turn: true, say: (i) => { const d = i * 10; return `${d > 180 ? d - 360 : d}°`; } }, kink: { name: 'Elbow', max: 35, of: (i) => (i - 17) * 10, base: 17, say: (i) => (i === 17 ? 'none' : `${(i - 17) * 10}°`) },
  size: { name: 'Size of the end', max: 35, of: (i) => 0.5 + 0.08 * i, base: 6, say: (i) => `×${(0.5 + 0.08 * i).toFixed(1)}` } };
const val = (k, i) => DIALS[k].of(i);
/** The width of one exhaust port in mm, for a cylinder this wide. */
export const port = (w) => (w.kind === 'R' ? 46 : w.bore * (w.kind === '2' ? 0.5 : 0.42));
export const headLen = (i, w) => val('len', i) * 0.5 * Math.sqrt(w.bore / 86), outLen = (i) => val('rise', i) / 225;

// ---- written down, and read back
const HK = ['len', 'dia', 'bend', 'mat'], OK = ['run', 'rise', 'dir', 'kink', 'dia', 'tip', 'size'], TOP = { mat: METALS.length - 1, tip: TIPS.length - 1 };
const hold = (k, i) => clamp(i, 0, k in TOP ? TOP[k] : DIALS[k].max);
export const isMade = (v) => typeof v === 'string' && /^X1[0-9A-Z]{13}[0-9A-Z]{4,192}_[0-9A-Z]{7,168}$/.test(v) && (v.indexOf('_') - 15) % 4 === 0 && (v.length - v.indexOf('_') - 1) % 7 === 0;
const same = (L) => (L.every((x) => x === L[0]) ? L[0] : L.join(''));
/** design: { join, split, mat, fh, ih, fc, ic, ft, it (finish and colour of headers, collectors and pipes, ends), weld, soot, rust, heat, h: [...], o: [...] }. Every number a step. */
export function write(d) { const g = [Math.max(0, JOINS.findIndex((j) => j[0] === d.join)), d.split, d.mat, d.fh, d.ih, d.fc, d.ic, d.ft, d.it, d.weld, d.soot, d.rust, d.heat]; return 'X1' + g.map((i) => D36[i]).join('') + same(d.h.map((h) => HK.map((k) => D36[h[k]]).join(''))) + '_' + same(d.o.map((o) => OK.map((k) => D36[o[k]]).join(''))); }
const two = (w) => w.lay === 'vee' || w.lay === 'flat' || w.lay === 'w';
/** Which cylinders go into which collector. */
export function groups(join, w) {
  const all = Array.from({ length: w.n }, (_, i) => i); if (join === 's' || w.n < 2) return all.map((i) => [i]); if (join === 'f') return [all];
  const banks = two(w) ? [all.filter((i) => !(i % 2)), all.filter((i) => i % 2)] : [all]; if (join === 'b') return two(w) ? banks : [all.slice(0, Math.ceil(w.n / 2)), all.slice(Math.ceil(w.n / 2))];
  return banks.flatMap((b) => b.filter((_, i) => !(i % 2)).map((_, i) => b.slice(i * 2, i * 2 + 2)));
}
const cycle = (L, n) => Array.from({ length: n }, (_, i) => Object.assign({}, L[i % L.length]));
const cut = (s, n) => s.match(new RegExp(`.{${n}}`, 'g'));
/** A design with one header for every cylinder of the engine w and one outlet for every pipe that leaves it, whatever it was made for. null if v is not one. */
export function read(v, w) {
  if (!isMade(v)) return null; const g = [...v.slice(2, 15)].map(dig), at = v.indexOf('_'), row = (keys) => (s) => Object.fromEntries(keys.map((k, i) => [k, hold(k, dig(s[i]))])), F = FINS.length - 1, I = INKS.length - 1;
  const d = { join: JOINS[Math.min(3, g[0])][0], split: clamp(g[1], 1, 4), mat: hold('mat', g[2]), fh: Math.min(F, g[3]), ih: Math.min(I, g[4]), fc: Math.min(F, g[5]), ic: Math.min(I, g[6]), ft: Math.min(F, g[7]), it: Math.min(I, g[8]), weld: Math.min(3, g[9]), soot: Math.min(9, g[10]), rust: Math.min(9, g[11]), heat: Math.min(9, g[12]), h: cut(v.slice(15, at), 4).map(row(HK)), o: cut(v.slice(at + 1), 7).map(row(OK)) };
  return shaped(d, w);
}
/** The furthest a dial goes when there are n pipes out: a few may be enormous, many have to be smaller. */
export function most(k, n) { const m = DIALS[k].max; if (k !== 'rise' && k !== 'size') return m; let i = m; while (i > 0 && (k === 'rise' ? outLen(i) * n > METRES : val('size', i) * n > ENDS + 1e-9)) i--; return i; }
/** Too much of it: all of them smaller by the same share, so that it keeps its shape. */
const fits = (o, k) => { const top = most(k, o.length), big = Math.max(...o.map((q) => q[k])); if (big > top) for (const q of o) q[k] = Math.floor(q[k] * top / big); };
/** The same design with as many headers and outlets as it needs, and no more than there is room for. */
export function shaped(d, w) { const n = groups(d.join, w).length; d.split = clamp(d.split, 1, Math.max(1, Math.min(4, Math.floor(MAX_OUT / n)))); d.h = cycle(d.h, w.n); d.o = cycle(d.o, n * d.split); fits(d.o, 'rise'); fits(d.o, 'size'); return d; }
/** Any word at all, made into one this engine can have; '' if there is nothing in it. */
export const tidy = (v, w) => { const d = read(v, w); return d ? write(d) : ''; };

// ---- the exhausts in the shop, drawn as if they had been made by hand: where a new one starts from. '' is the one the engine came with
const wide = (k) => clamp(Math.round((Math.pow(k, 0.35) - 0.46) / 0.06), 0, 35);
export function plan(kind, w) {
  const dz = isDiesel(w.kind), small = w.n === 1 && w.each < 260, h = (o) => Object.assign({ len: 10, dia: 9, bend: 17, mat: dz ? 3 : 0 }, o);
  const d = { join: dz || w.lay === 'radial' ? 'f' : w.lay === 'flat' ? 'b' : 's', split: 1, mat: 0, fh: 0, ih: 0, fc: 0, ic: 7, ft: 0, it: 3, weld: 1, soot: 0, rust: 0, heat: 0, h: [h()], o: [] }, o = { run: 17, rise: 11, dir: 32, kink: 17, dia: 9, tip: 0, size: 6 };
  if (kind === 'tuned' && w.n > 1) d.join = 'f'; const k = Math.max(...groups(d.join, w).map((g) => g.length)); o.dia = wide(k);
  if (d.join === 'f' || d.join === 'b') Object.assign(o, w.lay === 'radial' ? { dir: 28, rise: 13 } : w.lay === 'flat' ? { run: 15, dir: 29, rise: 12 } : { run: 10, dir: dz ? 0 : 33, rise: dz ? 19 : 15 });
  if (dz) o.tip = 2; if (small) Object.assign(o, { dir: 26, kink: 21, rise: 15 });
  if (d.join !== 's' && kind !== 'tuned') d.h = Array.from({ length: w.n }, (_, i) => h({ len: 10 + (Math.abs(i - (w.n - 1) / 2) > w.n / 4 ? 1 : -1) }));
  // what a race engine comes with: short pipes, and on a two-stroke the fat one that sends the charge back in. The lengths are for the top of its revs
  if (w.race && (kind === '' || (kind === 'chamber' && w.kind === '2'))) { d.join = 's'; d.h = [h({ len: w.kind === '2' ? 1 : 3 })]; Object.assign(o, w.kind === '2' ? { rise: 1, tip: TIPS.findIndex((t) => t.k === 'chamber'), size: 3 } : { rise: 6 }); }
  if (kind === 'none') { d.join = 's'; d.h = [h({ len: 0 })]; Object.assign(o, { rise: 0, dia: 9, tip: 0, kink: 17 }); } else if (kind === 'stub') { // none at all: the shortest there is, for a hand to start from
     d.h.forEach((x) => { x.len = 7; }); o.rise = 2; if (!small) o.kink = 17; } else if (kind === 'tubes') { d.h.forEach((x) => { x.len += 9; }); o.rise += 4; } else if (kind === 'tuned') { d.h = [h({ len: 11, dia: 11, mat: 1 })]; o.dia += 1; d.mat = 1; }
  else if (!(w.race && kind === 'chamber') && TIPS.some((t) => t.k === { muff: 'can' }[kind] || t.k === kind)) { o.tip = TIPS.findIndex((t) => t.k === (kind === 'muff' ? 'can' : kind)); o.size = kind === 'horn' ? 9 : 6; }
  // a rotary comes with both rotors in one pipe and a lorry box on the end of it, as the author chose: without one it is all edge. What is sold for it in the shop is as loud as ever
  if (w.kind === 'R' && kind === '') { d.join = w.n > 1 ? 'f' : 's'; d.h = [h({ len: 11, dia: 11 })]; o.dia = wide(w.n) + 1; o.tip = TIPS.findIndex((t) => t.k === 'box'); o.size = 6; if (w.n > 1) Object.assign(o, { run: 10, dir: 33, rise: 15 }); }
  d.o = [o]; return shaped(d, w);
}

// ---- what it does
const Q = [0, 0, 0.022, 0.038, 0.038, 0.032, 0.027, 0.02, 0.014]; // how much cylinders sharing a collector pull on each other: best in threes and fours
/** A design's own figures, before they are set against the exhaust the engine came with. */
function figures(d, w) {
  const G = groups(d.join, w), lh = d.h.map((h) => val('len', h.len)), dh = d.h.map((h) => val('dia', h.dia)), P = port(w) / 36; let help = 0, spread = 0, choke = 0, loose = 0, kg = 0;
  d.h.forEach((h, i) => { kg += lh[i] * 0.7 * Math.sqrt(w.bore / 86) * dh[i] * P * METALS[h.mat].kg * (1 + 0.25 * Math.abs(val('bend', h.bend))); });
  G.forEach((g, j) => { const L = g.map((i) => lh[i]), m = mean(L), cv = Math.sqrt(mean(L.map((x) => (x - m) * (x - m)))) / m, out = d.o.slice(j * d.split, (j + 1) * d.split), area = out.reduce((n, o) => n + val('dia', o.dia) ** 2, 0) / Math.pow(g.length, 0.7), q = g.length / w.n;
    help += q * (g.length > 1 ? (Q[g.length] || 0.006) * (1 - Math.min(1, cv * 3)) : 0); spread += q * cv; choke += q * Math.min(3, Math.max(0, 1 / area - 1)); loose += q * Math.log(Math.max(1, area)); if (g.length > 1) kg += 0.22 * g.length * P * METALS[d.mat].kg; if (d.split > 1) kg += 0.3 * d.split * P * METALS[d.mat].kg; });
  let r = 0, tq = 0, pt = 0, out = 0, od = 0; const x = {}, a = {}, N = d.o.length;
  for (const o of d.o) { const t = TIPS[o.tip], z = val('size', o.size), f = Object.assign({}, t, w.kind === '2' ? t.two : null), D = val('dia', o.dia), L = outLen(o.rise), strong = clamp(z, 0.5, 1.25);
    r += (t.r > 0.2 ? t.r / Math.sqrt(z) : t.r * (t.r < 0 ? strong : 1)) + 0.16 * Math.pow(Math.abs(val('kink', o.kink)) / 180, 1.3) + 0.03 * L + 0.02 * Math.abs(val('run', o.run)); tq += Math.log(f.tq || 1) * strong; pt += Math.log(f.pt || 1) * strong; out += Math.log(L + 0.25); od += Math.log(D);
    kg += (L + 0.08 + 0.35 * Math.abs(val('run', o.run))) * 1.65 * D * P * METALS[d.mat].kg + f.kg * z * z * P * (0.4 + 0.6 * D) * METALS[d.mat].kg; for (const k in t.x || {}) x[k] = (x[k] || 0) + Math.log(t.x[k]) / N; for (const k in t.a || {}) a[k] = (a[k] || 0) + t.a[k] / N; }
  r = r / N + 0.3 * choke + 0.22 * mean(dh.map((q) => Math.min(3, Math.max(0, 1 / (q * q) - 1)))) + 0.12 * mean(d.h.map((h) => Math.pow(Math.abs(val('bend', h.bend)), 1.4))) + mean(d.h.map((h) => METALS[h.mat].rough)) + METALS[d.mat].rough;
  const ll = mean(lh.map(Math.log)), ld = mean(dh.map(Math.log)); out /= N; od /= N;
  return { r, kg, spread, join: G.length < w.n, help, ll, ld, out, od, x, a, short: Math.max(0, -ll),
    tune: 0.06 * Math.min(ll, 0.75) + help + 0.018 * out - 0.1 * Math.max(0, ld) - 0.025 * loose + tq / N, peak: -0.17 * ll + 0.3 * ld - 0.04 * out + 0.05 * loose + pt / N + (G.length < w.n ? 0.6 * help : 0) };
}
const FIG = new Map(), figs = (d, w, key) => { const k = `${key || write(d)}|${w.n}|${w.lay}|${w.kind}|${Math.round(w.bore)}`; let f = FIG.get(k); if (!f) { f = figures(d, w); if (FIG.size > 60) FIG.clear(); FIG.set(k, f); } return f; };
/** What the exhaust d does to an engine: tq and pt as multipliers, kg more or less than the one she came with. Behind a turbo the turbine has the pulses, and the lengths matter much less; what is in the way matters more, and big long pipes are slow to fill. */
export function effect(d, w, boosted) {
  const f = figs(d, w), s = figs(plan('', w), w, 'stock'), t = boosted ? 0.35 : 1, R = (x) => 0.1 * x / (1 + 0.25 * Math.max(0, x)) * (boosted ? 1.15 : 1), vol = Math.exp((f.ll - s.ll) + 2 * (f.ld - s.ld));
  return { tq: clamp(Math.exp((f.tune - s.tune) * t - (R(f.r) - R(s.r))), 0.5, 1.12), pt: clamp(Math.exp((f.peak - s.peak) * t - 0.9 * (R(f.r) - R(s.r))), 0.65, 1.3), kgs: f.kg - s.kg, lag: clamp(Math.pow(vol, 0.14), 0.7, 1.6), spool: clamp(Math.pow(vol, 0.05) * (1 + 0.1 * (f.r - s.r)), 0.85, 1.25) };
}
/** How hot it makes the engine burn, against the exhaust she came with: for src/heat.js, by way of heatOf in src/engine-mods.js. Gas that cannot get out stays in and is burnt round again: a silencer's worth is a few
 *  per cent, and it climbs steeply from there. Short pipes let the heat go; headers that pull on each other clear the cylinder. A copy of one from the shop comes out near the shop's own figure. */
export function hot(d, w) {
  const f = figs(d, w), s = figs(plan('', w), w, 'stock'), R = (x) => 0.1 * x / (1 + 0.25 * Math.max(0, x));
  return clamp(Math.exp(R(f.r) - R(s.r) + 0.06 * Math.max(0, f.r - s.r - 0.7) + 0.035 * clamp(f.out - s.out, -1.2, 1.2) - 0.4 * (f.help - s.help)), 0.92, 1.35);
}
export const weight = (d, w) => figs(d, w).kg;
/** What it does to the sound, the way a part in the shop says it: x multiplied, a added. */
export function sound(d, w) {
  const f = figs(d, w), s = figs(plan('', w), w, 'stock'), x = {}, a = {}, by = (k, v) => { x[k] = (x[k] || 1) * v; }, side = (b) => { const L = d.h.filter((_, i) => i % 2 === b); return L.length ? Math.exp(mean(L.map((h) => Math.log(val('len', h.len)))) - s.ll) : Math.exp(f.ll - s.ll); };
  by('runnerA', clamp(side(0), 0.3, 2.8)); by('runnerB', clamp(side(1), 0.3, 2.8)); const even = (q) => (q.join ? 0.1 + 5 * q.spread : 1 + 3 * q.spread); by('headerSpread', clamp(even(f) / even(s), 0.1, 4));
  const L = Math.exp(f.out - s.out), W = Math.exp(f.od - s.od), H = Math.exp(f.ld - s.ld), dr = f.r - s.r; by('pipeLen', clamp(Math.pow(L, 0.8), 0.35, 2.6)); by('exhCrackle', clamp(Math.pow(L, -0.35) * (1 - 0.4 * dr), 0.2, 2)); by('raspGain', clamp(Math.pow(L, -0.16) * Math.pow(H, 0.2), 0.5, 1.8)); by('megaphoneFreq', clamp(Math.pow(W, -0.45), 0.5, 1.7)); by('subWeight', clamp(Math.pow(W, 0.25) * Math.pow(L, 0.1), 0.6, 1.5));
  by('exhaustGain', clamp(Math.pow(W, 0.12) * (1 - 0.18 * Math.max(-0.5, dr)), 0.55, 1.25)); by('bodyBright', clamp(Math.pow(L, -0.1) * (1 - 0.15 * dr), 0.5, 1.5)); if (f.join !== s.join) a.harmonicSmooth = (f.join ? 1 : -1) * 0.12 * (1 - Math.min(1, (f.join ? f : s).spread * 3)); if (d.h.some((h) => h.mat === 5) || d.mat === 5) by('bodyBright', 1.12); if (d.h.some((h) => h.mat === 3)) by('raspGain', 0.94);
  for (const k of new Set([...Object.keys(f.x), ...Object.keys(s.x)])) by(k, Math.exp((f.x[k] || 0) - (s.x[k] || 0))); for (const k of new Set([...Object.keys(f.a), ...Object.keys(s.a)])) a[k] = (a[k] || 0) + (f.a[k] || 0) - (s.a[k] || 0); return { x, a };
}

/** True if every end of it is a silencer: no flames out of that. */
const got = (v, w) => read(v, w) || (v === '' && w.kind === 'R' ? plan('', w) : null); // the rotary's own is worth looking at too: it has a silencer on it
export const quiet = (v, w) => { const d = got(v, w); return !!d && d.o.every((o) => HUSH.has(TIPS[o.tip].k)); };
/** Roughly what it looks like from far away: how many pipes, how long, and how wide the ends are. For the plain engine a boat has until the real one is drawn. */
export function far(v, w) { const d = got(v, w); if (!d) return null; const t = d.o.map((o) => TIPS[o.tip].k), some = (k) => t.filter((x) => x === k).length > t.length / 2; return { pipes: Math.min(16, d.o.length * w.pair), long: clamp(0.35 + 1.6 * mean(d.o.map((o) => outLen(o.rise))), 0.4, 3), bell: some('horn') ? 0.13 : some('mega') || some('cone') ? 0.07 : 0, quiet: quiet(v, w) }; }

// ---- in words, and in baht
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], num = (n) => NUM[n] || String(n), PL = { open: 'open pipes', slash: 'slash-cut pipes', flap: 'pipes with flaps', mega: 'megaphones', cone: 'reverse cones', horn: 'temple horns', can: 'silencers', chamber: 'expansion chambers', fish: 'fishtails', pig: 'pig\'s tails', tin: 'biscuit tins', purr: 'packed silencers', box: 'lorry boxes' };
export function describe(d) {
  const n = d.o.length, tips = [...new Set(d.o.map((o) => TIPS[o.tip].k))], tall = Math.max(...d.o.map((o) => outLen(o.rise))), size = tall > 1.1 ? 'ridiculous ' : tall > 0.7 ? 'tall ' : tall < 0.06 ? 'stubby ' : '', chrome = d.fc === 2 || (d.fc === 0 && d.ft === 2) ? 'chrome ' : '';
  return `hand-made, ${num(n)} ${size}${chrome}${tips.length > 1 ? (n > 1 ? 'pipes that do not match' : 'pipe') : n > 1 ? PL[tips[0]] : tips[0] === 'open' ? 'open pipe' : tips[0] === 'flap' ? 'pipe with a flap' : tips[0] === 'slash' ? 'slash-cut pipe' : TIPS[d.o[0].tip].name.toLowerCase()}`;
}
/** Every piece of work in it, with its price: [what it is, baht]. A piece that is the same as one already paid for is the same piece. */
export function pieces(d, w, price) {
  const s = (0.7 + (price || 0) / 90000) * port(w) / 36, L = [], add = (k, b) => { if (b > 0) L.push([k, b * s]); };
  for (const h of d.h) add(`h${h.len}.${h.dia}.${h.bend}.${h.mat}`, (160 + 260 * val('len', h.len)) * (0.5 + 0.5 * val('dia', h.dia)) * METALS[h.mat].baht * (1 + 0.5 * Math.abs(val('bend', h.bend))));
  for (const g of groups(d.join, w)) if (g.length > 1) add(`c${g.length}.${d.split}.${d.mat}`, 220 * g.length * Math.sqrt(METALS[d.mat].baht)); if (d.split > 1) add(`y${d.split}.${d.mat}`, 200 * d.split);
  for (const o of d.o) { add(`o${o.run}.${o.rise}.${o.dir}.${o.kink}.${o.dia}.${d.mat}`, (80 + 520 * outLen(o.rise)) * (0.5 + 0.5 * val('dia', o.dia)) * METALS[d.mat].baht); add(`t${o.tip}.${o.size}.${o.dia}.${d.mat}`, TIPS[o.tip].baht * (0.4 + 0.6 * val('size', o.size)) * Math.sqrt(METALS[d.mat].baht)); }
  [['h', d.fh, d.ih, d.h.length], ['c', d.fc, d.ic, d.o.length], ['t', d.ft, d.it, d.o.length]].forEach(([k, f, i, n]) => add(`f${k}${f}.${FINS[f][2] ? i : 0}.${n}`, FINS[f][3] * (0.6 + 0.12 * n))); return L;
}
/** What d costs when everything in the designs `had` is on the shelf already. */
export function cost(d, w, price, had = []) {
  const own = {}; for (const v of had) { const q = read(v, w), c = {}; if (!q) continue; for (const [k] of pieces(q, w, price)) c[k] = (c[k] || 0) + 1; for (const k in c) own[k] = Math.max(own[k] || 0, c[k]); }
  let sum = 0; for (const [k, b] of pieces(d, w, price)) if (own[k] > 0) own[k]--; else sum += b; return Math.round(sum / 50) * 50;
}

// ---- out of a hat
/** Something nobody asked for. rnd() gives 0..1. */
export function daft(w, rnd) {
  const pick = (n) => Math.floor(rnd() * n), some = (a, b) => a + pick(b - a + 1), mix = rnd() < 0.55, d = { join: 'sspbf'[pick(5)], split: rnd() < 0.35 ? some(2, 4) : 1, mat: pick(METALS.length), fh: pick(FINS.length), ih: pick(INKS.length), fc: pick(FINS.length), ic: pick(INKS.length), ft: pick(FINS.length), it: pick(INKS.length), weld: pick(4), soot: pick(7), rust: rnd() < 0.4 ? pick(8) : 0, heat: pick(10), h: [], o: [] };
  const h0 = { len: some(4, 26), dia: some(5, 16), bend: some(4, 30), mat: pick(METALS.length) }, o0 = { run: 17, rise: some(8, 31), dir: [0, 32, 34, 30, 2, 28, 4, 33][pick(8)], kink: rnd() < 0.5 ? 17 : some(4, 30), dia: some(8, 20), tip: pick(TIPS.length), size: some(5, 22) };
  for (let i = 0; i < w.n; i++) d.h.push(mix ? Object.assign({}, h0, { len: clamp(h0.len + some(-5, 5), 0, 35), bend: clamp(h0.bend + some(-6, 6), 0, 34), mat: rnd() < 0.3 ? pick(METALS.length) : h0.mat }) : h0);
  const step = rnd() < 0.5 ? some(-3, 3) : 0; for (let i = 0; i < MAX_OUT; i++) d.o.push(Object.assign({}, o0, { rise: clamp(o0.rise + step * i + (mix ? some(-4, 4) : 0), 1, 35), dir: (o0.dir + (mix ? some(-2, 2) : 0) + 36) % 36 }, mix ? { tip: rnd() < 0.6 ? pick(TIPS.length) : o0.tip, size: clamp(o0.size + some(-4, 6), 0, 35) } : null));
  const f = groups(d.join, w).length; if (f < 3) d.o.forEach((o, i) => { o.run = clamp(17 + some(-8, 4), 0, 34); }); return shaped(d, w);
}
