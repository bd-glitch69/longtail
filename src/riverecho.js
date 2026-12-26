// WHAT THE RIVER SENDS BACK. The echo of a boat from the things that are painted on the far bank beside her. src/audio.js asks once a picture; nothing here knows about the race.
//
//   where      The bank is one strip, 213 metres of it, that comes round again. src/scenery.js writes down what it paints and where (BANK), and that is what is used, so what is heard is what is drawn. There are no bridges
//              or piers on it. The river is seen side-on: the boats keep 14.5 and 6.5 metres from the far bank (LANE_Z in src/render.js). The bank slides past at 4.8 pixels to a metre where the boats measure 12, and only
//              an eye 24 metres from the bank sees that. So that is where the ears are: on the near bank, at the bottom edge of the picture. All that is drawn of that side is reeds, lotus and a post, at the listener's
//              own feet: no echo comes from there, and none was made up
//   the wall   A flat front sends sound back as a mirror does, from the one spot where the way there and the way back make equal angles. One tap follows that spot along the bank: its delay is the length of the way, and its
//              loudness what stands there at that moment. So a wall comes and goes as she passes it, and between two houses there is next to nothing
//   the rest   Everything also scatters a little to all sides. Four taps hold the four things nearest to that spot, two up the river and two down it, each with its own distance and side; and as they come nearer and fall
//              behind, their note rises and falls by itself. A tap is only given its next thing when the last has faded away, so no delay ever jumps where it can be heard
//   the tail   src/audio.js still has its made-up one, but it gets more of the engine where the bank is built up and less where it is open. The tree line stands some 70 metres behind the bank: its echo would be nearly 40 dB
//              under the engine and half a second late, so it is left to the tail
//
// The ways and the losses with distance are geometry. How well each kind of thing reflects (KINDS) is chosen, not measured, and so is how far the walls stand back from the water. Nobody has compared this with a real river.
import { BANK } from './scenery.js';

const C = 343, EAR = 24.1, BACK = 1.5, HIGH = 2.1 - BANK.ground / BANK.perM; // m/s; ears to the far bank's waterline, m; the walls behind that line, m; how high above the ground the mirrored ray meets them, m: 2.1 above the water, from pipes at 1.5 to ears at 3, and the ground is 1.25 of that
const BLUR = 1.8; // metres. A wave does not meet a wall at a point but over a patch about this big, at a thousand a second: this is how gently a wall's edge comes and goes
/** For each kind of thing: how much of what hits it is sent back as by a mirror; how much is scattered; and the note under which it is too small or too thin to send anything back. */
const KINDS = {
  temple: [0.95, 0.4, 200],  // plastered brick, down to the ground
  chedi: [0.25, 0.7, 350],   // brick too, but round
  house: [0.8, 0.5, 250],    // planks on stilts: much of it goes underneath, which its height sees to
  shed: [0.35, 0.4, 250],    // an open front: most of it goes in
  sign: [0.8, 0.3, 500],     // a painted board, up on posts
  boat: [0.4, 0.3, 700],     // low
  palms: [0, 0.12, 1800],    // leaves and thin trunks: a little of the high notes
};
const MUD = 0.04; // the bank itself, sloping and soft
const MORE = 1.6; // the one liberty: every echo is 4 dB louder than the sum says, because at its true strength it is lost under an open throttle
const N = 4, HALF = N / 2, CELL = 0.5;

const edge = (u) => Math.tanh(1.4 * u), cover = (a, b, x) => 0.5 * (edge((b - x) / BLUR) + edge((x - a) / BLUR)); // the share of the patch round x that lies between a and b
let map = null;
/** The painted strip in metres, once: what the mirror meets at each half metre, how built up it is round about, and the things in order. */
function chart() {
  if (map || !BANK.things.length) return map;
  const m = (p) => (p - BANK.mid) / BANK.perM, x0 = m(0), span = BANK.width / BANK.perM, cells = Math.round(span / CELL), wall = new Float32Array(cells + 1), built = new Float32Array(cells + 1), near = new Int16Array(cells + 1);
  const all = BANK.things.map(([kind, a, b, foot, top]) => { const k = KINDS[kind], w = (b - a) / BANK.perM, h = (top - Math.max(foot, kind === 'palms' ? 14 : -9)) / BANK.perM; return { kind, a: m(a), b: m(b), x: (m(a) + m(b)) / 2, flat: k[0] * Math.max(0, cover(foot / BANK.perM, top / BANK.perM, HIGH)), size: w * h * (k[0] + k[1]), rough: Math.sqrt(k[1] * w * h / Math.PI), hz: k[2] }; }).sort((p, q) => p.x - q.x);
  let sum = 0;
  for (let i = 0; i <= cells; i++) { const x = x0 + i * CELL; let w = MUD, s = 0, best = 1e9;
    for (let lap = -1; lap <= 1; lap++) for (let j = 0; j < all.length; j++) { const o = all[j], at = lap * span; w += o.flat * Math.max(0, cover(o.a + at, o.b + at, x)); const d = (o.x + at - x) / 18; s += o.size * Math.exp(-d * d); if (Math.abs(d) < best) { best = Math.abs(d); near[i] = lap * all.length + j; } }
    wall[i] = Math.min(1, w); built[i] = s; if (i < cells) sum += s; }
  for (let i = 0; i <= cells; i++) built[i] = Math.max(0.4, Math.min(1.7, 0.4 + 0.6 * built[i] * cells / sum)); // 1 on the whole, so that the tail is as loud as it was, taking the river all round
  return (map = { x0, span, all, wall, built, near });
}
const look = (t, x) => { let u = (x - map.x0) / map.span; u = (u - Math.floor(u)) * map.span / CELL; const i = Math.min(t.length - 2, u | 0); return t[i] + (t[i + 1] - t[i]) * (u - i); };
const thing = (n) => map.all[((n % map.all.length) + map.all.length) % map.all.length], placeOf = (n) => thing(n).x + Math.floor(n / map.all.length) * map.span;
/** How built up the bank is beside this metre of the river: 1 is the river's own average. */
export const closedIn = (x) => (chart() ? look(map.built, x) : 1);

