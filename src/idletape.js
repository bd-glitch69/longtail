// An engine left running, as a recording that goes round for ever without a seam. It is the game's own engine sound (audio-dsp.js), made as fast as the machine can make it instead of as it is heard.
// How the seam is hidden: a few seconds more than are wanted are made, and both ends of the cut are moved until they lie on each other, firing on firing, with the engine turning at the same speed in both. The
// two are faded across each other for half a second. The weather underneath has nothing to line up, so its two ends are faded across each other for three.
import { BoatAudioDSP } from './audio-dsp.js';

export const RATE = 44100, FIVE = 300;
const TAU = Math.PI * 2, FADE = 0.5, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Where you stand. mix: how much of each part of the engine reaches you there. */
export const PLACES = {
  bay: { name: 'Engine bay', width: 1, note: 'Head in the works: valves, gears and the air going in.', mix: { exhaust: 0.4, rasp: 0.3, intake: 1.7, boost: 1.5, mech: 2.7, gear: 1.8, prop: 0.2, hydro: 0.5, space: 0 } },
  pipe: { name: 'Exhaust', width: 1, note: 'Standing behind the pipe, which is not advised.', mix: { exhaust: 1.25, rasp: 1.9, intake: 0.3, boost: 0.6, mech: 0.3, gear: 0.25, prop: 0.4, hydro: 0.2, space: 0.4 } },
  bank: { name: 'Riverbank', width: 0.15, note: 'Thirty metres off, with the water in between.', mix: { exhaust: 1.1, rasp: 0.7, intake: 0.45, boost: 0.8, mech: 0.4, gear: 0.5, prop: 1, hydro: 0.7, space: 1 } },
  under: { name: 'Under the boat', width: 0.3, note: 'Eyes shut, holding your breath, propeller somewhere near your feet.', mix: { exhaust: 1.5, rasp: 0.1, intake: 0.05, boost: 0.1, mech: 0.2, gear: 0.1, prop: 0.1, hydro: 0.1, space: 0 }, wood: { exhaust: 0.05, rasp: 0.05, intake: 0.05, boost: 0.05, mech: 0.35, gear: 0.7, prop: 1.9, hydro: 2.6, space: 0 } }, // mix: what comes down through the water; wood: what comes through the hull and the shaft
};
/** What is going on round about. level() turns the slider (0..1) into how loud it is against the engine. */
export const UNDER = {
  none: { name: 'Nothing', note: '' },
  rain: { name: 'Rain', note: 'Steady rain on the water and the awning.', wet: 'Rain on the water, a long way over your head.' },
  river: { name: 'River', note: 'The river going by, and now and then a wave against the planks.', wet: 'The river going past your ears, and the odd stone rolling.' },
};
const level = (v) => Math.pow(10, (-27 + 33 * clamp(v, 0, 1)) / 20);
export const rough = (seed) => { let h = (seed >>> 0) || 1; return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; }; };

/** What the revs do over the recording: a sum of slow waves, each of which goes round a whole number of times. */
function wanderer(rnd, secs) { const w = [[41, 0.9], [23, 0.8], [11, 0.7], [6.3, 0.5], [3.1, 0.35], [1.4, 0.2]].map(([p, a]) => ({ f: TAU * Math.max(1, Math.round(secs / p)) / secs, a, p: rnd() * TAU })), sum = w.reduce((s, x) => s + x.a, 0); return (t) => w.reduce((s, x) => s + x.a * Math.sin(x.f * t + x.p), 0) / sum; }
/** When she burbles, and how hard. Never close to the seam. */
function burbler(rnd, secs) { const L = []; if (secs < 20) return [{ t: secs * 0.4, n: 4, a: 0.8 }]; for (let t = 4 + rnd() * 8; t < secs - 3; t += 6 + rnd() * rnd() * 26) L.push({ t, n: 2 + Math.floor(rnd() * 4), a: 0.45 + 0.55 * rnd() }); return L; }

