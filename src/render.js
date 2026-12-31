// Drawing only. Reads the simulation, never writes to it. Particles here are cosmetic (they may use Math.random).
import { smokeClear, smokeLay, smokeStep, smokeTime, smokes } from './riversmoke.js';
import { drawHorn, tuned } from './radiosets.js';
import { DEG, FREEBOARD } from './sim.js';
import { Water, sinkOf } from './wake.js';
import { recipeOf, whole } from './engine-mods.js';
import { far } from './pipework.js';
import { lanesOf } from './solo.js';

/** What a rebuilt engine looks like from the bank: how many pipes, how long, what colour it burns. null for an engine as it left the shop, which is drawn as it always was. */
const LOOKS = new WeakMap(), FLAME = { nitro: ['#d6ff3a', '#fbffd0'], meth: ['#5a8cff', '#d8e6ff'], gas: ['#3ab4ff', '#dff4ff'], moon: ['#ff7ad0', '#ffe6f6'] };
function engineLook(s) {
  if (!s.mods || typeof s.mods !== 'object' || !recipeOf(s.engineId)) return null; let k = LOOKS.get(s.mods); if (k) return k;
  const w = whole(s.engineId, s.mods); k = { pipes: w.exh === 'muff' ? 1 : Math.min(16, w.total), pair: w.pair, long: { none: 0.1, stub: 0.45, tubes: 1.35, horn: 1.4, muff: 1.5, mega: 1.15 }[w.exh] || 1, bell: w.exh === 'mega' ? 0.07 : w.exh === 'horn' ? 0.13 : 0, brass: w.exh === 'horn', quiet: w.exh === 'muff', flame: FLAME[w.fuel] || ['#ff7a1a', '#ffe9a8'], big: w.fuel === 'nitro' ? 1.6 : w.exh === 'none' ? 1.4 : w.exh === 'stub' ? 1.25 : 1 };
  { const f = far(w.exh, w); if (f) Object.assign(k, f, { big: k.big }); } // one made by hand
  LOOKS.set(s.mods, k); return k;
}

export const W = 480, H = 270, WATER_Y = 118, LANE_Y = [214, 162]; // lane 0 (player) is the near one

// The river is seen from the side and a little above: PZ of the picture's pixels to a metre of its width, so the lanes are 8 m apart.
export const PZ = 6.5, LANE_Z = LANE_Y.map((y) => (y - 2 - WATER_Y) / PZ);

const parts = []; // {lane,x,y,vx,vy,life,max,kind,z,vz,w}: z is metres towards us from the middle of the boat, w how much water a drop of spray stands for, s how many metres it is drawn out along the river
export function clearParticles() { parts.length = 0; smokeClear(); }
function emit(lane, x, y, vx, vy, life, kind, z = 0, vz = 0, w = 1, s = 0) { if (parts.length < 1500) parts.push({ lane, x, y, vx, vy, life, max: life, kind, z, vz, w, s }); }
const some = (n) => Math.floor(n + Math.random()); // n of them, on average
const fell = []; // where spray has just come down: it leaves a fleck of white on the water

export function stepParticles(race, dt) {
  const air = smokes(); if (air) smokeTime(dt); // the smoke is in the air behind them (src/riversmoke.js); without it, the puffs below
  for (const b of race.boats) { if (race.solo && b.lane) continue;
    const T = b.tele, k = b.lane, c = Math.cos(b.th), s = Math.sin(b.th);
    if (!b.crashed) {
      // spray from the front of the wetted bottom, by how hard the water is being hit: a sheet off each chine, out and low, left behind as the drag takes it
      const v = Math.abs(b.vx), lift = Math.max(0, T.lift || 0), hit = lift * v * 0.0000075, beat = race.t * 9 + k * 2, n = some(Math.min(7, hit * 3.2) * dt * 60);
      if (T.frontWet >= 0) { const lx = b.sx[T.frontWet] - b.cgx, ly = b.sy[T.frontWet] - b.cgy; for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1, q = Math.random(), surge = 0.8 + 0.2 * Math.sin(beat + side) + 0.15 * Math.sin(beat * 2.3);
        emit(k, b.x + c * lx - s * ly - q * 0.9 - Math.random() * b.vx * dt, 0.04, b.vx * (0.3 + 0.3 * q), (0.5 + v * 0.07) * surge * (0.55 + 0.45 * Math.random()), 0.35 + Math.random() * 0.35, 0, side * 0.5, side * (0.7 + v * 0.11 * surge) * (0.6 + 0.4 * Math.random()), Math.min(1, 0.22 + hit * 0.12), 0.15 + v * 0.014); } }
      // rooster tail: the screw throws a plume up and back, and the boat runs out from under it. It comes in pulses, as the blades break the surface
      const th = Math.abs(T.thrust || 0), rise = 1.6 + Math.sqrt(th) * 0.06, m = T.imm > 0 && b.rpm > 300 ? some(Math.min(8, th * 0.0016 + (T.imm < 0.9 && b.rpm > 1500 ? 2.4 : 0)) * dt * 60) : 0;
      for (let i = 0; i < m; i++) { const q = Math.random(), late = Math.random() * dt, pulse = 0.92 + 0.08 * Math.sin((race.t - late) * 17 + k) + 0.05 * Math.sin((race.t - late) * 41); // q: 0 the low edge of the plume, 1 the top
        emit(k, T.propX - 0.2 - b.vx * late, Math.max(T.propY, -0.1) + 0.12, b.vx * 0.22 - 1.5 - 2 * (1 - q), rise * pulse * (0.35 + 0.65 * q), 0.6 + 0.6 * Math.random(), 0, 0, (Math.random() - 0.5) * (0.7 + 1.1 * (1 - q)), (0.95 - 0.4 * q) * (1 + v * 0.012), 0.1 + v * 0.02); }
      // exhaust: black when a diesel is asked for more than the turbo is giving
      const tips = ART && ART.tips(b), tip = tips && tips.length ? tips[Math.floor(Math.random() * tips.length)] : null, ex = (tip ? tip[0] : b.xe) - b.cgx, ey = (tip ? tip[1] : 1.5) - b.cgy, wx = b.x + c * ex - s * ey, wy = b.y + s * ex + c * ey;
      const lagSmoke = b.spec.boostBar > 0 ? b.throttle * (1 - b.boost / b.spec.boostBar) : 0;
      const smoke = b.blown ? 3 : (b.spec.diesel ? 0.25 + 1.6 * lagSmoke + 0.4 * b.throttle : 0.08 + 0.5 * lagSmoke) * (b.rpm > 300 ? 1 : 0);
      if (!air && Math.random() < smoke * dt * 40) emit(k, wx, wy, b.vx * 0.4 - 1 + Math.random() + (tip ? tip[2] * 1.2 : 0), 1 + Math.random() * 1.5 + (tip ? tip[3] * 0.8 : 0), 0.8 + Math.random() * 0.9, b.blown ? 3 : b.spec.diesel ? 2 : 1);
      if (!air && b.blown && Math.random() < dt * 30 && b.vx > 0.5) emit(k, wx, wy - 0.3, b.vx * 0.6, 1 + Math.random() * 2, 0.3, 4);
    } else if (Math.abs(b.vx) > 1.5) for (let i = 0; i < 4; i++) emit(k, b.x + (Math.random() - 0.5) * 4, 0.1, b.vx * Math.random(), 2 + Math.random() * 5, 0.6 + Math.random() * 0.5, 0, 0, (Math.random() - 0.5) * 6, 1.6);
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    if (p.kind === 0) { p.vy -= 9.81 * dt; p.vx *= 1 - 0.8 * dt; p.vz *= 1 - 0.8 * dt; if (p.y < -0.05 && p.vy < 0) { p.life = 0; if (fell.length < 200) fell.push(p.x, p.z, p.lane, p.w); } }
    else { p.vy += (1.2 - p.vy) * dt; p.vx *= 1 - 1.5 * dt; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  }
}
export function burst(race, k, n, kind) { if (kind > 1 && smokes()) return; /* a blown engine sees to its own */ const b = race.boats[k]; for (let i = 0; i < n; i++) emit(k, b.x + (Math.random() - 0.5) * 3, b.y + Math.random(), b.vx * 0.5 + (Math.random() - 0.5) * 10, 2 + Math.random() * 9, 0.6 + Math.random() * 0.9, kind, 0, kind === 0 ? (Math.random() - 0.5) * 9 : 0, 1.6); }

/** The painted engines (mockups/riverengine.js), when they are there: { on(b, o, t): where hers stands or null, put(ctx, b, place, fine, dx, dy), tips(b): the ends of her pipes, coming(b, ask): see engineComing }. Without them she has the plain one below. */
let ART = null; export function setEngineArt(a) { ART = a; }
/** For a picture painted once (src/afloat.js): null when there is nothing to wait for, or else what to wait for before painting her again. ask false: only looking, do not have it made. */
export const engineComing = (b, ask = true) => (ART && ART.coming ? ART.coming(b, ask) : null);
function drawArt(ctx, b, A, o, t, fine) {
  const s = b.spec, px = 1 / fine, f = o.rpm > 400 ? Math.min(1.15, o.rpm / Math.max(1000, s.redline)) : 0, amp = f ? 0.006 + 0.011 * f : 0, dx = amp * 0.6 * Math.sin(t * (31 + 60 * f) + b.lane), dy = amp * Math.sin(t * (43 + 90 * f) + b.lane * 2); // it trembles on its mounts
  ctx.fillStyle = '#23262d'; ctx.fillRect(A.back - 0.12, 0.3, A.front - A.back + 0.24, 0.07);
  if (!A.quiet && o.fire > 0.05) { const E = engineLook(s), c = E ? E.flame : ['#ff7a1a', '#ffe9a8'], one = A.tips.length === 1 ? 1.35 : 1; // under load the open pipes spit flame, each from its own end and the way it points
    A.tips.forEach(([x, y, a, e], k) => { if (((t * 40 + k * 3) | 0) % 3 === 0) return; const fl = (0.25 + 0.6 * o.fire) * (0.6 + 0.4 * Math.sin(t * 70 + k * 2)) * (E ? E.big : 1) * one, w = Math.max(0.055, px) * one; x += dx; y += dy;
      for (let q = 0; q < 2; q++) { const l = q ? fl * 0.45 : fl, r = q ? w * 0.6 : w; ctx.fillStyle = c[q]; ctx.beginPath(); ctx.moveTo(x - e * r, y + a * r); ctx.quadraticCurveTo(x + a * l * 0.5 - e * r * 1.5, y + e * l * 0.5 + a * r * 1.5, x + a * l - 0.08 * l, y + e * l); ctx.quadraticCurveTo(x + a * l * 0.5 + e * r * 1.5, y + e * l * 0.5 - a * r * 1.5, x + e * r, y - a * r); ctx.fill(); } }); }
  ART.put(ctx, b, A, fine, dx, dy);
}