/** The echoes of one boat. from: the node that carries her engine, already as loud and as late as the direct sound; into: where they go. full: the four scattered ones too, and not the wall alone. */
export function boatEcho(ctx, from, into, full) {
  const mono = ctx.createGain(), out = ctx.createChannelMerger(2), taps = [], seen = { taps }; mono.channelCount = 1; mono.channelCountMode = 'explicit'; from.connect(mono); out.connect(into);
  const filter = (type, hz) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = -3; return f; };
  for (let k = 0; k <= (full ? N : 0); k++) {
    const d = ctx.createDelay(0.6), hp = filter('highpass', 220), l = ctx.createGain(), r = ctx.createGain(); l.gain.value = r.gain.value = 0; mono.connect(d); d.connect(hp); let end = hp;
    if (!k) { end = filter('lowpass', 5000); hp.connect(end); } // planks and plaster are not smooth to the highest notes
    end.connect(l); end.connect(r); l.connect(out, 0, 0); r.connect(out, 0, 1); taps.push({ d: d.delayTime, hz: hp.frequency, l: l.gain, r: r.gain, n: null, late: -1, until: 0, g: 0, pan: 0 });
  }
  let on = false;
  /** Bring one tap to where it should be. A small step is slid to, which bends the note just as a moving wall would; for a big one (another thing, another camera) it is shut first, and opened again at the new place. */
  function set(p, n, hz, late, g, pan, t) {
    if (p.n !== n || Math.abs(late - p.late) > 0.02) { p.n = n; p.late = late; p.until = t + 0.07; p.fresh = true; p.l.setTargetAtTime(0, t, 0.012); p.r.setTargetAtTime(0, t, 0.012); }
    p.late = late; p.g = g; p.pan = pan; if (t < p.until) return;
    if (p.fresh) { p.fresh = false; p.d.cancelScheduledValues(t); p.d.setValueAtTime(late, t); if (hz) p.hz.setValueAtTime(hz, t); } else p.d.setTargetAtTime(late, t, 0.14); // as slowly as the direct sound's own delay in src/audio.js, so that the two add up to the way there and back
    const a = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4; p.l.setTargetAtTime(g * Math.SQRT2 * Math.cos(a), t, 0.04); p.r.setTargetAtTime(g * Math.SQRT2 * Math.sin(a), t, 0.04);
  }
  return {
    seen,
    /** She is at metre x, across metres from the far bank, and heard from metre ear; lag: the seconds the direct sound is already late. */
    at(x, across, ear, lag) {
      if (!chart()) { this.hush(); return; } on = true;
      const t = ctx.currentTime, a = across + BACK, b = EAR + BACK, near = Math.hypot(x - ear, EAR - across), spot = x + (ear - x) * a / (a + b), way = Math.hypot(x - ear, a + b);
      set(taps[0], 'wall', 0, Math.max(0, way / C - lag), MORE * look(map.wall, spot) * near / way, (spot - ear) / Math.hypot(spot - ear, b), t);
      if (!full) return;
      const lap = Math.floor((spot - map.x0) / map.span), n0 = lap * map.all.length + map.near[Math.min(map.near.length - 1, Math.round((spot - map.x0 - lap * map.span) / CELL))], first = n0 - HALF + (spot >= placeOf(n0) ? 1 : 0);
      for (let k = 0; k < N; k++) {
        const n = first + ((((k - first) % N) + N) % N), o = thing(n), c = placeOf(n), end = placeOf(spot < c ? n - HALF : n + HALF), r1 = Math.hypot(c - x, a), r2 = Math.hypot(c - ear, b);
        let w = Math.max(0, Math.min(1, 1.6 * (spot - end) / (c - end))); w = w * w * (3 - 2 * w); // gone by the time its tap is wanted for another
        set(taps[k + 1], n, o.hz, Math.max(0, (r1 + r2) / C - lag), MORE * w * o.rough * Math.sqrt(a / r1 * b / r2) * near / (r1 * r2), (c - ear) / r2, t);
      }
    },
    hush() { if (!on) return; on = false; const t = ctx.currentTime; for (const p of taps) { p.n = null; p.g = 0; p.l.setTargetAtTime(0, t, 0.03); p.r.setTargetAtTime(0, t, 0.03); } },
  };
}