/** Somebody half asleep with a hand on the throttle. A swell: up a little, held, and let down again. A blip: one to three small ones, and she settles just under her idle before she finds it. Never close to the seam. */
function hand(rnd, secs, rpm, red, vary, play, hold) { /* vary: 0 to 1, a half is the usual. More of it: more often, further, and less alike */
  const L = [], room = Math.max(0, Math.min(1, (red * 0.8 - rpm) / (rpm * 0.8))) * (vary <= 0.5 ? 0.3 + 1.4 * vary : 0.6 + 0.8 * vary) * Math.pow(Math.max(1, 500 / rpm), 0.6) /* a very slow engine has further to go before you hear it */, often = vary <= 0.5 ? 2.2 - 2.4 * vary : 1.6 - 1.2 * vary, swell = (t) => { const up = 2.5 + 3.5 * rnd(), hold = 1 + 6 * rnd() * rnd(), down = 4 + 5 * rnd(); L.push({ t, up, hold, down, a: (0.1 + 0.2 * rnd()) * room, thr: 0.07 }); return up + hold + down; }, blip = (t) => { let e = 0; for (let n = 1 + Math.floor(rnd() * rnd() * 3.4); n > 0; n--) { L.push({ t: t + e, up: 0.16 + 0.12 * rnd(), hold: 0.04 + 0.1 * rnd(), down: 0.9 + 0.7 * rnd(), a: (0.28 + 0.4 * rnd()) * room, thr: 0.24, blip: 1 }); e += 0.75 + 0.6 * rnd(); } return e + 2; };
  /* wound up, held there, and let down again to idle */
  const stay = (t, up, on, down, k) => { L.push({ t, up, hold: on, down, a: Math.max(0, Math.min(k * room, (red * 0.85 - rpm) / rpm)), thr: 0.16 }); return up + on + down; };
  if (hold && secs < 20) { stay(0.6, 2.2, 3, 3, 0.9); return at(L); }
  if (hold) { for (let t = 5 + rnd() * 6; t < secs - 24;) t += (t < secs - 52 && (!play || rnd() < 0.5) ? stay(t, 3 + 4 * rnd(), 8 + 20 * rnd(), 6 + 6 * rnd(), 0.6 + 0.8 * rnd()) : !play ? secs : rnd() < 0.55 ? swell(t) : blip(t)) + (7 + 20 * rnd()) * often; return at(L); }
  if (secs < 20) { L.push({ t: 0.8, up: 1.6, hold: 0.4, down: 2, a: 0.2 * room, thr: 0.07 }, { t: 5.8, up: 0.2, hold: 0.08, down: 1.2, a: 0.5 * room, thr: 0.24, blip: 1 }); return at(L); }
  for (let t = 6 + rnd() * 8; t < secs - 24;) t += (rnd() < 0.55 ? swell(t) : blip(t)) + (7 + 26 * rnd()) * often; return at(L);
}
/** Out for a run: minutes at a time in one range, drifting about in it, with a dip now and then that stays inside it, and then home to something like idle for a while. A list of places to be and when; she eases from each to the next. */
function runs(rnd, secs, rpm, red, vary, extra) {
  const K = [[0, 0]], go = (t, up) => K.push([t, up]), far = 0.55 + 0.9 * vary, most = Math.max(0, (red * 0.8 - rpm) / rpm); let t = secs < 20 ? 0.8 : 8 + 10 * rnd(); go(t, 0);
  if (secs < 20) { const a = Math.min(most, 0.6 * far); go(2.8, a); go(4.4, a * 0.95); go(5.6, a * 0.6); go(6.8, a); go(9, 0); }
  else while (secs - t > 110) {
    const len = Math.min(120 + 90 * rnd(), secs - t - 24), end = t + len, top = Math.min(most, (0.35 + 0.55 * rnd()) * far), low = top * (0.62 - 0.2 * vary); t += 6 + 6 * rnd(); go(t, top * 0.9);
    while (t < end - 26) { const stay = (9 + 20 * rnd()) * (1.35 - 0.7 * vary); if (rnd() < 0.36) { const d = low * (1 + 0.15 * rnd()); go(t += 3.5 + 3 * rnd(), d); go(t += 3 + 8 * rnd(), d * 1.04); go(t += 4 + 4 * rnd(), top * (0.86 + 0.14 * rnd())); } else go(t += stay * 0.5, top * (0.8 + 0.2 * rnd())); go(t += stay * 0.5, K[K.length - 1][1] * (0.97 + 0.05 * rnd())); }
    go(t += 9 + 7 * rnd(), 0.05 * rnd()); go(t += 25 + 35 * rnd() * (1.3 - 0.6 * vary), 0);
  }
  go(secs + 60, 0); let i = 0; return (at) => { if (at < K[i][0]) i = 0; while (i < K.length - 2 && at >= K[i + 1][0]) i++; const [a, x] = K[i], [b, y] = K[i + 1], k = clamp((at - a) / Math.max(0.01, b - a), 0, 1), up = Math.min(most, x + (y - x) * k * k * (3 - 2 * k)), e = extra ? extra(at) : [0, 0]; return [up + e[0] * 0.5, 0.16 * Math.min(1, up / 0.8) + e[1] * 0.7]; };
}
/** How much over idle the revs are at t, and how far the throttle is open. */
function at(L) { const ease = (x) => x * x * (3 - 2 * x); return (t) => { let up = 0, thr = 0; for (const e of L) { const s = t - e.t; if (s < 0 || s > e.up + e.hold + e.down + 2.5) continue; const top = e.up + e.hold, k = s < e.up ? ease(s / e.up) : s < top ? 1 : s < top + e.down ? (e.blip ? Math.pow(1 - (s - top) / e.down, 1.7) : 1 - ease((s - top) / e.down)) : 0; up = Math.max(up, e.a * k); if (e.blip && s > top + e.down) up -= 0.018 * Math.sin(Math.PI * Math.min(1, (s - top - e.down) / 2.5)); if (s < top) thr = Math.max(thr, e.thr * (e.blip ? 1 : k)); else if (!e.blip) thr = Math.max(thr, e.thr * k); } return [up, thr]; }; }

