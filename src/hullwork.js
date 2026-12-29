// Hulls, shafts and propellers made to measure (the hull shop: mockups/hullshop.js). A design is a handful of whole numbers and a short code; what comes out of it is an ordinary part, with the same
// numbers a part from the catalogue has (src/career.js), so the race, the wear and the picture read it like any other. No DOM here.
//
// What is worked out: the weight, from the skin's area, its thickness and the material's density (the same sum src/struct.js does backwards for a catalogue hull); how the ribs share that weight and how
// far apart they stand; what a shaft weighs. What is assumed: the thickness each material is usually used at, what the ribs weigh, how a thicker shaft drags, and every price.
import { HULL_MATS, skinArea } from './struct.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), r100 = (x) => Math.round(x / 100) * 100, say1 = (x) => (x < 10 ? x.toFixed(1) : x.toFixed(0));
/** usual: the skin a catalogue hull of it has, mm. baht: a kilogram of it. work: how slow it is to build in. mould: what has to be made first. */
export const TIMBER = [
  ['bamboo', { name: 'Bamboo', usual: 11, baht: 12, work: 0.35, mould: 0, note: 'Lashed poles. Cheap, heavy and springy.' }],
  ['ply', { name: 'Plywood', usual: 7, baht: 60, work: 0.6, mould: 0, note: 'Flat sheets and a lot of glue. The quick way.' }],
  ['teak', { name: 'Teak', usual: 9, baht: 110, work: 1, mould: 0, note: 'What longtails are made of. Strong for its weight and forgives nobody\'s wallet.' }],
  ['alu', { name: 'Aluminium', usual: 1.3, baht: 420, work: 1.5, mould: 3000, note: 'Riveted sheet. Stiff, thin, loud.' }],
  ['glass', { name: 'Fibreglass', usual: 1.7, baht: 380, work: 1.2, mould: 14000, note: 'Needs a mould, and you only want one hull out of it.' }],
  ['balsa', { name: 'Balsa sandwich', usual: 15, baht: 2200, work: 2.2, mould: 9000, note: 'Weighs nothing and dents if you look at it.' }],
  ['carbon', { name: 'Carbon', usual: 1.3, baht: 3200, work: 3, mould: 32000, note: 'The strongest thing here for its weight. The bill is the heaviest part.' }],
];
const T = Object.fromEntries(TIMBER), MATS = TIMBER.map((t) => t[0]);
export const RIBS = [['Few', 1.6, 0.78], ['Usual', 1, 0.7], ['Close', 0.7, 0.62], ['Very close', 0.5, 0.52]]; // [name, how far apart against the usual, the skin's share of the hull's weight]
export const STEELS = [['Mild steel', 400e6, 7850, 90, 1], ['Alloy steel', 700e6, 7850, 380, 1.4], ['Titanium', 900e6, 4500, 3400, 3], ['Maraging steel', 1500e6, 8000, 5200, 3.5]]; // [name, yield Pa, kg/m3, baht a kilogram, work]
export const BRONZES = [['Bronze', 250e6, 8.5, 700, 1], ['Stainless', 500e6, 7.9, 900, 1.6], ['Titanium', 900e6, 4.5, 4200, 3], ['Maraging steel', 1500e6, 8, 6500, 3.6]];

