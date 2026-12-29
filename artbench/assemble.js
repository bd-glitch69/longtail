// LONG-TAIL Art Bench v2 — Full Tier 1 + Tier 2 + Tier 3 Engine Assembler.
// mech decides geometry, layout, ports, and visible mods; dress decides finishes, hoses, lettering, wear.
// Dedicated renderers for: inline/vee, flat/boxer, rotary, radial, and coupled (pair=2/3) engines!
import { installNose, installWheel } from './compressor.js';
import { installBelt, installFan, installFly } from './drives.js';
import { coolKind, whole, recipeOf } from '../src/engine-mods.js';
import { plan, read } from '../src/pipework.js';
import { isDiesel } from '../src/cycle.js';
import { Layer, exhaust, movePipes } from './pipes.js';
import { Sheet, cleanText, curve, finish, hang, hex, hose, letters, tip, mouth, textWide, wear } from './kit.js';

export const BIG = [448, 304], FLOOR = 266;
export const PLAIN = {
  block: 'paint#6a7078', head: 'cast', cover: 'steel', exhaust: 'steel',
  turbo: 'cast', intake: 'steel', fly: 'cast', own: 'paint#6a7078',
  fit: 'steel', trim: 'brass', plate: 'matte#23262d', gearbox: 'cast',
};
const HOSES = {
  water: { kind: 'rubber', end: 'clamp', r: 4.5, slack: 0.35 },
  boost: { kind: 'rubber', end: 'clamp', r: 6.0, slack: 0 },
  fuel: { kind: 'rubber', r: 1.8, slack: 0.6 },
  oil: { kind: 'rubber', r: 1.6, slack: 0.45 },
  lead: { kind: 'lead', colour: '#24262e', r: 1.2, slack: 0.15 },
};

const FUEL_MAP = {
  gas: 'fuel-gas', moon: 'fuel-moon', meth: 'fuel-meth', nitro: 'fuel-nitro',
  castor: 'fuel-castor', fryer: 'fuel-fryer', propane: 'fuel-propane',
};
const GBOX_MAP = {
  tractor: 'gearbox-tractor', chain: 'gearbox-chain', bike: 'gearbox-bike',
  step: 'gearbox-step', quick: 'gearbox-quick', mag: 'gearbox-mag',
};

const on = (p, x, y, k, flip = false) => {
  const pt = (p && p.ports && p.ports[k]) || [p.w >> 1, p.h >> 1];
  return [x + (flip ? p.w - 1 - pt[0] : pt[0]), y + pt[1]];
};

// ---- an exhaust made by hand (pipes.js). null when she has one out of the shop, which is drawn further down as it always was.
function madeExhaust(sh, look, m, D, site) {
  const d = m.exh && !(m.race && m.kind === '2' && m.exh === 'chamber') ? read(m.exh, m) : (m.race && m.kind === '2') || (m.kind === 'R' && !m.exh) ? plan('', m) /* the fat pipes a race two-stroke comes with, and the rotary's one pipe and its silencer, drawn as they are heard */ : null; if (!d) return null;
  const x = exhaust(d, m, Object.assign({ low: FLOOR - 6 }, site), D, look.seed || 1), L = new Layer(sh, x.box); sh.tips = x.tips; sh.pipes = x.pipes;
  return { back: () => x.back.forEach((f) => f(L)), front: () => x.front.forEach((f) => f(L)), done: () => L.done() };
}
const middleOf = (P, g) => g.reduce((n, i) => n + P[i].x, 0) / g.length;

// ---- forced air, whatever the engine is shaped like. look.turbo: none, small, big, compound (a small one feeding a big one), charger (a belt-driven blower), nitrous (three little bottles)
/** The jet is painted blowing to the right. On a boat that would be into her own engine, so it is turned round: it takes its gas from below and blows out behind. */
const TURNED = new WeakMap();
function jetOf(p) { let q = TURNED.get(p); if (q) return q; const d = new Uint8ClampedArray(p.d.length); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const j = (y * p.w + x) * 4; d.set(p.d.subarray(j, j + 4), (y * p.w + p.w - 1 - x) * 4); }
  q = Object.assign({}, p, { d, ports: { out: [p.w - 1 - 32, 8], hot: [38, 46], in: [p.w - 7, 30], oil: [44, 14] }, wheel: Object.assign({}, p.wheel, { cx: p.w - 1 - p.wheel.cx }), nozzle: [1, 30] }); TURNED.set(p, q); return q; }
const airOf = (look, P) => { const t = look.turbo || 'none', plain = t === 'none' || t === 'charger' || t === 'nitrous';
  const own = !!(recipeOf(look.id) || {}).blower; /* a blower that came with the engine is there whatever else is, and one from the shop stands on top of it */
  return { twice: own && t === 'charger', blower: own || t === 'charger' ? P[(!own && look.turboPiece) || 'turbo-charger'] : null, over: own && t === 'charger' ? P[look.turboPiece || 'turbo-charger'] : null, turbo: plain ? null : look.turboPiece === 'turbo-jet' ? jetOf(P['turbo-jet']) : P[look.turboPiece || (t === 'small' ? 'turbo-small' : 'turbo-big')], second: t === 'compound' ? P['turbo-small'] : null, gas: t === 'nitrous' }; };
const turboSkin = (D) => ({ main: D.turbo, fit: D.turboWheel || D.fit, trim: D.turboHot || 'cast', mark: D.plate });
/** A turbo at x, y with its pipe to the open air and, for a pair, the small one under it. The exhaust has been brought to its hot side already. */
function hangTurbo(sh, air, D, H, E, x, y, own) {
  const t = air.turbo, [hx, hy] = on(t, x, y, 'hot'), down = curve([[hx - 3, hy - 22], [hx + 2, y - 6], [hx - 14, y - 30], [hx - 46, y - 42]]);
  if (t.nozzle) tip(sh, x + t.nozzle[0], y + t.nozzle[1], -1, 0); else if (!own) { sh.tube(down, 8, (s, u, l) => E(s, 0.25 + u * 0.75, l | 0, 3), { tag: 4 }); mouth(sh, down, 8); }
  if (air.second) secondTurbo(sh, air, D, H, E, x, y);
  sh.piece(t, x, y, turboSkin(D)); installWheel(sh, t, x, y, D);
}
function secondTurbo(sh, air, D, H, E, x, y) {
  const s = air.second, X = x - 26, Y = y + 63, [hx, hy] = on(air.turbo, x, y, 'hot'), [ax, ay] = on(s, X, Y, 'hot');
  sh.tube(curve([[hx, hy], [hx - 2, hy + 14], [ax + 6, ay + 2], [ax, ay]]), 4.5, (q, u, l) => E(q, u, l | 0, 3), { tag: 4 });
  sh.piece(s, X, Y, turboSkin(D)); installWheel(sh, s, X, Y, D);
  hose(sh, [...on(s, X, Y, 'out'), -0.6, -1], [...on(air.turbo, x, y, 'in'), -1, 0.3], Object.assign({}, H('boost'), { r: 4.5 }));
}
/** From the turbo or blower to the engine, by way of the cooler if there is one, which stands at ix, iy. */
function pipeBoost(sh, look, P, D, w, H, from, to, ix, iy) {
  const ic = look.intercooler && P.intercooler; if (!ic) { hose(sh, from, to, H('boost')); return; }
  sh.piece(ic, ix, iy, w('fit', { main: 'steel' })); hose(sh, from, [...on(ic, ix, iy, 'in'), -0.4, -1], H('boost')); hose(sh, [...on(ic, ix, iy, 'out'), 0.4, -1], to, H('boost'));
}
/** A Roots blower at x, y, with its belt down to the crank at cx, cy. */
function hangBlower(sh, sc, D, w, x, y, cx, cy, over) {
  if (over) sh.piece(over, x + 3, y - sc.h + 7, w('turbo', { main: D.turbo || 'chrome', mark: D.plate }));
  sh.piece(sc, x, y, w('turbo', { main: D.blower || D.turbo || 'chrome', mark: D.plate }));
  installBelt(sh, { x: cx, y: cy, r: 9 }, { x: x + 6, y: y + (sc.ports.in[0] > 30 ? 16 : 20), r: 6 }, D.fit); // the twin-screw's nose is higher up
}
/** The flywheel, with its corner at x, y. */
function hangFly(sh, p, x, y, skin) { sh.piece(p, x, y, skin, { flip: true }); const barn = p.w > 20; installFly(sh, p, x, y, barn ? 3 : 2, barn ? 6 : 6); }
/** A gearbox, with its corner at x, y. The step-up drive is a belt round two pulleys, so it is drawn the way the blower's is, and turns. */
function hangBox(sh, look, p, x, y, skin, fit) {
  if (look.gearbox !== 'step') { sh.piece(p, x, y, skin); return; }
  const q = finish(skin.main), a = [x + 9, y + 20, 7], b = [x + 27, y + 20, 10]; // the plate it is bolted to
  for (let v = -11; v <= 11; v++) for (let u = -7; u <= 28; u++) { const t = Math.max(0, Math.min(1, u / 18)), d = Math.hypot(u - 18 * t, v) - (a[2] + (b[2] - a[2]) * t); if (d <= 0) sh.put(a[0] + u, a[1] + v, d > -1 ? [18, 16, 24] : q(v < -4 ? 5 : v > 4 ? 2 : 3, t, x + u, y + v)); }
  installBelt(sh, { x: b[0], y: b[1], r: 7 }, { x: a[0], y: a[1], r: 4 }, fit);
}
// ---- the cooling: a bay in front of the engine. Only what has been bolted on is drawn; a fan or a shroud needs a radiator to stand behind, so that comes with it
function bayOf(look, P) {
  const M = look.mods || {}, air = coolKind(look.id, look.mods); if ((look.linked && look.through) || !(M.rad || M.pump || M.fan || M.duct || M.oil)) return null;
  const rad = air || !(M.rad || M.fan || M.duct) ? null : P[M.rad === 'big' ? 'cool-radiator-big' : 'cool-radiator'], fan = M.fan ? P[M.fan === 'crank' ? 'cool-fan-bus' : 'cool-fan-electric'] : null, twin = rad && M.rad === 'twin' ? 24 : 0;
  const body = rad ? rad.w + twin : fan ? fan.w : M.duct ? 60 : 0, wide = Math.max(body, rad && fan ? fan.w + 6 : 0), oil = M.oil ? 44 : 0; return { M, rad, fan, twin, wide, oil, pump: M.pump && !air ? P['cool-pump'] : null, room: (rad ? 26 : 8) + wide + oil + (M.pump && !wide ? 22 : 0) };
}
/** x: where the bay begins. hot, low: where the water leaves the engine and comes back. floor: what it all stands on. */
function hangBay(sh, B, P, D, w, H, x, hot, low, floor) {
  const steel = finish('steel'), foot = (a, y) => sh.tube([[a, y], [a, floor - 1]], 1.6, (s) => steel(s), { tag: 9 }), skin = w('fit', { main: 'cast', trim: 'brass' }), M = B.M, X = x + (B.rad ? 26 : 8); let cx = X + (B.wide >> 1), cy = floor - 44, top = floor - 70;
  const pump = B.pump ? [low[0] - 6, low[1] - 12] : null, back = pump ? [...on(B.pump, pump[0], pump[1], 'out'), 1, 0.1] : [...low, 1, 0.2], up = pump ? [...on(B.pump, pump[0], pump[1], 'top'), 0.1, -1] : null;
  if (B.oil) { const q = P['cool-oil'], a = X + B.wide + 4; for (const k of M.oil === 'two' ? [1, 0] : [0]) { const b = floor - q.h - 8 - k * 34; if (!k) { foot(a + 6, b + 24); foot(a + 34, b + 24); } hose(sh, [low[0] - 2, low[1] + 10, 1, 0.5], [...on(q, a, b, 'in'), 0, -1], Object.assign({}, H('oil'), { r: 1.7, slack: 0.12 })); sh.piece(q, a, b, w('fit', { main: 'black', trim: 'brass' })); } }
  if (B.rad) { const r = B.rad, y = floor - r.h - 7; for (const k of B.twin ? [1, 0] : [0]) { const a = X + k * B.twin, b = y - k * 9; foot(a + 16, b + r.h - 2); foot(a + r.w - 6, b + r.h - 2); sh.piece(r, a, b, skin, { dark: k ? 2 : 0, tag: 5 }); }
    hose(sh, [...hot, 1, -0.4], [...on(r, X, y, 'top'), -1, 0], Object.assign({}, H('water', 0), { r: 3.6 })); hose(sh, back, [...on(r, X, y, 'low'), -1, 0], Object.assign({}, H('water', 1), { r: 3.6 })); if (up) hose(sh, up, [low[0] - 16, low[1] - 22, 0.4, -1], Object.assign({}, H('water', 0), { r: 3 }));
    cx = X + Math.round(r.w * 0.57); cy = y + Math.round(r.h * 0.53); top = y; }
  else if (B.wide) { const y = floor - (B.fan ? B.fan.h : 64) - 6; cy = y + (B.fan ? B.fan.h >> 1 : 32); top = y; foot(cx - 14, cy + 14); foot(cx + 14, cy + 14); }
  if (M.duct === 'tin') sh.piece(P['cool-shroud'], cx - 30, cy - 32, w('fit', { main: 'galv' }));
  if (B.fan) { const bus = M.fan === 'crank'; installFan(sh, cx, cy, bus ? 27 : 20, bus ? 6 : 5, bus ? 0.8 : 0, bus ? 'cast' : 'black'); sh.piece(B.fan, cx - (B.fan.w >> 1), cy - (B.fan.h >> 1), w('fit', { main: bus ? 'cast' : 'black' })); }
  if (M.duct === 'scoop') { const s = P['cool-scoop'], a = cx - 24, b = B.rad || B.fan ? top - s.h + 6 : floor - 84; if (!B.rad && !B.fan) { foot(a + 12, b + 28); foot(a + 34, b + 24); } sh.piece(s, a, b, w('fit', { main: D.tank || D.block })); }
  if (B.pump) { if (!B.rad) hose(sh, back, [low[0] - 14, low[1] - 24, 0.8, -0.4], Object.assign({}, H('water', 1), { r: 3 })); sh.piece(B.pump, pump[0], pump[1], w('fit', { main: M.pump === 'elec' ? 'anodised#2f7fd8' : 'cast' })); }
}
/** Three whipped-cream bottles strapped along the bottom of the engine, with a line to the intake. */
function hangBottles(sh, D, H) {
  const x = Math.round((sh.drive[0] + sh.drive[1]) / 2) - 28, y = FLOOR - 13, tin = finish(D.turbo && D.turbo !== 'cast' ? D.turbo : 'chrome'), neck = finish('brass');
  if (sh.inlet) hose(sh, [x + 56, y, 1, 0.1], sh.inlet, Object.assign({}, H('fuel', 0), { kind: 'braided', colour: '#3ab4ff', r: 1.7, slack: 0.3 }));
  for (let i = 0; i < 3; i++) { const a = x + i * 19; sh.tube([[a, y], [a + 10, y]], 4.6, (s, u) => tin(s, u), { tag: 9 }); sh.tube([[a + 14, y], [a + 16, y]], 1.6, (s) => neck(s), { tag: 9 }); sh.tube([[a + 5, y - 5], [a + 5, y + 5]], 0.8, (s) => finish('black')(s), { tag: 9 }); }
}