/** The air between the engine and your ears. */
function ears(place, sr, rnd, secs) {
  const N = 16384, bl = new Float32Array(N), br = new Float32Array(N), at = (ms) => Math.max(1, Math.round(ms * sr / 1000)); let i = 0;
  const taps = place === 'bay' ? [[2.9, 0.3, 0.16], [4.7, 0.14, 0.26], [7.9, 0.15, 0.1]] : place === 'bank' ? [[21, 0.3, 0.2], [58, 0.16, 0.24], [95, 0.14, 0.1], [165, 0.07, 0.1], [240, 0.06, 0.04]] : [[6.1, 0.08, 0.12]];
  const T = taps.map(([ms, l, r]) => [at(ms), at(ms * 1.07), l, r]), a = 1 - Math.exp(-TAU * 7200 / sr), e = 1 - Math.exp(-TAU * 2300 / sr), w1 = 1 - Math.exp(-TAU * 420 / sr), w2 = 1 - Math.exp(-TAU * 60 / sr), breeze = wanderer(rnd, secs), lap = wanderer(rnd, secs); let l1 = 0, l2 = 0, r1 = 0, r2 = 0, el = 0, er = 0, wl = 0, wr = 0, vl = 0, vr = 0;
  return (L, R, n, t) => { const far = place === 'bank', g = far ? 0.85 + 0.15 * breeze(t) : 1, w = far ? 0.055 * (1 + 0.6 * lap(t * 1)) : 0;
    for (let k = 0; k < n; k++) { let l = L[k], r = R[k]; if (far) { l1 += (l - l1) * a; l2 += (l1 - l2) * a; r1 += (r - r1) * a; r2 += (r1 - r2) * a; l = l2 * g; r = r2 * g; }
      bl[i] = l; br[i] = r; let x = 0, y = 0; for (const [d, d2, gl, gr] of T) { x += bl[(i - d) & (N - 1)] * gl; y += br[(i - d2) & (N - 1)] * gr; } i = (i + 1) & (N - 1);
      if (far) { el += (x - el) * e; er += (y - er) * e; x = el; y = er; const q = rnd() * 2 - 1, p = rnd() * 2 - 1; wl += (q - wl) * w1; wr += (p - wr) * w1; vl += (wl - vl) * w2; vr += (wr - vr) * w2; x += (wl - vl) * w; y += (wr - vr) * w; }
      L[k] = l + x; R[k] = r + y; } };
}
/** Under the water. The exhaust is only a thud by the time it has come through the surface; the planks and the shaft are in the water with you, so they are close; the blades beat past; and the air they drag
 *  down goes back up as bubbles. A bubble rings at one note, set by its size (Minnaert: 3.26 m/s over its radius), and the note rises as it nears the top and breaks. */
function below(cfg, sr, rnd, secs) {
  const lp = (f) => 1 - Math.exp(-TAU * f / sr), a = lp(280), hp = lp(48), b = lp(2600), c1 = lp(1300), c2 = lp(130), roll = wanderer(rnd, secs), blades = cfg.blades || 3, V = Array.from({ length: 28 }, () => ({ e: 0 })); let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, n1 = 0, n2 = 0, m1 = 0, m2 = 0, turn = 0, deep = 0;
  return (L, R, n, t, L2, R2, rpm, red, load) => {
    const v = clamp(rpm / red, 0.05, 1), step = rpm / 60 / Math.max(0.4, cfg.gearRatio || 1) * blades / sr, going = Math.min(1, rpm / 400), wash = (0.3 + 0.75 * v + 0.35 * load) * (1 + 0.25 * roll(t)) * going, often = (5 + 46 * v + 30 * load) / sr * going; // a propeller that has stopped makes neither
    for (let k = 0; k < n; k++) {
      x1 += (L[k] + R[k] - x1) * a; x2 += (x1 - x2) * a; deep += (x2 - deep) * hp; const thud = (x2 - deep) * 1.5; y1 += (L2[k] - y1) * b; y2 += (y1 - y2) * b; z1 += (R2[k] - z1) * b; z2 += (z1 - z2) * b;
      turn += step; if (turn >= 1) turn -= 1; const beat = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.cos(TAU * turn), 2), q = rnd() * 2 - 1, p = rnd() * 2 - 1; n1 += (q - n1) * c1; n2 += (n1 - n2) * c2; m1 += (p - m1) * c1; m2 += (m1 - m2) * c2; let l = thud + y2 * 1.5 + (n1 - n2) * wash * beat, r = thud + z2 * 1.5 + (m1 - m2) * wash * beat;
      if (rnd() < often) { const s = V.find((w) => w.e < 0.0004); if (s) { const big = Math.pow(rnd(), 2.2), f = 3.26 / (0.0014 + 0.0125 * big); s.f = f * TAU / sr; s.up = 1 + (0.6 + 2.2 * rnd()) / sr; s.d = Math.exp(-(0.13 * f + 6) / sr * (0.5 + 0.35 * rnd())); s.e = (0.05 + 0.2 * rnd() * rnd()) * (0.55 + big); s.in = 0; s.p = 0; s.g = 0.12 + 0.76 * rnd(); } }
      for (const s of V) if (s.e >= 0.0004) { s.in += (1 - s.in) * 0.02; s.p += s.f; s.f *= s.up; s.e *= s.d; const o = Math.sin(s.p) * s.e * s.in; l += o * (1 - s.g); r += o * s.g; }
      L[k] = l; R[k] = r; } };
}
/** Weather, as it falls: L and R are filled, about as loud as 1 in the mean. It is made of the things that make the noise. Rain is thousands of separate drops: ticks far off, plinks where a drop shuts a
 *  bubble in the water, pats on the awning. A river is bubbles again, in clusters that come and go, over water that never pushes quite evenly. Only the far distance, where nothing can be told apart, is noise. */