const cm = (x) => `${(x * 100).toFixed(0)} cm`, m2 = (x) => `${x.toFixed(2)} m`;
/** The dials: how many steps, what a step is worth, how it reads. d: the whole design, for the ones that depend on another. */
export const DIALS = {
  hull: { len: { name: 'Length', max: 44, of: (v) => 5 + 0.25 * v, say: m2 }, beam: { name: 'Width', max: 32, of: (v) => +(0.6 + 0.05 * v).toFixed(2), say: m2 }, side: { name: 'Height of the sides', max: 15, of: (v) => +(0.27 + 0.05 * v).toFixed(2), say: cm },
    skin: { name: 'Skin', max: 30, of: (v, d) => T[MATS[d.mat]].usual * 0.4 * Math.pow(15, v / 30), say: (x) => `${say1(x)} mm` }, ribs: { name: 'Ribs', max: 3, of: (v) => v, say: (x) => RIBS[x][0] }, mat: { max: MATS.length - 1, of: (v) => v, say: (x) => T[MATS[x]].name },
    tran: { name: 'Width of the stern', max: 16, of: (v) => +(0.2 + 0.05 * v).toFixed(2), say: (x) => `${Math.round(x * 100)}% of her width` }, rock: { name: 'Rocker', max: 15, of: (v) => +(0.02 * v - 0.04).toFixed(2), say: (x) => (x ? (x < 0 ? `hooked ${cm(-x)}` : cm(x)) : 'flat') },
    nose: { name: 'Rise of the bow', max: 20, of: (v, d) => +((0.4 + 0.1 * v) * (0.3 + 0.04 * (5 + 0.25 * d.len))).toFixed(3), say: cm }, vee: { name: 'Deadrise', max: 14, of: (v) => 2 * v, say: (x) => (x ? `${x}° V` : 'flat') } },
  shaft: { core: { name: 'Shaft', max: 35, of: (v) => 20 + 2 * v, say: (x) => `${x} mm` }, wall: { name: 'Tube', max: 10, of: (v) => +(1.6 + 0.1 * v).toFixed(1), say: (x) => `${x.toFixed(1)}× the shaft` }, long: { name: 'Longest it can be set', max: 18, of: (v) => +(2.4 + 0.2 * v).toFixed(1), say: (x) => `${x.toFixed(1)} m` },
    fair: { max: 2, of: (v) => v, say: (x) => FAIR[x][0] }, mat: { max: STEELS.length - 1, of: (v) => v, say: (x) => STEELS[x][0] } },
  prop: { blades: { name: 'Blades', max: 4, of: (v) => 2 + v, say: String }, thick: { name: 'Blade root', max: 12, of: (v) => +(0.04 + 0.005 * v).toFixed(3), say: (x) => `${(x * 100).toFixed(1)}% of the width` }, big: { name: 'Largest it can be cut', max: 19, of: (v) => +(0.12 + 0.02 * v).toFixed(2), say: cm }, pitch: { name: 'Steepest pitch', max: 14, of: (v) => +(0.2 + 0.05 * v).toFixed(2), say: m2 }, mat: { max: BRONZES.length - 1, of: (v) => v, say: (x) => BRONZES[x][0] } },
};
export const FAIR = [['Bare tube', 0.6, 0], ['Smooth sleeve', 0.45, 5000], ['Faired', 0.25, 16000]]; // [name, drag at the catalogue's thickness, baht]
/** The shape every catalogue hull has. A design that keeps it is written without it (H1), exactly as designs were before there were shapes. */
const SHAPE = { tran: 6, rock: 2, nose: 6, vee: 0 }, SHAPES = Object.keys(SHAPE), plain = (d) => SHAPES.every((k) => d[k] === SHAPE[k]);
const KEYS = { hull: ['len', 'beam', 'side', 'skin', 'ribs', 'mat'], shaft: ['core', 'wall', 'long', 'fair', 'mat'], prop: ['blades', 'thick', 'big', 'pitch', 'mat'] }, MARK = { hull: 'H1', shaft: 'S1', prop: 'P1' };
export const value = (kind, d, k) => DIALS[kind][k].of(d[k], d);
export const worded = (kind, d, k) => DIALS[kind][k].say(value(kind, d, k));

