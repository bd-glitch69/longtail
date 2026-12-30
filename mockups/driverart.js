// WHO IS IN THE BOAT: the painted driver (artbench/pieces/, by Pablo), dressed in the livery and leaning as far as the race says. Four painted poses share one skeleton, so between two of them the nearer one is
// turned about the hip and nothing jumps. Looks only: the race reads none of it. mockups/boatart.js hands this to src/render.js; until the pictures are here he is the plain figure he always was.
import { finish, keyOf } from '../artbench/kit.js';
import { shrinkPart } from './enginesizes.js';
import { GEAR, ODD } from './oddheads.js';

const PX = 64, W = 96, H = 72, FLOOR = [28, 66], SKULL = [20, 22]; // painted pixels to a metre; the size of a pose; where he sits in it; the middle of a head in its picture
const POSE = [ // sitting back, leaning, leaning hard, flat out over the bow: hip, head, the shoulder in front, the hand on the tiller
  { n: 'body-sit', hip: [28, 62], head: [28, 22], arm: [30, 38], hand: [15, 49] }, { n: 'body-lean-1', hip: [31, 61], head: [45, 24], arm: [42, 39], hand: [18, 48] },
  { n: 'body-lean-2', hip: [34, 60], head: [61, 31], arm: [55, 43], hand: [22, 49] }, { n: 'body-lean-3', hip: [37, 59], head: [76, 40], arm: [66, 49], hand: [28, 52] }];
const ARM = { at: [6, 6], down: Math.atan2(18, 24), long: 30 / PX }, BAR = { from: [4, 18], grip: [56, 8] }, DARK = '#262c3a', TROUSERS = '#2b3346', STEEL = '#9aa4b2', ORANGE = '#ff7a1a';
const TOPS = { none: 'shirt-plain', flower: 'shirt-flower', football: 'shirt-football', work: 'jacket-work', race: 'jacket-race' }, SLEEVED = { work: 1, race: 1 }, HATS = { cap: 1, straw: 1, bucket: 1 };

/** A painted thing at the size next above k (screen pixels to a painted one). e: { d, w, h, at: [] } */
export function sized(e, k) {
  const i = k > 0.5 ? 0 : k > 0.25 ? 1 : 2; if (e.at[i]) return e.at[i]; const z = [1, 0.5, 0.25][i], w = Math.ceil(e.w * z), h = Math.ceil(e.h * z), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').putImageData(new ImageData(i ? shrinkPart(e.d, e.w, e.h, z, 0, 0, w, h) : e.d, w, h), 0, 0); return (e.at[i] = cv);
}
const cell = (w, h) => ({ w, h, d: new Uint8ClampedArray(w * h * 4), at: [] }), hexOr = (c, or) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : or);
/** Lay piece p (from x0 on, where it is a strip of poses) over e. dye: a colour for each key ramp (grey, blue, yellow, red); other(x, y): a colour of its own for the grey there, or nothing. */
function lay(e, p, dye, x0 = 0, other = null, skip = null) {
  if (!p) return; const f = dye.map((c) => finish('paint' + c)), own = new Map(), w = Math.min(e.w, p.w - x0), h = Math.min(e.h, p.h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * p.w + x + x0) * 4; if (!p.d[i + 3] || (skip && skip(x, y))) continue; const o = (y * e.w + x) * 4, k = keyOf(p.d[i], p.d[i + 1], p.d[i + 2]); let c = null;
    if (k) { const q = k[0] === 0 && other ? other(x, y) : null; if (q && !own.has(q)) own.set(q, finish('paint' + q)); c = (q ? own.get(q) : f[k[0]])(k[0] === 1 ? k[1] : k[1] + 1, y / p.h, x, y); } // painted in the middle of the ramp, so a step up: the colour that was chosen is the one that is seen
    e.d[o] = c ? c[0] : p.d[i]; e.d[o + 1] = c ? c[1] : p.d[i + 1]; e.d[o + 2] = c ? c[2] : p.d[i + 2]; e.d[o + 3] = 255; }
}