function weather(kind, wet, place, sr, rnd, calm) {
  const lp = (f) => 1 - Math.exp(-TAU * f / sr), N = 32768, M = N - 1, bl = new Float32Array(N), br = new Float32Array(N), rain = kind === 'rain'; let at = 0;
  // the drops and bubbles, a set of each made once and thrown about at random
  const grain = (secs, f) => { const g = new Float32Array(Math.ceil(secs * sr)); for (let i = 0; i < g.length; i++) g[i] = f(i / sr) * Math.min(1, i / (0.0006 * sr)) * Math.min(1, (g.length - i) / (0.004 * sr)); return g; };
  const plink = (lo, hi) => { const f = lo * Math.pow(hi / lo, rnd()), d = 0.10 * f + 14, up = 1.5 + 5 * rnd(), p = rnd() * TAU; return grain(Math.min(0.16, 5 / d), (t) => Math.sin(p + TAU * f * t * (1 + up * t)) * Math.exp(-d * t)); };   // rings at the bubble's own note and climbs as it shuts
  const tick = () => { let a = 0, b = 0; const ca = lp(1800 + 3600 * rnd()), cb = lp(500 + 700 * rnd()), d = 260 + 700 * rnd(); return grain(5 / d, (t) => { a += (rnd() * 2 - 1 - a) * ca; b += (a - b) * cb; return (a - b) * 2.2 * Math.exp(-d * t); }); };
  const pat = () => { const f = 130 + 260 * rnd(), d = 45 + 50 * rnd(); let a = 0; const ca = lp(900); return grain(5 / d, (t) => { a += (rnd() * 2 - 1 - a) * ca; return (Math.sin(TAU * f * t * (1 - 1.2 * t)) + a * 0.9) * Math.exp(-d * t); }); };
  const many = (n, f) => Array.from({ length: n }, f), roof = place === 'bay' ? 1 : place === 'pipe' ? 0.6 : 0.15;
  const K = rain ? (wet ? [{ g: many(60, () => plink(900, 3600)), rate: 85, a: 0.20, p: 3 }, { g: many(30, () => plink(350, 900)), rate: 9, a: 0.24, p: 2.5 }]
    : [{ g: many(80, tick), rate: 520, a: 0.55, p: 3 }, { g: many(60, () => plink(900, 4200)), rate: 20, a: 0.12, p: 3 }, { g: many(40, pat), rate: 46 * roof, a: 0.42, p: 2.5 }])
    : [{ g: many(80, () => plink(260, 1500)), rate: wet ? 40 : 58, a: 0.34, p: 2.2, babble: true }, wet ? { g: many(30, tick), rate: 3, a: 0.3, p: 2 } : { g: many(40, () => plink(1300, 3000)), rate: 22, a: 0.09, p: 2, babble: true }];
  // things that drift: each goes to a new place, slowly, and then to another
  const drift = (secs) => { let a = rnd(), b = rnd(), k = 0, len = secs * (0.5 + rnd()); return (dt) => { k += dt / len; if (k >= 1) { k = 0; a = b; b = rnd(); len = secs * (0.5 + rnd()); } const u = k * k * (3 - 2 * k); return a + (b - a) * u; }; };
  const gust = drift(9), d1 = drift(2.6), d2 = drift(1.7), d3 = drift(0.9), d4 = drift(1.1), pan = drift(3), busy = drift(1.2);
  // the far noise: three bands on each side, partly the same on both
  const c0 = lp(wet ? 60 : 90), c1 = lp(rain ? 420 : 260), c2 = lp(rain ? 1700 : 900), c3 = lp(wet ? 1900 : 5200), Z = new Float64Array(12); let lap = 0, lapT = 1 + 3 * rnd(), lapLen = 1, lapPan = 0.5, tone = 0; const lz = [0, 0, 0, 0];
  const G = rain ? (wet ? [0.55, 0.30, 0.10] : [0.42, 0.40, 0.34]) : (wet ? [1.5, 0.4, 0.03] : [1.15, 0.55, 0.09]);
  return (L, R, n) => {
    const dt = n / sr, gu = gust(dt), b1 = d1(dt), b2 = d2(dt), b3 = d3(dt), b4 = d4(dt), sway = calm ? 0.5 : 1, mild = calm ? 0.6 : 1, bz = busy(dt), where = pan(dt);
    const lift = 1 + sway * 0.35 * (gu - 0.5), gl0 = G[0] * lift, gl1 = G[1] * lift * (rain ? 1 : 1 + sway * 0.9 * (b1 - 0.5)), gr1 = G[1] * lift * (rain ? 1 : 1 + sway * 0.9 * (b2 - 0.5)), gl2 = G[2] * lift * (1 + sway * 0.7 * (b3 - 0.5)), gr2 = G[2] * lift * (1 + sway * 0.7 * (b4 - 0.5));
    for (const k of K) {
      let want = k.rate * dt * (k.babble ? 0.25 + 2.2 * bz * bz : lift); while (want > 0 && (want >= 1 || rnd() < want)) { want--;
        const g = k.g[Math.floor(rnd() * k.g.length)], a = k.a * (0.12 + mild * Math.pow(rnd(), k.p)), w = k.babble ? clamp(where + 0.35 * (rnd() - 0.5), 0.05, 0.95) : 0.08 + 0.84 * rnd(), x = a * Math.sqrt(1 - w), y = a * Math.sqrt(w); let o = at + Math.floor(rnd() * n);
        for (let i = 0; i < g.length; i++, o++) { bl[o & M] += g[i] * x; br[o & M] += g[i] * y; } } }
    if (!rain && !wet) { lapT -= dt; if (lapT <= 0 && lap <= 0) { lap = 1; lapLen = 1.1 + 1.4 * rnd(); lapPan = 0.15 + 0.7 * rnd(); lapT = lapLen + 2.5 + 5 * rnd(); } }
    for (let i = 0; i < n; i++) {
      const m = rnd() * 2 - 1, q = (rnd() * 2 - 1) * 0.85 + m * 0.5, p = (rnd() * 2 - 1) * 0.85 + m * 0.5;
      Z[0] += (q - Z[0]) * c3; Z[1] += (Z[0] - Z[1]) * c2; Z[2] += (Z[1] - Z[2]) * c1; Z[3] += (Z[2] - Z[3]) * c0; Z[4] += (p - Z[4]) * c3; Z[5] += (Z[4] - Z[5]) * c2; Z[6] += (Z[5] - Z[6]) * c1; Z[7] += (Z[6] - Z[7]) * c0;
      let l = (Z[2] - Z[3]) * gl0 * 2.4 + (Z[1] - Z[2]) * gl1 + (Z[0] - Z[1]) * gl2 * 0.5, r = (Z[6] - Z[7]) * gl0 * 2.4 + (Z[5] - Z[6]) * gr1 + (Z[4] - Z[5]) * gr2 * 0.5;
      if (lap > 0) { const u = 1 - lap, e = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 2) * mild; tone = lp(260 + 700 * e); lz[0] += (q - lz[0]) * tone; lz[1] += (lz[0] - lz[1]) * tone; lz[2] += (lz[1] - lz[2]) * c0; const s = (lz[1] - lz[2]) * e * 1.5; l += s * (1 - lapPan); r += s * lapPan; lap -= 1 / (lapLen * sr); }
      const j = at & M; L[i] = l + bl[j]; R[i] = r + br[j]; bl[j] = br[j] = 0; at = (at + 1) & M;
    }
  };
}
/** Puts the weather under a finished recording, so that it too goes round without a seam. Nothing here has to be held in memory but its first three seconds. */
function lay(pcm, frames, sr, q, wet, loud) {
  const kind = q.under, B = 512, L = new Float32Array(B), R = new Float32Array(B), seed = (q.seed || 1) * 11 + 5, make = () => weather(kind, wet, q.place, sr, rough(seed), !!q.calm);
  let sq = 0, n = 0; { const w = make(); for (let o = 0; o < 6 * sr; o += B) { w(L, R, B); if (o > sr) for (let k = 0; k < B; k++) { sq += L[k] * L[k] + R[k] * R[k]; n += 2; } } }
  const g = level(q.underLevel === undefined ? 0.5 : q.underLevel) * loud / Math.sqrt(sq / n + 1e-12), both = loud * Math.hypot(1, level(q.underLevel === undefined ? 0.5 : q.underLevel)), all = Math.min(1, 0.2 / both), F = Math.min(Math.round(3 * sr), frames >> 2), hl = new Float32Array(F), hr = new Float32Array(F), w = make();
  for (let o = 0; o < sr; o += B) w(L, R, B);
  const put = (j, l, r) => { for (let c = 0; c < 2; c++) pcm[2 * j + c] = Math.round(soft((pcm[2 * j + c] / 32767 + (c ? r : l) * g) * all) * 32767); };
  for (let o = 0; o < frames + F; o += B) { w(L, R, B); for (let k = 0; k < B; k++) { const j = o + k; if (j < F) { hl[j] = L[k]; hr[j] = R[k]; } else if (j < frames) put(j, L[k], R[k]); else if (j < frames + F) { const i = j - frames, a = Math.sin(Math.PI / 2 * (i + 0.5) / F), b = Math.cos(Math.PI / 2 * (i + 0.5) / F); put(i, hl[i] * a + L[k] * b, hr[i] * a + R[k] * b); } } }
  return { g: g * all, all };
}
/** Loud passages are rounded off, never cut off. */
const soft = (x) => { const m = x < 0 ? -x : x; return m < 0.7 ? x : (x < 0 ? -1 : 1) * (0.7 + 0.29 * Math.tanh((m - 0.7) / 0.29)); };