// ---- a design as a code: two letters and two digits of base 36 for each dial
export function write(kind, d) { const c = clean(kind, d), two = (k) => c[k].toString(36).toUpperCase().padStart(2, '0'), more = kind === 'hull' && !plain(c); return (more ? 'H2' : MARK[kind]) + (more ? KEYS.hull.concat(SHAPES) : KEYS[kind]).map(two).join(''); }
const clean = (kind, d) => Object.fromEntries((kind === 'hull' ? KEYS.hull.concat(SHAPES) : KEYS[kind]).map((k) => [k, d[k] === undefined && k in SHAPE ? SHAPE[k] : clamp(Math.round(+d[k]) || 0, 0, DIALS[kind][k].max)]));
export function read(kind, code) {
  let ks = KEYS[kind]; if (!ks || typeof code !== 'string' || !/^[0-9A-Z]+$/.test(code)) return null; const more = kind === 'hull' && code.startsWith('H2'); if (more) ks = ks.concat(SHAPES);
  if (code.length !== 2 + 2 * ks.length || !(more || code.startsWith(MARK[kind]))) return null; return clean(kind, Object.fromEntries(ks.map((k, i) => [k, parseInt(code.slice(2 + 2 * i, 4 + 2 * i), 36)])));
}

const near = (kind, k, want, d) => { let b = 0, far = 1e9; for (let v = 0; v <= DIALS[kind][k].max; v++) { const e = Math.abs(DIALS[kind][k].of(v, d) - want); if (e < far - 1e-12) { far = e; b = v; } } return b; };
/** The design nearest to a boat that has none: what the bench starts from. */
export function like(kind, s) {
  if (kind === 'hull') { const mat = Math.max(0, MATS.indexOf({ log: 'teak' }[s.hullMat] || s.hullMat || 'teak')), d = { mat, ribs: 1, ...SHAPE, len: near(kind, 'len', s.hullLength), beam: near(kind, 'beam', s.beam || 1.05), side: near(kind, 'side', s.freeboard || 0.42), skin: 0 };
    const L = value(kind, d, 'len'), B = value(kind, d, 'beam'), h = value(kind, d, 'side'); d.skin = near(kind, 'skin', 1000 * RIBS[1][2] * s.hullMass / (HULL_MATS[MATS[mat]].rho * area(L, B, h)), d); return d; }
  if (kind === 'shaft') { const S = s.coreS || 400e6, d = { mat: S >= 1200e6 ? 3 : S >= 800e6 ? 2 : S >= 550e6 ? 1 : 0, core: near(kind, 'core', 1000 * (s.coreD || 0.022)), wall: near(kind, 'wall', (s.tubeD || 0.05) / (s.coreD || 0.022)), fair: (s.shaftCd || 0.6) <= 0.3 ? 2 : s.shaftCd <= 0.5 ? 1 : 0, long: near(kind, 'long', Math.max(4, s.shaftLength || 0)) }; return d; }
  const S = s.propS || 300e6; return { mat: S >= 1200e6 ? 3 : S >= 800e6 ? 2 : S >= 400e6 ? 1 : 0, blades: near(kind, 'blades', s.propBlades || 3), thick: near(kind, 'thick', s.propTf || 0.06), big: near(kind, 'big', Math.max(0.3, s.propDiameter || 0)), pitch: near(kind, 'pitch', Math.max(0.4, s.propPitch || 0)) };
}