function drawLetteringAndDecor(sh, D, look, x0, wide, bx, row, cover, coverY, caseY, baseH, isDiesel, pitch) {
  const t = cleanText(D.text, 16);
  const f = cover && cover.face;
  if (t && f) {
    const lean = D.lean ? 0.35 : 0;
    const X = bx + f[0];
    const Wd = Math.max(16, (isDiesel ? Math.min(row, pitch * 2) : row) - f[0] * 2);
    const z = Math.max(1, Math.min(2, Math.floor(Wd / (textWide(t, 1, lean) + 2)), Math.floor(f[2] / 5)));
    const tw = textWide(t, z, lean);
    const ink = D.textFinish ? finish(D.textFinish) : (D.ink || '#ffffff');
    const tx = Math.max(X + 1, Math.round(X + (Wd - tw) / 2));
    const ty = coverY + f[1] + Math.floor((f[2] - 5 * z) / 2);
    letters(sh, t, tx, ty, ink, { z, lean, edge: D.edge || null });
  }
  for (const st of D.stickers || []) {
    const s = cleanText(st.t, 10);
    const X = Math.max(2, Math.min(sh.w - textWide(s) - 10, Math.round(x0 + (wide - 10) * st.x)));
    const Y = Math.max(2, Math.min(sh.h - 14, Math.round(caseY + (baseH - 14) * st.y)));
    const W = textWide(s) + 6, bg = hex(st.bg);
    for (let b = 0; b < 11; b++) for (let a = 0; a < W; a++) {
      if ((a === 0 || a === W - 1) && (b === 0 || b === 10)) continue;
      sh.put(X + a, Y + b, (b === 0 || b === 10 || a === 0 || a === W - 1) ? bg.map((q) => q * 0.55) : bg, 8);
    }
    letters(sh, s, X + 3, Y + 3, st.ink);
  }
  if (D.wear) wear(sh, D.wear, look.seed || 1);
  for (const q of D.repairs || []) {
    const X = Math.max(2, Math.min(sh.w - 28, Math.round(x0 + wide * q.x)));
    const Y = Math.max(2, Math.min(sh.h - 18, Math.round(caseY - 26 + (baseH + 26) * q.y)));
    if (q.k === 'plate') {
      const c = finish(q.f || 'steel');
      for (let b = 0; b < 15; b++) for (let a = 0; a < 23; a++) {
        const edge = !a || !b || a === 22 || b === 14;
        sh.put(X + a, Y + b, c(edge ? 0 : b === 1 ? 6 : a === 1 ? 5 : 4, 0, a, b), 8);
      }
      for (const [a, b] of [[3, 3], [19, 3], [3, 11], [19, 11]]) {
        sh.put(X + a, Y + b, [240, 240, 235], 8);
        sh.put(X + a + 1, Y + b + 1, [30, 28, 34], 8);
      }
    } else if (q.k === 'weld') {
      for (let i = 0; i < 26; i++) {
        const y = Y + Math.round(Math.sin(i * 0.5) * 1.4);
        for (let b = -1; b < 3; b++) sh.put(X + i, y + b, b === 2 ? [40, 34, 40] : i % 3 === 0 ? [232, 222, 200] : i % 3 === 1 ? [150, 132, 150] : [104, 96, 120], 8);
      }
    } else if (q.k === 'wire') {
      // Drawn neatly like twisted mechanic's safety wire wrapping a bracket!
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i < 18; i++) {
          const wy = Y + k * 3 + Math.round(Math.sin(i * 0.55 + k) * 1.2);
          sh.put(X + i, wy, i % 3 ? [204, 186, 138] : [86, 70, 48], 8);
        }
      }
    }
  }
}

