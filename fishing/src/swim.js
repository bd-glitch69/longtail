// One fishing session at one swim: the water in front of the pier, the fish in it, your rig, and the fight.
// 240 steps a second, like the racing. Fish decide what to do four times a second. Everything random comes from one seeded stream,
// so the same seed and the same hands give the same session to the bit.
//
// The view is a slice along the river. x is metres out from the pier (downstream), y is metres above the surface (the bed is negative).
// Nothing here is a timing game. A bite is a fish holding the bait and moving; you feel it through the float or the rod tip because the
// line really tightens. The hook sets when the line is tight enough while the bait is in a mouth that fits it.
import { RNG, hash32 } from '../../src/rng.js';
import { dsin, dcos } from '../../src/dmath.js';
import { Lane } from '../../src/sim.js';
import { BEH } from './catalogue.js';
import { depthAt, lightAt } from './world.js';
import { hookHold, NET } from './tackle.js';
export const DT = 1 / 240, AGENT = 60, DTA = AGENT * DT;
const LB = 4.448, RHO = 1000, G = 9.81, BUTT_X = 0.3, BUTT_Y = 1.2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

export function createSession(o) { // o: seed, water, swim, env, hour, byId (species rows by id), fish (individuals), kit, traffic [{t, loud}]
  const s = { o, t: 0, tick: 0, hour: o.hour, r: new RNG(hash32('session', o.seed)), lane: new Lane(-6, o.swim.len + 12, hash32('swell', o.seed), o.env.chop),
    rod: { ang: 0.7 }, tipX: 0, tipY: 0, clutch: 0.3, out: 0, T: 0, R: 0, wear: 1, slack: 0, near: 0, charge: 0,
    rig: { st: 'idle', x: 0, y: 0, vx: 0, vy: 0, bait: true, fx: 0, dip: 0, lie: 0, netY: 0 }, taker: -1, hooked: -1, events: [], catches: [], fish: [], stats: { casts: 0, bites: 0, hooked: 0, lost: 0 }, late: (o.late || []).slice(), due: [300], feeds: [] };
  for (let i = 0; i < o.fish.length; i++) s.fish.push(agent(s, o.fish[i], i));
  tip(s); return s;
}
function agent(s, f, i) {
  const sp = s.o.byId[f.sp], b = BEH[sp.beh], m = f.g / 1000, L = f.cm / 100, sw = s.o.swim, r = s.r, lvl = s.o.env.level;
  // where it lives: somewhere of a depth it likes; fish that like cover sit by a snag or in the weed
  let x = 0; for (let k = 0; k < 6; k++) { x = 1 + r.next() * (sw.len - 2); const d = depthAt(sw, x, lvl); if (d >= sp.depthM[0] && d <= sp.depthM[1] + lvl) break; }
  if (r.next() < sp.cover) { const spots = sw.snags.map((q) => q.x).concat(sw.weed.map((q) => (q.x0 + q.x1) / 2)); x = clamp(spots[Math.floor(r.next() * spots.length)] + (r.next() - 0.5) * 2, 0.8, sw.len - 1); }
  const d = depthAt(sw, x, lvl), y = sp.zone === 'surface' ? -0.15 - 0.3 * r.next() : sp.zone === 'bed' ? -d + 0.1 + 0.2 * r.next() : -d * (0.3 + 0.4 * r.next());
  const Fburst = 30 * b.burst * Math.cbrt(m * m), Fcruise = 0.25 * Fburst, reserveMax = (4 + 14 * clamp(m / 2, 0, 1)) * b.stamina * Fburst; // seconds of flat-out effort it has in it: a small fish is spent in a few, a fish of two kilos and up has eighteen (an approximation)
  return { i, f, sp, b, m, L, x, y, vx: 0, vy: 0, hx: x, hy: y, wx: x, wy: y, st: 'cruise', tT: 0, sated: 0, spook: 0, over: 0, nib: 0,
    Fburst, Fcruise, reserveMax, reserve: reserveMax, mode: 0, modeT: 0, dirx: 1, diry: 0, mEff: m * 1.2, cdA: 0.012 * L * L, gape: f.cm * b.gape };
}
/** A ball of groundbait thrown in at x: bran and soil, sinking to the bed and breaking up. For a quarter of an hour the fish that eat such things drift towards it and feed lower in the water.
 *  More than three balls at once and they fill up on it instead of looking at a hook. The drift and the numbers are approximations. */