const area = (L, B, h, s) => skinArea(L, B, h, s);
/** The part a design makes. The price is for one, made once, for you: the material with what is cut away, the hours, the drawing and the mould. */
export function make(kind, d0) {
  const d = clean(kind, d0), v = (k) => value(kind, d, k), work = write(kind, d);
  if (kind === 'hull') {
    const mat = MATS[d.mat], t = T[mat], L = v('len'), B = v('beam'), h = v('side'), [rn, gap, share] = RIBS[d.ribs], sh = {}, words = [];
    if (d.tran !== SHAPE.tran) { sh.transom = v('tran'); words.push(`stern ${worded(kind, d, 'tran')}`); } if (d.rock !== SHAPE.rock) { sh.rocker = v('rock'); words.push(sh.rocker < 0 ? worded(kind, d, 'rock') : `${worded(kind, d, 'rock')} of rocker`); } if (d.nose !== SHAPE.nose) { sh.noseRise = v('nose'); words.push(`bow ${worded(kind, d, 'nose')} up`); } if (d.vee) { sh.deadrise = v('vee'); words.push(`${worded(kind, d, 'vee')} bottom`); }
    const A = area(L, B, h, sh), odd = 0.012 * v('vee') + 1.2 * Math.abs(v('rock')) + 0.02 * Math.abs(d.nose - SHAPE.nose) + 0.3 * Math.abs(v('tran') - 0.5), /* bending the wood somewhere new takes longer */ mm = v('skin'), kg = Math.max(12, Math.round(HULL_MATS[mat].rho * A * mm / 1000 / share));
    const hours = A * 1500 * t.work * (0.75 + 0.25 / gap) * (0.7 + 0.3 * Math.sqrt(mm / t.usual)) * (1 + 0.1 * Math.max(0, L - 12)) * (1 + odd), price = r100(6000 + (words.length ? 1500 : 0) + t.mould * (0.5 + L / 20) + kg * 1.5 * t.baht + hours);
    return { name: `${t.name} hull, ${L.toFixed(L % 1 ? 2 : 0)} m`, mat, hullLength: L, hullMass: kg, beam: B, freeboard: h, skinShare: share, ribGap: gap, ...sh, price, work, note: `Made to measure. ${say1(mm)} mm skin, ${rn.toLowerCase()} ribs, sides ${cm(h)} high${words.length ? ', ' + words.join(', ') : ''}.` };
  }
  if (kind === 'shaft') {
    const [mn, S, rho, baht, wk] = STEELS[d.mat], core = v('core') / 1000, tube = Math.max(0.04, +(core * v('wall')).toFixed(3)), K = 0.88, long = v('long'), A = Math.PI / 4 * (core * core + tube * tube * (1 - K * K)), kg = rho * A * long, [fn, cd, fb] = FAIR[d.fair];
    /* the catalogue's shafts are weighed with the boat's engine already (about 25 kg of steel); only what is more than that is added */
    return { name: `${mn} shaft, ${v('core')} mm`, coreD: core, coreS: S, tubeD: tube, tubeK: K, tubeS: Math.min(S, 900e6), tubeE: d.mat === 2 ? 110e9 : 200e9, tubeRho: rho, shaftCd: +clamp(cd * (0.4 + 0.6 * tube / 0.05), 0.14, 1).toFixed(3), mass: Math.max(0, Math.round(kg - 25)), lenMin: 1.8, lenMax: long,
      price: r100(3500 + kg * 1.6 * baht + 2600 * wk * long * (0.6 + core * 14) + fb * (0.5 + tube * 8)), work, note: `Made to measure. A ${Math.round(tube * 1000)} mm tube, ${fn.toLowerCase()}, ${kg.toFixed(0)} kg of it.` };
  }
  const [mn, S, rho, baht, wk] = BRONZES[d.mat], n = v('blades'), tf = v('thick'), big = v('big'), pm = v('pitch'), kg = rho * 1000 * 0.7 * Math.PI / 4 * big * big * tf * big * 0.45 + 0.4;
  return { name: `${mn} ${['two', 'three', 'four', 'five', 'six'][d.blades]}-blade`, blades: n, propS: S, propTf: tf, dMin: 0.12, dMax: big, pMax: pm, inertia: +(0.004 + kg * big * big * 0.09).toFixed(4), price: r100(2500 + kg * 2.2 * baht + 2400 * wk * n * (0.5 + big * 2) * (0.8 + pm)), work, note: `Made to measure, up to ${cm(big)} across and ${pm.toFixed(2)} m of pitch.` };
}
const FORM = ['transom', 'rocker', 'noseRise', 'deadrise'];
/** What goes on a spec for the race to read, for a hull made to measure. A catalogue hull has none of these and is raced exactly as it always was. */
export const hullExtras = (h) => (h.work ? { freeboard: h.freeboard, skinShare: h.skinShare, ribGap: h.ribGap, ...Object.fromEntries(FORM.filter((k) => h[k] !== undefined).map((k) => [k, h[k]])), hullWork: h.work } : {});
/** A part made to measure put onto a boat that is only a sheet of numbers (free-build, or a career boat being looked at). The same numbers the career's buildSpec arrives at. */
export function onto(s, kind, work) {
  const d = read(kind, work); if (!d) return s; const p = make(kind, d);
  if (kind === 'hull') { off(s, 'hull'); Object.assign(s, { hullLength: p.hullLength, hullMass: Math.round(p.hullMass * (s.extras && s.extras.strip ? 0.85 : 1)), beam: p.beam, hullMat: p.mat, hullWear: 0, skinWear: 0 }, hullExtras(p)); delete s.hullId; }
  else if (kind === 'shaft') { s.engineMass += p.mass - (s.shaftMass || 0); for (const k of ['coreD', 'coreS', 'tubeD', 'tubeK', 'tubeS', 'tubeE', 'tubeRho', 'shaftCd']) s[k] = p[k]; s.shaftLength = clamp(s.shaftLength, p.lenMin, p.lenMax); s.shaftWork = work; s.shaftMass = p.mass; s.shaftWear = 0; delete s.shaftId; }
  else { s.inertia = +Math.max(0.004, s.inertia + p.inertia - (s.propInertia || 0)).toFixed(4); Object.assign(s, { propBlades: p.blades, propS: p.propS, propTf: p.propTf, propInertia: p.inertia, propDiameter: clamp(s.propDiameter, p.dMin, p.dMax), propPitch: clamp(s.propPitch, 0.08, p.pMax), propWork: work, propWear: 0 }); delete s.propId; }
  return s;
}
/** Take back what only a part made to measure has, when an ordinary one goes on instead. */
export function off(s, kind) { if (kind === 'hull') for (const k of ['freeboard', 'skinShare', 'ribGap', 'hullWork', ...FORM]) delete s[k]; else if (kind === 'shaft') { s.engineMass -= s.shaftMass || 0; delete s.shaftMass; delete s.shaftWork; } else if (kind === 'prop') delete s.propWork; return s; }
/** Something nobody asked for. */
export function daft(rnd) { const d = Object.fromEntries(KEYS.hull.concat(SHAPES).map((k) => [k, Math.floor(rnd() * (DIALS.hull[k].max + 1))])); d.ribs = Math.floor(rnd() * 4); return d; }