function assembleRotary(look, P, m, D, w, H) {
  const n = Math.max(1, Math.min(4, m.n));
  const pitch = 52, row = n * pitch;
  const air = airOf(look, P), cool = (air.turbo || air.blower) && look.intercooler;
  const B = bayOf(look, P), roomL = 130 + (air.turbo ? 40 : 0) + (air.second ? 40 : 0), roomR = 130 + (cool ? 50 : 0) + (B ? B.room + 14 : 0);
  const WIDE = Math.max(BIG[0], row + roomL + roomR);
  const sh = new Sheet(WIDE, BIG[1]);
  const x0 = Math.round((WIDE - row - roomL - roomR) / 2) + roomL;
  const base = P['case-rotary'], rotor = P['barrel-rotor'], front = P['own-rotary'];
  const caseY = FLOOR - base.h;
  sh.drive = [x0,x0+row,FLOOR-26];
  const rotY = caseY - rotor.h + 14;
  const fly = look.mods && look.mods.fly === 'none' ? null : P[look.mods && look.mods.fly === 'barn' ? 'fly-barn' : 'fly-stock'];
  const gbox = look.gearbox && GBOX_MAP[look.gearbox] ? P[GBOX_MAP[look.gearbox]] : null;
  const E = finish(D.exhaust), pipe = (pts, r) => sh.tube(curve(pts), r, (s, u, l) => E(s, u, l | 0, 3), { tag: 4 });

  const X = (() => { const T = air.turbo ? { x: x0 - 92, y: rotY - 34 } : null, all = Math.max(n, m.n), ports = Array.from({ length: all }, (_, i) => { const [x, y] = on(rotor, x0 + i * pitch * n / all, rotY, 'exh'); return { x, y, n: [-0.4, 0.92] }; }), low = caseY + 2, h = T && on(air.turbo, T.x, T.y, 'hot');
    return madeExhaust(sh, look, m, D, { ports, row, r: 5.2, drop: [-26, 6], hub: (g) => [middleOf(ports, g) - 16, caseY + 8], air: T && { at: [h[0] - 2, T.y - 24], from: [h[0] - 3, h[1] - 22], into: (i) => { const { x, y } = ports[i], k = (all - 1 - i) * n / all; return [[x, y], [x - 6, y + 9], [x - 22, low - k * 3], [x0 + 2, low - 6 - k * 3], [h[0] + 12 - k * 2, h[1] + 12], h]; } } }); })();
  // Tank on right
  if (D.tank !== false) {
    const tName = (look.mods && FUEL_MAP[look.mods.fuel]) || 'tank-fuel';
    const tank = P[tName] || P['tank-fuel'];
    const tx = WIDE - tank.w - 14, ty = FLOOR - tank.h - (look.linked ? 62 : 0);
    sh.piece(tank, tx, ty, w('tank', { main: D.tank || D.block }));
    if (look.linked) bracket(sh, x0 + row + 4, caseY + 3, tx, ty + tank.h, tank.w);
    hose(sh, [...on(tank, tx, ty, 'out'), 0, -1], [x0 + row - 10, rotY + 8, 0.3, -0.5], H('fuel', 0));
  }

  // Gearbox & flywheel on left
  if (fly) hangFly(sh, fly, x0 - fly.w + 2, FLOOR - 26 - Math.round(fly.h / 2), w('fly'));
  else sh.tube([[x0 - 6, FLOOR - 28], [x0 + 2, FLOOR - 28]], 6, (s) => finish('steel')(s), { tag: 9 });
  if (gbox) sh.tube([[x0 - (fly ? fly.w : 6) - 12, FLOOR - 26], [x0 + 2, FLOOR - 26]], 4.5, (s) => finish('steel')(s), { tag: 9 });
  if (gbox) hangBox(sh, look, gbox, x0 - (fly ? fly.w : 6) - gbox.w + 2, FLOOR - 26 - Math.round(gbox.h / 2), w('gearbox', { main: D.gearbox || 'cast' }), D.fit);

  // Lower rotary sump
  sh.piece(base, x0 - 10, caseY, w('block'), { wide: row + 20 });
  // Stacked epitrochoid rotor housings!
  const T = air.turbo ? { x: x0 - 92, y: rotY - 34 } : null, pressed = T || air.blower, plenum = rotY - 14; // under pressure, one fat pipe feeds them all
  if (pressed) { const I = finish(D.intake); for (let i = 0; i < n; i++) sh.tube([[x0 + i * pitch + 26, plenum], [x0 + i * pitch + 26, rotY + 6]], 5, (s, u) => I(s - 1, u), { tag: 1 });
    sh.tube([[x0 + 12, plenum], [x0 + row - 12, plenum]], 8, (s, u, l) => I(s, u, l | 0), { tag: 1 }); }
  sh.inlet = [x0 + row - 20, rotY - 4, 1, -0.4];
  for (let i = 0; i < n; i++) {
    const rx = x0 + i * pitch;
    sh.piece(rotor, rx, rotY, w('head'));
    if (pressed) continue;
    // Intake manifold horns on top
    const intP = P[m.intake === 'stacks' ? 'intake-trumpet' : m.intake === 'slide' ? 'intake-slide' : 'intake-carb'];
    sh.piece(intP, rx + 14, rotY - intP.h + 8, w('intake'));
    // Exhaust side header pipes sweeping left-up
    const [ex, ey] = on(rotor, rx, rotY, 'exh');
    const q = [[ex, ey], [ex - 6, ey + 14], [rx - 22 - i * 4, rotY + 8], [rx - 44 - i * 6, rotY - 36]];
    if (!X && m.exh === 'none' && !air.turbo) mouth(sh, [[ex + 2, ey], [ex + 1, ey], [ex, ey + 1]], 5); // nothing on it: a hole
    else if (!X) { pipe(q, 5.2); mouth(sh, curve(q), 5.2); }
    // Leading + trailing spark plug boots!
    const [p1x, p1y] = on(rotor, rx, rotY, 'plug');
    const [p2x, p2y] = on(rotor, rx, rotY, 'plug2');
    for (const [px, py] of [[p1x, p1y], [p2x, p2y]]) {
      sh.tube([[px, py], [px - 5, py]], 2, (s) => finish(D.boot || 'black')(s), { tag: 9 });
    }
  }
  sh.seam(x0 - 8, x0 + row + 8, caseY + 10, 0.3);
  // Brass eccentric front nose cover
  sh.piece(front, x0 + row - 4, rotY + 12, w('own'));
  // Ignition leads from front eccentric cover to trailing/leading plugs
  const [sx, sy] = on(front, x0 + row - 4, rotY + 12, 'out');
  if (X) { X.front(); if (T) { hangTurbo(sh, air, D, H, E, T.x, T.y, true); pipeBoost(sh, look, P, D, w, H, [...on(air.turbo, T.x, T.y, 'out').map((v, i) => v + 3 * i), 0.1, -1], cool ? [x0 + row - 12, plenum, 1, -0.2] : [x0 + 14, plenum, -1, -0.2], x0 + row + 34, FLOOR - 42); } }
  else if (pressed) {
    const hot = Array.from({ length: n }, (_, i) => on(rotor, x0 + i * pitch, rotY, 'exh')), low = caseY + 2;
    if (T) { const [hx, hy] = on(air.turbo, T.x, T.y, 'hot'); hot.slice().reverse().forEach(([px, py], k) => pipe([[px, py], [px - 6, py + 9], [px - 22, low - k * 3], [x0 + 2, low - 6 - k * 3], [hx + 12 - k * 2, hy + 12], [hx, hy]], 5));
      hangTurbo(sh, air, D, H, E, T.x, T.y); pipeBoost(sh, look, P, D, w, H, [...on(air.turbo, T.x, T.y, 'out').map((v, i) => v + 3 * i), 0.1, -1], cool ? [x0 + row - 12, plenum, 1, -0.2] : [x0 + 14, plenum, -1, -0.2], x0 + row + 34, FLOOR - 42); }
    else { for (const [px, py] of hot) pipe([[px, py], [px - 4, py + 8], [px - 14, low]], 5); const dump = curve([[hot[n - 1][0] - 14, low], [x0 + 24, low], [x0 - 24, low + 4], [x0 - 52, low - 6]]); sh.tube(dump, 7, (s, u) => E(s, u), { tag: 4 }); mouth(sh, dump, 7); }
    for (let i = 0; i < n; i++) for (const k of ['plug', 'plug2']) { const [a, b] = on(rotor, x0 + i * pitch, rotY, k); sh.tube([[a, b], [a - 5, b]], 2, (s) => finish(D.boot || 'black')(s), { tag: 9 }); }
  }
  for (let i = 0; i < n; i++) {
    const [p1x, p1y] = on(rotor, x0 + i * pitch, rotY, 'plug');
    hose(sh, [sx, sy, 0, -1], [p1x - 4, p1y, -0.4, -0.6], Object.assign({}, H('lead', i), { slack: 0.1 }));
  }
  if (air.blower) { const sc = air.blower, X = x0 + Math.round((row - sc.w) / 2), Y = plenum - sc.h + 4; hangBlower(sh, sc, D, w, X, Y, x0 - 2, FLOOR - 26); if (cool) pipeBoost(sh, look, P, D, w, H, [X + sc.w - 4, Y + 30, 1, 0.2], [x0 + row - 10, plenum, 1, -0.2], x0 + row + 34, FLOOR - 42); }
  if (B) hangBay(sh, B, P, D, w, H, x0 + row + (cool ? 96 : 34), [x0 + row - 6, rotY + 10], [x0 + row + 2, caseY + 12], FLOOR);
  if (air.gas) hangBottles(sh, D, H);
  drawLetteringAndDecor(sh, D, look, x0 - 10, row + 20, x0, row, { face: [6, 12, 8] }, caseY + 10, caseY, base.h, false, pitch);
  for (const c of D.charms || []) { const p = P[c.piece]; if (p) sh.piece(p, Math.round(x0 + row * c.x), Math.round(rotY + c.y), { main: 'steel' }); }
  sh.floor = FLOOR; return X ? X.done() : sh;
}