/** The painted pieces for the boat herself (mockups/boatart.js), when they are there. Without them she is plain colour, as she always was. */
let KIT = null; export function setBoatArt(a) { KIT = a; }

/** The boat from its parts, in hull-local metres (x along the keel from the stern, y up from the keel). */
// The river she carries, seen through her side. Scenery only: the race knows how many kilos there are and holds them still, low down in the middle of her (sim.js); that they run fore and aft is the picture's doing.
// Seventy kilos in a boat this long are a finger deep, so it is drawn DEEPER times deeper than it is.
const BILGE = new WeakMap(), DEEPER = 4, SEEN = 5;
function drawBilge(ctx, b, ky, deck, px, t) {
  const kg = b.waterAboard; if (!(kg > SEEN) || b.crashed) return; const L = b.L, n = 24, w = L / n, V = kg / 1000 * DEEPER; let q = BILGE.get(b); if (!q) { q = { s: 0, v: 0, t }; BILGE.set(b, q); }
  const dt = Math.max(0, Math.min(0.05, t - q.t)); q.t = t; const want = Math.max(-0.16, Math.min(0.16, Math.sin(b.th) + (b.tele.accel || 0) * 0.5)); q.v += (20 * (want - q.s) - 3.2 * q.v) * dt; q.s += q.v * dt; // it overshoots, and comes back
  const at = (m, u) => m - q.s * (u - 0.5) * L + 0.012 * Math.sin(t * 7 + u * 20), wide = (u) => b.sb[Math.min(b.sb.length - 1, (u * b.sb.length) | 0)]; let lo = -2, hi = 3;
  for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; let v = 0; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, h = Math.min(at(m, u), deck(u)) - ky(u); if (h > 0) v += h * wide(u) * w; } if (v < V) lo = m; else hi = m; }
  const top = (u) => Math.max(ky(u), Math.min(at(hi, u), deck(u) - 0.04)), X = (u) => -L / 2 + u * L; ctx.beginPath(); for (let i = 0; i <= n; i++) ctx.lineTo(X(i / n), ky(i / n) + 0.02); for (let i = n; i >= 0; i--) ctx.lineTo(X(i / n), top(i / n)); ctx.closePath(); ctx.fillStyle = 'rgba(40,150,205,0.8)'; ctx.fill();
  ctx.strokeStyle = '#d8f6ff'; ctx.lineWidth = Math.max(0.035, px); ctx.beginPath(); let on = false; for (let i = 0; i <= n; i++) { const u = i / n; if (top(u) - ky(u) > 0.02) { if (on) ctx.lineTo(X(u), top(u)); else ctx.moveTo(X(u), top(u)); on = true; } else on = false; } ctx.stroke();
}
/** The lucky things aboard. Each hangs or stands on a spring, and is moved by what the boat does. */
const LUCK = new WeakMap();
function aboard(ctx, b, K, fine, liv, o, t, X, deck, gx, gy) {
  const c = liv.charm; if (!c || c === 'none') return; let q = LUCK.get(b); if (!q) { q = { a: 0, v: 0, t }; LUCK.set(b, q); } const dt = Math.max(0, Math.min(0.05, t - q.t)), acc = (b.tele && b.tele.accel) || 0, sp = o.speed || 0; q.t = t;
  const want = Math.max(-0.7, Math.min(0.7, -0.45 * acc - sp * 0.008)), shake = 9 * Math.sin(t * 17) * Math.min(1, sp / 18) + (o.vy || 0) * 6 * Math.sin(t * 9); q.v += (60 * (want - q.a) - 3 * q.v + shake) * dt; q.a = Math.max(-0.9, Math.min(0.9, q.a + q.v * dt));
  const on = (u) => deck(u) - 0.02;
  if (c === 'dog') K.put(ctx, 'charm-dog', fine, X(0.86), on(0.86), 0.5, 0.5, 0.5, 0.97, 0.28 * q.a);
  else if (c === 'bell') K.put(ctx, 'charm-bell', fine, gx + 0.13, gy - 0.02, 0.34, 0.42, 0.5, 0, q.a);
  else if (c === 'flag') { const y = on(0.05), h = 0.95; ctx.strokeStyle = '#2a1a12'; ctx.lineWidth = Math.max(0.045, 1 / fine); ctx.beginPath(); ctx.moveTo(X(0.05), y); ctx.lineTo(X(0.05), y + h); ctx.stroke(); const fly = Math.min(1, 0.45 + sp / 12); K.put(ctx, 'charm-flag', fine, X(0.05) + 0.05, y + h, 0.8 * fly, 0.5 * (1 + 0.1 * Math.sin(t * 13)), 0.92, 0.04, (1 - fly) * 0.9 + 0.07 * Math.sin(t * (6 + sp * 0.4))); }
  else if (c === 'lamp') for (let k = 0; k < 3; k++) { const u = 0.6 + k * 0.12; K.put(ctx, 'charm-lamp', fine, X(u), deck(u) + 0.02, 0.12 * b.L, 0.04 * b.L, 0.5, 0, Math.atan2(deck(u + 0.06) - deck(u - 0.06), 0.12 * b.L) + 0.03 * q.a); }
}
export function drawBoatLocal(ctx, b, ppm, t, o) {
  const tr = ctx.getTransform(); ppm = Math.max(ppm, 0.6 * Math.hypot(tr.a, tr.b)); /* on a finer canvas than the grid the thin lines are thinner, and the lettering can be read */
  const s = b.spec, L = b.L, liv = s.livery, px = 1 / ppm, alpha = o.alpha, lean = o.lean, speed = o.speed || 0;
  const N = 14, ky = (u) => b.keelY(u), X = (u) => -L / 2 + u * L;
  const FB = b.fb || FREEBOARD, up = FB - FREEBOARD, deck = (u) => ky(u) + (u < 0.8 ? FB : FB - (u - 0.8) * 1.2);
  const fine = Math.hypot(tr.a, tr.b), K = KIT && KIT.has() && fine >= 9 ? KIT : null;
  const st = b.st, noTail = (st && st.tail === 0) || o.noTail;
  // shaft and propeller (behind the hull)
  const ex = b.pvx, ey = b.pvy, sx = ex - s.shaftLength * Math.cos(alpha), sy = ey - s.shaftLength * Math.sin(alpha);
  if (noTail) { ctx.strokeStyle = '#7b8794'; ctx.lineWidth = Math.max(0.06, px); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + (sx - ex) * 0.12, ey + (sy - ey) * 0.12); ctx.stroke(); } // a stub where the tail was
  else {
  ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = Math.max(0.06, px); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(sx, sy); ctx.stroke();
  ctx.strokeStyle = '#7b8794'; ctx.lineWidth = Math.max(0.04, px); ctx.beginPath(); ctx.moveTo(ex - 0.2, ey - 0.08); ctx.lineTo(sx + 0.3, sy - 0.02); ctx.stroke();
  if ((s.shaftCd === undefined ? 0.6 : s.shaftCd) <= 0.35) { // a faired housing: a sleeve in the trim colour over most of the shaft
    const fx = (f) => ex + (sx - ex) * f, fy = (f) => ey + (sy - ey) * f; ctx.strokeStyle = (s.livery && s.livery.trim) || '#19e3ff'; ctx.lineWidth = Math.max(0.1, px * 2); ctx.beginPath(); ctx.moveTo(fx(0.12), fy(0.12)); ctx.lineTo(fx(0.9), fy(0.9)); ctx.stroke(); }
  const R = s.propDiameter / 2, flick = o.rpm > 400 ? ((t * 30) | 0) % 2 : 0;
  { const bl = st ? st.bladesLeft / st.blades : 1, hh = R * (flick ? 1 : 0.6); ctx.fillStyle = flick ? '#ffe9a8' : '#c9a227'; if (!(K && K.prop(ctx, b, fine, sx, sy, R, Math.atan2(ey - sy, ex - sx), o.rpm > 400 ? t * 11.3 + b.lane * 0.3 : 0.04, o.rpm > 400, bl)) && bl > 0) ctx.fillRect(sx - 0.07, sy - hh * (bl < 1 ? 0.25 : 1), Math.max(0.1, px * 2), hh * (bl < 1 ? 1.25 : 2)); } // a lost blade leaves it lopsided
  }
  const A = ART && !o.bare && !o.plain ? ART.on(b, o, t) : null; /* bare: her engine is on its way, so none is drawn */ if (A) drawArt(ctx, b, A, o, t, Math.hypot(tr.a, tr.b)); // the real engine stands in the boat, so her side comes in front of its feet
  if (b.mb) { const n = Math.max(1, Math.round(b.mb / 20)), row = Math.min(4, n), top = deck(b.xb / L + 0.5); for (let k = 0; k < n; k++) { const x = b.xb + (k % row - (row - 1) / 2) * 0.36 + (((k / row) | 0) % 2) * 0.12, y = top + 0.03 + ((k / row) | 0) * 0.14; if (K && K.put(ctx, 'aboard-sandbag', fine, x, y - 0.1, 0.42, 0.226)) continue; ctx.fillStyle = k % 2 ? '#c9b27e' : '#b59b66'; ctx.beginPath(); ctx.ellipse(x, y, 0.2, 0.09, 0, 0, 6.3); ctx.fill(); } } // bags of sand, showing over her side
  // hull
  const outline = (c) => { c.beginPath(); c.moveTo(X(0) - 0.15, ky(0) + 0.12);
    for (let i = 0; i <= N; i++) c.lineTo(X(i / N), ky(i / N));
    c.lineTo(L / 2 + 0.7, ky(1) + 0.75 + up); c.lineTo(L / 2 + 0.55, ky(1) + 0.8 + up); // the raised prow
    for (let i = N; i >= 0; i--) c.lineTo(X(i / N), deck(i / N));
    c.lineTo(X(0) - 0.25, deck(0) + 0.1); c.closePath(); };
  outline(ctx); ctx.fillStyle = liv.hull; ctx.fill(); if (K) K.side(ctx, b, fine, X, ky, FB, outline);
  if (b.vt) { ctx.beginPath(); for (let i = 0; i <= N; i++) ctx.lineTo(X(i / N), ky(i / N)); for (let i = N; i >= 0; i--) { const u = i / N; ctx.lineTo(X(u), ky(u) + Math.min(deck(u) - ky(u) - 0.08, 0.5 * b.sb[Math.min(b.sb.length - 1, (u * b.sb.length) | 0)] * b.vt)); } ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill(); } // the V under her, in its own shade
  if (st && !o.plain) { // damage you can see: cracks open across the hull where it is working hardest, and a dark patch where the bottom is stove in
    const hw = st.hull, sw = st.skin, at = X(st.pk.hullAt || 0.5);
    if (hw > 0.1) { ctx.strokeStyle = '#14100c'; ctx.lineWidth = Math.max(0.035 + 0.05 * hw, px); const n = hw > 0.6 ? 3 : hw > 0.3 ? 2 : 1; for (let q = 0; q < n; q++) { const x0 = at + (q - (n - 1) / 2) * 0.35, top = deck((x0 + L / 2) / L), bot = ky((x0 + L / 2) / L), hgt = (top - bot) * Math.min(1, 0.35 + hw); ctx.beginPath(); ctx.moveTo(x0, top); ctx.lineTo(x0 + 0.07, top - hgt * 0.35); ctx.lineTo(x0 - 0.05, top - hgt * 0.7); ctx.lineTo(x0 + 0.04, top - hgt); ctx.stroke(); } }
    if (sw > 0.25) { const u0 = 0.32, n = st.holed ? 4 : sw > 0.6 ? 3 : 2; ctx.fillStyle = '#14100c'; for (let q = 0; q < n; q++) { const u = u0 + q * 0.07; ctx.fillRect(X(u), ky(u) + 0.01, st.holed ? 0.3 : 0.14, Math.max(px, st.holed ? 0.11 : 0.05)); } }
  }
  // livery: gunwale trim, racing stripe, decals
  ctx.lineWidth = Math.max(0.09, px); ctx.strokeStyle = liv.trim; ctx.beginPath(); for (let i = 0; i <= N; i++) ctx.lineTo(X(i / N), deck(i / N) - 0.05); ctx.stroke();
  ctx.strokeStyle = liv.stripe; ctx.beginPath(); for (let i = 0; i <= N; i++) ctx.lineTo(X(i / N), ky(i / N) + 0.22 - (i / N > 0.8 ? (i / N - 0.8) * 0.5 : 0)); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(0.05, px); ctx.beginPath(); for (let i = 0; i <= N; i++) ctx.lineTo(X(i / N), ky(i / N) + 0.04); ctx.stroke();
  const pat = liv.pattern || 'darts', hgt = (u) => Math.max(0.05, deck(u) - ky(u) - 0.12);
  if (pat === 'darts') { for (let k = 0; k < 5; k++) { const u = 0.38 + k * 0.07, x = X(u); ctx.fillStyle = k % 2 ? liv.trim : '#ffffff'; ctx.beginPath(); ctx.moveTo(x, ky(u) + 0.12); ctx.lineTo(x + 0.35, ky(u) + 0.3); ctx.lineTo(x + 0.2, ky(u) + 0.12); ctx.fill(); } }
  else if (pat === 'checks') { for (let k = 0; k < 14; k++) for (let r = 0; r < 2; r++) { if ((k + r) % 2) continue; const u = 0.3 + k * 0.035, x = X(u), w = X(u + 0.035) - x, h = hgt(u) / 2; ctx.fillStyle = r ? liv.trim : '#ffffff'; ctx.fillRect(x, ky(u) + 0.08 + r * h, w, h); } }
  else if (pat === 'flames') { for (let k = 0; k < 7; k++) { const u = 0.86 - k * 0.075, x = X(u), len = (0.9 - k * 0.07), h = hgt(u); ctx.fillStyle = k % 2 ? liv.trim : liv.stripe; ctx.beginPath(); ctx.moveTo(x, ky(u) + 0.08); ctx.lineTo(x - len, ky(u) + 0.08 + h * (0.35 + 0.3 * (k % 3) / 2)); ctx.lineTo(x - len * 0.25, ky(u) + 0.08 + h * 0.5); ctx.lineTo(x - len * 0.8, ky(u) + 0.08 + h); ctx.lineTo(x + 0.1, ky(u) + 0.08 + h); ctx.fill(); } }
  else if (pat === 'bands') { for (let k = 0; k < 6; k++) { const u = 0.2 + k * 0.12, x = X(u), h = hgt(u); ctx.fillStyle = k % 2 ? liv.trim : liv.stripe; ctx.beginPath(); ctx.moveTo(x, ky(u) + 0.06); ctx.lineTo(x + 0.28, ky(u) + 0.06); ctx.lineTo(x + 0.28 + h * 0.6, ky(u) + 0.06 + h); ctx.lineTo(x + h * 0.6, ky(u) + 0.06 + h); ctx.fill(); } }
  else if (pat === 'scales') { ctx.strokeStyle = liv.trim; ctx.lineWidth = Math.max(0.04, px); for (let k = 0; k < 22; k++) for (let r = 0; r < 2; r++) { const u = 0.12 + (k + r * 0.5) * 0.036, h = hgt(u); ctx.beginPath(); ctx.arc(X(u), ky(u) + 0.12 + r * h * 0.45, Math.min(0.14, h * 0.4), 3.3, 6.1); ctx.stroke(); } }
  else if (pat === 'eye') { const u = 0.93, x = X(u), y = ky(u) + 0.3; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x, y, 0.22, 0.12, 0, 0, 6.3); ctx.fill(); ctx.fillStyle = '#10121b'; ctx.beginPath(); ctx.arc(x + 0.05, y, 0.08, 0, 6.3); ctx.fill(); ctx.strokeStyle = liv.trim; ctx.lineWidth = Math.max(0.04, px); ctx.beginPath(); ctx.ellipse(x, y, 0.27, 0.16, 0, 0, 6.3); ctx.stroke(); }
  else if (K && (pat === 'lotus' || pat === 'scroll' || pat === 'waves')) K.border(ctx, b, fine, 'art-' + pat, X, (u) => ky(u) + 0.07, (u) => ky(u) + 0.07 + hgt(u), 0.12, 0.96, FB - 0.12);
  else if (K && (pat === 'tiger' || pat === 'swallow')) for (let k = 0; k < 4; k++) { const u = 0.36 + k * 0.155, h = hgt(u) * 1.3; K.put(ctx, 'art-' + pat, fine, X(u), ky(u) + 0.03, h * 4 / 3, h); }
  if (liv.number) { ctx.save(); const u = 0.62; ctx.translate(X(u), ky(u) + 0.12); ctx.scale(1, -1); ctx.font = 'bold 0.34px monospace'; ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#10121b'; ctx.lineWidth = 0.06; ctx.strokeText(String(liv.number), 0, -0.02); ctx.fillText(String(liv.number), 0, -0.02); ctx.restore(); }
  if (liv.marks && !o.plain) for (const m of liv.marks) { // the names of the shops that back her, on plates along the side
    const u = m.at, x = X(u), h = Math.max(0.2, Math.min(0.32, hgt(u) * 0.8)), wd = Math.min(L * 0.17, 0.2 * m.t.length + 0.2), y = ky(u) + 0.1; ctx.fillStyle = m.bg; ctx.fillRect(x - wd / 2, y, wd, h); ctx.fillStyle = m.fg;
    if (ppm < 26) { const n = Math.max(3, Math.round(wd * ppm / 3)), w1 = wd * 0.86 / n; for (let q = 0; q < n; q++) if ((q * 7 + m.t.charCodeAt(q % m.t.length)) % 5) ctx.fillRect(x - wd * 0.43 + q * w1, y + h * 0.3, w1 * 0.66, h * 0.42); } // too small to read: a line of lettering
    else { ctx.save(); ctx.translate(x, y + h * 0.22); ctx.scale(1, -1); ctx.font = `bold ${h * 0.8}px monospace`; ctx.textAlign = 'center'; ctx.fillText(m.t, 0, 0, wd * 0.94); ctx.restore(); } }
  if (!o.plain && !o.still) drawBilge(ctx, b, ky, deck, px, o.clock === undefined ? t : o.clock);
  // prow garlands, streaming with speed
  const gx = L / 2 + 0.6, gy = ky(1) + 0.76 + up, cols = ['#ff2e93', '#ffe14a', '#19e3ff', '#ff7a1a', '#ffffff', liv.trim, liv.stripe, '#7dff8a', '#c88cff'], ng = liv.garlands === undefined ? 5 : liv.garlands;
  if (K) { if (liv.bow === 'naga') K.put(ctx, 'art-naga', fine, gx - 0.02, gy - 0.14, 1.12, 0.84, 0.24, 1, 0.12); if (!o.plain && !b.crashed && b.waterAboard > SEEN) { const u = Math.min(0.9, (b.xd0 + 0.62) / L + 0.5); K.put(ctx, 'bucket', fine, X(u), deck(u) - 0.05, 0.36, 0.36); } if (!o.plain) aboard(ctx, b, K, fine, liv, o, t, X, deck, gx, gy); }
  for (let k = 0; k < ng; k++) { const sw = Math.min(1, speed / 15), len = 0.5 + k * 0.08, wob = Math.sin(t * (6 + k) + k) * 0.06 * (0.3 + sw);
    ctx.strokeStyle = cols[k]; ctx.lineWidth = Math.max(0.07, px); ctx.beginPath(); ctx.moveTo(gx - k * 0.05, gy); ctx.lineTo(gx - k * 0.05 - len * sw * 0.9 + wob, gy - len * (1 - sw * 0.7) + wob); ctx.stroke(); }
  // engine: block, head, headers, turbo
  const es = Math.sqrt(s.engineMass / 150), ew = 0.95 * es, eh = 0.55 * es, x0 = b.xe - ew / 2, y0 = 0.5;
  if (!A && !o.bare) {
  ctx.fillStyle = '#23262d'; ctx.fillRect(x0 - 0.1, 0.36, ew + 0.2, 0.16);
  ctx.fillStyle = liv.engine; ctx.fillRect(x0, y0, ew, eh);
  const E = engineLook(s); if (E) for (let q = 1, n = E.pair; q < n; q++) { ctx.fillStyle = '#23262d'; ctx.fillRect(x0 + ew * q / n - 0.03, y0, 0.06, eh); } // coupled engines: one block after another
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x0, y0 + eh - Math.max(0.08, px), ew, Math.max(0.08, px));
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x0, y0, ew, Math.max(0.1, px));
  const shake = o.rpm > 400 ? Math.sin(t * 90) * 0.015 : 0, np = E ? E.pipes : s.diesel ? 1 : 4;
  ctx.strokeStyle = E && E.brass ? '#e8c15a' : '#e8eef5'; ctx.lineWidth = Math.max(E && np > 6 ? 0.055 : E && E.quiet ? 0.2 : 0.09, px); const pl = E ? E.long : 1;
  for (let k = 0; k < np; k++) { const hx = x0 + ew * (0.2 + 0.6 * (np > 1 ? k / (np - 1) : 0.4)); ctx.beginPath(); ctx.moveTo(hx, y0 + eh); ctx.lineTo(hx - 0.12, y0 + eh + 0.3 * es + shake); ctx.lineTo(hx - 0.3, y0 + eh + (s.diesel ? 0.75 : 0.5) * es * pl + shake); ctx.stroke();
    if (E && E.bell) { const by = y0 + eh + (s.diesel ? 0.75 : 0.5) * es * pl; ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(hx - 0.27, by - 0.12); ctx.lineTo(hx - 0.3 - E.bell, by + 0.06); ctx.lineTo(hx - 0.3 + E.bell, by + 0.06); ctx.fill(); }
    if (!s.diesel && !(E && E.quiet) && o.fire > 0.05 && ((t * 40 + k * 3) | 0) % 3 !== 0) { const fl = (0.25 + 0.6 * o.fire) * (0.6 + 0.4 * Math.sin(t * 70 + k * 2)) * (E ? E.big : 1), fx = hx - 0.3, fy = y0 + eh + 0.5 * es * pl; // open headers spit flame under load
      ctx.fillStyle = E ? E.flame[0] : '#ff7a1a'; ctx.beginPath(); ctx.moveTo(fx - 0.07, fy); ctx.lineTo(fx - 0.25 * fl - 0.1, fy + fl); ctx.lineTo(fx + 0.07, fy); ctx.fill(); ctx.fillStyle = E ? E.flame[1] : '#ffe9a8'; ctx.fillRect(fx - 0.05, fy, 0.1, fl * 0.4); } }
  if (s.boostBar > 0) { const r = 0.14 + 0.05 * s.boostBar, tx = x0 + ew + r * 0.6, ty = y0 + eh * 0.75; ctx.fillStyle = '#e8eef5'; ctx.beginPath(); ctx.arc(tx, ty, r, 0, 6.3); ctx.fill(); const g = Math.min(1, (o.boost || 0) / s.boostBar); ctx.fillStyle = `rgb(${120 + 135 * g | 0},${60 + 60 * g | 0},${30})`; ctx.beginPath(); ctx.arc(tx, ty, r * (0.45 + 0.25 * g), 0, 6.3); ctx.fill(); }
  }
  // tiller and driver
  // the driver throws his weight forward to hold the bow down: hips slide a little, shoulders and head go a long way and drop
  if (K && K.driver && !o.plain && K.driver(ctx, b, liv, fine, { seat: b.xd0, lean, gone: !!o.noDriver, t, speed, deck: (x) => deck(Math.max(0, Math.min(1, x / L + 0.5))), from: [A ? A.front - 0.15 : x0 + ew, A ? 0.72 : y0 + eh * 0.5],
    below: liv.seat && liv.seat !== 'none' ? (top) => K.put(ctx, 'seat-' + liv.seat, fine, b.xd0 + lean * 0.45, top, liv.seat === 'crate' ? 0.6 : 0.62, liv.seat === 'crate' ? 0.42 : 0.2, 0.5, 0) : null,
    hair: (x, y, k) => { ctx.save(); ctx.translate(x, y); ctx.scale(k, k); drawHair(ctx, b, liv, 0, 0, o, t, px); ctx.restore(); } })) return; // the painted one, when he is here
  const fwd = lean > 0 ? lean : 0, dx = b.xd0 + lean * 0.45, sh = lean * 0.6, hy = 1.28 - 0.26 * fwd;
  ctx.strokeStyle = '#30343c'; ctx.lineWidth = Math.max(0.06, px); ctx.beginPath(); ctx.moveTo(A ? A.front - 0.15 : x0 + ew, A ? 0.72 : y0 + eh * 0.5); ctx.lineTo(dx + 0.15 + sh * 0.5, 0.95 - 0.1 * fwd + (b.up || 0)); ctx.stroke();
  if (!o.noDriver) { ctx.save(); if (b.up) ctx.translate(0, b.up);
    if (K && !o.plain && liv.seat && liv.seat !== 'none') { const c = liv.seat === 'crate', w = c ? 0.6 : 0.62, h = c ? 0.42 : 0.2, top = 0.6; ctx.save(); ctx.beginPath(); ctx.rect(b.xd0 - 1, deck(b.xd0 / L + 0.5) - (b.up || 0) - 0.02, 2, 1); ctx.clip(); K.put(ctx, 'seat-' + liv.seat, fine, b.xd0 - 0.3, top, w, h, 0.5, 0); ctx.restore(); }
    ctx.fillStyle = '#1b1d24'; ctx.fillRect(dx - 0.3, 0.4, 0.55, 0.22); // legs
    ctx.fillStyle = liv.stripe; ctx.beginPath(); ctx.moveTo(dx - 0.28, 0.55); ctx.lineTo(dx - 0.05 + sh, 1.15 - 0.24 * fwd); ctx.lineTo(dx + 0.22 + sh, 1.1 - 0.26 * fwd); ctx.lineTo(dx + 0.12, 0.55); ctx.fill();
    if (fwd > 0.15) { ctx.strokeStyle = liv.stripe; ctx.lineWidth = Math.max(0.09, px); ctx.beginPath(); ctx.moveTo(dx + 0.15 + sh, 1.0 - 0.24 * fwd); ctx.lineTo(dx + 0.5 + sh, 0.72 - 0.1 * fwd); ctx.stroke(); } // an arm braced on the gunwale
    const hx = dx + 0.1 + sh * 1.15;
    drawHair(ctx, b, liv, hx, hy, o, t, px);
    if (liv.noHelmet) { ctx.fillStyle = /^#[0-9a-fA-F]{6}$/.test(liv.skin) ? liv.skin : '#c88858'; ctx.beginPath(); ctx.arc(hx, hy, 0.18, 0, 6.3); ctx.fill();
      if (liv.hairStyle && liv.hairStyle !== 'none') { ctx.fillStyle = /^#[0-9a-fA-F]{6}$/.test(liv.hairCol) ? liv.hairCol : '#1a1016'; ctx.beginPath(); ctx.arc(hx - 0.02, hy + 0.03, 0.19, 0.5, 3.6); ctx.fill(); }
      ctx.fillStyle = '#10121b'; ctx.fillRect(hx + 0.08, hy - 0.02, 0.05, 0.05);
    } else { ctx.fillStyle = liv.helmet; ctx.beginPath(); ctx.arc(hx, hy, 0.2, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#10121b'; ctx.fillRect(hx + 0.04, hy - 0.06, 0.17, 0.1); }
  ctx.restore(); }
}


// ---------------------------------------------------------------- hair (scenery only: never read by the simulation)
// Each strand is a chain of points on distance constraints (verlet), simulated in the boat's own frame. It feels
// gravity (turned by the boat's pitch), the apparent wind of the boat's speed with gusts, and the reverse of the
// boat's own acceleration, so it streams at speed, whips on a launch and jumps when the hull slams.
export const HAIR_STYLES = ['none', 'ponytail', 'mane', 'mohawk', 'braids', 'comet'];
const HAIR = new WeakMap(), HN = 7;
function hairRoots(style) { // [root x, root y from head centre, length factor, width m, stiffness, rest angle]
  if (style === 'ponytail') return [[-0.15, 0.04, 1, 0.1, 0, 3.4]];
  if (style === 'mane') return [[-0.02, 0.19, 0.8, 0.07, 0, 2.2], [-0.09, 0.16, 0.95, 0.08, 0, 2.6], [-0.15, 0.1, 1, 0.09, 0, 3.0], [-0.18, 0.02, 1, 0.09, 0, 3.4], [-0.16, -0.07, 0.9, 0.08, 0, 3.8], [-0.1, -0.13, 0.75, 0.07, 0, 4.2]];
  if (style === 'mohawk') return [-0.14, -0.09, -0.04, 0.01, 0.06, 0.11].map((x, i) => [x, 0.17 + 0.03 * Math.sin(i), 0.42 + 0.1 * Math.sin(i * 1.3), 0.07, 14, 1.75 + i * 0.07]);
  if (style === 'braids') return [[-0.14, 0.06, 1.15, 0.06, 0, 3.3], [-0.12, -0.06, 1.05, 0.06, 0, 3.8]];
  if (style === 'comet') return [[-0.1, 0.16, 1.6, 0.05, 0, 2.6], [-0.16, 0.08, 1.9, 0.06, 0, 3.0], [-0.18, 0, 2.1, 0.06, 0, 3.3], [-0.16, -0.08, 1.8, 0.05, 0, 3.7]];
  return [];
}
function drawHair(ctx, b, liv, hx, hy, o, t, px) {
  const style = HAIR_STYLES.includes(liv.hairStyle) ? liv.hairStyle : 'none'; if (style === 'none') return;
  const len = Math.max(0.15, Math.min(2.2, +liv.hairLen || 0.7)), wild = Math.max(0, Math.min(1, liv.hairWild === undefined ? 0.6 : +liv.hairWild)), roots = hairRoots(style), key = style + len;
  let st = HAIR.get(b);
  if (!st || st.key !== key) { st = { key, t, pv: o.speed || 0, pvy: o.vy || 0, s: roots.map((r) => Array.from({ length: HN }, (_, i) => { const d = r[2] * len * i / (HN - 1); return { x: Math.cos(r[5]) * d, y: Math.sin(r[5]) * d, px: Math.cos(r[5]) * d, py: Math.sin(r[5]) * d }; })) }; HAIR.set(b, st); }
  let dtAll = t - st.t; if (!(dtAll > 0)) dtAll = 0; dtAll = Math.min(dtAll, 0.05); st.t = t;
  if (dtAll > 0) {
    const th = o.th || 0, gx = -9.81 * Math.sin(th), gy = -9.81 * Math.cos(th), sp = o.speed || 0, vy = o.vy || 0;
    let ax = -(sp - st.pv) / dtAll, ay = -(vy - st.pvy) / dtAll; ax = Math.max(-80, Math.min(80, ax)); ay = Math.max(-120, Math.min(120, ay)); st.pv = sp; st.pvy = vy;
    const sub = 3, dt = dtAll / sub, cd = 2.5 + 3.5 * wild;
    for (let q = 0; q < sub; q++) for (let k = 0; k < st.s.length; k++) { const P = st.s[k], r = roots[k], seg = r[2] * len / (HN - 1);
      for (let i = 1; i < HN; i++) { const p = P[i], vx = (p.x - p.px) / dt * 0.992, vyy = (p.y - p.py) / dt * 0.992;
        const gust = (0.25 + 0.9 * wild) * (0.35 + 0.65 * i / HN), wx = -sp * (1 + 0.25 * gust * Math.sin(t * 13 + i * 0.9 + k * 2.1)), wy = (Math.abs(sp) * 0.3 + 1.5 * wild) * gust * Math.sin(t * (17 + k * 3) + i * 1.4 + k * 1.7) + wild * 2 * Math.sin(t * 5.3 + k);
        let fx = gx + ax + cd * (wx - vx), fy = gy + ay + cd * (wy - vyy);
        if (r[4]) { fx += r[4] * 30 * (Math.cos(r[5]) * seg * i - p.x); fy += r[4] * 30 * (Math.sin(r[5]) * seg * i - p.y); } // a stiff crest springs back to its shape
        p.px = p.x; p.py = p.y; p.x += vx * dt + fx * dt * dt; p.y += vyy * dt + fy * dt * dt; }
      for (let it = 0; it < 4; it++) { P[0].x = 0; P[0].y = 0; for (let i = 1; i < HN; i++) { const a = P[i - 1], c2 = P[i]; let ex = c2.x - a.x, ey = c2.y - a.y; const d = Math.hypot(ex, ey) || 1e-6, f = (d - seg) / d; if (i === 1) { c2.x -= ex * f; c2.y -= ey * f; } else { a.x += ex * f * 0.5; a.y += ey * f * 0.5; c2.x -= ex * f * 0.5; c2.y -= ey * f * 0.5; } } }
      for (let i = 0; i < HN; i++) { const p = P[i]; if (!Number.isFinite(p.x + p.y)) { p.x = p.px = 0; p.y = p.py = 0; } } }
  }
  const col = /^#[0-9a-fA-F]{6}$/.test(liv.hairCol) ? liv.hairCol : '#1a1016';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (let k = 0; k < st.s.length; k++) { const P = st.s[k], r = roots[k], rx = hx + r[0], ry = hy + r[1];
    for (let i = 1; i < HN; i++) { ctx.strokeStyle = style === 'comet' && i > HN - 3 ? liv.trim : col; ctx.lineWidth = Math.max(px, r[3] * (1 - 0.55 * i / HN)); ctx.beginPath(); ctx.moveTo(rx + P[i - 1].x, ry + P[i - 1].y); ctx.lineTo(rx + P[i].x, ry + P[i].y); ctx.stroke(); }
    if (style === 'braids' || style === 'ponytail') { ctx.fillStyle = liv.trim; const e = P[style === 'braids' ? HN - 1 : 1]; ctx.fillRect(rx + e.x - 0.045, ry + e.y - 0.045, 0.09, 0.09); } }
  ctx.lineCap = 'butt';
}

// ---------------------------------------------------------------- a boat in the water
/** Draws what draw() draws twice: what is above the surface as it is, and what is under it faintly, through the water. top(sx) is the picture's y of the surface against her side at the picture's x; x0 to x1 is where she is. */
export function halfUnder(ctx, x0, x1, top, draw, seen = 0.3) {
  const line = () => { ctx.moveTo(x0, top(x0)); for (let x = x0 + 3; x < x1; x += 3) ctx.lineTo(x, top(x)); ctx.lineTo(x1, top(x1)); };
  ctx.save(); ctx.beginPath(); line(); ctx.lineTo(x1, -400); ctx.lineTo(x0, -400); ctx.closePath(); ctx.clip(); draw(); ctx.restore();
  ctx.save(); ctx.beginPath(); line(); ctx.lineTo(x1, 700); ctx.lineTo(x0, 700); ctx.closePath(); ctx.clip(); ctx.globalAlpha *= seen; draw(); ctx.restore();
}
/** Where the surface meets her side: a dark line where she shades the water, and the water lapping at her, whiter the faster it goes by. hull(sx) is the keel and the gunwale at x, in the picture's y. */
export function lapping(ctx, x0, x1, top, hull, speed, t, wx) {
  const v = Math.min(1, Math.abs(speed) / 14);
  for (let x = Math.ceil(x0 / 2) * 2; x < x1; x += 2) { const h = hull(x); if (!h) continue; const y = top(x); if (y >= h[0] + 0.3 || y < h[1]) continue; const yy = Math.round(y);
    ctx.fillStyle = 'rgba(4,34,32,0.55)'; ctx.fillRect(x, yy, 2, 1); ctx.fillStyle = 'rgba(4,34,32,0.28)'; ctx.fillRect(x, yy + 1, 2, 1);
    const n = Math.sin((wx(x) + speed * t * 0.35) * 5.1) + Math.sin(wx(x) * 2.3 - t * 2.1); if (n > 1.1 - 1.9 * v) { ctx.fillStyle = v > 0.35 && n > 0.9 - v ? 'rgba(226,255,240,0.7)' : 'rgba(188,240,212,0.5)'; ctx.fillRect(x, yy, 2, 1); } }
}
const SLOW = 0.9; /* milliseconds: a picture that takes longer than this to make is made every other time */ let mirror = null, frame = 0; const GLASS = [0, 1].map(() => ({ cv: null, ms: 0, turn: false }));
/** Her reflection, broken up by the slope of the water it lies on. draw(ctx) draws her upright with the waterline at y = 0 and x = 0 at sx; slope(d) is the sideways lean of the surface d of the picture's pixels below the line. */
export function reflect(ctx, sx, wy, half, deep, draw, slope, alpha = 0.42, own = null) { // own: a glass of her own, which on a slow phone is looked into every other time (turn says when) and is laid on the water every time
  if (!mirror) { mirror = document.createElement('canvas'); } if (own && !own.cv) own.cv = document.createElement('canvas'); const mir = own ? own.cv : mirror, Q = 2, w = Math.ceil(half * 2), h = deep, late = own && own.ms > SLOW && own.turn && mir.width === w * Q && mir.height === h * Q, at0 = own ? performance.now() : 0; if (mir.width !== w * Q || mir.height !== h * Q) { mir.width = w * Q; mir.height = h * Q; }
  if (!late) { const m = mir.getContext('2d'); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, w * Q, h * Q); m.setTransform(Q, 0, 0, Q * 0.8, half * Q, 0); /* seen from above, a reflection is a little shorter than she is */ draw(m); if (own) own.ms += (performance.now() - at0 - own.ms) * 0.1; }
  const sm = ctx.imageSmoothingEnabled, a0 = ctx.globalAlpha; ctx.imageSmoothingEnabled = false;
  for (let d = 0; d < h; d++) { const s = slope(d), gone = Math.abs(s) * 26 * (d / h); if (gone > 1.35) continue; ctx.globalAlpha = a0 * alpha * (1 - 0.65 * d / h) * (d % 2 ? 0.75 : 1); ctx.drawImage(mir, 0, d * Q, w * Q, Q, sx - half + Math.round(s * (14 + d * 5)), wy + d, w, 1); }
  ctx.globalAlpha = a0; ctx.imageSmoothingEnabled = sm;
}