export function feed(s, x) { x = clamp(x, 1.5, s.o.swim.len - 1); s.feeds.push({ x, until: s.t + 900 }); spookNear(s, x, 0.12, 2.5); ev(s, 'feed', { x }); ev(s, 'splash', { x, big: 0.4 }); }
const GROUND = { plant: 1, detritus: 1, plankton: 1, algae: 1, insect: 1, worm: 1 };
function tip(s) { const k = s.o.kit; s.tipX = BUTT_X + k.rod.len * dcos(s.rod.ang); s.tipY = BUTT_Y + k.rod.len * dsin(s.rod.ang); }
const ev = (s, type, x) => { if (s.events.length < 64) s.events.push(Object.assign({ type, t: s.t }, x)); };
const bedY = (s, x) => -depthAt(s.o.swim, x, s.o.env.level);

/** Line tension for a load at (x, y) with `out` metres of line off the tip: line stretch and rod bend in series.
 *  The rod only cushions when the line pulls across it; pointed straight at the fish it gives nothing. */
function tension(s, x, y) {
  const k = s.o.kit, dx = x - s.tipX, dy = y - s.tipY, d = Math.sqrt(dx * dx + dy * dy), ext = d - s.out; if (ext <= 0) return 0;
  const rx = dcos(s.rod.ang), ry = dsin(s.rod.ang), c = d > 0 ? (dx * rx + dy * ry) / d : 0, sin2 = 1 - c * c;
  const kLine = k.line.lb * LB / ((k.line.braid ? 0.03 : 0.25) * Math.max(s.out, 2)), kRod = k.rod.lb * LB * 0.3 / 0.8;
  return ext / (1 / kLine + sin2 / kRod + 1e-5);
}
const dragN = (s) => { const k = s.o.kit; return k.reel ? Math.min(s.clutch * k.line.lb * LB, k.reel.maxDrag) : 1e9; };
const breakN = (s) => s.o.kit.line.lb * LB * 0.85 * s.wear;       // the knot takes 15%