function assembleBoxer(look, P, m, D, w, H) {
  // Low, wide horizontally opposed boxer/flat engine with overhead cooling fan shroud!
  const cols = Math.max(2, Math.ceil(m.n / 2));
  const pitch = 44;
  const row = cols * pitch;
  const isFlat6 = m.n >= 6;
  const air = airOf(look, P), turbo = air.turbo, cool = (turbo || air.blower) && look.intercooler, gbox = look.gearbox && GBOX_MAP[look.gearbox] ? P[GBOX_MAP[look.gearbox]] : null;
  const roomL = 140 + (turbo ? 40 : 0) + (air.second ? 40 : 0) + (gbox ? 10 : 0), B = bayOf(look, P), roomR = 140 + (cool ? 50 : 0) + (B ? B.room + 20 : 0);
  const WIDE = Math.max(BIG[0], row + roomL + roomR);
  const sh = new Sheet(WIDE, BIG[1]);
  const x0 = Math.round((WIDE - row - roomL - roomR) / 2) + roomL;
  const base = P['case-small'];
  const caseY = FLOOR - 54;
  sh.drive = [x0-44,x0+row,FLOOR-26];
  const fan = P[isFlat6 ? 'own-flat6' : 'own-boxer'];
  const fly = look.mods && look.mods.fly === 'none' ? null : P[look.mods && look.mods.fly === 'barn' ? 'fly-barn' : 'fly-stock'];
  const E = finish(D.exhaust), pipe = (pts, r) => sh.tube(curve(pts), r, (s, u, l) => E(s, u, l | 0, 3), { tag: 4 });

  // Fuel tank right
  if (D.tank !== false) {
    const tName = (look.mods && FUEL_MAP[look.mods.fuel]) || 'tank-fuel';
    const tank = P[tName] || P['tank-fuel'];
    const tx = WIDE - tank.w - 14, ty = FLOOR - tank.h - (look.linked ? 62 : 0);
    sh.piece(tank, tx, ty, w('tank', { main: D.tank || D.block }));
    if (look.linked) bracket(sh, x0 + row - 6, caseY + 6, tx, ty + tank.h, tank.w);
    hose(sh, [...on(tank, tx, ty, 'out'), 0, -1], [x0 + row - 8, caseY - 12, 0.3, -0.5], H('fuel', 0));
  }
  if (gbox) { const gx = x0 - 44 - (fly ? fly.w : 4) - gbox.w + 4; sh.tube([[gx + gbox.w - 4, FLOOR - 26], [x0 + 2, FLOOR - 26]], 4.5, (s) => finish('steel')(s), { tag: 9 }); hangBox(sh, look, gbox, gx, FLOOR - 26 - Math.round(gbox.h / 2), w('gearbox', { main: D.gearbox || 'cast' }), D.fit); }
  if (fly) hangFly(sh, fly, x0 - 44 - fly.w + 2, FLOOR - 26 - Math.round(fly.h / 2), w('fly'));

  const X = (() => { const ty = caseY - P[D.coverPiece || 'cover-finned'].h - 52, h = turbo && on(turbo, x0 - 78, ty, 'hot'), ports = Array.from({ length: m.n }, (_, i) => { const k = i >> 1, y = caseY + 30 + (k % 2) * 3; return i % 2 ? { x: x0 + row + 38 - k * 6, y, n: [0.1, 1], drop: [8, 8] } : { x: x0 - 38 + k * 6, y, n: [-0.1, 1], drop: [-8, 8] }; });
    return madeExhaust(sh, look, m, D, { ports, row, r: 4.6, drop: [-8, 8], hub: (g) => [middleOf(ports, g), FLOOR - 15], air: h && { at: [h[0] - 2, ty - 24], from: [h[0] - 3, h[1] - 22], into: (i) => { const { x, y } = ports[i]; return [[x, y], [x, FLOOR - 14], [x0 - 26, FLOOR - 12], [x0 - 50, FLOOR - 22], [x0 - 40, h[1] + 26], h]; } } }); })();
  if (X) X.back();
  // Horizontal opposed LEFT & RIGHT cylinder banks sticking out sideways!
  const fin = P['barrel-radial'];
  for (let i = 0; i < cols; i++) {
    const cxL = x0 - 20 + i * 6;
    const cxR = x0 + row + 20 - i * 6;
    const cy = caseY + 18 + (i % 2) * 3;
    sh.pieceRot(fin, cxL - 10, cy, -Math.PI / 2, w('block'));
    sh.pieceRot(fin, cxR + 10, cy, Math.PI / 2, w('block'));
    // Underside sweeping boxer exhaust headers!
    const qL = [[cxL - 18, cy + 12], [cxL - 14, FLOOR - 14], [x0 - 20, FLOOR - 10], [x0 - 48, FLOOR - 20]];
    const qR = [[cxR + 18, cy + 12], [cxR + 14, FLOOR - 16], [x0 + row - 10, FLOOR - 10]];
    if (X) continue; if (m.exh === 'none' && !air.turbo) { for (const [x, y] of [qL[0], qR[0]]) mouth(sh, [[x, y - 3], [x, y - 1], [x, y + 1]], 4); continue; }
    pipe(qL, 4.4); pipe(qR, 4.4); if (!air.turbo && !i) tip(sh, x0 - 48, FLOOR - 20, -0.94, -0.34);
  }
  // Low central split crankcase + twin overhead boxer covers
  sh.piece(base, x0, caseY, w('block'), { wide: row });
  const cover = P[D.coverPiece || 'cover-finned'];
  sh.piece(cover, x0, caseY - cover.h + 4, w('cover'), { wide: row });
  // Signature cooling fan shroud right on top center!
  const fx = x0 + Math.round((row - fan.w) / 2);
  const sc = air.blower, scX = x0 + Math.round((row - 76) / 2), scY = caseY - cover.h - 38;
  const fy = sc ? scY - 30 : caseY - cover.h - fan.h + 16; // with a blower on top the fan stands behind it
  sh.piece(fan, fx, fy, w('own'));
  sh.inlet = [x0 + row - 6, caseY - cover.h - 2, 1, -0.4];
  if (X) X.front();
  // Turbocharger perched high-left if fitted!
  if (turbo) {
    const tx = x0 - 78, ty = caseY - cover.h - 52, [hx, hy] = on(turbo, tx, ty, 'hot');
    if (!X) pipe([[x0 - 26, FLOOR - 12], [x0 - 50, FLOOR - 22], [x0 - 40, hy + 26], [hx, hy]], 5);
    hangTurbo(sh, air, D, H, E, tx, ty, !!X);
    pipeBoost(sh, look, P, D, w, H, [...on(turbo, tx, ty, 'out').map((v, i) => v + 3 * i), 0.2, -1], sc ? (cool ? [scX + sc.w - 14, scY + 5, 0.5, -1] : [scX + 16, scY + 5, -0.4, -1]) : cool ? [x0 + row - 10, caseY - cover.h - 4, 1, -0.4] : [x0 + 9, caseY - cover.h + 4, -1, -0.6], x0 + row + 50, FLOOR - 42);
  }
  // Carburetors/trumpets flanking fan shroud
  const intP = P[m.intake === 'stacks' ? 'intake-trumpet' : m.intake === 'slide' ? 'intake-slide' : 'intake-carb'];
  if (!sc) { sh.piece(intP, x0 + 6, caseY - cover.h - intP.h + 10, w('intake'));
    sh.piece(intP, x0 + row - intP.w - 6, caseY - cover.h - intP.h + 10, w('intake')); }
  // Distributor + plug leads
  const mag = P['spark-mag'];
  sh.piece(mag, x0 + row - 6, caseY - 8, w('spark', { main: D.spark || 'black', mark: D.sparkCap || 'paint#c03028' }));
  const [ax, ay] = on(mag, x0 + row - 6, caseY - 8, 'out');
  hose(sh, [ax, ay, 0, -1], [x0 - 18, caseY + 14, 0, -1], Object.assign({}, H('lead', 0), { slack: 0.1 }));
  hose(sh, [ax, ay, 0, -1], [x0 + row + 18, caseY + 14, 0, -1], Object.assign({}, H('lead', 1), { slack: 0.1 }));
  if (sc) { hangBlower(sh, sc, D, w, scX, scY, x0 - 40, FLOOR - 26, air.over); if (cool && !turbo) pipeBoost(sh, look, P, D, w, H, [scX + sc.w - 4, scY + 30, 1, 0.2], [x0 + row - 8, caseY - cover.h + 8, 1, -0.2], x0 + row + 50, FLOOR - 42); }
  if (B) hangBay(sh, B, P, D, w, H, x0 + row + (cool ? 112 : 46), [x0 + row - 4, caseY + 6], [x0 + row - 2, caseY + 30], FLOOR);
  if (air.gas) hangBottles(sh, D, H);
  drawLetteringAndDecor(sh, D, look, x0, row, x0, row, cover, caseY - cover.h + 4, caseY, base.h, false, pitch);
  sh.floor = FLOOR; return X ? X.done() : sh;
}

/** Something turned on a lathe, lying along the shaft and seen from the side. R: its radius at every pixel from x on. */
function turned(sh, x, cy, R, skin) {
  const dark = [18, 16, 24], n = R.length;
  for (let i = 0; i < n; i++) { const r = R[i], a = R[Math.max(0, i - 1)], b = R[Math.min(n - 1, i + 1)], slope = Math.max(-1, Math.min(1, (b - a) / 2)), end = i === 0 || i === n - 1, step = Math.abs(r - a) >= 2.5 || Math.abs(b - r) >= 2.5;
    for (let y = -Math.round(r); y <= Math.round(r); y++) { const v = y / Math.max(1, r), at = Math.round(1 + (-0.76 * v + 0.42 * slope + 0.5 * Math.sqrt(Math.max(0, 1 - v * v)) + 0.45) * 3.4);
      sh.put(x + i, cy + y, end || Math.abs(y) >= Math.round(r) || (step && b < r) ? dark : skin(at, i / n, x + i, cy + y)); } }
}
/** One finned pot of a radial, seen from the side of the engine. It stands out from the shaft at an angle: c is how much of that is up, s how much is towards you. Built from the crank outwards out of
 *  discs, so the one that points at you shows its head and the ones above and below show their fins. */
