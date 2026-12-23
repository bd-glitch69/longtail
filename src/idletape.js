// An engine left running, as a recording that goes round for ever without a seam. It is the game's own engine sound (audio-dsp.js), made as fast as the machine can make it instead of as it is heard.
// How the seam is hidden: everything that wanders comes back to where it started by the end, a little more than is wanted is made, the cut is moved until the firing at the end lies on the firing at the
// start, and the two are faded across each other for half a second.
import { BoatAudioDSP } from './audio-dsp.js';

export const RATE = 44100, FIVE = 300;
const TAU = Math.PI * 2, FADE = 0.5, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Where you stand. mix: how much of each part of the engine reaches you there. */
export const PLACES = {
  bay: { name: 'Engine bay', note: 'Head in the works: valves, gears and the air going in.', mix: { exhaust: 0.4, rasp: 0.3, intake: 1.7, boost: 1.5, mech: 2.7, gear: 1.8, prop: 0.2, hydro: 0.5, space: 0 } },
  pipe: { name: 'Exhaust', note: 'Standing behind the pipe, which is not advised.', mix: { exhaust: 1.25, rasp: 1.9, intake: 0.3, boost: 0.6, mech: 0.3, gear: 0.25, prop: 0.4, hydro: 0.2, space: 0.4 } },
  bank: { name: 'Riverbank', note: 'Thirty metres off, with the water in between.', mix: { exhaust: 1.1, rasp: 0.7, intake: 0.45, boost: 0.8, mech: 0.4, gear: 0.5, prop: 1, hydro: 0.7, space: 1 } },
  under: { name: 'Under the boat', note: 'Eyes shut, holding your breath, propeller somewhere near your feet.', mix: { exhaust: 1.5, rasp: 0.1, intake: 0.05, boost: 0.1, mech: 0.2, gear: 0.1, prop: 0.1, hydro: 0.1, space: 0 }, wood: { exhaust: 0.05, rasp: 0.05, intake: 0.05, boost: 0.05, mech: 0.35, gear: 0.7, prop: 1.9, hydro: 2.6, space: 0 } }, // mix: what comes down through the water; wood: what comes through the hull and the shaft
};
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
    const v = clamp(rpm / red, 0.05, 1), step = rpm / 60 / Math.max(0.4, cfg.gearRatio || 1) * blades / sr, wash = (0.3 + 0.75 * v + 0.35 * load) * (1 + 0.25 * roll(t)), often = (5 + 46 * v + 30 * load) / sr;
    for (let k = 0; k < n; k++) {
      x1 += (L[k] + R[k] - x1) * a; x2 += (x1 - x2) * a; deep += (x2 - deep) * hp; const thud = (x2 - deep) * 1.5; y1 += (L2[k] - y1) * b; y2 += (y1 - y2) * b; z1 += (R2[k] - z1) * b; z2 += (z1 - z2) * b;
      turn += step; if (turn >= 1) turn -= 1; const beat = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.cos(TAU * turn), 2), q = rnd() * 2 - 1, p = rnd() * 2 - 1; n1 += (q - n1) * c1; n2 += (n1 - n2) * c2; m1 += (p - m1) * c1; m2 += (m1 - m2) * c2; let l = thud + y2 * 1.5 + (n1 - n2) * wash * beat, r = thud + z2 * 1.5 + (m1 - m2) * wash * beat;
      if (rnd() < often) { const s = V.find((w) => w.e < 0.0004); if (s) { const big = Math.pow(rnd(), 2.2), f = 3.26 / (0.0014 + 0.0125 * big); s.f = f * TAU / sr; s.up = 1 + (0.6 + 2.2 * rnd()) / sr; s.d = Math.exp(-(0.13 * f + 6) / sr * (0.5 + 0.35 * rnd())); s.e = (0.05 + 0.2 * rnd() * rnd()) * (0.55 + big); s.in = 0; s.p = 0; s.g = 0.12 + 0.76 * rnd(); } }
      for (const s of V) if (s.e >= 0.0004) { s.in += (1 - s.in) * 0.02; s.p += s.f; s.f *= s.up; s.e *= s.d; const o = Math.sin(s.p) * s.e * s.in; l += o * (1 - s.g); r += o * s.g; }
      L[k] = l; R[k] = r; } };
}
/** Loud passages are rounded off, never cut off. */
const soft = (x) => { const m = x < 0 ? -x : x; return m < 0.7 ? x : (x < 0 ? -1 : 1) * (0.7 + 0.29 * Math.tanh((m - 0.7) / 0.29)); };