// ---- where the weight goes: free to move, like the engine. The driver's place is metres ahead of the engine; the sand is kilograms, and how far along her it lies.
export const LOAD = { seatAt: { name: 'Driver, ahead of the engine', min: 1.25, max: 8, step: 0.25, usual: 1.25, say: (x) => `${x.toFixed(2)} m` }, ballast: { name: 'Bags of sand', min: 0, max: 200, step: 5, usual: 0, say: (x) => (x ? `${x} kg` : 'none') }, ballastAt: { name: 'Sand, from the stern', min: 0.04, max: 0.96, step: 0.02, usual: 0.6, say: (x) => `${Math.round(x * 100)}%` } };
/** What of it is not as usual, from a set-up or a boat's sheet; nothing at all for a boat nobody has touched. */
export function loadOf(o) { const out = {}, v = (k) => { const L = LOAD[k], x = o && Number.isFinite(+o[k]) && o[k] !== null ? +o[k] : L.usual; return +clamp(x, L.min, L.max).toFixed(2); }; if (v('seatAt') > LOAD.seatAt.usual) out.seatAt = v('seatAt'); if (v('ballast') > 0) { out.ballast = v('ballast'); out.ballastAt = v('ballastAt'); } return out; }
export function loadOnto(s, o) { for (const k of Object.keys(LOAD)) delete s[k]; return Object.assign(s, loadOf(o)); }
/** The same in words, for a slip or a comparison: [what, how it is]. */
export function loadWords(o) { const l = loadOf(o); return [['Driver sits', `${LOAD.seatAt.say(l.seatAt || 1.25)} ahead of the engine`, !!l.seatAt], ['Sand aboard', l.ballast ? `${LOAD.ballast.say(l.ballast)}, ${LOAD.ballastAt.say(l.ballastAt)} from the stern` : 'none', !!l.ballast]]; }