function finnedPot(sh, cx, cy, c, s, D) {
  const block = finish(D.block), cap = finish(D.cover || D.fit), fit = finish(D.fit), dark = [16, 15, 23], flat = Math.abs(s), disc = (t, R, ink) => { const y0 = cy - t * c, ry = Math.max(0.5, R * flat); for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) { const q = 1 - (y / (ry + 0.01)) ** 2; if (q < 0) continue; const rx = Math.round(R * Math.sqrt(q)); for (let x = -rx; x <= rx; x++) sh.put(Math.round(cx + x), Math.round(y0 + y), ink(x / R, y / ry, Math.abs(x) === rx, Math.round(cx + x), Math.round(y0 + y))); } };
  const wide = (t) => (t < 31 ? 15 : 13.5 - (t - 31) * 0.13);
  for (let t = 27; t <= 61; t += 0.5) disc(t, wide(t) + 1, () => dark);
  for (let t = 27; t <= 58; t += 0.5) { const fin = t < 31 || Math.floor(t - 31) % 4 < 2; disc(t, fin ? wide(t) : wide(t) - 3, (u, v, rim, X, Y) => (rim && fin && flat > 0.3 && flat < 0.75 && v > 0 ? dark : block((fin ? 6 : 3) - (u > 0.5 ? 2 : u > 0.05 ? 1 : 0) - (u < -0.8 ? 1 : 0), (u + 1) / 2, X, Y))); }
  for (let t = 58; t <= 62; t += 0.5) disc(t, 9.5, (u, v, rim, X, Y) => (rim && t > 61 ? dark : block(5 - Math.round(u * 1.6), (u + 1) / 2, X, Y))); // the head
  for (const q of [-6, 6]) { const a = [cx + q, cy - 62 * c], b = [cx + q, cy - 66 * c]; sh.tube(Math.abs(c) < 0.2 ? [[a[0], a[1] - 3], [a[0], a[1] + 3]] : [a, b], 3.2, (z, u) => cap(z, u), { tag: 9 }); } // a rocker box over each valve
  sh.tube([[cx, cy - 62 * c - 1], [cx, cy - 64 * c + 1]], 1.4, (z) => fit(z), { tag: 9 });
}
function assembleRadial(look, P, m, D, w, H) {
  // A radial from the side, like every other engine here: the shaft comes out of the back of it, through the flywheel and the gearbox, and goes to the tail. The front is dressed as it was on the
  // aeroplane: a cowl over the pots, open at the back so that they show, and a nosecone that goes round with the crank.
  const n = Math.max(3, Math.min(9, m.n));
  const air = airOf(look, P), cool = (air.turbo || air.blower) && look.intercooler, gbox = look.gearbox && GBOX_MAP[look.gearbox] ? P[GBOX_MAP[look.gearbox]] : null;
  const fly = look.mods && look.mods.fly === 'none' ? null : P[look.mods && look.mods.fly === 'barn' ? 'fly-barn' : 'fly-stock'];
  const B = bayOf(look, P), WIDE = BIG[0] + (air.second ? 40 : 0) + (B ? B.room + 8 : 0), sh = new Sheet(WIDE, BIG[1]);
  const cx = 222 + (air.second ? 40 : 0), cy = FLOOR - 78, x0 = cx - 52, ring = cx - 27;
  const NOSE = 42; sh.drive = [x0, cx + (look.through ? 58 : 47 + NOSE), cy]; sh.inlet = [cx - 42, cy + 20, -0.3, 1];
  const E = finish(D.exhaust), steel = finish('steel'), band = finish(D.plate), cowl = finish(D.cowl || D.cover || D.block);
  // the pots on this side of it, the farthest first. Each has a twin behind it that it hides
  const pots = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return { i, c: Math.cos(a), s: Math.sin(a) }; }), seen = pots.filter((q) => q.s > -0.01).sort((a, b) => a.s - b.s);
  const T = air.turbo ? { x: cx - 158, y: cy - 104 } : null, h = T && on(air.turbo, T.x, T.y, 'hot');
  const X = (() => { const ports = pots.map(({ c, s }) => ({ x: cx - 11, y: cy - 55 * c, n: [-1, -0.12 * c], drop: [-20, -8 * c], far: s < -0.01 }));
    return madeExhaust(sh, look, Object.assign({}, m, { n }), D, { ports, row: 110, r: 4.8, low: FLOOR - 8, drop: [-20, 0], hub: (g) => { const c = g.reduce((q, i) => q + pots[i].c, 0) / g.length; return g.length === n || c >= 0 ? [cx - 76, cy - 54 - 14 * Math.max(0, c)] : [cx - 76, Math.min(FLOOR - 20, cy + 52 - 10 * c)]; },
      air: T && { at: [h[0] - 2, T.y - 24], from: [h[0] - 3, h[1] - 22], into: (i) => { const q = ports[i]; return [[q.x, q.y], [ring + 3, q.y - 1], [ring - 4, Math.min(q.y - 6, cy - 44)], [h[0] + 18, h[1] + 16], h]; } } }); })();
  // It stands on two legs and a skid
  for (const q of [[cx - 40, cx - 56], [cx + 26, cx + 34]]) sh.tube([[q[0], cy + 8], [q[1], FLOOR - 3]], 2.6, (s, u) => steel(s, u), { tag: 9 });
  sh.tube([[cx - 70, FLOOR - 3], [cx + 56, FLOOR - 3]], 2.6, (s, u) => steel(s, u), { tag: 9 });
  // Fuel tank right + line
  if (D.tank !== false) {
    const tank = P[(look.mods && FUEL_MAP[look.mods.fuel]) || 'tank-fuel'] || P['tank-fuel'], tx = look.linked ? cx + 66 : cx + 92 + (B ? B.room : 0), ty = look.linked ? cy - 16 - tank.h : FLOOR - tank.h;
    sh.piece(tank, tx, ty, w('tank', { main: D.tank || D.block }));
    if (look.linked) bracket(sh, cx + 30, cy - 10, tx, ty + tank.h, tank.w);
    hose(sh, [...on(tank, tx, ty, 'out'), 0, -1], [cx + 36, cy + 34, 0.6, -0.4], H('fuel', 0)); // in under the cowl
  }
  // the shaft, the gearbox and the flywheel
  const back = x0 - (fly ? fly.w : 6);
  sh.tube([[back - (gbox ? 12 : 8), cy], [cx - 40, cy]], 4.5, (s) => steel(s), { tag: 9 });
  if (gbox) hangBox(sh, look, gbox, back - gbox.w + 2, cy - Math.round(gbox.h / 2), w('gearbox', { main: D.gearbox || 'cast' }), D.fit);
  if (fly) hangFly(sh, fly, x0 - fly.w + 2, cy - Math.round(fly.h / 2), w('fly'));
  if (X) X.back();
  // the case: accessories at the back, the drum the pots are bolted to, and a stepped nose
  const own = finish(D.own || D.block), arc = (k, r0, r1) => Array.from({ length: k }, (_, i) => r1 + (r0 - r1) * Math.sqrt(Math.max(0, 1 - ((i + 1) / k) ** 2)));
  turned(sh, x0, cy, [...Array(8).fill(13), ...arc(10, 24, 14).reverse(), ...Array(14).fill(25)], own);
  turned(sh, cx - 20, cy, Array(40).fill(30), finish(D.block));
  // one ring gathers all the exhausts. From the side a ring is a straight bar
  const none = m.exh === 'none' && !T; if (!X && !none) { const top = Math.max(...seen.map((q) => q.c)) * 55, low = Math.min(...seen.map((q) => q.c)) * 55; sh.tube([[ring, cy - low], [ring, cy - top]], 4.6, (s, u) => E(s, 0.2 + 0.4 * u), { tag: 4 }); }
  for (const { c, s } of seen) {
    const y = cy - 55 * c; // the ports, and the pipe that feeds each pot
    sh.tube([[cx - 22, cy - 22 * c], [cx - 17, cy - 40 * c], [cx - 9, cy - 50 * c]], 2.2, (z, u) => finish(D.intake)(z, u), { tag: 1 });
    if (!X && !none) sh.tube([[cx - 6, y], [ring + 1, y]], 4, (z, u) => E(z, u * 0.2), { tag: 4 });
    finnedPot(sh, cx, cy, c, s, D); if (!X && none) mouth(sh, [[cx - 4, y], [cx - 6, y], [cx - 8, y]], 4);
  }
  { // the cowl: flaps along its back edge, a painted band and a bright lip. Its open end is full of nosecone
    const x = cx + 3, L = 45, R = Array.from({ length: L }, (_, i) => (i < 7 ? 73 - i * 0.2 : i < 31 ? 72 : 50 + 22 * Math.sqrt(Math.max(0, 1 - ((i - 31) / 14) ** 2)))), lip = finish(D.fit), ink = [18, 16, 24];
    turned(sh, x, cy, R, (s, u, X, Y) => { const i = X - x; return (i < 37 && i > 32 ? band : i >= 37 ? lip : cowl)(s, 0.5, X, Y); });
    for (let k = -5; k <= 5; k++) { const y = Math.round(cy + 72 * Math.sin(k * 0.27)); for (let a = 0; a < 7; a++) sh.put(x + a, y, ink, 9); } for (let y = cy - 71; y <= cy + 71; y++) sh.put(x + 7, y, ink, 9);
    for (let k = -6; k <= 6; k++) for (const a of [10, 30]) { const y = Math.round(cy + 71 * Math.sin(k * 0.225)); sh.put(x + a, y, [226, 228, 234], 9); sh.put(x + a, y + 1, [40, 38, 46], 9); }
    if (look.through) turned(sh, cx + 47, cy, [...Array(5).fill(14), ...Array(6).fill(9)], finish(D.fit)); // the shaft goes on to the next one
    else installNose(sh, cx + 47, cy, Array.from({ length: NOSE }, (_, i) => 2 + 27 * Math.pow(1 - Math.pow(i / NOSE, 1.9), 0.72)), D.cone || D.cover || D.block, D.plate);
  }
  if (X) X.front();
  // out to the open air over the top of the flywheel, or up to the turbo
  if (T) {
    if (!X) sh.tube(curve([[ring, cy - 40], [ring - 10, cy - 60], [h[0] + 18, h[1] + 16], h]), 6.2, (s, u) => E(s, 0.4 + 0.3 * u), { tag: 4 });
    hangTurbo(sh, air, D, H, E, T.x, T.y, !!X);
  } else if (!X && !none) { const out = curve([[ring, cy - 34], [ring - 14, cy - 56], [cx - 92, cy - 60], [cx - 134, cy - 66]]); sh.tube(out, 6.2, (s, u) => E(s, 0.4 + 0.6 * u), { tag: 4 }); mouth(sh, out, 6.2); }
  const sc = air.blower, bx = x0 + 1, by = sc ? cy - 71 - sc.h + 4 : 0, ix = cx - 150, iy = FLOOR - 42, home = [cx - 42, cy + 20, -0.3, 1]; // the cooler stands under the gearbox
  if (T) pipeBoost(sh, look, P, D, w, H, [...on(air.turbo, T.x, T.y, 'out').map((v, i) => v + 3 * i), 0.1, -1], sc ? (cool ? [bx + sc.w - 14, by + 5, 0.5, -1] : [bx + 16, by + 5, -0.4, -1]) : cool ? home : [cx - 40, cy - 22, -0.2, -1], ix, iy);
  if (sc) { hangBlower(sh, sc, D, w, bx, by, x0 + 7, cy, air.over); if (cool && !T) pipeBoost(sh, look, P, D, w, H, [bx + 4, by + 34, -1, 0.2], home, ix, iy); }
  if (B) hangBay(sh, B, P, D, w, H, cx + 86, [cx + 30, cy], [cx + 20, cy + 44], FLOOR);
  if (air.gas) hangBottles(sh, D, H);
  drawLetteringAndDecor(sh, D, look, cx - 46, 92, cx + 14, 21, { face: [0, 0, 11] }, cy - 24, cy - 14, 40, false, 40);
  sh.floor = FLOOR; return X ? X.done() : sh;
}

/** Coupled engines carry their tanks up on a bracket, clear of the shaft. (fx, fy): where it is bolted on; y: under the tank. */
function bracket(sh, fx, fy, tx, y, wide) {
  const steel = finish('steel');
  sh.tube([[fx, fy], [fx, y], [tx + wide, y]], 2, (s, u) => steel(s, u));
  sh.tube([[fx, fy], [tx + 17, y]], 1.5, (s, u) => steel(s, u));
}

// Cast side doors, machined lips, socket heads and sump flange.
function sideDoors(sh,bx,y,pitch,count,D){
  const skin=finish(D.block), metal=finish(D.fit), dark=[16,15,23];
  const bolt=(x,y)=>{
    for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++)if(Math.abs(a)+Math.abs(b)<4)
      sh.put(x+a,y+b,a===0&&b===0?dark:metal(b<0?6:b>0?1:4),9);
  };
  for(let i=0;i<count;i++){
    const x=bx+i*pitch+3, w=pitch-6;
    for(let v=0;v<19;v++)for(let u=0;u<w;u++){
      const dx=Math.min(u,w-1-u),dy=Math.min(v,18-v);
      if(dx+dy<4)continue;
      const edge=Math.min(dx,dy,dx+dy-4);
      const shade=edge===1?(v<9?6:2):edge===2?2:(v===7||v===11)&&dx>8?5:(v===8||v===12)&&dx>8?2:3;
      sh.put(x+u,y+v,edge===0?dark:skin(shade,v/18,x+u,y+v));
    }
    for(const a of [5,w-6])for(const b of [5,13])bolt(x+a,y+b);
    bolt(x+(w>>1),FLOOR-9);
  }
}