const SEAS = new WeakMap(); // race -> its river
/** The same water for another race: a boat changed while she is out on it. */
export function keepSea(from, to) { const S = SEAS.get(from); if (S) SEAS.set(to, S); }
function seaOf(race, cam, t) {
  let S = SEAS.get(race); if (!S) { S = { w: new Water(), sink: [0, 0] }; SEAS.set(race, S); } const w = S.w, dt = w.begin(race.t, cam.x);
  if (dt > 0) {
    for (const b of race.boats) { if (race.solo && b.lane) continue; const T = b.tele, k = b.lane, z = LANE_Z[k], B = b.spec.beam || 1.05;
      if (b.crashed) { if (b.y < 0.8) { w.press(b.x, z, 3, 1.6, b.M * 9.81 * (0.6 + Math.min(3, Math.abs(b.vx) * 0.15)), b.vx); w.froth(b.x, z, 4, 1.8, Math.min(9, Math.abs(b.vx) * 0.8), b.vx); } continue; }
      const c = Math.cos(b.th), front = T.frontWet >= 0 ? b.x + c * (b.sx[T.frontWet] - b.cgx) : null, len = Math.max(0.6, T.wetLen || 0), lift = Math.max(0, T.lift || 0);
      if (front !== null) { // the weight she carries by floating is spread along the wet bottom; what she carries by planing comes down where the water first meets her
        if (T.buoy > 0) w.press(front - len / 2, z, len, B * 0.8, T.buoy, b.vx); if (lift > 0) w.press(Math.max(front - len, Math.min(front, T.copX)), z, Math.min(2, len), B * 0.8, Math.min(lift, b.M * 60), b.vx);
        const white = Math.max(0, Math.abs(b.vx) - 3) * lift / (b.M * 9.81) * 0.35; w.froth(front - len / 2, z - 0.5, len, 0.3, white, b.vx); w.froth(front - len / 2, z + 0.5, len, 0.3, white, b.vx); }
      if (T.imm > 0 && b.rpm > 300) { const th = Math.abs(T.thrust || 0); w.press(T.propX - 0.6, z, 0.8, 0.5, -th * 0.35, b.vx); w.froth(T.propX - 0.5, z, 0.9, 0.55, Math.min(16, 0.4 + Math.sqrt(th) * 0.11 + Math.abs(b.vx) * 0.3), b.vx); } } // the screw heaps the water up behind it, and churns it white
    for (let i = 0; i < fell.length; i += 4) w.froth(fell[i], LANE_Z[fell[i + 2]] + fell[i + 1], 1, 0.5, 0.045 * fell[i + 3] / dt); fell.length = 0;
    w.step();
  }
  for (const b of race.boats) S.sink[b.lane] = sinkOf(b, (x) => race.lanes[b.lane].sample(x, race.t));
  return S;
}
/** The surface against her near side, in the picture's y: the river she is racing on, and the water she shoves up where she first meets it. */
function sideLine(race, b, cam, laneY) {
  const T = b.tele, ppm = cam.ppm, lane = race.lanes[b.lane], front = !b.crashed && T.frontWet >= 0 ? b.x + Math.cos(b.th) * (b.sx[T.frontWet] - b.cgx) : null, v = Math.abs(b.vx), up = Math.min(0.16, v * v / 19.6 * 0.12) * Math.min(1, (T.lift || 0) / (b.M * 6));
  return (sx) => { const x = cam.x + (sx - W / 2) / ppm; let h = lane.sample(x, race.t); if (front !== null && up > 0) { const d = front - x; h += d < 0 ? up * Math.exp(d * 3) : up * Math.exp(-d * 0.9); } return laneY - h * ppm; };
}
let smoky = false; // this picture has real flames in it, and needs none drawn
const fireOf = (b) => (smoky || b.blown || b.crashed ? 0 : b.throttle * Math.min(1, b.rpm / b.spec.redline) * (b.rpm > b.spec.redline ? 1.6 : 1) * (b.launched ? 1 : 0.5));
function drawBoat(ctx, b, cam, laneY, t, race, S) {
  const ppm = cam.ppm, sx = W / 2 + (b.x - cam.x) * ppm, sink = S.sink[b.lane], sy = laneY - (b.y - sink) * ppm;
  if (sx < -200 || sx > W + 200) return;
  const half = (b.L / 2 + b.spec.shaftLength + 1.5) * ppm, top = sideLine(race, b, cam, laneY);
  halfUnder(ctx, sx - half, sx + half, top, () => {
    ctx.translate(sx, sy); ctx.scale(ppm, -ppm); ctx.rotate(b.th); ctx.translate(-b.cgx, -b.cgy);
    if (b.st && b.st.broke >= 0) { ctx.beginPath(); ctx.rect(-b.L / 2 - 6, -4, b.st.broke * b.L + 6, 12); ctx.clip(); } // the bow has gone its own way
    drawBoatLocal(ctx, b, ppm, t, { th: b.th, vy: b.vy, alpha: b.alpha, lean: b.lean, rpm: b.rpm, speed: b.vx + (b.wind || 0), noDriver: b.crashed, boost: b.boost, throttle: b.throttle, clock: race.t, fire: fireOf(b) });
  });
  if (!b.crashed) lapping(ctx, sx - half, sx + half, top, hullAt(b, sx, sy, ppm), b.vx, race.t, (x) => cam.x + (x - W / 2) / ppm);
}
/** The keel and gunwale of a boat drawn with her middle at (sx, sy), as the picture's y at each x along her. */
export function hullAt(b, sx, sy, ppm) { const c = Math.cos(b.th), s = Math.sin(b.th), end = b.st && b.st.broke >= 0 ? b.st.broke : 1; return (x) => { const lx = (x - sx) / ppm / c + b.cgx, u = lx / b.L + 0.5; if (u < 0 || u > end) return null; const k = b.keelY(u), at = (ly) => sy - (s * (lx - b.cgx) + c * (ly - b.cgy)) * ppm; return [at(k), at(k + (b.fb || FREEBOARD))]; }; }
/** Pieces that have come off: the bow half of a broken hull, a folded tail, a thrown blade. */
function drawDebris(ctx, b, cam, laneY, t) {
  if (!b.st) return; const ppm = cam.ppm;
  for (const d of b.st.debris) { const sx = W / 2 + (d.x - cam.x) * ppm, sy = laneY - d.y * ppm; if (sx < -300 || sx > W + 300) continue;
    ctx.save(); ctx.translate(sx, sy); ctx.scale(ppm, -ppm); ctx.rotate(d.th);
    if (d.kind === 'bow') { const xb = -b.L / 2 + (d.from + (1 - d.from) / 2) * b.L; ctx.translate(-xb, -0.2); ctx.beginPath(); ctx.rect(-b.L / 2 + d.from * b.L, -4, b.L, 12); ctx.clip(); drawBoatLocal(ctx, b, ppm, t, { alpha: 0, lean: 0, rpm: 0, speed: 0, noDriver: true, noTail: true, plain: true }); }
    else if (d.kind === 'tail') { const px = 1 / ppm; ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = Math.max(0.06, px); ctx.beginPath(); ctx.moveTo(d.len / 2, 0); ctx.lineTo(-d.len / 2, 0); ctx.stroke(); ctx.fillStyle = '#c9a227'; ctx.fillRect(-d.len / 2 - 0.05, -0.1, Math.max(0.1, px * 2), 0.2); }
    else { const px = 1 / ppm, z = Math.max(0.14, 2 * px); ctx.fillStyle = ((t * 30) | 0) % 2 ? '#fff6c9' : '#c9a227'; ctx.fillRect(-z / 2, -z / 4, z, z / 2); }
    ctx.restore(); }
}
function drawReflection(ctx, b, cam, laneY, t, race, S) { // the same parts, upside down in the water, at the height the surface is under her
  const ppm = cam.ppm, sx = W / 2 + (b.x - cam.x) * ppm; if (sx < -200 || sx > W + 200 || b.crashed) return; const h = race.lanes[b.lane].sample(b.x, race.t), z = LANE_Z[b.lane], w = S.w, nx = w.nx, i = ((Math.floor(b.x / w.dx) % nx) + nx) % nx, y = Math.round(laneY - h * ppm), glass = GLASS[b.lane]; glass.turn = glass.of === b && ((frame + b.lane) & 1) === 1; glass.of = b;
  reflect(ctx, sx, y, (b.L / 2 + b.spec.shaftLength + 1.5) * ppm, Math.round(Math.min(30, 2.6 * ppm)), (m) => { m.translate(0, (b.y - S.sink[b.lane] - h) * ppm); m.scale(ppm, ppm); m.rotate(b.th); m.translate(-b.cgx, -b.cgy); drawBoatLocal(m, b, ppm, t, { alpha: b.alpha, lean: b.lean, rpm: b.rpm, speed: b.vx, noDriver: false, boost: b.boost, throttle: b.throttle, clock: race.t, fire: fireOf(b) }); },
    (d) => { const r = Math.min(w.nz - 1, Math.round((z + d / PZ) / w.dz)) * nx + i; return w.gx[r] * 0.6 + w.gz[r] * 0.4; }, 0.42, glass);
}