/** One step. inp: rod (-1 lower, 0, +1 raise), reel (held), cast (held: charges; released: throws), net (pressed), clutch (0.05 to 1.2, share of line strength). */
export function step(s, inp) {
  const k = s.o.kit, rig = s.rig, env = s.o.env, sw = s.o.swim;
  s.tick++; s.t += DT; s.hour += DT / 3600; if (s.hour >= 24) s.hour -= 24;
  if (inp.rod) { s.rod.ang = clamp(s.rod.ang + inp.rod * 1.7 * DT, 0.08, 1.45); } tip(s);
  if (inp.clutch !== undefined) s.clutch = clamp(inp.clutch, 0.05, 1.2);
  s.T = 0; s.R = 0;

  // ---------------------------------------------------------------- the rig when nothing is on it
  if (rig.st === 'idle') {
    if (inp.cast) s.charge = Math.min(1, s.charge + DT / 1.1);
    else if (s.charge > 0) { s.stats.casts++; rig.bait = true; rig.dip = 0; rig.lie = 0;
      if (k.rig === 'net') { rig.st = 'fishing'; rig.x = (NET.x0 + NET.x1) / 2; rig.netY = bedY(s, rig.x); rig.y = rig.netY; s.out = 0; ev(s, 'splash', { x: rig.x, big: 1 }); spookNear(s, rig.x, 0.5, 4); }
      else if (k.rod.pole) { rig.st = 'fishing'; s.out = k.rod.len + 0.6; s.rod.ang = 0.2; tip(s); rig.fx = rig.x = s.tipX + 0.4 + 1.2 * s.charge; rig.y = 0; ev(s, 'splash', { x: rig.x, big: 0 }); spookNear(s, rig.x, 0.1, 1.5); }
      else { const w = k.rig === 'lure' ? k.bait.w : k.rig === 'float' ? k.float.g + 2 : k.weight.g, v0 = (5 + 21 * s.charge) * clamp(Math.sqrt(w / 30), 0.35, 1.15); // a light rig cannot be thrown far
        rig.st = 'flying'; rig.x = s.tipX; rig.y = s.tipY; rig.vx = v0 * 0.77; rig.vy = v0 * 0.64; rig.w = w; }
      s.charge = 0; }
  } else if (rig.st === 'flying') {
    const va = rig.vx + env.wind, kd = 0.02 / Math.sqrt(rig.w / 10);    // air drag matters more to a light rig
    rig.vx -= kd * va * Math.abs(va) * DT; rig.vy -= (G + kd * rig.vy * Math.abs(rig.vy)) * DT; rig.x += rig.vx * DT; rig.y += rig.vy * DT;
    if (rig.x > sw.len - 0.5) { rig.x = sw.len - 0.5; rig.vx = 0; }
    if (rig.y <= 0) { rig.st = 'fishing'; rig.fx = rig.x; rig.y = 0; s.out = Math.sqrt((rig.x - s.tipX) ** 2 + s.tipY ** 2) + 0.6; ev(s, 'splash', { x: rig.x, big: rig.w > 20 ? 1 : 0 }); spookNear(s, rig.x, 0.15 + rig.w / 120, 2 + rig.w / 15); }
  } else if (rig.st === 'fishing' && s.hooked < 0) {
    if (k.rig === 'net') {                                           // lifting the net: whatever is still over it when it passes goes up with it
      if (inp.reel) { rig.netY += 1.3 * DT; rig.y = rig.netY;
        for (const a of s.fish) { if (a.st === 'gone') continue; if (a.st === 'netted') { a.y = rig.netY + 0.03; continue; } if (a.x > NET.x0 && a.x < NET.x1 && a.y <= rig.netY + 0.02 && a.y > rig.netY - 0.3) { if (a.f.cm <= NET.holdCm) { a.st = 'netted'; a.vx = a.vy = 0; } else { a.spook = 1; } } }
        if (rig.netY >= 0.1) { for (const a of s.fish) if (a.st === 'netted') land(s, a, 'net'); rig.st = 'idle'; ev(s, 'netup', {}); } }
    } else {
      // the reel takes line in; a rig drawn right back to the pier is out of the water
      if (inp.reel && k.reel) s.out = Math.max(k.rod.len, s.out - 1.6 * DT);
      const reach = Math.sqrt(Math.max(0, s.out * s.out - s.tipY * s.tipY)) + s.tipX;
      if (s.taker < 0) {
        if (k.rig === 'bottom' && !k.rod.pole) { const by = bedY(s, rig.x); if (rig.y > by) { rig.y = Math.max(by, rig.y - 0.9 * DT); s.out = Math.max(s.out, Math.sqrt((rig.x - s.tipX) ** 2 + (rig.y - s.tipY) ** 2) + 0.3); } else if (rig.x > reach) rig.x = reach; } // line pays out as the lead sinks
        else if (k.rig === 'lure') {                                     // a lure sinks (or floats) on a slack line and is drawn towards the rod tip on a tight one: wind, and it swims up and in
          const by = bedY(s, rig.x) + 0.04, x0 = rig.x, y0 = rig.y; rig.y = clamp(rig.y - k.bait.sink * DT, by, 0); const dx = rig.x - s.tipX, dy = rig.y - s.tipY, d = Math.sqrt(dx * dx + dy * dy);
          if (d > s.out) { const f = s.out / d; rig.x = s.tipX + dx * f; rig.y = Math.min(0, s.tipY + dy * f); if (rig.y < bedY(s, rig.x) + 0.04) rig.y = bedY(s, rig.x) + 0.04; }
          rig.fx = rig.x; const sp = Math.sqrt((rig.x - x0) ** 2 + (rig.y - y0) ** 2) / DT; rig.spd = (rig.spd || 0) * 0.98 + sp * 0.02; }
        else { rig.fx += env.current * 0.8 * DT; if (rig.fx > reach) rig.fx = reach; if (rig.fx > sw.len - 0.5) rig.fx = sw.len - 0.5;
          rig.x = rig.fx; const want = -Math.min(k.depthSet, depthAt(sw, rig.x, env.level) - 0.03); rig.y += clamp(want - rig.y, -0.6 * DT, 0.6 * DT); // the bait sinks under the float
          rig.dip = 0; rig.lie = k.depthSet > depthAt(sw, rig.x, env.level) + 0.05 ? 1 : 0; }                                                 // set too deep: the float lies flat
        if (!k.rod.pole && s.out < k.rod.len + 0.6) { rig.st = 'idle'; ev(s, 'retrieved', {}); }          // wound right up to the rod tip: it is out of the water
        if (k.rod.pole && inp.rod > 0 && s.tipY > 2.9) { rig.st = 'idle'; ev(s, 'retrieved', {}); }
      } else {
        // a fish has the bait. What it feels: the float's buoyancy to pull under, then the line and rod if the line comes tight.
        const a = s.fish[s.taker]; rig.x = a.x + (a.vx >= 0 ? 1 : -1) * a.L * 0.45; rig.y = a.y;
        let R = 0;
        if (k.rig === 'float' || k.rod.pole) { const spare = (k.rod.pole ? 0.3 : k.float.g) / 1000 * G * 0.5, under = Math.max(0, -(rig.y + k.depthSet)); // how far the float is drawn below the surface
          rig.dip = under; rig.lie = rig.y > -k.depthSet + 0.12 ? 1 : 0; rig.fx += clamp(rig.x - rig.fx, -3 * DT, 3 * DT); R = spare * Math.min(1, under / 0.04);
          s.T = tension(s, rig.fx, -under); }
        else s.T = tension(s, rig.x, rig.y);
        R += s.T; s.R = R;
        if (s.T > breakN(s)) { lose(s, a, 'line broke'); }
        else if (s.T >= 0.12 * hookHold(k.hook)) {                    // tight enough to drive the hook home
          if (k.hook.w * 1.15 <= a.gape) { if (k.rig === 'float' && !k.rod.pole) s.out += Math.min(k.depthSet, Math.sqrt((rig.fx - a.x) ** 2 + a.y * a.y)); a.st = 'hooked'; s.hooked = a.i; s.taker = -1; a.modeT = 0; s.stats.hooked++; s.wear = 1; s.slack = 0; ev(s, 'hooked', { sp: a.f.sp, uid: a.f.uid }); spookNear(s, a.x, 0.3, 5); }
          else { a.st = 'cruise'; a.sated = 900; a.spook = Math.min(1, a.spook + 0.5); s.taker = -1; if (s.r.next() < 0.5) rig.bait = false; ev(s, 'pulled', {}); } } // the hook is too big for that mouth: it comes away
      }
    }
  }

  // ---------------------------------------------------------------- the fight
  if (s.hooked >= 0) fight(s, s.fish[s.hooked], inp);

  // ---------------------------------------------------------------- everything else that swims
  for (let i = 0; i < s.fish.length; i++) { const a = s.fish[i]; if (a.st === 'hooked' || a.st === 'gone' || a.st === 'netted') continue; a.x += a.vx * DT; a.y += a.vy * DT;
    const by = bedY(s, a.x) + 0.05; if (a.y < by) a.y = by; if (a.y > -0.05) a.y = -0.05; if (a.x < 0.6) a.x = 0.6; if (a.x > sw.len - 0.3) a.x = sw.len - 0.3; }
  if (s.tick % AGENT === 0) agents(s);
}