/** calm: a hand on the volume, that already knows what is coming. Half a second at a time is brought most of the way to the usual level, round the join as everywhere else; the beat inside it is left alone. */
function even(pcm, frames, sr) {
  const S = 1024, n = Math.floor(frames / S), w = frames / n, E = new Float64Array(n), G = new Float64Array(n), round = (A, h) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let k = -h; k <= h; k++) { const g = 0.5 + 0.5 * Math.cos(Math.PI * k / (h + 1)); s += g * A[(i + k + n) % n]; m += g; } o[i] = s / m; } return o; };
  for (let i = 0; i < n; i++) { const a = Math.floor(i * w), b = Math.floor((i + 1) * w); let s = 0; for (let k = 2 * a; k < 2 * b; k++) s += pcm[k] * pcm[k]; E[i] = s / (b - a) + 1; }
  const H = Math.max(1, Math.round(0.25 * sr / S)), lev = round(E, H), mid = [...lev].sort((a, b) => a - b)[n >> 1]; for (let i = 0; i < n; i++) G[i] = clamp(Math.pow(mid / lev[i], 0.4), 0.5, 2); const g = round(G, H >> 1);
  for (let k = 0; k < frames; k++) { const x = k / w - 0.5, i = Math.floor(x), f = x - i, v = g[(i + n) % n] * (1 - f) + g[(i + 1) % n] * f; pcm[2 * k] = Math.round(soft(pcm[2 * k] / 32767 * v) * 32767); pcm[2 * k + 1] = Math.round(soft(pcm[2 * k + 1] / 32767 * v) * 32767); }
}
/** The work itself. q: { cfg, layers (the player's own mix), rpm, load 0..1, spool, boosted, place, wander, burble, calm, under, underLevel, seconds, seed, off }. calm: nothing sudden, and one level throughout. off: also make the few seconds in which she is switched off (tail), for the end of a timer.
 *  Gives { pcm, frames, join, drift }: 16 bits, two channels; join: how alike the two sides of the cut are, 1 at best; drift: how far apart their speeds are. */