/** The engineering view keeps a plain line of the lane's own water: what the race's boats feel, and nothing else. */
function drawLaneLine(ctx, lane, cam, laneY, t) { ctx.fillStyle = '#9fe8c0'; for (let x = 0; x <= W; x += 2) ctx.fillRect(x, Math.round(laneY - lane.sample(cam.x + (x - W / 2) / cam.ppm, t) * cam.ppm), 2, 1); }

/** Spray, as sheets and mist and not as dots: every drop adds its water, spread thinner the longer it has been in the air, to a field over the picture, and the field is shaded in the same few tones as the white water on the river. One picture for each lane and side of the boat. */
const MIST = [], DOT = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((x) => (x + 0.5) / 16);
function mistOf(k, near, cam, laneY, again) {
  const id = k * 3 + near + 1, M = MIST[id] || (MIST[id] = { cv: document.createElement('canvas'), d: new Float32Array(W * H), x0: 0, y0: 0, w: 0, h: 0, ms: 0, dx: 0, at: -9 }); if (again) return M; // the same picture once more, for the night
  if (M.ms > SLOW && M.w && ((frame + k) & 1) === 0 && frame - M.at === 1 && Math.abs(cam.ppm / M.ppm - 1) < 0.02 && Math.abs(cam.x - M.cx) < 3) { M.dx = Math.round((M.cx - cam.x) * cam.ppm); return M; } /* a slow phone: the spray of the frame before, moved along with the camera. The two lanes take turns */ const at0 = performance.now(); M.at = frame; M.dx = 0; M.cx = cam.x; M.ppm = cam.ppm;
  if (!M.c) { M.cv.width = W; M.cv.height = H; M.c = M.cv.getContext('2d'); M.im = M.c.createImageData(W, H); M.u = new Uint32Array(M.im.data.buffer); }
  const { d, u } = M, ppm = cam.ppm; if (M.w) for (let y = M.y0; y < M.y0 + M.h; y++) { d.fill(0, y * W + M.x0, y * W + M.x0 + M.w); u.fill(0, y * W + M.x0, y * W + M.x0 + M.w); } let ax = W, ay = H, bx = 0, by = 0;
  for (const p of parts) { if (p.kind !== 0 || p.lane !== k || (near && (p.z < 0 ? -1 : 1) !== near)) continue;
    const x = W / 2 + (p.x - cam.x) * ppm, y = laneY + p.z * PZ - p.y * ppm, age = p.max - p.life, r = Math.max(1.3, (0.13 + 0.34 * age) * ppm), rx = r * 1.35 + p.s * ppm, g = p.w * 7.8 / (rx * r) * Math.min(1, p.life * 2.5) * Math.min(1, ppm / 9), i0 = Math.max(0, Math.ceil(x - rx)), i1 = Math.min(W - 1, Math.floor(x + rx)), j0 = Math.max(0, Math.ceil(y - r)), j1 = Math.min(H - 1, Math.floor(y + r)); if (i0 > i1 || j0 > j1) continue;
    for (let j = j0; j <= j1; j++) { const b = (j - y) / r, q = 1 - b * b; if (q <= 0) continue; const e = rx * Math.sqrt(q) + 0.01, i2 = Math.max(i0, Math.ceil(x - e)), i3 = Math.min(i1, Math.floor(x + e)); /* only the part of the row that is inside the drop */ for (let i = i2, o = j * W + i2; i <= i3; i++, o++) { const a = (i - x) / rx, f = q - a * a; if (f > 0) d[o] += g * f * f; } }
    if (i0 < ax) ax = i0; if (i1 > bx) bx = i1; if (j0 < ay) ay = j0; if (j1 > by) by = j1; }
  M.x0 = ax; M.y0 = ay; M.w = Math.max(0, bx - ax + 1); M.h = Math.max(0, by - ay + 1); if (!M.w || !M.h) { M.w = M.h = 0; return M; }
  const pan = Math.floor(cam.x * ppm); for (let y = ay; y <= by; y++) for (let x = ax, o = y * W + ax; x <= bx; x++, o++) { const v = d[o]; if (v < 0.05) continue; const e = v * (0.72 + 0.56 * DOT[((x + pan) & 3) + (y & 3) * 4]), over = y > 1 ? d[o - 2 * W] : 0; // lit from above: the top of the plume is white, what is under more of it is the green of the river
    u[o] = e > 1.5 ? (over > v * 1.25 ? 0xe8eefae0 : 0xf4fbfff4) : e > 0.8 ? (over > v ? 0xb8d6f0c6 : 0xd0f0ffe2) : e > 0.4 ? 0x88dcf4c8 : e > 0.17 ? 0x50d4f0bc : 0x24d4f0bc; }
  M.c.putImageData(M.im, 0, 0, ax, ay, M.w, M.h); M.ms += (performance.now() - at0 - M.ms) * 0.1; return M;
}
/** near: 1 for what is on our side of the boat, -1 for what is behind her, 0 for both. */
function drawParticles(ctx, k, cam, laneY, near = 0, again = false) {
  for (const n of near ? [near] : [-1, 1]) { const M = mistOf(k, n, cam, laneY, again); if (M.w) ctx.drawImage(M.cv, M.x0, M.y0, M.w, M.h, M.x0 + M.dx, M.y0, M.w, M.h); }
  const ppm = cam.ppm;
  for (const p of parts) {
    if (p.kind === 0 || p.lane !== k || (near && (p.z < 0 ? -1 : 1) !== near)) continue;
    const x = Math.round(W / 2 + (p.x - cam.x) * ppm), y = Math.round(laneY + p.z * PZ - p.y * ppm), a = p.life / p.max;
    if (p.kind === 4) { ctx.fillStyle = a > 0.5 ? '#ffe14a' : '#ff5a1a'; ctx.fillRect(x, y, 2, 2); }
    else { const g = p.kind === 1 ? 200 : p.kind === 2 ? 40 : 15, sz = 1 + Math.round((1 - a) * (p.kind === 1 ? 2 : 4)); ctx.fillStyle = `rgba(${g},${g},${g + 6},${(a * (p.kind === 1 ? 0.35 : 0.7)).toFixed(2)})`; ctx.fillRect(x - (sz >> 1), y - (sz >> 1), sz, sz); }
  }
}