/** The work itself. q: { cfg, layers (the player's own mix), rpm, load 0..1, spool, boosted, place, wander, burble, seconds, seed }. Gives { pcm, frames, join }: 16 bits, two channels. */
export function tape(q, progress = () => {}) {
  const sr = q.rate || RATE, secs = q.seconds || FIVE, rnd = rough(q.seed || 0x1d1e), P = PLACES[q.place] || PLACES.bay, wet = !!P.wood, red = q.cfg.redline || 6000, diesel = q.cfg.combustion === 'diesel';
  // Under the boat it is run twice in step, from the same seed: once for what comes through the water and once for what comes through the wood. No part is silent in either, or they would fall out of step
  const seed = rnd() * 4294967296 >>> 0, engine = (mix) => { const d = new BoatAudioDSP(sr, seed), layers = {}; d.meterOn = false; d.setConfig(q.cfg); for (const k in q.layers) layers[k] = Object.assign({}, q.layers[k], { gain: q.layers[k].gain * (mix[k] === undefined ? 1 : mix[k]) }); d.setMixer({ master: 1, layers }); return d; };
  const D = wet ? [engine(P.mix), engine(P.wood)] : [engine(P.mix)];
  const wave = wanderer(rnd, secs), pops = q.burble ? burbler(rnd, secs) : [], own = rough((q.seed || 1) * 7 + 3), hear = wet ? below(q.cfg, sr, own, secs) : ears(q.place, sr, own, secs), load = clamp(q.load || 0, 0, 1), afloat = wet || load > 0.01;
  const vary = q.vary === undefined ? 0.5 : clamp(q.vary, 0, 1), roam = vary <= 0.5 ? 2 * vary : 1 + 6 * (vary - 0.5), cap = 1.8 + Math.max(0, vary - 0.5) * 1.6;
  const played = q.runs ? runs(rough((q.seed || 1) * 17 + 9), secs, q.rpm, red, vary, q.play ? hand(rough((q.seed || 1) * 13 + 5), secs, q.rpm, red, vary * 0.6, true, false) : null) : q.play || q.hold ? hand(rough((q.seed || 1) * 13 + 5), secs, q.rpm, red, vary, q.play, q.hold) : null; let easy = 1;
  const B = 512, L = new Float32Array(B), R = new Float32Array(B), L2 = new Float32Array(B), R2 = new Float32Array(B), warm = Math.ceil((q.rpm < 500 ? 2.5 + 720 / q.rpm : 2.5) * sr / B) * B, fade = Math.round(FADE * sr), reach = Math.round(sr * (q.rpm < 500 ? 0.02 + 240 / q.rpm : Math.min(0.45, 0.02 + 240 / q.rpm))), base = Math.round(secs * sr), most = base + reach, total = warm + most + fade;
  const pcm = new Int16Array(most * 2), hl = new Float32Array(fade), hr = new Float32Array(fade), tl = new Float32Array(reach + fade + 1), tr = new Float32Array(reach + fade + 1); let level = 0, env = 0, from = 1, gain = 0, next = 0, peak = 0, sq = 0, n2 = 0;
  const put = (j, l, r) => { pcm[2 * j] = Math.round(soft(l) * 32767); pcm[2 * j + 1] = Math.round(soft(r) * 32767); };
  for (let o = 0; o < total; o += B) {
    const t = (o - warm) / sr; let dip = 0, ply;
    while (next < pops.length && pops[next].t < t) next++; // t runs from before the start, so none is missed
    for (let k = Math.max(0, next - 1); k < pops.length && pops[k].t < t + 0.1; k++) { const p = pops[k], s = t - p.t; if (s > -0.1 && s < 0.9) dip = Math.max(dip, p.a * Math.sin(Math.PI * clamp((s + 0.1), 0, 1))); if (!p.done && p.t < t + B / sr) { p.done = true; if (!diesel) for (let j = 0, at = 0.02; j < p.n; j++, at += 0.05 + 0.16 * rnd()) { const amp = p.a * (0.5 + 0.5 * rnd()) * (q.cfg.rotary ? 0.2 : 0.5) /* a rotary's pipe makes four times as much of the same pop */; for (const d of D) d._queuePop(Math.floor(at * sr), amp); } } }
    const rpm = Math.max(Math.min(300, q.rpm * 0.6), q.rpm * (1 + (q.wander ? 0.022 * roam * wave(t) : 0) - (diesel ? 0.06 : 0.03) * dip) * (1 + (ply = played ? played(t) : [0, 0])[0])), thr = clamp(0.08 + 0.92 * load + ply[1], 0, 1), boost = q.boosted ? clamp((rpm * (0.35 + 0.65 * thr) - q.spool * 0.55) / (q.spool * 0.6), 0, 1) * thr : 0; // how much the turbo gives: the garage's own sum
    const tel = { rpm, throttle: thr, boost, load, torque: load * (q.torque || 0), speed: load * 7, immersion: wet ? 0.8 : afloat ? 0.92 : 0, wetLen: afloat ? 3 : 0, launched: afloat, dmg: 0, slow: 1 };
    for (const d of D) d.setTelemetry(tel); D[0].process(L, R, B); if (wet) D[1].process(L2, R2, B); hear(L, R, B, t, L2, R2, rpm, red, load);
    if (o < warm) { if (o > warm * 0.4) for (let k = 0; k < B; k++) { const m = Math.max(Math.abs(L[k]), Math.abs(R[k])); peak = Math.max(peak, m); sq += L[k] * L[k] + R[k] * R[k]; n2 += 2; } continue; }
    if (!gain) gain = Math.min(0.62 / Math.max(1e-4, peak), 0.16 / Math.max(1e-5, Math.sqrt(sq / n2)));
    if (played) { let e = 0; for (let k = 0; k < B; k++) e += L[k] * L[k] + R[k] * R[k]; if (!level) level = env = sq / n2; env += (e / B / 2 - env) * 0.09; const want = env > level * cap ? Math.pow(level * cap / env, 0.42) : 1; from = easy; easy += (want - easy) * (want < easy ? 0.25 : 0.03); } /* a blip may be louder than the idle, but not enough to wake anybody */
    for (let k = 0; k < B; k++) { const h = played ? from + (easy - from) * (k + 1) / B : 1, j = o - warm + k, l = L[k] * gain * h, r = R[k] * gain * h; if (j < most) put(j, l, r); if (j < fade) { hl[j] = l; hr[j] = r; } const e = j - base; if (e >= 0 && e < tl.length) { tl[e] = l; tr[e] = r; } }
    if (!(o / B & 255)) progress(Math.max(0, (o - warm) / total));
  }
  // the cut: where the end lies best on the start. First by the thousandth of a second, then by the sample
  const like = (at, step) => { let ab = 0, aa = 1e-9, bb = 1e-9; for (let k = 0; k < fade; k += step) { const a = hl[k] + hr[k], b = tl[at + k] + tr[at + k]; ab += a * b; aa += a * a; bb += b * b; } return ab / Math.sqrt(aa * bb); };
  let best = 0, top = -2; for (let at = 0; at <= reach; at += 6) { const c = like(at, 5); if (c > top) { top = c; best = at; } } const mid = best; for (let at = Math.max(0, mid - 6); at <= Math.min(reach, mid + 6); at++) { const c = like(at, 1); if (c > top) { top = c; best = at; } }
  const c = clamp(top, 0, 1); for (let k = 0; k < fade; k++) { const a = (k + 0.5) / fade, b = 1 - a, g = 1 / Math.sqrt(a * a + b * b + 2 * a * b * c); put(k, (hl[k] * a + tl[best + k] * b) * g, (hr[k] * a + tr[best + k] * b) * g); }
  progress(1); return { pcm, frames: base + best, join: +top.toFixed(3), rate: sr };
}

/** The start of a WAV file. It says where the loop is, for the programs that ask. */
export function wavHead(frames, sr) {
  const data = frames * 4, v = new DataView(new ArrayBuffer(112)), s = (o, t) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, t.charCodeAt(i)); }, u = (o, x) => v.setUint32(o, x, true), h = (o, x) => v.setUint16(o, x, true);
  s(0, 'RIFF'); u(4, 104 + data); s(8, 'WAVE'); s(12, 'fmt '); u(16, 16); h(20, 1); h(22, 2); u(24, sr); u(28, sr * 4); h(32, 4); h(34, 16);
  s(36, 'smpl'); u(40, 60); u(52, Math.round(1e9 / sr)); u(56, 60); u(72, 1); u(92, frames - 1); s(104, 'data'); u(108, data); // one loop, forwards, from the first sample to the last, for ever
  return v.buffer;
}