function fight(s, a, inp) {
  const k = s.o.kit, b = a.b, r = s.r, sw = s.o.swim, depth = -bedY(s, a.x), air = a.y > 0.02;
  // the reel: winds only when the load lets it; the clutch gives line above its setting until the spool is bare
  let T = tension(s, a.x, a.y); const drag = dragN(s), spool = k.reel ? k.reel.spool : s.out;
  if (k.reel) { if (T > drag && s.out < spool) { const dx = a.x - s.tipX, dy = a.y - s.tipY, ext = Math.sqrt(dx * dx + dy * dy) - s.out; s.out = Math.min(spool, s.out + ext * (1 - drag / T)); T = tension(s, a.x, a.y); s.slip = 1; } else s.slip = 0;
    if (inp.reel && T < k.rod.lb * LB * 0.55) s.out = Math.max(1.2, s.out - (T <= 0 ? 2.2 : k.reel.rate) * DT); }
  s.T = T;
  if (T > breakN(s)) return lose(s, a, 'line broke');
  if (T > hookHold(k.hook) * (k.hook.w < a.gape * 0.12 ? 0.5 : 1)) return lose(s, a, 'hook pulled'); // a tiny hook in a big mouth has little to hold
  // what the fish tries, changing every second or so; its family weights the choice
  if ((a.modeT -= DT) <= 0) { const u = r.next(), snag = nearestSnag(sw, a.x); a.modeT = 0.6 + r.next() * 1.4; a.snagX = snag;
    a.mode = u < 0.3 * b.cover && Math.abs(a.x - snag) > 0.8 ? 1 : u < 0.3 * b.cover + 0.2 * b.leap && a.y > -1.2 ? 2 : u < 0.78 ? 0 : 3; // 0 run, 1 make for cover, 2 leap, 3 sulk
    if (a.mode === 0) { a.dirx = r.next() < 0.8 ? 1 : -1; a.diry = -b.deep * (0.2 + r.next()); } }
  const tired = a.reserve <= 0, fresh = Math.max(0, a.reserve) / a.reserveMax; let tx = 0, ty = 0, eff = 0;
  if (a.mode === 0) { tx = a.dirx; ty = a.y > -depth + 0.3 ? a.diry : 0; eff = 1; } else if (a.mode === 1) { tx = a.snagX - a.x; ty = -depth + 0.2 - a.y; eff = 1; } else if (a.mode === 2) { tx = 0.3 * a.dirx; ty = 1; eff = 1; } else { tx = a.dirx; eff = 0.15; }
  const n = Math.sqrt(tx * tx + ty * ty) || 1; const spent = clamp(1 + a.reserve / (0.5 * a.reserveMax), 0.08, 1); // past empty it weakens further, to almost nothing: a beaten fish
  let F = air ? 0 : tired ? a.Fcruise * 0.6 * spent : a.Fcruise + (a.Fburst - a.Fcruise) * eff * (0.4 + 0.6 * fresh);
  // a sprint spends the reserve; it comes back only while the fish is neither sprinting nor being hauled (a fish held hard cannot rest)
  if (!air && eff > 0.5 && !tired) a.reserve -= (F - a.Fcruise) * DT; else a.reserve = Math.min(a.reserveMax, a.reserve + a.reserveMax / 300 * Math.max(0, 1 - T / (0.3 * a.Fcruise)) * DT); // five minutes of slack line and it is fresh again; kept under even a light load it cannot rest
  if (!air) a.reserve = Math.max(-0.5 * a.reserveMax, a.reserve - 0.35 * Math.min(T, a.Fburst) * DT);        // pulling against the line is work too
  const dx = a.x - s.tipX, dy = a.y - s.tipY, d = Math.sqrt(dx * dx + dy * dy) || 1, sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy), D = air ? 0 : 0.5 * RHO * a.cdA * sp;
  a.vx += (F * tx / n - D * a.vx - T * dx / d) / a.mEff * DT; a.vy += ((F * ty / n - D * a.vy - T * dy / d) / a.mEff - (air ? G : 0)) * DT;
  const wasUnder = a.y <= 0; a.x += a.vx * DT; a.y += a.vy * DT;
  if (a.y < -depth) { a.y = -depth; if (a.vy < 0) a.vy = 0; }
  if (a.y > 0 && wasUnder) { if (a.mode === 2 && a.vy > 1.2) ev(s, 'leap', { x: a.x }); else if (T * -dy / d < a.m * G) { a.y = 0; if (a.vy > 0) a.vy = 0; } } // it leaves the water only by leaping or by being lifted
  if (a.y <= 0 && !wasUnder) ev(s, 'splash', { x: a.x, big: a.m > 1 ? 1 : 0 });
  if (a.x < 0.5) { a.x = 0.5; if (a.vx < 0) a.vx = 0; } if (a.x > sw.len + 30) a.x = sw.len + 30;
  if (Math.abs(a.x - nearestSnag(sw, a.x)) < 1 && a.y < -depth + 0.6 && T > 0) { s.wear -= 0.00035 * T * DT; s.inSnag = 1; } else s.inSnag = 0; // line sawing on the snag under load
  if (T <= 0) { s.slack += DT; if (s.slack > 0.4 && r.next() < 0.08 * b.shake * DT * (air ? 4 : 1)) return lose(s, a, 'threw the hook'); } else s.slack = 0;
  // in the net, or swung to hand on the pole
  const tiredEnough = fresh < 0.25 || a.f.cm <= 45;                 // a small fish can be scooped while it still kicks; a big one must be beaten first
  if (k.rod.pole ? (a.y > 0.25 && a.x < 2.2 && a.m < 0.4) : (inp.net && a.x < 2.4 && a.y > -0.9 && tiredEnough)) land(s, a, k.rod.pole ? 'pole' : k.rig);
  else if (inp.net && a.x < 2.4 && a.y > -0.9 && !tiredEnough && s.tick % 60 === 0) ev(s, 'toolively', {});
}
const nearestSnag = (sw, x) => { let best = 1e9, bx = x; for (const q of sw.snags) if (Math.abs(q.x - x) < best) { best = Math.abs(q.x - x); bx = q.x; } return bx; };
function lose(s, a, why) { a.st = 'cruise'; a.spook = 1; a.sated = 600; a.vx = a.vy = 0; s.hooked = -1; s.taker = -1; s.rig.st = 'idle'; s.T = 0; s.stats.lost++; ev(s, 'lost', { why, sp: a.f.sp, uid: a.f.uid, g: a.f.g }); }
function land(s, a, how) { a.st = 'gone'; s.due.push(s.t + 40 + s.r.next() * 200); /* the place it held does not stay empty: another fish moves in before long */ if (s.hooked === a.i) { s.hooked = -1; s.rig.st = 'idle'; } const k = s.o.kit;
  const c = { f: a.f, how, hour: s.hour, t: s.t, kit: { rod: k.rod.id, line: k.line.id, hook: k.hook.id, bait: how === 'net' ? null : k.bait.id, rig: k.rig } }; s.catches.push(c); ev(s, 'caught', { n: s.catches.length - 1 }); }