function marker(ctx, cam, wx, label, col) {
  const x = Math.round(W / 2 + (wx - cam.x) * cam.ppm); if (x < -30 || x > W + 30) return;
  ctx.fillStyle = '#2a1c18'; ctx.fillRect(x, WATER_Y - 44, 2, 44 + (LANE_Y[1] - WATER_Y));
  for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? col : '#ffffff'; ctx.fillRect(x + 2, WATER_Y - 44 + i * 3, 14, 3); }
  ctx.fillStyle = '#10121b'; ctx.font = '8px monospace'; ctx.fillText(label, x + 3, WATER_Y - 48);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let y = LANE_Y[1] - 6; y < H; y += 6) ctx.fillRect(x, y, 1, 3);
}

function drawTree(ctx, race) {
  const L = race.lights, x = Math.round(W * 0.47) - 13, y = 6;
  ctx.fillStyle = '#10121b'; ctx.fillRect(x, y, 26, 52); ctx.fillStyle = '#3a3f4a'; ctx.fillRect(x + 12, y + 52, 2, 10);
  const lamp = (cx, cy, on, col) => { ctx.fillStyle = on ? col : '#2a2d36'; ctx.fillRect(cx - 3, cy - 3, 7, 7); if (on) { ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 1, cy - 2, 2, 2); } };
  for (let side = 0; side < 2; side++) { const cx = x + 7 + side * 12, k = 1 - side; // left column = far lane (opponent), right = you
    lamp(cx, y + 6, L.stage, '#ffffff');
    for (let a = 1; a <= 3; a++) lamp(cx, y + 6 + a * 9, L.amber === a && !L.green, '#ffb01f');
    lamp(cx, y + 42, L.green && !L.red[k], '#35ff6b'); if (L.red[k]) lamp(cx, y + 42, true, '#ff2e2e');
  }
}