/** Where each engine wears its own piece: on top at the front, on the side of the case, at the front end of it, over the rocker cover, or driven off the end of the crank. */
const SPOT = { banshee: 'top', bus: 'top', truck: 'top', taxi: 'top', v12: 'side', rally: 'side', two6: 'side', four: 'side', v10: 'end', kei: 'end', moto: 'nose', v6: 'cover', pickup: 'cover', twin: 'gen' };
function assembleSingleUnit(look, P) {
  const m = whole(look.id, look.mods);
  const M = look.mods || {};
  const D = Object.assign({}, PLAIN, look.dress);
  const w = (main, more) => Object.assign({ main: D[main] || D.block, fit: D.fit, trim: D.trim, mark: D.plate }, more);
  const H = (k, i = 0) => {
    const o = D.hoses && D.hoses[k];
    const q = Array.isArray(o) ? o[i % o.length] : o;
    return Object.assign({ ends: D.fit }, HOSES[k], q);
  };

  // Dedicated Tier 3 layouts!
  if (m.lay === 'rotor') return assembleRotary(look, P, m, D, w, H);
  if (m.lay === 'flat') return assembleBoxer(look, P, m, D, w, H);
  if (m.lay === 'radial') return assembleRadial(look, P, m, D, w, H);

  const diesel = isDiesel(m.kind);
  const twoStroke = m.kind === '2';
  const dub = m.lay === 'w'; // four short banks: two rows behind the one in front
  const vee = m.lay === 'vee' || dub;
  const small = m.each < 260 && m.n < 3;
  const cols = vee ? Math.ceil(m.n / (dub ? 4 : 2)) : m.n;
  const rec = recipeOf(look.id) || { bore: 86, stroke: 86 };

  // Bore & stroke subtly scale cylinder pitch & barrel height!
  const boreScale = Math.max(0.86, Math.min(1.16, 1 + ((m.bore - rec.bore) / 140)));
  const strokeScale = Math.max(0.78, Math.min(1.26, 1 + ((m.stroke - rec.stroke) / 120)));
  const pitch = Math.round(54 * boreScale);
  const row = cols * pitch;

  const air = airOf(look, P), isSuper = air.blower, turbo = air.turbo;
  const isTractor = diesel && !turbo && !isSuper, B = bayOf(look, P), bay = B ? B.room : 0;
  const rad = isTractor && !(B && B.rad) ? P['own-tractor'] : null;
  const gbox = look.gearbox && GBOX_MAP[look.gearbox] ? P[GBOX_MAP[look.gearbox]] : null;
  const ic = (turbo || isSuper) && look.intercooler && P['intercooler'] ? P['intercooler'] : null;

  // Dynamic WIDE guarantees ZERO right/left clipping on every diesel, turbo, rad, and inline-12!
  const extraR = (isSuper && look.intercooler ? 44 : 0) + (rad ? rad.w + 54 : 0) + (ic ? 70 : 0) + 96 + bay;
  const extraL = (turbo ? 120 : 0) + (air.second ? 60 : 0) + (gbox ? gbox.w + 18 : 0) + (small && m.exh === 'mega' ? 140 : 0) + 90;
  const WIDE = Math.max(BIG[0], row + 40 + extraL + extraR);
  const sh = new Sheet(WIDE, BIG[1]);

  const base = P[diesel ? 'case-diesel' : twoStroke ? 'case-twostroke' : small ? 'case-small' : 'case-petrol'];
  const pot = P[diesel ? 'barrel-diesel' : (small || twoStroke) ? 'barrel-fin' : 'barrel-petrol'];
  // Head selection respects EVERY head mod!
  let headKey = 'head-petrol';
  if (diesel) headKey = 'head-diesel';
  else if (twoStroke) headKey = 'head-twostroke';
  else if (M.head === 'side') headKey = 'head-side';
  else if (M.head === 'multi') headKey = 'head-multi';
  else if (M.head === 'desmo') headKey = 'head-desmo';
  else if (M.head === 'hemi' || vee) headKey = 'head-hemi';
  else if (small) headKey = 'head-fin';
  const head = P[headKey];

  const cover = P[D.coverPiece || (diesel ? 'cover-tin' : M.head === 'multi' ? 'cover-twincam' : M.head === 'desmo' ? 'cover-ribbed' : 'cover-plain')];
  const flyNone = look.mods && look.mods.fly === 'none';
  const fly = flyNone ? null : P[look.mods && look.mods.fly === 'barn' ? 'fly-barn' : 'fly-stock'];

  const wide = small ? base.w : row + 40;
  const x0 = Math.round((WIDE - wide) / 2 + (turbo ? 24 : 0) + (air.second ? 30 : 0) - (rad ? 34 : 0) + (gbox ? 20 : 0) - bay / 2);
  const bx = x0 + Math.round((wide - row) / 2);
  const caseY = FLOOR - base.h;
  sh.drive = [x0,x0+wide,FLOOR-24];
  const squash = (vee ? 0.56 : 1) * strokeScale;
  const potH = Math.max(20, Math.round(pot.h * squash));
  const potY = caseY - potH + 3;
  const headY = potY - head.h + 1;
  const coverY = headY - cover.h + 2;

  const port = (i, k) => {
    const [a, b] = head.ports[k];
    return [bx + i * pitch + Math.round(a * boreScale), headY + b];
  };
  const E = finish(D.exhaust);
  const pipe = (pts, r) => sh.tube(curve(pts), r, (s, u, l) => E(s, u, l | 0, 3), { tag: 4 });
  const X = (() => { // a hand-made one: a pipe for every cylinder, the far bank's too
    const per = vee ? Math.ceil(m.n / 2) : m.n, [a, b] = head.ports.exh, ports = Array.from({ length: m.n }, (_, i) => { const far = vee && i % 2 === 1, k = vee ? i >> 1 : i, x = bx + (k + a * boreScale / pitch) * row / per; return far ? { x: x + 7, y: headY - 6, n: [-0.3, -0.95], drop: [-12, -20], far } : { x, y: headY + b, n: [-0.35, 0.94], drop: [-22, 10] }; });
    const T = turbo ? { x: x0 - 74, y: coverY - 46 } : null, h = T && on(turbo, T.x, T.y, 'hot');
    return madeExhaust(sh, look, m, D, { ports, row: Math.max(70, row), r: small ? 4.5 : diesel ? 5 : 4.6, drop: [-22, 10], hub: (g) => { const near = g.filter((i) => !ports[i].far); return near.length ? [middleOf(ports, g) - 14, headY + b + 28] : [middleOf(ports, g) - 6, headY - 30]; },
      air: T && { at: [h[0] - 2, T.y - 24], from: [h[0] - 3, h[1] - 22], into: (i) => { const { x, y, far } = ports[i], k = Math.min(9, per - 1 - (vee ? i >> 1 : i)); return [[x, y], [x - 5, y + (far ? -9 : 13 - k * 0.6)], [x - 24, y + (far ? 6 : 17 - k * 3)], [x0 + 6 - k * 2, y + 10 - k * 4], [h[0] + 14 - k * 2, h[1] + 10 - k * 2], h]; } } });
  })();

  // --- Fuel vessel (now handles ALL 7 fuel types + turbo diesels without orphaned hoses!) ---
  let tankPos = null;
  if (D.tank !== false) {
    const tKey = (look.mods && FUEL_MAP[look.mods.fuel]) || 'tank-fuel';
    const tank = P[tKey] || P['tank-fuel'];
    const tx = (diesel && !turbo && !isSuper) ? 14 : WIDE - tank.w - 14;
    const ty = FLOOR - tank.h - (look.linked ? 62 : 0);
    sh.piece(tank, tx, ty, w('tank', { main: D.tank || D.block }));
    if(look.linked){
      const left=tx<x0, foot=left?x0+6:x0+wide-6, rack=ty+tank.h;
      const steel=finish('steel');
      sh.tube([[foot,caseY+3],[foot,rack],[tx+(left?0:tank.w),rack]],2,(s,u)=>steel(s,u));
      sh.tube([[foot,caseY+2],[tx+17,rack]],1.5,(s,u)=>steel(s,u));
    }
    tankPos = on(tank, tx, ty, 'out');
  }

  // Far bank for V-engines
  if (dub) {
    sh.piece(head, bx + 14, headY - 26, w('head'), { wide: row, dark: 3 });
    sh.piece(cover, bx + 14, coverY - 28, w('cover'), { wide: row, dark: 2 });
  }
  if (vee) {
    sh.piece(head, bx + 7, headY - 13, w('head'), { wide: row, dark: 2 });
    sh.piece(cover, bx + 7, coverY - 14, w('cover'), { wide: row, dark: 1 });
  }

  if (X) X.back();

  // Radiator (diesels without turbo) — NEVER clipped right now!
  const rx = x0 + wide + 34, ry = FLOOR - 104;
  if (rad) sh.piece(rad, rx, ry, w('own'), { flip: true, tag: 5 });

  // Front-mount intercooler (optional!)
  const icX = rad ? rx - 66 : x0 + wide + 24, icY = FLOOR - 68;
  if (ic) sh.piece(ic, icX, icY, w('fit', { main: 'steel' }));

  // Flywheel & Gearbox on left (bolted flush via steel hub shaft!)
  const hubX = x0 - (fly ? fly.w : 8);
  if (gbox) {
    const gx = hubX - gbox.w + 8;
    const gy = FLOOR - 24 - Math.round(gbox.h / 2);
    sh.tube([[gx + gbox.w - 4, FLOOR - 26], [x0 + 2, FLOOR - 26]], 4.5, (s) => finish('steel')(s), { tag: 9 });
    hangBox(sh, look, gbox, gx, gy, w('gearbox', { main: D.gearbox || 'cast' }), D.fit);
  }
  if (fly) hangFly(sh, fly, x0 - fly.w + 3, FLOOR - 24 - Math.round(fly.h / 2), w('fly'));
  else {
    // Bare crank hub bolts for fly=none!
    sh.tube([[x0 - 8, FLOOR - 28], [x0 + 2, FLOOR - 28]], 6, (s) => finish('steel')(s), { tag: 9 });
  }

  // --- Intakes (supercharger draws AFTER cover so it stands proud on top!) ---
  if (isSuper) {
    // Intake riser valley underneath the blower
    const scW = isSuper.w;
    sh.tube([[bx + Math.round((row - scW) / 2) + 8, coverY + 2], [bx + Math.round((row + scW) / 2) - 8, coverY + 2]], 5, (s) => finish(D.intake || 'steel')(s), { tag: 1 });
  } else if (turbo) {
    const y = coverY - (vee ? 24 : 16), a = bx + 10, b = bx + row - 10, I = finish(D.intake);
    for (let i = 0; i < cols; i++) {
      sh.tube(curve([[bx + i * pitch + Math.round(27 * boreScale), y + 2], [bx + i * pitch + Math.round(29 * boreScale), y + 12], [bx + i * pitch + Math.round(29 * boreScale), coverY + 4]]), 4.5, (s, u) => I(s - 1, u), { tag: 1 });
    }
    sh.tube([[a, y], [b, y]].flatMap((p, i) => (i ? Array.from({ length: 160 }, (_, k) => [a + ((b - a) * k) / 159, y]) : [])), 8, (s, u, l) => I(s, u, l | 0), { tag: 1 });
  } else if (!diesel) {
    if (m.intake === 'one') {
      // Single central small carb + Y manifold!
      const c = P['intake-carb'];
      const mx = bx + Math.round((row - c.w) / 2);
      sh.tube(curve([[bx + 20, coverY + 2], [mx + 13, coverY - 4], [bx + row - 20, coverY + 2]]), 3.8, (s, u) => finish(D.intake)(s, u), { tag: 1 });
      sh.piece(c, mx, coverY - c.h - 2, w('intake'));
    } else {
      const c = P[m.intake === 'slide' ? 'intake-slide' : m.intake === 'stacks' ? 'intake-trumpet' : 'intake-carb'];
      if (small) {
        sh.piece(c, bx + 46, headY - 6, w('intake'));
      } else {
        for (let i = 0; i < cols; i++) {
          const lift = m.intake === 'long' ? 14 : 0;
          if (lift) sh.tube([[bx + i * pitch + Math.round(27 * boreScale), coverY + 2], [bx + i * pitch + Math.round(27 * boreScale), coverY - lift]], 4, (s) => finish(D.intake)(s), { tag: 1 });
          sh.piece(c, bx + i * pitch + Math.round(27 * boreScale) - (c.w >> 1), coverY - c.h + 5 - lift, w('intake'));
        }
      }
    }
  }

  // --- Main block, barrel, head, cover + contact AO seams! ---
  sh.piece(pot, bx, potY, w('block'), { wide: row, squash });
  sh.piece(base, x0, caseY, w('block'), { wide });
  if(!small) sideDoors(sh,bx,caseY+5,pitch,cols,D);
  sh.seam(bx, bx + row, caseY, 0.30);
  sh.piece(head, bx, headY, w('head'), { wide: row });
  sh.seam(bx, bx + row, potY, 0.25);
  sh.seam(bx, bx + row, headY + head.h - 1, 0.22);

  // Subtle internal mod external cues (cam gear / breather / billet machined ribs)
  if (M.cam === 'race' || M.cam === 'lunatic') {
    // Vernier anodised cam gear peeking at head right!
    const gx = bx + row + 2, gy = headY + 2;
    sh.tube([[gx, gy], [gx, gy + 12]], 6, (s) => finish(M.cam === 'lunatic' ? 'anodised#ff2e93' : 'anodised#19e3ff')(s), { tag: 9 });
    sh.tube([[gx - 1, gy + 3], [gx - 1, gy + 9]], 2.2, (s) => finish('brass')(s), { tag: 9 });
  }
  if (M.pist === 'high' || M.pist === 'dome') {
    // Braided crankcase breather catch line
    hose(sh, [x0 + wide - 10, caseY + 12, 1, -0.5], [x0 + wide + 10, caseY + 34, 0.2, 1], { kind: 'braided', colour: '#ffcf20', r: 1.5, slack: 0.2 });
  }
  if (m.mat === 'billet' || m.mat === 'mag') {
    const rib = m.mat === 'billet' ? [220, 232, 248] : [232, 200, 112];
    const shd = m.mat === 'billet' ? [112, 128, 152] : [138, 108, 42];
    for (let x = bx + 6; x < bx + row - 6; x += 18) {
      for (let y = caseY + 8; y < caseY + base.h - 10; y++) {
        sh.put(x, y, rib, 9);
        sh.put(x + 1, y, shd, 9);
      }
    }
  }

  // Engine-specific signature piece (strictly gated so tiller NEVER wears scooter's cowl!)
  if (look.id === 'scooter') sh.piece(P['own-scooter'], x0 + 30, FLOOR - 70, w('own'));
  else if (look.id === 'tiller') sh.piece(P['own-tiller'], x0 + 26, FLOOR - 62, w('own'));
  else if (look.id === 'pump') sh.piece(P['own-pump'], bx + row - 3, potY - 2, w('own')); // bolted to the barrel
  else if (look.id === 'six') sh.piece(P['own-six'], x0 + wide - 10, headY - 4, w('own'));
  else if (look.id === 'f1' && !turbo && !isSuper) sh.piece(P['own-f1'], bx + Math.round((row - P['own-f1'].w) / 2), coverY - 28, w('own'));

  if (diesel) for (let i = 0; i < cols; i++) sh.piece(cover, bx + i * pitch, coverY, w('cover'));
  else sh.piece(cover, bx, coverY, w('cover'), { wide: row });
  sh.seam(bx, bx + row, coverY + cover.h - 1, 0.26);

  // --- Exhaust pipes & tips (tip-mega now works on ALL engines!) ---
  const hot = Array.from({ length: cols }, (_, i) => port(i, 'exh'));
  const T = turbo ? { x: x0 - 74, y: coverY - 46 } : null;
  const r = small ? 4.5 : diesel ? 5 : 4.6;
  if (X) {
    X.front(); if (T) { if (air.second) secondTurbo(sh, air, D, H, E, T.x, T.y); sh.piece(turbo, T.x, T.y, turboSkin(D)); installWheel(sh, turbo, T.x, T.y, D); }
  } else if (T) {
    const [hx, hy] = on(turbo, T.x, T.y, 'hot');
    const down = curve([[hx - 3, hy - 22], [hx + 2, T.y - 6], [hx - 14, T.y - 30], [hx - 46, T.y - 42]]);
    if (turbo.nozzle) tip(sh, T.x + turbo.nozzle[0], T.y + turbo.nozzle[1], -1, 0);
    else { sh.tube(down, 8, (s, u, l) => E(s, 0.25 + u * 0.75, l | 0, 3), { tag: 4 }); mouth(sh, down, 8); }
    hot.slice().reverse().forEach(([px, py], k) => {
      pipe([[px, py], [px - 5, py + 13 - k * 0.6], [px - 24, py + 17 - k * 3], [x0 + 6 - k * 2, py + 10 - k * 4], [hx + 14 - k * 2, hy + 10 - k * 2], [hx, hy]], r);
    });
    if (air.second) secondTurbo(sh, air, D, H, E, T.x, T.y);
    sh.piece(turbo, T.x, T.y, turboSkin(D));
    installWheel(sh, turbo, T.x, T.y, D);
  } else if (m.exh === 'none') {
    for (const [px, py] of hot) mouth(sh, [[px + 1, py - 3], [px, py - 1], [px - 1, py + 1]], r); // nothing on it: a row of holes
  } else if (isSuper && !small) {
    // Short headers into a common side dump, clear of the blower drive.
    const y=hot[0][1]+18;
    for (const [x,h] of hot) pipe([[x,h],[x-3,h+11],[x-14,y]],r);
    const dump=curve([[hot.at(-1)[0]-14,y],[bx+24,y],[bx-24,y+5],[bx-52,y-4]]);
    sh.tube(dump,7,(s,u)=>E(s,u),{tag:4});
    mouth(sh,dump,7);
  } else if (diesel) {
    const y = hot[0][1] + 2, X = x0 - 6;
    for (const [px, py] of hot) pipe([[px, py - 2], [px - 3, py + 5], [px - 10, y + 6]], r);
    pipe([[hot[cols - 1][0] - 6, y + 7], [hot[0][0], y + 7], [X + 8, y + 5], [X, y - 10], [X, coverY - 30], [X, 26]], 6.5);
    sh.piece(P[m.exh === 'muff' ? 'tip-can' : 'tip-flap'], X - 8, m.exh === 'muff' ? 20 : 14, { main: D.exhaust, fit: D.fit }); tip(sh, X, 16, -0.3, -0.95);
  } else if (small) {
    const [px, py] = hot[0];
    if (m.exh === 'chamber' || twoStroke) {
      pipe([[px, py], [px - 12, py + 8], [px - 24, FLOOR - 34], [px - 60, FLOOR - 24]], r);
      sh.piece(P['tip-chamber'], px - 106, FLOOR - 38, { main: D.exhaust }, { flip: true, tag: 4 }); tip(sh, px - 105, FLOOR - 27, -1, 0);
    } else {
      pipe([[px, py], [px - 12, py + 6], [px - 20, py + 30], [px - 24, FLOOR - 34], [px - 52, FLOOR - 16], [px - 96, FLOOR - 24], [px - 118, FLOOR - 40]], r);
      if (/mega|horn|muff/.test(m.exh)) tip(sh, px - 144, FLOOR - 50, -0.8, -0.6); else tip(sh, px - 118, FLOOR - 40, -0.8, -0.6);
      if (m.exh === 'mega') sh.piece(P['tip-mega'], px - 146, FLOOR - 54, { main: D.exhaust }, { flip: true, tag: 4 });
      else if (m.exh === 'horn') sh.piece(P['tip-horn'], px - 150, FLOOR - 58, { main: D.exhaust, trim: 'brass' }, { flip: true, tag: 4 });
      else if (m.exh === 'muff') sh.piece(P['tip-can'], px - 154, FLOOR - 52, { main: D.exhaust }, { flip: true, tag: 4 });
    }
  } else {
    hot.forEach(([px, py]) => {
      const L = { stub: 0.35, tubes: 1.25, horn: 1.15, mega: 1.0, muff: 0.85, tuned: 1.05 }[m.exh] || 0.9;
      const topX = Math.round(px - 44 * L), topY = Math.round(py - 62 * L);
      const q = [[px, py], [px - 4, py + 12], [px - 22, py + 10], [px - 34 * L, py - 26 * L], [topX, topY]];
      pipe(q, r);
      if (/mega|horn|muff/.test(m.exh)) tip(sh, topX - 15, topY - 11, -0.7, -0.7);
      if (m.exh === 'mega') sh.piece(P['tip-mega'], topX - 18, topY - 12, { main: D.exhaust }, { flip: true, tag: 4 });
      else if (m.exh === 'horn') sh.piece(P['tip-horn'], topX - 22, topY - 16, { main: D.exhaust, trim: 'brass' }, { flip: true, tag: 4 });
      else if (m.exh === 'muff') sh.piece(P['tip-can'], topX - 24, topY - 12, { main: D.exhaust }, { flip: true, tag: 4 });
      else mouth(sh, curve(q), r);
    });
    if (m.exh === 'tuned') {
      sh.piece(P['tip-collector'], bx - 30, headY - 8, { main: D.exhaust }, { tag: 4 });
    }
  }

  // Roots supercharger stands proud ON TOP of the cover with belt to crank pulley!
  let superBox = null;
  if (isSuper) {
    const sc = isSuper;
    const scX = bx + Math.round((row - sc.w) / 2), scY = coverY - sc.h + 2;
    superBox = { sc, scX, scY };
  }

  // --- Plumbing (ALL ports read cleanly from pieces.json!) ---
  if (rad) {
    hose(sh, [bx + row - 6, headY + 6, 1, -0.4], [...on(rad, rx, ry, 'top', true), -1, 0], H('water', 0));
    hose(sh, [x0 + wide - 8, caseY + 14, 1, 0.2], [...on(rad, rx, ry, 'low', true), -1, 0], H('water', 1));
  }
  if (T) {
    const [ox, oy] = on(turbo, T.x, T.y, 'out'), y = coverY - (vee ? 24 : 16);
    if (ic) {
      hose(sh, [ox, oy + 2, 0.1, -1], [...on(ic, icX, icY, 'in'), -0.4, -1], H('boost'));
      hose(sh, [...on(ic, icX, icY, 'out'), 0.4, -1], superBox ? [superBox.scX + superBox.sc.w - 14, superBox.scY + 5, 0.5, -1] : [bx + row - 10, y, 1, -0.2], H('boost'));
    } else {
      hose(sh, [ox, oy + 3, 0.1, -1], superBox ? [superBox.scX + 16, superBox.scY + 5, -0.4, -1] : [bx + 12, y, -1, -0.2], H('boost')); // a turbo on a blown engine blows into the blower
    }
    const [ax, ay] = on(turbo, T.x, T.y, 'oil');
    hose(sh, [ax, ay, 0.4, -1], [x0 + 16, caseY + 8, -0.7, -0.4], H('oil'));
    hose(sh, [ax - 2, ay + 18, 0, 1], [x0 + 12, caseY + 24, -1, 0], H('water', 1));
    hose(sh, [bx + row - 4, headY + 12, 1, 0.4], [x0 + wide - 8, caseY + 18, 1, -0.2], H('water', 0));
  }

  if (diesel) {
    const pKey = M.spark === 'rail' ? 'spark-rail' : 'spark-pump';
    const p = P[pKey];
    const px = bx + Math.min(34, Math.max(8, Math.round((row - p.w) / 2))), py = caseY + 4;
    if (tankPos) {
      // Clean routing around/below flywheel — zero floating hoses!
      const right = turbo || isSuper; // the side the tank stands on
      const feedSide = right ? [px + p.w - 4, py + 18, 1, 0.3] : [px + 2, py + 22, -0.6, 0.6];
      const far = Math.hypot(tankPos[0] - feedSide[0], tankPos[1] - feedSide[1]), line = H('fuel', 0);
      hose(sh, [tankPos[0], tankPos[1], right ? -0.3 : 0.3, -1], feedSide, right ? Object.assign(line, { slack: Math.min(line.slack, 36 / far) }) : line); // a long line is clipped up, or it would hang under the sump
    }
    sh.piece(p, px, py, w('pump', { main: D.pump || 'cast' }));
    // Distinct brass high-pressure injector hard-lines (NO oil hose drawn over top!)
    const keys = Object.keys(p.ports);
    for (let i = 0; i < cols; i++) {
      const k = keys[Math.min(keys.length - 1, Math.floor((i * keys.length) / Math.max(1, cols)))];
      const [a, b] = on(p, px, py, k);
      const [c, d] = port(i, 'plug');
      sh.tube(hang([a, b, 0, -1], [c, d, -0.35, -1], 0.08, 5), 1.35, (s) => finish('brass')(s), { tag: 9 });
      sh.tube([[c, d - 2], [c, d + 2]], 2.0, (s) => finish('steel')(s), { tag: 9 });
    }
  } else {
    const y = turbo ? coverY - (vee ? 24 : 16) + 9 : coverY - 8;
    if (tankPos) {
      if(isSuper){
        const fy=coverY+3;
        sh.tube([[bx+6,fy],[bx+row-6,fy]],2,(s)=>finish('brass')(s));
        hose(sh,[...tankPos,0,-1],[bx+row-6,fy,1,0],H('fuel',0));
      } else if(!turbo && m.intake==='one'){
        const carb=P['intake-carb'];
        const inlet=on(carb,bx+Math.round((row-carb.w)/2),coverY-carb.h-2,'in');
        hose(sh,[...tankPos,0,-1],[...inlet,-1,0],H('fuel',0));
      } else if (small) hose(sh, [tankPos[0], tankPos[1], 0, -1], [bx + 50, headY + 17, 0.4, 1], H('fuel', 0));
      else {
        const c = P[m.intake === 'slide' ? 'intake-slide' : m.intake === 'stacks' ? 'intake-trumpet' : 'intake-carb'];
        const rail = coverY - c.h + 5 + c.ports.in[1];
        hose(sh, [tankPos[0], tankPos[1], 0, -1], turbo ? [bx + row - 12, y, 1, 0] : [bx + row - 27 + (c.w >> 1) - 3, rail, 1, 0], H('fuel', 0));
        if (!turbo && cols > 1 && m.intake !== 'one') hose(sh, [bx + row - 32, rail + 1, -1, 0], [bx + 32, rail + 1, 1, 0], Object.assign({}, H('fuel', 0), { slack: 0, end: '' }));
        if (vee && turbo) hose(sh, [bx + row - 12, y + 1, -1, 0.2], [bx + 20, y + 1, 1, 0.2], Object.assign({}, H('fuel', 1), { slack: 0.1 }));
      }
    }
    // Electric-start battery box on multi-cyl petrol engines!
    if (!look.linked && !B && look.id !== 'twin' && !small && !rad && !ic && P['box-battery'] && M.spark !== 'mag') {
      const bat = P['box-battery'];
      const batX = x0 + wide + 8, batY = FLOOR - bat.h;
      if (batX + bat.w < WIDE - 54) {
        sh.piece(bat, batX, batY, w('fit', { main: 'matte#22262e', mark: 'paint#b82a2a' }));
        hose(sh, [...on(bat, batX, batY, 'out'), 0, -1], [bx + row + 8, caseY + 18, 0.5, 0.3], { kind: 'lead', colour: '#d83028', r: 1.4, slack: 0.2 });
      }
    }
    const useMag = small || M.spark === 'mag';
    const s = useMag ? P['spark-mag'] : vee ? P['own-v8'] : P['spark-mag'];
    const sx = small ? x0 - 2 : bx + row + 2, sy = small ? caseY - 18 : vee ? headY - 16 : caseY - 14;
    sh.piece(s, sx, sy, w('spark', { main: M.spark === 'mag' ? 'anodised#ff2e93' : (D.spark || 'black'), mark: D.sparkCap || 'paint#c03028' }));
    const [a, b] = on(s, sx, sy, 'out');
    for (let i = 0; i < cols; i++) {
      const [c, d] = port(i, 'plug');
      hose(sh, [a - 6 + i * 3, b, 0, -1], [c, d, 0.25, -1], Object.assign({}, H('lead', i), { slack: small ? 0.2 : -0.05 }));
      sh.tube([[c, d - 3], [c, d], [c, d + 4]], 1.8, (q) => finish(D.boot || 'black')(q), { tag: 9 });
      if (M.spark === 'twin') {
        hose(sh, [a - 4 + i * 3, b + 2, 0.2, -1], [c + 6, d + 2, 0.3, -1], Object.assign({}, H('lead', i + 1), { slack: 0.08 }));
        sh.tube([[c + 6, d - 1], [c + 6, d + 5]], 1.6, (q) => finish(D.boot || 'black')(q), { tag: 9 });
      }
    }
  }

  { // the one thing no other engine has
    const q = P['own-' + look.id], spot = SPOT[look.id]; if (q && spot) {
      const cp = P[m.intake === 'slide' ? 'intake-slide' : m.intake === 'stacks' ? 'intake-trumpet' : 'intake-carb'], topY = isSuper ? coverY + 3 : turbo ? coverY - (vee ? 24 : 16) - 6 : diesel || m.intake === 'one' ? coverY + 3 : coverY - cp.h + 12, edge = x0 + wide, right = Math.min(bx + row, edge);
      const [ox, oy] = { top: [right - q.w - 2, topY - q.h], side: [edge - q.w - 26, FLOOR - q.h - 5], end: [edge - q.w + 5, FLOOR - q.h - 3], nose: [edge - 46, FLOOR - q.h - 14], cover: [right - q.w - 2, coverY + cover.h - q.h + 1], gen: [edge - (look.linked ? q.w : 5), FLOOR - q.h - 2] }[spot];
      if (look.id === 'four' && !turbo && !isSuper) for (let i = 0; i + 1 < cols; i += 2) sh.piece(q, bx + i * pitch + pitch - (q.w >> 1), coverY - q.h + 8, w('own')); // a pair of carburettors to every two cylinders
      else sh.piece(q, Math.max(2, ox), Math.max(2, oy), w('own')); } }
  if (B) hangBay(sh, B, P, D, w, H, x0 + wide + (ic ? 24 + ic.w : rad ? 34 + rad.w - 4 : look.id === 'twin' ? 44 : 4), [bx + row - 6, headY + 8], [x0 + wide - 8, caseY + 16], FLOOR);

  if (superBox) { // last of all, so the leads and the injector lines go behind it
    const { sc, scX, scY } = superBox;
    if (ic && !T) { hose(sh, [...on(sc, scX, scY, 'out'), 1, 0.2], [...on(ic, icX, icY, 'in'), -0.4, -1], H('boost')); hose(sh, [...on(ic, icX, icY, 'out'), 0.4, -1], [bx + row - 8, coverY + 4, 0.8, 0.2], H('boost')); }
    hangBlower(sh, sc, D, w, scX, scY, x0 + 1, FLOOR - 26, air.over);
  }
  sh.inlet = [bx + row - 8, coverY + 3, 1, -0.4]; if (air.gas) hangBottles(sh, D, H);
  drawLetteringAndDecor(sh, D, look, x0, wide, bx, row, cover, coverY, caseY, base.h, diesel, pitch);
  for (const c of D.charms || []) {
    const p = P[c.piece];
    if (p) sh.piece(p, Math.round(x0 + wide * c.x), Math.round(coverY + c.y), { main: 'steel' });
  }
  sh.floor = FLOOR; return X ? X.done() : sh;
}