// ---- what he has on, put together once for each set of clothes
const wardrobe = new Map();
function figure(P, l) {
  const skin = hexOr(l.skin, '#c88858'), shirt = hexOr(l.stripe, '#19e3ff'), trim = hexOr(l.trim, '#ffe14a'), hull = hexOr(l.hull, '#ff2e93'), odd = ODD[l.hat] || null, hat = HATS[l.hat] || odd || !l.noHelmet ? l.hat || 'none' : 'bare', hair = l.hairStyle && l.hairStyle !== 'none' ? hexOr(l.hairCol, '#1a1016') : '', shell = hexOr(l.helmet, '#f2f2f2'), top = l.top === 'singlet' || TOPS[l.top] ? l.top : 'none';
  const key = [skin, shirt, trim, hull, hat, hair && l.hairStyle, hair, shell, top, l.vest, l.goggles, l.scarf, l.gear].join('|'); let F = wardrobe.get(key); if (F) { wardrobe.delete(key); wardrobe.set(key, F); return F; }
  F = { pose: [], arm: null, head: null, hat, trim, skull: odd ? [SKULL[0] + 4, SKULL[1] + 20] : SKULL, gear: null };
  if (GEAR[l.gear]) { const G = GEAR[l.gear]; F.gear = cell(G.w, G.h); G.paint(F.gear); F.grip = G.grip; }
  F.body = (k) => { if (F.pose[k]) return F.pose[k]; const e = cell(W, H); lay(e, P[POSE[k].n], [skin, TROUSERS, trim, shirt]); if (top !== 'singlet') lay(e, P[TOPS[top]], [shirt, DARK, trim, hull], k * W); if (l.vest === 'on') lay(e, P['vest-life'], [ORANGE, DARK, trim, shirt], k * W); return (F.pose[k] = e); };
  F.arm = cell(40, 32); lay(F.arm, P['body-brace'], [SLEEVED[top] ? shirt : skin, DARK, trim, shirt]);
  const e = (F.head = cell(40, 40)), all = odd && odd.all; if (l.scarf === 'on') lay(e, P.scarf, [trim, DARK, shirt, shirt]);
  if (hat !== 'none' && !all) lay(e, P['head-bare'], [skin, DARK, trim, shirt], 0, hair ? (l.hairStyle === 'mohawk' ? (x, y) => (y <= 14 && x < 23 ? hair : '') : (x, y) => (y < 27 && x < 25 - Math.max(0, y - 14) * 0.95 ? hair : '')) : null, (x, y) => y > 30 && x < 22); // without the neck in its picture: the body has one, and it leans with him. the hair that grows on the head itself; what streams from it is render.js's
  if (hat === 'none') lay(e, P['head-helmet'], [shell, DARK, trim, shirt]); else if (hat === 'open' || hat === 'mx') lay(e, P['head-helmet-' + hat], [shell, DARK, trim, shirt]); else if (HATS[hat]) lay(e, P['hat-' + hat], [shell, DARK, trim, shirt]);
  if (odd) { const big = (F.head = cell(48, 64)); for (let y = 0; y < 40; y++) big.d.set(e.d.subarray(y * 160, y * 160 + 160), ((y + 20) * 48 + 4) * 4); odd.put(big, { skin, helmet: shell, trim, goggles: l.goggles }, F.skull[0], F.skull[1]); e.d = null; } // room for ears and a tall hat
  if (l.goggles === 'on' && hat !== 'none' && !odd) lay(e, P.goggles, [STEEL, DARK, trim, shirt]); // the odd heads bring their own
  wardrobe.set(key, F); while (wardrobe.size > 24) wardrobe.delete(wardrobe.keys().next().value); return F;
}
let bar = null; const tiller = (P) => { if (!bar) { bar = cell(P.tiller.w, P.tiller.h); lay(bar, P.tiller, [STEEL, DARK, '#ffe14a', '#ff2e44']); } return bar; };

/** One picture, its point (ax, ay) at (x, y) in her metres, turned by a and stretched along itself by sx. */
function stamp(ctx, e, fine, x, y, [ax, ay], a = 0, sx = 1) { const k = fine / PX, q = sized(e, k), sm = ctx.imageSmoothingEnabled; ctx.save(); ctx.translate(x, y); if (a) ctx.rotate(a); ctx.scale(sx / PX, -1 / PX); ctx.imageSmoothingEnabled = k < 1; ctx.drawImage(q, -ax, -ay, e.w, e.h); ctx.imageSmoothingEnabled = sm; ctx.restore(); }
/** The bar from the engine to his hand. Where the engine is close behind him the rest of the bar is out of sight in it. */
function steer(ctx, P, fine, x0, y0, x1, y1) { const [ax, ay] = BAR.from, [gx, gy] = BAR.grip, own = Math.atan2(ay - gy, gx - ax), long = Math.hypot(gx - ax, gy - ay) / PX, dx = x1 - x0, dy = y1 - y0, far = Math.hypot(dx, dy), a = dx > 0.12 ? Math.atan2(dy, dx) : 0.12;
  ctx.save(); if (dx < long) { ctx.beginPath(); ctx.rect(Math.min(x0, x1 - 0.12), -2, 6, 8); ctx.clip(); } stamp(ctx, tiller(P), fine, x1, y1, BAR.grip, a - own, far > long && dx > 0 ? far / long : 1); ctx.restore(); }