function arrow(ctx, x, y, dx, dy, col, label) {
  const len = Math.sqrt(dx * dx + dy * dy); if (len < 2) return;
  const k = len > 70 ? 70 / len : 1; dx *= k; dy *= k;
  const x1 = Math.round(x + dx), y1 = Math.round(y + dy), ux = dx / (len * k), uy = dy / (len * k);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(Math.round(x), Math.round(y)); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Math.round(x), Math.round(y)); ctx.lineTo(x1, y1); ctx.moveTo(x1 - ux * 4 - uy * 3, y1 - uy * 4 + ux * 3); ctx.lineTo(x1, y1); ctx.lineTo(x1 - ux * 4 + uy * 3, y1 - uy * 4 - ux * 3); ctx.stroke();
  if (label) { ctx.fillStyle = '#000'; ctx.fillText(label, x1 + 3, y1 + 1); ctx.fillStyle = col; ctx.fillText(label, x1 + 2, y1); }
}
/** Engineering view: the forces the simulation applied on the last tick, drawn where it applied them. 24 px = the boat's own weight. */
function drawForces(ctx, b, race, cam, laneY) {
  if (b.crashed) return;
  const T = b.tele, ppm = cam.ppm, X = (wx) => W / 2 + (wx - cam.x) * ppm, Y = (wy) => laneY - wy * ppm, k = 24 / (b.M * 9.81), lane = race.lanes[b.lane];
  const c = Math.cos(b.th), s = Math.sin(b.th); ctx.font = '8px monospace';
  // wetted bottom
  for (let i = 0; i < b.sx.length; i++) { const lx = b.sx[i] - b.cgx, ly = b.sy[i] - b.cgy, wx = b.x + c * lx - s * ly, wy = b.y + s * lx + c * ly; ctx.fillStyle = lane.sample(wx, race.t) > wy ? '#35ff6b' : '#ff2e2e'; ctx.fillRect(Math.round(X(wx)) - 1, Math.round(Y(wy)) + 1, 2, 2); }
  const kx = X(b.x), ky = Y(b.y);
  arrow(ctx, kx, ky, 0, 24, '#ffffff', 'W');
  arrow(ctx, X(T.cobX), laneY, 0, -(T.buoy || 0) * k, '#19e3ff', 'buoy');
  arrow(ctx, X(T.copX), laneY + 2, 0, -(T.lift || 0) * k, '#ffe14a', 'lift');
  arrow(ctx, X(T.copX), laneY + 4, (T.hullFx || 0) * k, 0, '#ff7a1a', 'hull drag');
  arrow(ctx, X(T.propX), Y(T.propY), (T.thrX || 0) * k, -(T.thrY || 0) * k, '#ff2e93', 'thrust');
  arrow(ctx, X(T.propX), Y(T.propY) + 3, -(T.shaftDrag || 0) * k, 0, '#ff7a1a', '');
  if ((T.aeroLift || 0) * k > 2) arrow(ctx, X(b.x + c * b.L * 0.2), Y(b.y + s * b.L * 0.2), 0, -T.aeroLift * k, '#c8a2ff', 'air');
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(kx) - 2, Math.round(ky) - 2, 5, 5); ctx.fillStyle = '#000'; ctx.fillRect(Math.round(kx) - 2, Math.round(ky) - 2, 2, 2); ctx.fillRect(Math.round(kx), Math.round(ky), 3, 3);
}