export function tape(q, progress = () => {}) {
  const sr = q.rate || RATE, secs = q.seconds || FIVE, rnd = rough(q.seed || 0x1d1e), P = PLACES[q.place] || PLACES.bay, wet = !!P.wood, calm = !!q.calm, hunt = q.wander ? (calm ? 0.4 : 1) : 0, red = q.cfg.redline || 6000, diesel = q.cfg.combustion === 'diesel';
  // Under the boat it is run twice in step, from the same seed: once for what comes through the water and once for what comes through the wood. No part is silent in either, or they would fall out of step
  const seed = rnd() * 4294967296 >>> 0, engine = (mix) => { const d = new BoatAudioDSP(sr, seed), layers = {}; d.meterOn = false; d.setConfig(q.cfg); for (const k in q.layers) layers[k] = Object.assign({}, q.layers[k], { gain: q.layers[k].gain * (mix[k] === undefined ? 1 : mix[k]) }); d.setMixer({ master: 1, layers }); return d; };
  const D = wet ? [engine(P.mix), engine(P.wood)] : [engine(P.mix)];
  const wave = wanderer(rnd, secs), pops = q.burble && !calm ? burbler(rnd, secs) : [], own = rough((q.seed || 1) * 7 + 3), hear = wet ? below(q.cfg, sr, own, secs) : ears(q.place, sr, own, secs), load = clamp(q.load || 0, 0, 1), afloat = wet || load > 0.01;
  const vary = q.vary === undefined ? 0.5 : clamp(q.vary, 0, 1), roam = vary <= 0.5 ? 2 * vary : 1 + 6 * (vary - 0.5), cap = 1.8 + Math.max(0, vary - 0.5) * 1.6;
  const blips = q.play && !calm /* a blip is a surprise */, played = q.runs ? runs(rough((q.seed || 1) * 17 + 9), secs, q.rpm, red, vary, blips ? hand(rough((q.seed || 1) * 13 + 5), secs, q.rpm, red, vary * 0.6, true, false) : null) : blips || q.hold ? hand(rough((q.seed || 1) * 13 + 5), secs, q.rpm, red, vary, blips, q.hold) : null; let easy = 1;
  const B = 512, L = new Float32Array(B), R = new Float32Array(B), L2 = new Float32Array(B), R2 = new Float32Array(B), warm = Math.ceil((q.rpm < 500 ? 2.5 + 720 / q.rpm : 2.5) * sr / B) * B, fade = Math.round(FADE * sr), reach = Math.round(sr * Math.max(Math.min(hunt ? 4 : 1.5, secs * 0.15), q.rpm < 500 ? Math.min(secs * 0.4, 0.02 + 240 / q.rpm) : 0)), base = Math.round(secs * sr) + (reach >> 1), most = base + reach, total = warm + most + fade;
  const pcm = new Int16Array(most * 2), hl = new Float32Array(reach + fade + 1), hr = new Float32Array(reach + fade + 1), tl = new Float32Array(reach + fade + 1), tr = new Float32Array(reach + fade + 1); const turns = new Float32Array(Math.ceil(total / B)); let level = 0, env = 0, from = 1, gain = 0, next = 0, peak = 0, sq = 0, n2 = 0, sum2 = 0;
  const put = (j, l, r) => { pcm[2 * j] = Math.round(soft(l) * 32767); pcm[2 * j + 1] = Math.round(soft(r) * 32767); };
  let told = null; for (let o = 0; o < total; o += B) {
    const t = (o - warm) / sr; let dip = 0, ply;
    while (next < pops.length && pops[next].t < t) next++; // t runs from before the start, so none is missed
    for (let k = Math.max(0, next - 1); k < pops.length && pops[k].t < t + 0.1; k++) { const p = pops[k], s = t - p.t; if (s > -0.1 && s < 0.9) dip = Math.max(dip, p.a * Math.sin(Math.PI * clamp((s + 0.1), 0, 1))); if (!p.done && p.t < t + B / sr) { p.done = true; if (!diesel) for (let j = 0, at = 0.02; j < p.n; j++, at += 0.05 + 0.16 * rnd()) { const amp = p.a * (0.5 + 0.5 * rnd()) * (q.cfg.rotary ? 0.2 : 0.5) /* a rotary's pipe makes four times as much of the same pop */; for (const d of D) d._queuePop(Math.floor(at * sr), amp); } } }
    const rpm = Math.max(Math.min(300, q.rpm * 0.6), q.rpm * (1 + (hunt ? 0.004 * hunt * roam * wave(t) : 0) - (diesel ? 0.06 : 0.03) * dip) * (1 + (ply = played ? played(t) : [0, 0])[0])), thr = clamp(0.08 + 0.92 * load + ply[1], 0, 1), boost = q.boosted ? clamp((rpm * (0.35 + 0.65 * thr) - q.spool * 0.55) / (q.spool * 0.6), 0, 1) * thr : 0; // how much the turbo gives: the garage's own sum
    const tel = { rpm, throttle: thr, boost, load, hunt: hunt * Math.min(1, roam), calm, width: P.width, torque: load * (q.torque || 0), speed: load * (calm ? 2.6 : 7) /* above that, small waves knock on the bottom */, immersion: wet ? 0.8 : afloat ? 0.92 : 0, wetLen: afloat ? 3 : 0, launched: afloat, dmg: 0, slow: 1 };
    told = tel; for (const d of D) d.setTelemetry(tel); D[0].process(L, R, B); if (wet) D[1].process(L2, R2, B); const now = rpm * (1 + (D[0].huntNow || 0)); turns[o / B] = now / q.rpm; hear(L, R, B, t, L2, R2, now, red, load);
    if (o < warm) { if (o > warm * 0.4) for (let k = 0; k < B; k++) { const m = Math.max(Math.abs(L[k]), Math.abs(R[k])); peak = Math.max(peak, m); sq += L[k] * L[k] + R[k] * R[k]; n2 += 2; } continue; }
    if (!gain) { gain = Math.min(0.62 / Math.max(1e-4, peak), 0.16 / Math.max(1e-5, Math.sqrt(sq / n2))); }
    let e2 = 0; for (let k = 0; k < B; k++) e2 += L[k] * L[k] + R[k] * R[k]; e2 /= 2 * B; sum2 += e2 * gain * gain;
    if (played) { let e = 0; for (let k = 0; k < B; k++) e += L[k] * L[k] + R[k] * R[k]; if (!level) level = env = sq / n2; env += (e / B / 2 - env) * 0.09; const want = env > level * cap ? Math.pow(level * cap / env, 0.42) : 1; from = easy; easy += (want - easy) * (want < easy ? 0.25 : 0.03); } /* a blip may be louder than the idle, but not enough to wake anybody */
    for (let k = 0; k < B; k++) { const h = played ? from + (easy - from) * (k + 1) / B : 1, j = o - warm + k, l = L[k] * gain * h, r = R[k] * gain * h; if (j < most) put(j, l, r); if (j < hl.length) { hl[j] = l; hr[j] = r; } const e = j - base; if (e >= 0 && e < tl.length) { tl[e] = l; tr[e] = r; } }
    if (!(o / B & 255)) progress(Math.max(0, (o - warm) / total));
  }
  // the cut. Every start in the first few seconds (h) is held against every end in the last few (e), left on left and right on right: first a rough copy with only the low notes in it, then the best few by the
  // sample. Two places with the same firing but the engine speeding up in one and slowing in the other do not go together, so the speeds are held against each other too, all the way across the fade.
  const apart = (h, e) => { let v = 0, n = 0; for (let k = B / 2; k < fade; k += B) { const x = turns[Math.floor((warm + h + k) / B)] - turns[Math.floor((warm + base + e + k) / B)]; v += x * x; n++; } return Math.sqrt(v / n); };
  const like = (A, b, h, e, n, step) => { let ab = 0, aa = 1e-9, bb = 1e-9; for (const c of [0, 1]) { const x = A[c], y = b[c]; if (x) for (let k = 0; k < n; k += step) { const u = x[h + k], v = y[e + k]; ab += u * v; aa += u * u; bb += v * v; } } return ab / Math.sqrt(aa * bb); };
  const Q = 16, few = (x) => { const y = new Float32Array(Math.floor(x.length / Q)); for (let i = 0; i < y.length; i++) { let v = 0; for (let k = 0; k < Q; k++) v += x[i * Q + k]; y[i] = v; } return y; }, H = [hl, hr], T = [tl, tr], Hq = H.map(few), Tq = T.map(few), fq = Math.floor(fade / Q), far = Math.floor(reach / Q), found = [];
  for (let h = 0; h <= far; h += Math.max(1, Math.round(far / 24))) { let top = -9, at = 0; for (let e = 0; e <= far; e++) { const v = 8 * apart(h * Q, e * Q); if (v > 0.9 - top) continue; const c = like(Hq, Tq, h, e, fq, 1) - v; if (c > top) { top = c; at = e; } } found.push({ h: h * Q, e: at * Q, c: top }); }
  found.sort((x, y) => y.c - x.c); let cut = null; for (const f of found.slice(0, 4)) for (let e = Math.max(0, f.e - Q); e <= Math.min(reach, f.e + Q); e++) { const c = like(H, T, f.h, e, fade, 3) - 8 * apart(f.h, e); if (!cut || c > cut.c) cut = { h: f.h, e, c }; }
  const { h, e: end } = cut, cl = clamp(like([hl], [tl], h, end, fade, 1), 0, 1), cr = clamp(like([hr], [tr], h, end, fade, 1), 0, 1), first = pcm.subarray(2 * h);
  for (let k = 0; k < fade; k++) { const a = (k + 0.5) / fade, b = 1 - a, g = (c) => 1 / Math.sqrt(a * a + b * b + 2 * a * b * c), x = (hl[h + k] * a + tl[end + k] * b) * g(cl), y = (hr[h + k] * a + tr[end + k] * b) * g(cr); first[2 * k] = Math.round(soft(x) * 32767); first[2 * k + 1] = Math.round(soft(y) * 32767); }
  const join = like(H, T, h, end, fade, 1), frames = base + end - h; if (calm) even(first, frames, sr); const laid = UNDER[q.under] && q.under !== 'none' ? lay(first, frames, sr, q, wet, Math.sqrt(sum2 / ((total - warm) / B))) : null;
  const tail = q.off && !calm ? lastOfHer(D, hear, told, gain, sr, q, wet, laid) : null;
  progress(1); return { pcm: first.subarray(0, 2 * frames), tail, frames, join: +join.toFixed(3), drift: +apart(h, end).toFixed(4), rate: sr };
}