const mix = (a, b, f) => a + (b - a) * f, between = (what, p) => { const i = Math.min(2, Math.floor(p)), f = p - i, a = POSE[i][what], b = POSE[i + 1][what]; return [mix(a[0], b[0], f), mix(a[1], b[1], f)]; }, slope = ([hx, hy], [x, y]) => Math.atan2(hy - y, x - hx);
/** o: seat (where he sits, along her), lean (metres his weight is thrown forward), deck(x) her side's height there, from [x, y] where the tiller leaves the engine, gone: nobody aboard, t, speed, below(top): draw what he sits on, hair(x, y, size): draw what streams from his head. */
export function drawDriver(P, ctx, b, liv, fine, o) {
  if (!P || !P['body-sit'] || !P.tiller || !P['head-bare']) return false;
  if (liv.size && liv.size !== 1) { // somebody larger or smaller than people are: the same picture, drawn about the place they sit
    const z = Math.max(0.6, Math.min(1.4, liv.size)), x0 = o.seat, y0 = o.deck(x0); ctx.save(); ctx.translate(x0, y0); ctx.scale(z, z); const ok = drawDriver(P, ctx, b, Object.assign({}, liv, { size: 1 }), fine * z, Object.assign({}, o, { seat: 0, deck: (x) => (o.deck(x0 + x * z) - y0) / z, from: [(o.from[0] - x0) / z, (o.from[1] - y0) / z], below: null })); ctx.restore(); return ok; }
  const deck = o.deck, side = (draw) => { ctx.save(); ctx.beginPath(); const x0 = o.seat - 2.2, n = 10, d = 4.4 / n; ctx.moveTo(x0, 9); for (let i = 0; i <= n; i++) ctx.lineTo(x0 + i * d, deck(x0 + i * d) - 0.02); ctx.lineTo(x0 + 4.4, 9); ctx.closePath(); ctx.clip(); draw(); ctx.restore(); };
  if (o.gone) { side(() => steer(ctx, P, fine, o.from[0], o.from[1], o.seat, deck(o.seat) + 0.04)); return true; }
  const F = figure(P, liv), p = o.lean <= 0 ? Math.max(0, 0.3 + o.lean * 0.5) : Math.min(3, 0.3 + o.lean * 2.7), k = Math.round(p), Q = POSE[k], x0 = o.seat + o.lean * 0.45, y0 = deck(o.seat) - 0.09 + (liv.seat === 'crate' ? 0.17 : liv.seat === 'cushion' ? 0.06 : 0);
  const at = ([x, y]) => [x0 + (x - FLOOR[0]) / PX, y0 + (FLOOR[1] - y) / PX], hipP = between('hip', p), headP = between('head', p), hip = at(hipP), skull = at(headP), head = [skull[0] - 0.035 - 0.02 * p / 3, skull[1] - 0.045], arm = at(between('arm', p)), hand = at(between('hand', p)), turn = slope(hipP, headP) - slope(Q.hip, Q.head);
  side(() => { steer(ctx, P, fine, o.from[0], o.from[1], hand[0], hand[1]); if (o.below) o.below(y0 + 0.03); stamp(ctx, F.body(k), fine, hip[0], hip[1], Q.hip, turn); });
  if (F.gear) stamp(ctx, F.gear, fine, mix(hip[0], skull[0], 0.62) - 0.02, mix(hip[1], skull[1], 0.62), F.grip, turn + 0.85);
  const down = Math.asin(Math.max(0.1, Math.min(0.97, (arm[1] - deck(arm[0] + 0.35) - 0.02) / ARM.long))); stamp(ctx, F.arm, fine, arm[0], arm[1], ARM.at, ARM.down - down); // the other hand holds her side
  if (liv.scarf === 'on') { const sw = Math.min(1, o.speed / 15), px = 1 / fine; ctx.strokeStyle = F.trim; ctx.lineWidth = Math.max(0.075, px); ctx.lineJoin = 'round'; ctx.beginPath(); for (let i = 0; i <= 6; i++) { const s = i * 0.085, w = 0.035 * i / 6 * (0.4 + sw); ctx.lineTo(head[0] - 0.2 - s * (0.25 + 0.75 * sw), head[1] - 0.13 - s * (1 - sw) * 0.9 + w * Math.sin(o.t * (7 + 9 * sw) - i * 1.1)); } ctx.stroke(); }
  if (o.hair && !(HATS[F.hat] && liv.hairStyle === 'mohawk')) o.hair(head[0], head[1] + 0.02, F.hat === 'none' || F.hat === 'open' || F.hat === 'mx' ? 1 : 0.8);
  stamp(ctx, F.head, fine, head[0], head[1], F.skull); return true;
}