// ---------------------------------------------------------------- time of day
// The scenery is painted at sunset. Other hours are a grade over the finished frame (cosmetic only: the river is the same river):
// day recolours the sky, night multiplies everything down and then adds what makes its own light.
const sm = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
export function todWeights(h) {
  h = ((h % 24) + 24) % 24;
  return { night: h < 12 ? 1 - sm(4.6, 6.2, h) : sm(18.3, 19.9, h), day: sm(7, 9.5, h) * (1 - sm(15, 17.2, h)), dawn: Math.max(0, 1 - Math.abs(h - 6.5) / 1.5) };
}
export function todName(h) { const w = todWeights(h); return w.night > 0.6 ? 'night' : w.dawn > 0.4 ? 'dawn' : w.day > 0.5 ? 'day' : h > 12 ? 'sunset' : 'morning'; }
let skyGrad = null;
const STARS = []; for (let i = 0, h = 12345; i < 90; i++) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; const x = h % W; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0; STARS.push([x, h % 70, (h >>> 8) % 7]); }
function grade(ctx, race, cam, t, tod, scenery, sea) {
  const w = todWeights(tod), SX = Math.round(W * 0.66), SY = WATER_Y - 42;
  if (w.day > 0.01) { // blue sky: keep the painted brightness, change the colour
    if (!skyGrad) { skyGrad = ctx.createLinearGradient(0, 0, 0, WATER_Y); skyGrad.addColorStop(0, 'rgba(40,120,235,1)'); skyGrad.addColorStop(0.55, 'rgba(90,170,240,0.9)'); skyGrad.addColorStop(0.8, 'rgba(150,200,235,0.35)'); skyGrad.addColorStop(1, 'rgba(150,200,235,0)'); }
    ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = w.day; ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, W, WATER_Y);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.1 * w.day; ctx.fillStyle = '#cfe8ff'; ctx.fillRect(0, 0, W, H);
  }
  if (w.dawn > 0.01) { ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = 0.55 * w.dawn; ctx.fillStyle = '#e88ab0'; ctx.fillRect(0, 0, W, WATER_Y - 40);
    ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.8 * w.dawn; ctx.fillStyle = '#9aa6dc'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ffc8d8'; for (let i = 0; i < 5; i++) { ctx.globalAlpha = 0.09 * w.dawn; ctx.fillRect(0, WATER_Y - 8 + i * 4 + Math.round(Math.sin(t * 0.4 + i) * 2), W, 5); } } // mist on the water
  if (w.night > 0.01) {
    ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = w.night; ctx.fillStyle = '#3a4590'; ctx.fillRect(0, 0, W, H);
    // lantern light reaches the boats and their spray: draw them again, part-lit, over the darkened frame
    ctx.globalCompositeOperation = 'source-over'; if (sea.w.cv) { ctx.globalAlpha = 0.3 * w.night; sea.w.lay(ctx, W, WATER_Y, H - WATER_Y, cam.x, cam.ppm); } // and the broken water
    for (const k of lanesOf(race)) { ctx.globalAlpha = 0.5 * w.night; drawBoat(ctx, race.boats[k], cam, LANE_Y[k], t, race, sea); ctx.globalAlpha = 0.6 * w.night; drawParticles(ctx, k, cam, LANE_Y[k], 0, true); if (smoky) { ctx.globalAlpha = w.night; smokeLay(ctx, k, 0.12); smokeLay(ctx, k, 0.85, true); } } // flame has its own light
    ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, k] of STARS) { const tw = 0.45 + 0.4 * Math.sin(t * (1 + k * 0.3) + x); ctx.globalAlpha = w.night * tw; ctx.fillStyle = k === 0 ? '#ffd9a0' : '#dfe8ff'; ctx.fillRect(x, y, k < 2 ? 2 : 1, 1); if (k < 2) ctx.fillRect(x, y - 1, 1, 3); }
    // the moon rises where the sun went down
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = w.night;
    ctx.fillStyle = 'rgba(190,210,255,0.16)'; ctx.beginPath(); ctx.arc(SX, SY, 27, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#eef3ff'; ctx.beginPath(); ctx.arc(SX, SY, 20, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#c9d3ee'; ctx.fillRect(SX - 9, SY - 6, 6, 4); ctx.fillRect(SX + 4, SY + 3, 8, 5); ctx.fillRect(SX - 3, SY + 9, 4, 3); ctx.fillRect(SX + 7, SY - 11, 4, 3);
    ctx.globalCompositeOperation = 'lighter';
    for (let y = WATER_Y + 2, i = 0; y < H - 30; y += 2, i++) { const d = (y - WATER_Y) / (H - WATER_Y), half = 3 + ((i * 7 + ((t * 4) | 0)) % 9) + d * 12; if ((i + ((t * 5) | 0)) % 3 === 0) continue; ctx.globalAlpha = w.night * (0.5 - d * 0.4); ctx.fillStyle = '#cfdcff'; ctx.fillRect(SX - half + ((i * 5) % 7) - 3, y, half * 2, 1); }
    if (scenery && scenery.drawNightLights) { scenery.drawNightLights(ctx, W, cam.x, t, WATER_Y, w.night); ctx.globalCompositeOperation = 'lighter'; }
    // lanterns strung along the bank, and their reflections
    const off = cam.x * 8 * 0.6;
    for (let i = Math.floor((off - 20) / 19); i * 19 - off < W + 20; i++) { let h = Math.imul(i ^ 0x5bd1e995, 2654435761) >>> 0; const x = Math.round(i * 19 - off + (h % 9)), y = WATER_Y - 9 - ((h >>> 5) % 26), col = ['#ffcf6a', '#ff9a4a', '#ff6fa8', '#8af0ff'][(h >>> 11) % 4], fl = 0.75 + 0.25 * Math.sin(t * 5 + i);
      ctx.globalAlpha = w.night * 0.2 * fl; ctx.fillStyle = col; ctx.fillRect(x - 2, y - 1, 6, 4); ctx.fillRect(x - 1, y - 2, 4, 6); ctx.globalAlpha = w.night * fl; ctx.fillRect(x, y, 2, 2); ctx.fillStyle = '#fff6d8'; ctx.fillRect(x, y, 1, 1);
      ctx.globalAlpha = w.night * 0.3 * fl; ctx.fillStyle = col; ctx.fillRect(x + Math.round(Math.sin(t * 3 + i)), WATER_Y + 2 + ((h >>> 5) % 26 >> 2), 2, 5); }
    // the boats carry their own light: a lamp on the prow, and whatever the engine is throwing out
    for (const b of race.boats) { if (race.solo && b.lane) continue; if (b.crashed) continue; const ppm = cam.ppm, ly = LANE_Y[b.lane] + sea.sink[b.lane] * cam.ppm, c = Math.cos(b.th), sn = Math.sin(b.th), P = (lx, lyy) => [Math.round(W / 2 + (b.x + c * (lx - b.cgx) - sn * (lyy - b.cgy) - cam.x) * ppm), Math.round(ly - (b.y + sn * (lx - b.cgx) + c * (lyy - b.cgy)) * ppm)];
      const [hx, hy] = P(b.L / 2 + 0.5, b.keelY(1) + 0.9); ctx.fillStyle = '#ffe9a8'; ctx.globalAlpha = w.night * 0.16; ctx.fillRect(hx - 3, hy - 2, 7, 5); ctx.fillRect(hx - 2, hy - 3, 5, 7); ctx.globalAlpha = w.night * 0.07; for (let q = 0; q < 4; q++) ctx.fillRect(hx + 2 + q * 6, hy - 1 - q, 7, 3 + q * 2); ctx.globalAlpha = w.night; ctx.fillRect(hx - 1, hy - 1, 2, 2);
      const tips = ART && ART.tips(b), hot = tips && tips.length ? tips[tips.length >> 1] : [b.xe, 1.3], [ex, ey] = P(hot[0], hot[1]), heat = b.blown ? 1 : b.throttle * Math.min(1.2, b.rpm / b.spec.redline) * (b.spec.diesel ? 0.35 : 1) + (b.spec.boostBar > 0 ? 0.6 * b.boost / b.spec.boostBar : 0);
      ctx.globalAlpha = w.night * Math.min(0.4, 0.22 * heat); ctx.fillStyle = b.blown ? '#ff5a1a' : '#ff8a3a'; ctx.fillRect(ex - 5, ey - 3, 11, 7); ctx.fillRect(ex - 3, ey - 5, 7, 11);
      const [dx, dy] = P(b.xd0 + b.lean + 0.1, 1.28 + (b.up || 0)); ctx.globalAlpha = w.night * 0.9; ctx.fillStyle = b.spec.livery.helmet; ctx.fillRect(dx - 1, dy - 1, 2, 2); }
    // fireflies in the near reeds
    for (let i = 0; i < 14; i++) { const fx = ((i * 97 - cam.x * 8 * 1.4) % (W + 40) + W + 40) % (W + 40) - 20 + Math.sin(t * 0.7 + i) * 8, fy = H - 10 - ((i * 37) % 26) + Math.sin(t * 1.1 + i * 2) * 4; ctx.globalAlpha = w.night * Math.max(0, Math.sin(t * 2 + i * 1.7)); ctx.fillStyle = '#d8ff6a'; ctx.fillRect(Math.round(fx), Math.round(fy), 1, 1); }
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  const chop = race.opts.chop === undefined ? 1 : race.opts.chop;
  // Scenery only: the chop itself is what the boats feel. A race on a career day is told the day's sky (opts.wx); one that belongs to no day (free-build, online, an old replay) has a squall when the river is rough.
  const wx = race.opts.wx, rain = wx === undefined ? (chop >= 2 ? Math.min(1, (chop - 1.6) / 1.6) : 0) : wx === 'rain' ? Math.min(1, 0.5 + chop * 0.2) : 0, grey = wx === 'overcast' ? 0.45 : rain;
  if (grey > 0) {
    const k = grey, wind = race.opts.wind || 0; ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#808890'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.75 * k; ctx.fillStyle = '#8a94aa'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#cfe0ff';
    for (let i = 0; i < 220 * rain; i++) { const sp = 300 + (i % 7) * 40, x = (((i * 73.3 - t * (120 + wind * 14) - cam.x * 6) % (W + 60)) + W + 60) % (W + 60) - 30, y = ((i * 41.7 + t * sp) % (H + 20)) - 10; ctx.globalAlpha = 0.4 + 0.25 * (i % 3) / 2; ctx.fillRect(Math.round(x), Math.round(y), 1, 4); ctx.fillRect(Math.round(x) - 1, Math.round(y) + 4, 1, 3); }
    ctx.globalAlpha = 1;
  }
}