/** Public workshop assembler — seamlessly supports coupled engines (pair=2 or 3)! */
export function assemble(look, P) {
  const m = whole(look.id, look.mods);
  const pair = Math.max(1, Math.min(3, m.pair || 1));
  if (pair === 1) return assembleSingleUnit(look, P);
  // Reserve space using silhouettes, but run the shaft between crank centres.
  const make = (gearbox, through = true) => assembleSingleUnit({...look, gearbox, linked:true, through, mods:{...look.mods,pair:1}},P);
  const bare = make(''), last = m.lay === 'radial' || bayOf(look, P) ? make('', false) : bare, first = look.gearbox ? make(look.gearbox) : bare;
  const cpl = P.coupler, gap = cpl.w+12;
  let cursor=12;
  const units = Array.from({length:pair},(_,i)=>{
    const u=!i?first:i===pair-1?last:bare;
    let lo=u.w,hi=0;
    for(let j=3;j<u.d.length;j+=4) if(u.d[j]){
      const x=(j>>2)%u.w; lo=Math.min(lo,x); hi=Math.max(hi,x);
    }
    const dx=cursor-lo;
    cursor=dx+hi+1+gap;
    return {u,dx,hi};
  });
  const floor=Math.max(...units.map(({u})=>u.floor));
  for(const q of units) q.dy=floor-q.u.floor;
  const sh=new Sheet(Math.max(BIG[0],cursor-gap+12),Math.max(...units.map(({u,dy})=>u.h+dy))); sh.floor=floor;
  const steel=finish('steel');
  for(let i=1;i<pair;i++){
    const {u,dx,dy,hi}=units[i-1], next=units[i];
    const y=u.drive[2]+dy, left=dx+u.drive[1]-6, right=next.dx+next.u.drive[0]+6;
    sh.tube([[left,y],[right,y]],5,(s,u)=>steel(s,u),{tag:9});
    for(const x of [left+8,right-8]) sh.tube([[x-2,y],[x+2,y]],8,(s,u)=>steel(s,u));
    sh.piece(cpl,dx+hi+7,y-(cpl.h>>1),{main:look.dress?.fit||'steel',fit:'brass'});
  }
  for(const {u,dx,dy} of units) for(let j=0;j<u.d.length;j+=4) if(u.d[j+3]){
    const k=j>>2;
    sh.put(dx+k%u.w,dy+Math.floor(k/u.w),u.d.subarray(j,j+3),u.tag[k]);
  }
  for(const {u,dx,dy} of units) for(const [x,y,a,b] of u.tips||[]) tip(sh,x+dx,y+dy,a,b);
  for(const {u,dx,dy} of units) (sh.pipes??=[]).push(...movePipes(u.pipes||[],dx,dy));
  sh.drive=[units[0].dx+units[0].u.drive[0],units.at(-1).dx+units.at(-1).u.drive[1],units[0].u.drive[2]+units[0].dy];
  for(const {u,dx,dy} of units) for(const w of u.wheels||[]) (sh.wheels??=[]).push({...w,x:w.x+dx,y:w.y+dy});
  for(const {u,dx,dy} of units) for(const w of u.drives||[]) (sh.drives??=[]).push({...w,x:w.x+dx,y:w.y+dy});
  return sh;
}
