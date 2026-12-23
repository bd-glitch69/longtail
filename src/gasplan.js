// What src/gasengine.js needs to know about an engine: the sizes of everything the gas goes through, read off the engine and the exhaust as they were built in the garage.
// Bore, stroke, cylinders, firing order and the pipes are the game's own. Valve sizes, valve timing, squeeze, plenum and gas heat are ordinary figures for an engine of the kind, chosen and not measured.
import { whole, exhaustOf, firing, recipeOf } from './engine-mods.js';
import { DIALS, TIPS, METALS, groups, port, headLen } from './pipework.js';
const val = (k, i) => DIALS[k].of(i), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** The end of a pipe d metres wide, as lengths of pipe: [metres, width in, width out]. z: the size it was made. */
function tip(k, d, z) {
  switch (k) {
    case 'mega': return [[0.42 * z, d, d * (1 + 1.3 * Math.sqrt(z))]];
    case 'cone': return [[0.34 * z, d, d * (1 + 1.1 * Math.sqrt(z))], [0.09 * z, d * (1 + 1.1 * Math.sqrt(z)), d * 1.15]];
    case 'horn': return [[0.3 * z, d, d * 1.3], [0.22 * z, d * 1.3, d * 2], [0.12 * z, d * 2, d * (2.6 + z)]];
    case 'can': return [[0.03, d, d * 2.6], [0.24 * z, d * 2.6, d * 2.6], [0.03, d * 2.6, d * 0.9], [0.06, d * 0.9, d * 0.9], [0.03, d * 0.9, d * 2.4], [0.16 * z, d * 2.4, d * 2.4], [0.03, d * 2.4, d * 0.8], [0.1, d * 0.8, d * 0.8]];
    case 'chamber': return [[0.3 * z, d, d * 2.7], [0.14 * z, d * 2.7, d * 2.7], [0.18 * z, d * 2.7, d * 0.62], [0.2, d * 0.62, d * 0.62]];
    case 'fish': return [[0.2 * z, d, d * 1.25]];
    case 'pig': return [[0.9 * z, d, d * 1.05]];
    default: return [];
  }
}
/** id, mods: the engine. cfg: what resolveAcousticConfig made of it. */
export function gasPlan(id, mods, cfg) {
  const w = whole(id, mods), r = recipeOf(id), x = exhaustOf(id, mods), D = x.d, f = firing(id, mods), oil = cfg.combustion === 'diesel', N = cfg.cyl, bore = w.bore / 1000, stroke = w.stroke / 1000, P = port(w) / 1000, G = groups(D.join, w), po = clamp(cfg.portOverlap, 0, 1.3), peak = clamp(cfg.camPeakiness, 0, 1.3), multi = mods && mods.head === 'multi';
  const headers = [], runners = [], gr = [], tails = [], two = w.lay === 'vee' || w.lay === 'flat' || w.lay === 'w', lap = 14 + 62 * po, late = 48 + 26 * peak, b2 = bore * bore;
  for (let e = 0; e < w.pair; e++) {
    for (let i = 0; i < w.n; i++) { const h = D.h[i], d = P * clamp(val('dia', h.dia), 0.5, 1.9); headers.push({ prof: [[0.05, P * 0.95, d], [Math.max(0.08, headLen(h.len, w)), d, d]], rough: 1 + 12 * METALS[h.mat].rough + 2 * Math.abs(val('bend', h.bend)) }); }
    G.forEach((g, j) => { const at = gr.length; gr.push(g.map((i) => i + e * w.n)); for (const o of D.o.slice(j * D.split, (j + 1) * D.split)) { const d = P * val('dia', o.dia), t = TIPS[o.tip]; tails.push({ g: at, bank: w.pair > 1 ? e % 2 : two ? g[0] % 2 : 0, prof: [[Math.max(0.05, val('rise', o.rise) / 225 + 0.08), d, d], ...tip(t.k, d, val('size', o.size))], rough: 1 + 12 * METALS[D.mat].rough + 3 * Math.abs(val('kink', o.kink)) / 180 + 5 * Math.max(0, t.r) }); } });
  }
  const it = w.intake, open = !oil && !(cfg.boostBar > 0.02) && (it === 'stacks' || it === 'slide'), long = { one: 0.24, long: 0.52, stacks: 0.26, slide: 0.2 }[it] || 0.34, ri = bore * 0.42 * (it === 'one' ? 0.8 : 1);
  for (let i = 0; i < N; i++) runners.push({ prof: open ? [[long * 0.8, ri, ri * 1.05], [long * 0.2, ri * 1.05, ri * 1.6]] : [[long, ri, ri * 1.1]] });
  // a rotor has three chambers, each going round its four strokes at two thirds of the shaft's speed; they share one port, so the pipe from it is counted as part of what follows
  const rot = w.kind === 'R', st2 = w.kind === '2', dt2 = w.kind === 'T'; let ang = cfg.angles.slice(0, N), cyc = cfg.cycleDeg, gear = 1;
  if (rot) { const A = [], H = [], U = [], g3 = gr.map((g) => g.flatMap((i) => [i * 3, i * 3 + 1, i * 3 + 2])); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { A.push((ang[i] * 2 / 3 + 240 * k) % 720); H.push({ prof: [[0.09, P, P]], rough: 1 }); U.push(runners[i]); } for (const t of tails) { const i = gr[t.g][0]; t.prof.unshift([headers[i].prof[1][0], headers[i].prof[1][1], headers[i].prof[1][2]]); } ang = A; cyc = 720; gear = 2 / 3; headers.splice(0, headers.length, ...H); runners.splice(0, runners.length, ...U); gr.splice(0, gr.length, ...g3); }
  const M = ang.length, time = st2 ? [96, 264, 118, 242] : dt2 ? [96, 236, 132, 228] : rot ? [118, 392 + 10 * po, 340 - 20 * po, 592] : [180 - (oil ? 48 : 46 + 22 * peak), 360 + lap * 0.5, 360 - lap * 0.5, 540 + (oil ? 38 : late)];
  let h = (cfg.unit >>> 0) || 1; const dice = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return (h & 0xffffff) / 0x1000000 * 2 - 1; };
  const Vd = rot ? w.each * 1e-6 : Math.PI / 4 * b2 * stroke, all = Vd * M * (rot ? 2 / 3 : st2 || dt2 ? 2 : 1), bR = rot ? Math.cbrt(Vd * 4 / Math.PI) : bore, sR = rot ? bR : stroke, a2 = rot ? bR * bR * 1.4 : st2 ? b2 * 1.5 : dt2 ? b2 * 1.4 : b2, hz = cfg.headHz || 1250, cr = { low: 7.8, high: 11.5, dome: 13 }[mods && mods.pist] || (oil ? 18 : 9.6);
  // lights: kg of unburnt mixture in the pipe before it can go off, about a missed bang's worth
  return {
    kind: w.kind, cycle: cyc, gear, angles: ang, bore: bR, stroke: sR, cr: st2 ? 8 : cr, caseV: Vd * 2.6 + Vd / 7, reed: 0.11 * b2, blown: dt2 ? 0.3 : 0, turb: cfg.turbineDamp > 0 ? 0.6 + 2 * cfg.turbineDamp : 0, lights: oil ? Infinity : (st2 ? 1.6 : 0.4) * Vd / clamp(cfg.overrunPop, 0.1, 1.6), diesel: oil, redline: cfg.redline, boosted: cfg.boostBar > 0.02, J: Math.max(0.05, cfg.inertia) + 0.05,
    evo: time[0], evc: time[1], ivo: time[2], ivc: time[3], Ae: 0.085 * a2 * (multi ? 1.3 : 1), Ai: 0.112 * a2 * (multi ? 1.3 : 1),
    spark: oil ? 13 : 10, burn: 62 - 10 * clamp(cfg.sharpness, 0, 1.4), lag: 4, limp: 0.36, heat: 2.55e6, fuel: 1.15 * Vd * 1.15 / 22 * 43e6, Tex: 850, // J for each kg of mixture; and for a diesel, J in a full squirt
    aHead: oil ? 515 : 585, aTail: oil ? 475 : 535, headers, tails, groups: gr, runners, open, box: Math.max(0.0004, all * 0.9), idleA: 0.0135 * all * (1 + 0.6 * po), fullA: all * cfg.redline / 120 / (0.33 * 343),
    slap: rot ? 0 : 0.02 * (cfg.forgedSlap ? 1.8 : 1), hiss: 0.35, trim: Array.from({ length: M }, () => 1 + 0.035 * dice()),
    modes: [[hz * 0.42, 0.008, 1], [hz * 0.71, 0.006, 0.9], [hz * 1.13, 0.0045, 0.8], [hz * 1.72, 0.003, 0.6], [hz * 2.6, 0.002, 0.4]],
  };
}
/** The same config with a plan in it, so that src/audio-dsp.js simulates the engine and does not draw it. As it was, for an engine nobody has the sizes of. */
export function withGas(cfg, mods) { return recipeOf(cfg.engineId) ? Object.assign({}, cfg, { gas: gasPlan(cfg.engineId, mods, cfg) }) : cfg; }
