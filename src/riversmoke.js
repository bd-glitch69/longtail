// WHAT THE BOATS LET OUT INTO THE AIR, and the picture of it. The air itself is Gobsled's (src/smoke/): it has a speed and a pressure everywhere, hot parts of it rise, the hull shoves it aside, and nobody draws a curl.
// Here is only what comes out of an engine: where, how fast, how hot, how dirty, and whether any of it is still burning.
// PICTURE ONLY. It reads the race and never writes to it, and has its own dice, so the race is the same race with it on or off, on every machine.
//   how fast   the gas the engine really passes: its size, its revs, its throttle, its boost and its heat, over the size of the pipe
//   how dirty  a warm healthy petrol engine is all but clear. A diesel waiting for its turbo has more fuel than air and is black, and clears as the boost comes. A two-stroke burns its oil. A hurt engine burns oil it should not
//   flame      fuel that did not burn in the engine burns at the end of the pipe as far out as it has to go for the air: a rich engine a little, a bang that did not come (src/misfire.js) all of it, all at once
//   a blown one lets go of what was in it, burns a while on its own oil, and smokes until somebody comes for it
// JUDGED BY EYE, not measured: how thick each kind of smoke is, and how much fuel each kind of engine leaves over.
import { Air, LEVELS } from './smoke/air.js'; import { Jets, JET, gasOf } from './smoke/jet.js'; import { Painter } from './smoke/puffgl.js'; import { Dye, TUNE } from './smoke/dye.js';
import { INKS, PUFFS, PW } from './smoke/puffslow.js'; import { SOOT, GREY, STEAM, BLUE, MOST } from './smoke/gas.js';
import { RNG } from './rng.js'; import { inferEngineId } from './audio-profiles.js'; import { recipeOf, spinOf, whole } from './engine-mods.js'; import { port, quiet } from './pipework.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), TAU = Math.PI * 2;

// ---- whether it is wanted
const KEY = 'longtail.smoke';
/** A computer has it unless it is told not to, in a narrow window too, where it gets the phone's pages. A phone, which is worked with a finger, has the old puffs unless it is told otherwise: nobody has yet felt how warm this makes one. */
export const smokeOn = () => { try { const v = localStorage.getItem(KEY); return v ? v === '1' : !(document.documentElement.classList.contains('phone') && matchMedia('(pointer: coarse)').matches); } catch (e) { return true; } };
export const setSmoke = (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* only for this visit */ } wanted = on; if (on && S === null) S = undefined; };
let wanted, S; // S: undefined not tried yet, null this machine cannot

/** The colours a fuel burns in, cool edge and hot heart. Petrol, diesel and the rest are the painter's own orange. */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), BURN = { nitro: ['#c9e02a', '#fbffd0'], meth: ['#4a78f0', '#d8e6ff'], gas: ['#2f9df0', '#dff4ff'], propane: ['#2f9df0', '#dff4ff'], moon: ['#f060b8', '#ffe6f6'] };
for (const k in BURN) BURN[k] = BURN[k].map(rgb);
/** More fuel than an engine can use, as a share of it. */
const RICH = { nitro: 0.55, meth: 0.3, moon: 0.2, soot: 0.15, castor: 0.1, fryer: 0.08, gas: 0.04, propane: 0.05 };

/** What there is to know about the engine itself, once for each boat. */
const KNOWN = new WeakMap(); function engineOf(b) {
  let e = KNOWN.get(b); if (e) return e; const id = recipeOf(b.spec.engineId) ? b.spec.engineId : inferEngineId(b.spec), m = b.spec.mods && typeof b.spec.mods === 'object' ? b.spec.mods : null, w = whole(id, m), oil = w.kind === 'D' || w.kind === 'T' || !!b.spec.diesel, two = w.kind === '2' || w.kind === 'T';
  e = { w, oil, two, spin: spinOf(id), port: port(w) / 1000, hushed: w.exh === 'muff' || quiet(w.exh, w), long: { none: 0, stub: 0.35, tubes: 1.3, horn: 1.2, muff: 2, mega: 0.7 }[w.exh] ?? 0.8, rich: RICH[w.fuel] || 0, burn: BURN[w.fuel] || null, anti: !!(m && m.spark === 'anti') }; KNOWN.set(b, e); return e;
}