/** The last of a tape for somebody to fall asleep to: the same engine, still running for a moment, and then switched off. What is round about her goes on for a little and fades. Not part of the loop. D: the engine
 *  (two of them under the boat), exactly as the loop left it. lay: how loud the weather was put under the loop. Gives 16 bits, two channels. */
function lastOfHer(D, hear, tel, gain, sr, q, wet, lay) {
  const B = 512, lead = Math.ceil(1.2 * sr / B), rest = Math.ceil(1.4 * sr / B), out = Math.ceil(2.6 * sr / B), most = lead + Math.ceil(4 * sr / B) + rest + out, L = new Float32Array(B), R = new Float32Array(B), L2 = new Float32Array(B), R2 = new Float32Array(B), pcm = new Int16Array(most * B * 2), w = lay && weather(q.under, wet, q.place, sr, rough((q.seed || 1) * 13 + 7), false); if (w) for (let o = 0; o < sr; o += B) w(L, R, B);
  let n = 0, still = 0; for (; n < most && still < rest + out; n++) {
    for (const d of D) { d.setTelemetry(Object.assign({}, tel, { run: n < lead ? 1 : 0 })); } D[0].process(L, R, B); if (wet) D[1].process(L2, R2, B); const K = D[0].key; if (K.off) still++; hear(L, R, B, n * B / sr, L2, R2, K.off ? 0 : K.held ? K.rpm : tel.rpm * (1 + D[0].huntNow), q.cfg.redline || 6000, 0);
    if (w) w(L2, R2, B); for (let k = 0; k < B; k++) { const f = clamp((rest + out - still - k / B) / out, 0, 1), v = f * f * (3 - 2 * f), j = 2 * (n * B + k); pcm[j] = Math.round(soft((w ? L[k] * gain * lay.all + L2[k] * lay.g : L[k] * gain) * v) * 32767); pcm[j + 1] = Math.round(soft((w ? R[k] * gain * lay.all + R2[k] * lay.g : R[k] * gain) * v) * 32767); }
  }
  return pcm.slice(0, 2 * n * B);
}

/** The start of a WAV file. It says where the loop is, for the programs that ask. */
export function wavHead(frames, sr) {
  const data = frames * 4, v = new DataView(new ArrayBuffer(112)), s = (o, t) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); }, u = (o, x) => v.setUint32(o, x, true), h = (o, x) => v.setUint16(o, x, true);
  s(0, 'RIFF'); u(4, 104 + data); s(8, 'WAVE'); s(12, 'fmt '); u(16, 16); h(20, 1); h(22, 2); u(24, sr); u(28, sr * 4); h(32, 4); h(34, 16);
  s(36, 'smpl'); u(40, 60); u(52, Math.round(1e9 / sr)); u(56, 60); u(72, 1); u(92, frames - 1); s(104, 'data'); u(108, data); // one loop, forwards, from the first sample to the last, for ever
  return v.buffer;
}