export function drawFrame(ctx, race, cam, t, scenery, forces, tod) {
  frame++; smoky = smokeStep(race, cam, W, LANE_Y, (b) => ART && ART.tips(b), ctx.canvas ? ctx.canvas.width / W : 1);
  ctx.imageSmoothingEnabled = false;
  if (scenery) scenery.drawScenery(ctx, W, H, cam.x, t, WATER_Y, !!race.quiet);
  else { ctx.fillStyle = '#ff9a4a'; ctx.fillRect(0, 0, W, WATER_Y); ctx.fillStyle = '#17513f'; ctx.fillRect(0, WATER_Y, W, H - WATER_Y); }
  if (!race.quiet) { { const hx = W / 2 + (-3 - cam.x) * cam.ppm; if (tuned.here && hx > -20 && hx < W + 20) drawHorn(ctx, hx, WATER_Y + 3); } marker(ctx, cam, 0, 'START', '#19e3ff'); marker(ctx, cam, race.distance, 'FINISH', '#ff2e93'); } // race.quiet: nobody is racing, she is only out on the water (mockups/outing.js)
  for (let d = race.quiet ? Math.max(50, Math.floor(cam.x / 50) * 50 - 50) : 50, far = race.quiet ? Math.min(race.distance, cam.x + 100) : race.distance; d < far; d += 50) { const x = Math.round(W / 2 + (d - cam.x) * cam.ppm); if (x > -10 && x < W + 10) { ctx.fillStyle = '#ff7a1a'; ctx.fillRect(x - 1, LANE_Y[1] - 22, 3, 3); ctx.fillStyle = '#fff'; ctx.font = '8px monospace'; ctx.fillText(d + '', x - 6, LANE_Y[1] - 25); } }
  const sea = seaOf(race, cam, t), bySide = scenery ? Math.round(W * 0.66) : -999; if (forces) sea.sink.fill(0); // the engineering view shows her exactly where the race has her
  sea.w.slopes(race.lanes[0], race.t, (LANE_Y[0] - LANE_Y[1]) / PZ, LANE_Z[1]); sea.w.paint(ctx, { W, y0: WATER_Y, rows: H - WATER_Y, camX: cam.x, ppm: cam.ppm, pz: PZ, sun: bySide });
  for (const k of lanesOf(race)) { const b = race.boats[k]; drawReflection(ctx, b, cam, LANE_Y[k], t, race, sea); drawParticles(ctx, k, cam, LANE_Y[k], -1); if (smoky) smokeLay(ctx, k, 1); drawBoat(ctx, b, cam, LANE_Y[k], t, race, sea); if (smoky) { smokeLay(ctx, k, 0.3); smokeLay(ctx, k, 0.92, true); } drawDebris(ctx, b, cam, LANE_Y[k], t); drawParticles(ctx, k, cam, LANE_Y[k], 1); if (forces) drawLaneLine(ctx, race.lanes[k], cam, LANE_Y[k], race.t); }
  if (scenery && scenery.drawForeground) scenery.drawForeground(ctx, W, H, cam.x, t);
  if (tod !== undefined && tod !== null) grade(ctx, race, cam, t, tod, scenery, sea);
  if (forces) for (const k of lanesOf(race)) drawForces(ctx, race.boats[k], race, cam, LANE_Y[k]);
  if (!race.hideTree) drawTree(ctx, race); // the shell hides the start lights for the slow-motion finish: they sat over a boat high in the air
}

export { DEG };