function spookNear(s, x, amount, radius) { for (const a of s.fish) { const d = Math.abs(a.x - x); if (d < radius) a.spook = Math.min(1, a.spook + amount * (1 - d / radius)); } }

/** How willing a fish is to feed at this hour and temperature. */
function activity(sp, hour, temp) { const l = lightAt(hour), h = sp.active === 'day' ? 0.25 + 0.75 * l : sp.active === 'night' ? 1 - 0.8 * l : sp.active === 'dusk' ? (l > 0.03 && l < 0.55 ? 1 : 0.3) : 0.7; return h * clamp(1 - Math.abs(temp - 28) * 0.06, 0.5, 1); }
const affinity = (sp, bait) => { let m = 0; for (const d of sp.diet) { const v = bait.eats[d] || 0; if (v > m) m = v; } return m; };

function agents(s) { // four times a second: what each free fish decides
  const k = s.o.kit, rig = s.rig, env = s.o.env, r = s.r, light = lightAt(s.hour), fishing = rig.st === 'fishing' && s.hooked < 0 && k.rig !== 'net' && rig.bait;
  let loud = 0; for (const p of s.o.traffic || []) { const dtp = Math.abs(s.t - p.t); if (dtp < 25) loud = Math.max(loud, p.loud * (1 - dtp / 25)); }
  while (s.feeds.length && s.feeds[0].until < s.t) s.feeds.shift();
  for (let i = s.due.length - 1; i >= 0; i--) if (s.t >= s.due[i]) { s.due.splice(i, 1); const f = s.late.shift(); if (!f) continue;            // a newcomer, from the fish that were elsewhere in the water this morning
    const a = agent(s, f, s.fish.length), sw = s.o.swim; a.hx = a.x; a.x = sw.len - 0.6; a.y = Math.max(a.y, -depthAt(sw, a.x, env.level) + 0.1); s.fish.push(a); }
  if (!s.due.length || (s.tick % 2400 === 0 && s.due.length < 2)) s.due.push(s.t + 120 + r.next() * 260);                                        // and fish wander through whether or not anything is caught
  for (const a of s.fish) { if (a.st === 'gone' || a.st === 'hooked' || a.st === 'netted') continue; const b = a.b, sp = a.sp;
    a.spook = Math.min(1, a.spook * 0.997 + loud * b.hear * 0.08); if (a.sated > 0) a.sated -= DTA;
    if (k.rig === 'net' && rig.st === 'fishing' && a.x > NET.x0 - 0.3 && a.x < NET.x1 + 0.3 && rig.netY > bedY(s, rig.x) + 0.05 && a.y > rig.netY) { const sd = a.x - rig.x > 0 ? 1 : -1; a.vx = sd * 6 * a.L * (0.5 + a.f.bold); a.vy = 0; a.spook = Math.min(1, a.spook + 0.2); continue; } // a net coming up: bolt sideways
    if (a.st === 'hold') { holding(s, a); continue; }
    if (a.spook > 0.6) { if (a.st !== 'cruise') { a.st = 'cruise'; } a.wx = a.hx + (a.hx > 20 ? -4 : 4); a.wy = a.hy; swimTo(a, a.wx, a.wy, 2.5 * a.L + 0.2); continue; }
    if (a.st === 'cruise') {
      if (fishing && s.taker < 0 && a.sated <= 0) { const aff = affinity(sp, k.bait); if (aff > 0) {
        const lure = k.bait.lure, live = lure ? clamp((rig.spd || 0) / 0.5, 0, 1) * (rig.spd > 2.2 ? 0.4 : 1) : 1; if (lure && live < 0.15) { /* a lure lying still is a piece of metal */ } else {
        const dx = a.x - rig.x, dy = a.y - rig.y, dist = Math.sqrt(dx * dx + dy * dy), down = dx > 0 ? 1 + 3 * env.current : 1;                 // scent carries downstream
        const nose = (sp.beh === 'bagrid' || sp.beh === 'sharkcat' || sp.beh === 'walker' || sp.beh === 'sheatfish') ? 1.6 : 1;
        const sense = k.bait.smell * 3.5 * down * nose + k.bait.sight * 7 * env.clarity * (0.25 + 0.75 * light) + 0.8 + (k.bait.buzz || 0) * 2.5;
        if (dist < sense && r.next() < activity(sp, s.hour, env.temp) * aff * a.f.hunger * a.f.wary * (1 - a.spook) * (lure ? 0.3 * live * (0.4 + b.burst) : 0.055) * DTA * 4) { a.st = 'approach'; } } } }
      if (a.st === 'cruise') { if ((a.tT -= DTA) <= 0) { a.tT = 2 + r.next() * 6;
        if (s.feeds.length && a.fed !== 0) { if (a.fed === undefined) a.fed = sp.diet.some((d) => GROUND[d]) ? 1 : 0; if (a.fed) { let fd = null; for (const q of s.feeds) if (Math.abs(q.x - a.hx) < 14 && (!fd || Math.abs(q.x - a.hx) < Math.abs(fd.x - a.hx))) fd = q;
          if (fd) { a.hx += (fd.x - a.hx) * 0.45; if (sp.zone !== 'surface') a.hy += (bedY(s, a.hx) + 0.35 - a.hy) * 0.2; if (s.feeds.length > 3) a.sated = Math.max(a.sated, 25); } } }
        a.wx = clamp(a.hx + (r.next() - 0.5) * 6, 0.8, s.o.swim.len - 0.5); a.wy = a.hy + (r.next() - 0.5) * 0.5; } swimTo(a, a.wx, a.wy, 0.5 * a.L + 0.05); }
    } else if (a.st === 'approach') {
      if (!fishing || s.taker >= 0) { a.st = 'cruise'; continue; } const dx = rig.x - a.x, dy = rig.y - a.y, dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.1 + a.L * 0.35) { a.st = 'inspect'; a.tT = k.bait.lure ? 0 : 0.6 + 3 * (1 - a.f.bold) * r.next(); a.vx = a.vy = 0; } else if (k.bait.lure) { if (dist > 6 || (rig.spd || 0) < 0.1) { a.st = 'cruise'; a.sated = 8; } else swimTo(a, rig.x, rig.y, 5 * a.L + 1.2); } else swimTo(a, rig.x, rig.y, 1.2 * a.L + 0.15); // a lure is chased, at a sprint, and given up if it gets away or stops
    } else if (a.st === 'inspect') {
      if (!fishing || s.taker >= 0) { a.st = 'cruise'; continue; } swimTo(a, rig.x, rig.y, 0.2);
      if ((a.tT -= DTA) <= 0) { const seen = k.line.lb / (4 + a.f.cm * 0.6) * env.clarity * light;                                             // thick line in clear bright water is seen
        if (r.next() < clamp(seen * 0.5, 0, 0.8) * (1 - 0.5 * a.f.bold)) { a.st = 'cruise'; a.sated = 20 + r.next() * 40; ev(s, 'refused', { sp: sp.id }); }
        else if (k.bait.size > a.gape * 1.6 || (k.hook.w * 1.15 > a.gape && r.next() < 0.9)) { a.st = 'cruise'; a.sated = 90 + r.next() * 150; if (!k.bait.lure && r.next() < (k.bait.soft || 0.1)) { rig.bait = false; ev(s, 'stripped', {}); } else ev(s, 'peck', {}); bump(s, a, 0.3); } // too big to swallow: it pecks at it
        else { a.st = 'hold'; s.taker = a.i; s.stats.bites++; a.tT = b.hold * (0.6 + 0.8 * r.next()); a.over = 0; a.nib = b.bite === 'nibble' ? 1 + Math.floor(r.next() * 3) : 0; a.wx = b.cover > 0.5 ? nearestSnag(s.o.swim, a.x) : a.hx + (r.next() - 0.5) * 8; ev(s, 'take', { sp: sp.id }); } }
    }
  }
}
function swimTo(a, x, y, v) { const dx = x - a.x, dy = y - a.y, d = Math.sqrt(dx * dx + dy * dy); if (d < 0.05) { a.vx = a.vy = 0; return; } const u = Math.min(v, d / DTA); a.vx = dx / d * u; a.vy = dy / d * u; }
function bump(s, a, amt) { a.vy = -amt; }
/** A fish with the bait in its mouth: what its family does with it, and when it lets go. */
function holding(s, a) {
  const b = a.b, r = s.r, shy = b.shy * (0.5 + a.m);
  if (s.R > shy) a.over++; else a.over = 0;
  if (a.over >= 3) { a.st = 'cruise'; a.sated = 30; s.taker = -1; ev(s, 'dropped', { sp: a.sp.id, felt: s.R, cm: a.f.cm }); return; }       // it felt something wrong and spat it out
  if (b.bite === 'nibble' && a.nib > 0) { a.vy = (a.nib % 2 ? -0.35 : 0.3); a.vx = 0; if (r.next() < 0.4) a.nib--; return; }            // pecks: the float trembles
  if (b.bite === 'run') swimTo(a, a.wx, a.hy, a.L * 4 + 0.5); else if (b.bite === 'sip') { a.vx = 0.1; a.vy = -0.15; } else swimTo(a, a.wx, Math.min(a.hy, a.y), 0.35 + a.L * 0.4);
  if ((a.tT -= DTA) <= 0) { a.st = 'cruise'; a.sated = 15; s.taker = -1; if (!s.o.kit.bait.lure && r.next() < 0.1 + 1.1 * (s.o.kit.bait.soft || 0.1)) { s.rig.bait = false; ev(s, 'stripped', {}); } else ev(s, 'dropped', { sp: a.sp.id }); }
}