/** One boat's smoke. */
class Plume {
  constructor(k, dye) { this.k = k; this.air = new Air(); this.jets = new Jets(); this.dye = dye; this.R = { track: { at: () => 0, up: () => 1e3, zone: () => 'moor', x0: -1e9, endX: 1e9 }, w: { bodies: [], ground: null }, x: 0, v: 0, water: null, wx: null }; this.reset(null); }
  reset(b) { this.b = b; this.air.reset(); this.jets.reset(); this.dye.reset(); this.owed = 0; this.r = new RNG(29 + this.k); this.dead = b && b.blown ? 9 : 0; this.wet = 0; this.pop = 0; this.gust = 0; this.miss = 0; this.drawn = false; this.fires = []; this.dyed = null; this.dyedN = 0; this.seenBlown = !!(b && b.blown); }
  /** The boat as the air meets her: her hull in four blocks, then her engine and her driver, which only stir it. */
  bodies(b) {
    const c = Math.cos(b.th), s = Math.sin(b.th), P = (lx, ly) => [b.x + c * (lx - b.cgx) - s * (ly - b.cgy), b.y + s * (lx - b.cgx) + c * (ly - b.cgy)], L = this.R.w.bodies, end = b.st && b.st.broke >= 0 ? b.st.broke : 1; L.length = 0; this.P = P;
    const poly = []; for (let i = 0; i < 4; i++) { const u0 = i / 4 * end, u1 = (i + 1) / 4 * end, x0 = (u0 - 0.5) * b.L, x1 = (u1 - 0.5) * b.L, fb = b.fb || 0.4, wv = [P(x0, b.keelY(u0)), P(x1, b.keelY(u1)), P(x1, b.keelY(u1) + fb), P(x0, b.keelY(u0) + fb)], wn = wv.map((p, n) => { const q = wv[(n + 1) % 4], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.sqrt(dx * dx + dy * dy) || 1; return [dy / l, -dx / l]; }); poly.push({ wv, wn }); }
    L.push({ x: b.x, y: b.y, R: b.L * 0.6 + 0.5, r: 0, vx: b.vx, vy: b.vy, w: b.om || 0, polys: poly, hard: true });
    const [ex, ey] = P(b.xe, 0.85); L.push({ x: ex, y: ey, R: 0.4, r: 0.4, vx: b.vx, vy: b.vy, w: 0, hard: false }); if (!b.crashed) { const [dx, dy] = P(b.xd0 + (b.lean || 0), 1.1 + (b.up || 0)); L.push({ x: dx, y: dy, R: 0.32, r: 0.32, vx: b.vx, vy: b.vy, w: 0, hard: false }); }
  }
  /** The ends of her pipes, as they are now: place, which way, and how wide. */
  ends(b, e, tips) {
    const c = Math.cos(b.th), s = Math.sin(b.th), T = tips && tips.length ? tips : [[b.xe - 0.1, 1.35, -0.8, 0.6]], d = clamp(e.port * Math.sqrt(e.w.total / T.length) * 0.85, 0.028, 0.16); return T.map(([lx, ly, a, up]) => { const [x, y] = this.P(lx, ly), l = Math.sqrt(a * a + up * up) || 1; a /= l; up /= l; return [x, y, c * a - s * up, s * a + c * up, d]; });
  }
  /** What the engine is doing, turned into what it lets out. */
  sources(b, dt, tips) {
    const e = engineOf(b), T = b.tele || {}, j = this.r, g = this.air, s = b.spec, near = (a) => j.range(-a, a); this.fires.length = 0; this.gust += dt; this.bodies(b); const [ex, ey] = this.P(b.xe, 0.95), ht = b.ht;
    if (b.blown && !this.seenBlown) { this.seenBlown = true; this.dead = 0; this.boiled = /SEIZED|COOKED/.test(String(b.status)); } if (b.crashed) { if (this.wet < 1.6 && b.y < 1 && (b.rpm > 0 || this.wet > 0 || Math.abs(b.vx) > 1)) { // a hot engine goes into the river
        this.wet += dt; const n = dt * 60 * (1.6 - this.wet); for (let i = 0; i < n; i++) if (n >= 1 || j.next() < n) g.puff(b.x + near(0.9), 0.15, b.vx * 0.3 + near(1.2), j.range(0.8, 3), j.range(0.16, 0.34), STEAM, j.range(0.25, 0.6), 80); } return; }
    if (b.blown) return this.wreck(b, e, dt, ex, ey);
    if (!(b.rpm > 200)) return;
    const u = clamp(b.rpm / s.redline, 0, 1.3), cut = !!T.cut, thr = cut ? 0 : b.throttle, full = s.boostBar > 0 ? clamp(b.boost / s.boostBar, 0, 1) : 1, lag = s.boostBar > 0 ? thr * (1 - full) : 0, load = thr * (0.35 + 0.65 * Math.min(1, u)), hot = ht ? ht.Tg : 250 + 450 * load, ill = clamp(b.dmg || 0, 0, 1), revs = b.rpm / 60 * e.spin, E = this.ends(b, e, tips), n = E.length;
    // bangs that did not come: the fuel goes down the pipe and lights there. A thirsty engine shut off at speed does it too, and one with anti-lag does it on purpose
    if (b.fire) { let m = 0; for (const q of b.fire.missed) m += q; if (m > this.miss && j.next() < 0.55) { this.pop = 0.05; this.at = j.int(0, n - 1); } this.miss = m; }
    if (!e.oil && !e.hushed && u > 0.45 && (cut || (thr < 0.12 && b.launched)) && j.next() < dt * (e.anti ? 26 : cut ? 16 : 4 + 14 * e.rich)) { this.pop = 0.045; this.at = j.int(0, n - 1); } this.pop -= dt;
    const mix = e.oil ? [[SOOT, 0.09 + (s.boostBar > 0 ? 0.28 : 0.28 + 1.1 / (1 + e.w.cc / 1500)) * load * load + 2.6 * lag * lag + (e.w.fuel === 'soot' ? 0.8 * load : 0) + 0.7 * ill * load], [GREY, 0.04 + 0.05 * load + 0.35 * ill + (e.w.fuel === 'fryer' ? 0.3 : 0)]]
      : [[GREY, 0.025 + 0.05 * load + (e.two ? 0.22 + 0.2 * load : 0) + 0.5 * ill + (e.w.fuel === 'castor' ? 0.35 : 0) + (e.w.fuel === 'nitro' ? 0.2 * load : 0)], [SOOT, 0.25 * lag * lag + 0.25 * ill * load + 0.1 * e.rich * load]]; if (this.pop > 0) mix.push([GREY, 0.45]);
    this.jets.blow(b, { at: () => E, b, own: [], Q: gasOf(e.w.cc, revs, thr, b.boost || 0, hot, e.two), hz: revs * (e.two ? 1 : 0.5) * e.w.total, T: Math.max(60, hot - 80) * 0.7, mix: mix.filter((q) => q[1] > 0.015) });
    // and what is still burning when it gets out
    if (!e.hushed) { const U = Math.min(JET.fast, gasOf(e.w.cc, revs, thr, b.boost || 0, hot, e.two) / n / (0.7854 * E[0][4] ** 2)), left = e.oil ? 0.35 * Math.max(0, lag - 0.55) : (0.16 + 0.2 * load * load + e.rich * load + 0.25 * lag) * load * clamp(1.25 - 0.75 * e.long, 0.12, 1.25) * (s.boostBar > 0 ? 0.55 : 1); /* a turbo has most of it first */
      E.forEach((t, i) => { const f = this.pop > 0 && i === this.at ? j.range(0.6, 1.1) : left * j.range(0.45, 1.25); if (f > 0.035) this.fires.push([t, Math.max(U, f > 0.4 ? 45 : 8), f, j.next()]); }); }
    if (ht && ht.Tc > ht.boil && j.next() < dt * 26) g.puff(ex + near(0.25), ey + 0.35, b.vx * 0.85 + near(0.8), j.range(1.4, 3.4), j.range(0.09, 0.18), STEAM, j.range(0.35, 0.8), 80); // the kettle
  }
  /** An engine that has let go. dead: seconds since. */
  wreck(b, e, dt, ex, ey) {
    const j = this.r, g = this.air, t = this.dead, near = (a) => j.range(-a, a), big = clamp(Math.sqrt(e.w.cc / 2500), 0.35, 1.8), some = (n) => Math.floor(n + j.next()), hotOnly = this.boiled; this.dead += dt; const lump = Math.max(0.15, 1 + 0.75 * (Math.sin(this.gust * 13) + Math.sin(this.gust * 7.3 + 2)) * 0.7);
    if (t < 0.11 && !hotOnly) for (let i = some(dt * 900 * big); i > 0; i--) { const a = j.range(-0.4, 3.5), v = j.range(2, 11) * Math.sqrt(big); g.puff(ex + near(0.25), ey + near(0.2), b.vx + Math.cos(a) * v, Math.sin(a) * v + 1.5, j.range(0.12, 0.27) * Math.sqrt(big), SOOT, j.range(0.3, 0.9), 1100, 0, j.range(0.35, 1.2)); } // what was in it
    const burn = hotOnly ? 0.25 * Math.exp(-t / 3) : Math.exp(-t / 5), still = 1 / (1 + Math.abs(b.vx) * 0.05); // oil on hot iron; the wind of going along takes the flame off it
    for (let i = some(dt * 62 * burn * big * (0.5 + still) * lump); i > 0; i--) g.puff(ex + near(0.3), ey + near(0.12), b.vx * 0.94 + near(0.5), j.range(0.4, 1.6), j.range(0.09, 0.16) * big, SOOT, j.next() < 0.3 ? 0.8 : 0, 900, 0, j.range(0.6, 1.15));
    for (let i = some(dt * 46 * lump * (0.3 + 0.7 * Math.exp(-t / 9))); i > 0; i--) g.puff(ex + near(0.25), ey + j.range(0, 0.3), b.vx * 0.9 + near(0.7), j.range(0.6, 2.2), j.range(0.12, 0.24) * Math.sqrt(big), hotOnly ? (j.next() < 0.6 ? STEAM : GREY) : j.next() < 0.88 ? SOOT : GREY, j.range(0.35, 0.85), 240 * (0.3 + burn));
    if (b.ht && !b.ht.air && t < 7) for (let i = some(dt * (hotOnly ? 16 : 5) * (1 - t / 7)); i > 0; i--) g.puff(ex + near(0.3), ey, b.vx * 0.9 + near(1), j.range(1, 3), j.range(0.1, 0.2), STEAM, j.range(0.3, 0.7), 80); // and its water
  }
  tick(dt, b, view, wind, tips) {
    const R = this.R, g = this.air; if (this.b !== b) this.reset(b); if (dt > 0) { this.sources(b, dt, tips); this.jets.step(dt, R, g, false); this.owed += Math.min(dt, 0.05); } if (this.owed <= 1 / 95) return;
    R.x = b.x; R.v = Math.abs(b.vx) > 0.5 ? b.vx : 0; R.wx = { speed: 1, breeze: (x0, x1) => ({ x0, u: new Float32Array(Math.ceil((x1 - x0) / 2) + 2).fill(-(wind || 0) - 0.4) }) }; const W = { cx: view.kx, cy: view.vh / 2 - 1, vw: view.w / view.S, vh: view.vh, near: b.x, S: view.S };
    const L = g.src.slice(g.src === this.dyed ? this.dyedN : 0); g.wanted = true; g.go(this.owed, R, W, null); this.dyed = g.src; this.dyedN = g.src.length; this.dye.step(this.owed, L, (k) => [INKS[k][1] * THICK[k], TINT[k][0], TINT[k][1]], g.wind, W, R, false); this.owed = 0;
  }
  /** The flame at the end of a pipe: as long as it takes the fuel to find its air, bent by the wind of going along, a chain of licks. Ten numbers each, as src/smoke/puffgl.js has them. */
  licks(D, o, v, my) {
    let n = 0; const b = this.b, S = v.S; for (const [[x0, y0, dx, dy, d], U, f, z] of this.fires) {
      const stop = d * (1.4 + 11 * f); let x = x0, y = y0, w = d, vx = b.vx + dx * U, vy = b.vy + dy * U, wag = (z - 0.5) * 0.25; for (let i = 0; i < 9 && w < stop && n < 700; i++) {
        const rx = vx + v.wind, ry = vy, s = Math.sqrt(rx * rx + ry * ry) + 0.1, gx = vx - b.vx, gy = vy - b.vy, go = Math.sqrt(gx * gx + gy * gy) + 0.1, step = Math.max(0.6 * w, 0.03) / go, cross = Math.abs(rx * gy - ry * gx) / go, w2 = Math.min(stop, w + (JET.wide * Math.min(s, go * 1.5) + JET.bent * cross * 0.6) * step), k = w / w2, q = 1 - (w - d) / (stop - d + 1e-6);
        const nx = b.vx + gx * k - (1 - k) * (b.vx + v.wind) * 0.8, ny = b.vy + gy * k + 6 * step, lx = go * step; const X = (x - v.kx) * S + v.w / 2, Y = my - y * S, r = Math.max(1.5, w * (0.95 + 0.45 * q) * S), G = clamp(0.3 + 2.6 * q * (0.5 + f), 0.12, 4);
        D[o] = X; D[o + 1] = Y; D[o + 2] = 1; D[o + 3] = Math.atan2(-gy, gx) - 1.5708 + wag * i * 0.3; D[o + 4] = 0; D[o + 5] = 0; D[o + 6] = 0; D[o + 7] = ((z * 97 + i) & 3) + G / 8; D[o + 8] = r; D[o + 9] = Math.max(r * 1.3, lx * S * 1.6); o += 10; n++;
        x += (vx - b.vx + nx - b.vx) * 0.5 * step; y += (vy - b.vy + ny - b.vy) * 0.5 * step; vx = nx; vy = ny; w = w2; } } return n;
  }
}
/** How thick and how bright each kind is out of doors, next to what Gobsled has them in a tunnel. */
const THICK = INKS.map((q, k) => ({ [SOOT]: 0.62, [GREY]: 0.55, [STEAM]: 0.5 })[k] ?? 1), TINT = INKS.map(([c], k) => { const l = (c[0] + c[1] + c[2]) / 765; return [k === SOOT ? l * 0.85 : k === GREY ? l * 1.12 : l, (c[0] - c[2]) / 255 + 0.03]; });

class River {
  constructor(card) { this.card = card; this.P = [0, 1].map((k) => { const d = new Dye(card); if (!k) d.warm(); return new Plume(k, d); }); this.race = null; this.owed = 0; this.gap = 16.7; this.slow = 0; this.level = 0; this.last = 0; }
}
/** On, and this machine can. Asked before anybody draws the old puffs. */
export function smokes() {
  if (wanted === undefined) wanted = typeof document !== 'undefined' && smokeOn(); if (!wanted || S === null) return false; if (S === undefined) { S = null; try { const c = Painter.make(PUFFS, PW, MOST); if (c) S = new River(c); } catch (e) { console.warn('the old smoke, then:', e.message); } } if (S && S.card.lost) S = undefined; return !!S;
}
/** Time goes by on the river. Called where the spray is moved; the smoke itself waits until it is known where the camera is. */
export function smokeTime(dt) { if (S && dt > 0) S.owed += Math.min(dt, 0.1); }
export function smokeClear() { if (S) { S.race = null; S.owed = 0; } }
/** Is the game keeping up? By the clock on the wall. If not, coarser air first, and then the old puffs for the rest of the visit. */
function pace(now) { const d = now - (S.last || now); S.last = now; if (!(d > 0) || d > 200) return; S.gap += (Math.min(d, 80) - S.gap) * 0.05; if (S.gap > 27) { if (++S.slow > 70) { S.slow = 0; S.gap = 16.7; if (S.level < LEVELS.length - 1) { S.level++; for (const p of S.P) p.air.level = S.level; } else { console.warn('this machine is too slow for the smoke: the old puffs'); wanted = false; } } } else S.slow = 0; }
/** Once a picture, before anything is drawn. lines: the picture's y of each lane's water. tips(b): the ends of her pipes, or null. */
export function smokeStep(race, cam, w, lines, tips, fine = 1) {
  if (!smokes()) return false; if (S.race !== race) { S.race = race; for (const p of S.P) p.reset(null); S.owed = Math.min(S.owed, 0.02); } const dt = S.owed; S.owed = 0; pace(performance.now()); if (!S) return false; S.lines = lines; S.fine = Math.max(1, Math.min(3, Math.round(fine) || 1)); S.h = Math.max(...lines) + 8;
  for (const b of race.boats) { const p = S.P[b.lane], v = p.view = { kx: cam.x, ky: 0, S: cam.ppm, w, h: S.h, wind: b.wind || 0, vh: clamp(S.h / cam.ppm, 6, 15) }; p.drawn = false; if (race.solo && b.lane) continue; p.tick(dt, b, v, b.wind || 0, tips(b)); paint(p, v); }
  return true;
}
function paint(p, v) {
  const box = [1e9, 1e9, -1e9, -1e9], hug = (from, to) => { for (let i = from; i < to; i += 10) { if (!(D[i + 7] % 1 > 0)) continue; const x = D[i], y = D[i + 1], r = D[i + 2] * Math.max(D[i + 8], D[i + 9]) * 1.45 + 3; if (x - r < box[0]) box[0] = x - r; if (y - r < box[1]) box[1] = y - r; if (x + r > box[2]) box[2] = x + r; if (y + r > box[3]) box[3] = y + r; } };
  const c = S.card, D = c.data, my = v.h - 8, g = p.air, s = v.S, late = Math.min(0.09, g.late(p.owed)); let n = 0, o = 0, hot = false;
  const put = (x, y, r, a, f, wide, long, z, k) => { if (x < -r * 3 || y < -r * 3 || x > v.w + r * 3 || y > v.h + r * 3) return; D[o] = x; D[o + 1] = y; D[o + 2] = r; D[o + 3] = a; D[o + 4] = 0; D[o + 5] = 0; D[o + 6] = 0; D[o + 7] = (z & 3) + (k === BLUE ? 4 : 0) + f / 8; D[o + 8] = wide; D[o + 9] = long; o += 10; n++; hot = true; };
  for (const F of [g.flying, g.src]) for (let i = 0; i < F.length && n < 1200; i += 10) if (F[i + 9] > 0.01) put((F[i] - v.kx) * s + v.w / 2, my - F[i + 1] * s, Math.max(1, F[i + 4] * s * 1.15), Math.sin(i + p.gust * 9) * 0.4, Math.min(7.9, F[i + 9] * 1.6), 0.95, 1.5, i / 10, F[i + 5]);
  for (let i = 0; i < g.n && n < 1500; i++) { const f = g.GAS[i]; if (f < 0.01) continue; const ax = g.VX[i] - g.UX[i], ay = g.VY[i] - g.UY[i] + 0.7, l = Math.sqrt(ax * ax + ay * ay); put((g.X[i] + g.VX[i] * late - v.kx) * s + v.w / 2, my - (g.Y[i] + g.VY[i] * late) * s, Math.max(1, g.R[i] * s * 1.15), Math.atan2(-ay, ax) - 1.5708 + (g.Z[i] - 0.5) * 0.9, Math.min(7.9, f * 1.6), 0.95 * Math.min(1, 0.3 + f * 1.5), clamp(1.1 + l * 0.2, 1.2, 2.4), g.Z[i] * 997 | 0, g.K[i]); }
  { const m = p.licks(D, o, v, my); n += m; o += m * 10; if (m) hot = true; } hug(0, o); n += p.jets.deal(D, o, Math.min(400, MOST - 5 - n), TINT.map((t, k) => [t[0], t[1]]), v, my);
  const dye = p.dye; if (!n && !dye.on) return; const e = p.b ? engineOf(p.b) : null; box[0] = Math.max(0, Math.floor(box[0])); box[1] = Math.max(0, Math.floor(box[1])); box[2] = Math.min(v.w, Math.ceil(box[2])); box[3] = Math.min(v.h, Math.ceil(box[3])); p.box = box[2] > box[0] && box[3] > box[1] ? box : null; p.lit = hot && !!p.box; p.drawn = true;
  c.paint(n, v.w, v.h, s, v.w * 0.35, -400, Math.round(v.kx * s), 0, hot, dye.on && dye.a ? () => dye.show({ kx: v.kx, ky: 0, S: s, mx: v.w * 0.5, my: 8 }, late) : null, 0.55, p.k, e && e.burn && !p.b.blown ? e.burn : null, S.fine, p.box, p.gust);
}
/** One boat's smoke, or her flames, into the picture. a: how much of it. */
export function smokeLay(ctx, k, a, flame = false) {
  if (!S) return; const p = S.P[k]; if (!p.drawn || (flame && !p.lit)) return; const { w, h } = p.view, c = S.card, F = c.F, a0 = ctx.globalAlpha, sm = ctx.imageSmoothingEnabled; ctx.globalAlpha = a0 * a;
  if (flame && F > 1) { const [x0, y0, x1, y1] = p.box; ctx.imageSmoothingEnabled = true; ctx.drawImage(c.can, x0 * F, c.foot(k, true) + y0 * F, (x1 - x0) * F, (y1 - y0) * F, x0, S.lines[k] - (h - 8) + y0, x1 - x0, y1 - y0); } else { ctx.imageSmoothingEnabled = false; ctx.drawImage(c.can, 0, c.foot(k, flame), w, h, 0, S.lines[k] - (h - 8), w, h); }
  ctx.globalAlpha = a0; ctx.imageSmoothingEnabled = sm;
}
/** For looking at from outside: tools and nobody else. */
export const smokeSeen = () => S && { level: S.level, gap: S.gap, P: S.P.map((p) => ({ n: p.air.n, jets: p.jets.L.length, fires: p.fires.length, burn: p.fires.reduce((q, f) => q + f[2], 0), dye: p.dye.on, ms: p.air.took, work: !!p.air.work, drawn: p.drawn })), wanted };