/** A plain exact fingerprint of a session, for checking that a replay is the same session. */
export function sessionHash(s) { let h = hash32(s.tick, Math.round(s.out * 1e6), Math.round(s.rod.ang * 1e6), s.catches.length, s.stats.bites, s.stats.lost); for (const a of s.fish) h = hash32(h, Math.round(a.x * 1e5), Math.round(a.y * 1e5), a.st.length, Math.round(a.reserve)); return (h >>> 0).toString(16).padStart(8, '0'); }

/** A stand-in angler, for the other competitors and for the checks. It may only use what an angler can see: the float, the rod, the line, a fish on the surface.
 *  skill 0 to 1 changes how quickly it notices a bite and how well it works the rod; it gives no fish anything. */
export function pilot(s, mem, skill) {
  const k = s.o.kit, rig = s.rig, inp = { rod: 0, reel: false, cast: false, net: false, clutch: mem.clutch || 0.3 };
  if (k.rig === 'net') { if (rig.st === 'idle') { mem.wait = 0; inp.cast = s.charge < 0.5; } else { mem.wait += DT; inp.reel = mem.wait > 40; } return inp; }
  if (rig.st === 'idle') { mem.t = 0; mem.seen = 0; if (s.rod.ang > 0.75) inp.rod = -1; else inp.cast = s.charge < (k.rod.pole ? 0.6 : mem.power || 0.55); return inp; }
  if (rig.st === 'flying') return inp;
  if (s.hooked < 0) { mem.t += DT;
    const v = (rig.fx - (mem.fx === undefined ? rig.fx : mem.fx)) / DT; mem.fx = rig.fx;
    if (mem.t < 4) { mem.lie = rig.lie; inp.reel = k.rig === 'bottom' && s.out > Math.sqrt((rig.x - s.tipX) ** 2 + (rig.y - s.tipY) ** 2) + 0.15; return inp; }  // settle, and take up the slack
    const sign = k.rig === 'bottom' ? s.T > 0.05 : s.T > 0.5 || rig.dip > 0.03 || rig.lie !== mem.lie || Math.abs(v) > 0.45 + s.o.env.current * 0.8;                                          // the tip pulls round; or the float goes under, lies flat or slides off
    if (sign) mem.seen += s.T > 0.5 ? 4 * DT : DT; else mem.seen = Math.max(0, mem.seen - DT);                                                        // a pull felt in the hand is acted on faster than a float watched
    if (mem.seen > 0.9 - 0.6 * skill) { inp.rod = 1; inp.reel = !k.rod.pole; }                                                                         // strike: sweep the rod up and wind
    else if (s.rod.ang > 0.5) inp.rod = -1;
    if (mem.t > 240 || !rig.bait) { inp.reel = true; if (k.rod.pole) inp.rod = 1; }                                                                   // nothing doing: bring it in and cast again
    return inp; }
  const a = s.fish[s.hooked], drag = dragN(s);
  if (k.rod.pole) { inp.rod = 1; return inp; }
  inp.reel = s.T < 0.55 * drag; inp.rod = s.T > 0.8 * drag ? -1 : s.rod.ang < 1.0 ? 1 : 0;                                                            // give when it pulls, lift when it does not
  if (skill > 0.5 && s.inSnag) inp.clutch = Math.min(0.8, (mem.clutch || 0.3) + 0.3);                                                                 // lean on a fish that has found the snag
  inp.net = a.x < 2.3 && a.y > -0.9; return inp;
}
