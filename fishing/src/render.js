// The fishing picture. The far bank, sky, river surface and the hours of the day are the racing game's own painting (its scenery
// module, used as it is); below the near edge of the water the river is cut open so the bed, the weed, the snags and the fish can be seen.
import { tuned } from '../../src/radiosets.js';
import * as scenery from '../../src/scenery.js';
import { todWeights } from '../../src/render.js';
import { depthAt, lightAt } from './world.js';
import { NET } from './tackle.js';
export const W = 480, H = 270, FAR_Y = 94, Y0 = 138, X0 = 30;
let PPM = 10, PPD = 19;                                                // pixels to the metre along the swim, and down into it: each swim fills the picture, and depth is drawn larger than distance or a big river would be a thin strip
let CX = 0;                                                            // the camera: which metre of the swim sits at the left of the water
export const X = (x) => X0 + (x - CX) * PPM, Y = (y) => Y0 - y * (y < 0 ? PPD : PPM);
const WX = (px) => CX + (px - X0) / PPM, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const cam = { id: '', x0: 0, vw: 42, deep: 5 };
// The camera looks at the whole swim until there is something to watch: a float out there, or a fish on. Then it closes in, so a float going under or a fish turning can be seen.
function setScale(sw, lvl, v) {
  const s = v.s, on = s && s.hooked >= 0 ? s.fish[s.hooked] : null, all = Math.max(sw.len, on ? on.x + 5 : 0); let tx0 = 0, tvw = all; // a strong fish runs past the far end of the swim: the picture widens to keep it in sight
  if (s && v.zoom !== false) { const rig = s.rig, hooked = on, floaty = s.o.kit.rig === 'float' || s.o.kit.rod.pole;
    if (hooked) { tvw = clamp(hooked.x + 7, 16, all); if (tvw < 26) { tx0 = -1.6; tvw += 1.6; } }                               // close in, the view starts behind the angler, so that he is whole in it
    else if (rig.st === 'fishing' && s.o.kit.rig !== 'net') { const fx = floaty ? rig.fx : rig.x; tvw = Math.min(sw.len, floaty ? 11 : 16); tx0 = clamp(fx - tvw * 0.55, -1.6, sw.len - tvw); if (tx0 < 2.6) tx0 = -1.6; /* a short cast: keep the angler in the picture */ } }
  let tdeep = 0; for (let i = 0; i <= 12; i++) tdeep = Math.max(tdeep, depthAt(sw, tx0 + tvw * i / 12, lvl));
  if (cam.id !== sw.id) { cam.id = sw.id; cam.x0 = tx0; cam.vw = tvw; cam.deep = tdeep; } else { const f = Math.min(1, (v.dt || 0.016) * 2.2); cam.x0 += (tx0 - cam.x0) * f; cam.vw += (tvw - cam.vw) * f; cam.deep += (tdeep - cam.deep) * f; }
  PPM = (W - X0 - 8) / cam.vw; CX = cam.x0; PPD = Math.min(PPM * 1.9, (H - Y0 - 12) / cam.deep);
}
const h32 = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 2654435761) ^ Math.imul(b + 0x7f4a7c15, 2246822519); h = Math.imul(h ^ (h >>> 15), 3266489917); return (h ^ (h >>> 13)) >>> 0; };

// ---------------------------------------------------------------- fish: a sprite if one has been supplied, otherwise a drawn body for its family
// back, flank, belly, fin colours; d = body depth as a share of length; dorsal and anal fins as [from, to, height] along the body; fork = how forked the tail is.
const S = (d, back, flank, belly, fin, dorsal, anal, fork, extra) => Object.assign({ d, back, flank, belly, fin, dorsal, anal, fork }, extra || {});
const SHAPES = {
  barb: S(0.30, '#5f7a80', '#c6d2d4', '#f2f4ee', '#e08a4e', [0.02, 0.2, 0.55], [-0.2, -0.08, 0.3], 0.75),
  carp: S(0.34, '#5c5a44', '#b0a57e', '#e9e1c0', '#8a6b4a', [-0.12, 0.22, 0.4], [-0.22, -0.1, 0.3], 0.6),
  minnow: S(0.22, '#6c8088', '#cfd9dc', '#f4f6f2', '#e8c26a', [0.0, 0.12, 0.5], [-0.18, -0.08, 0.3], 0.8),
  snakehead: S(0.17, '#2f3626', '#6a7350', '#d8d6b4', '#4a5238', [-0.3, 0.2, 0.32], [-0.3, 0.02, 0.26], 0.05, { head: 1 }),
  featherback: S(0.30, '#6e7a82', '#b9c2c6', '#e4e8e6', '#8a949a', [0.0, 0.05, 0.35], [-0.46, 0.12, 0.3], 0, { taper: 1 }),
  catfish: S(0.20, '#3c3a36', '#77706a', '#d9d2c4', '#4c4842', [0.12, 0.22, 0.6], [-0.3, -0.02, 0.3], 0.5, { barbels: 1 }),
  sheatfish: S(0.18, '#5a6058', '#a2a89a', '#e6e6d8', '#6a7068', [0.14, 0.17, 0.3], [-0.44, 0.06, 0.34], 0.45, { barbels: 1, taper: 1 }),
  eel: S(0.07, '#4a3c24', '#8a7448', '#d8c890', '#5a4a2c', [-0.4, 0.2, 0.2], [-0.4, 0.0, 0.2], 0, { eel: 1 }),
  gourami: S(0.42, '#4f6048', '#98a47e', '#dfe2c4', '#c8a04a', [-0.15, 0.12, 0.3], [-0.3, 0.14, 0.34], 0.2),
  perch: S(0.34, '#4a5238', '#8a9068', '#d9d8b8', '#6a7048', [-0.2, 0.18, 0.4], [-0.22, -0.06, 0.34], 0.15),
  cichlid: S(0.40, '#55606a', '#98a2ac', '#e2e4e4', '#b05a5a', [-0.22, 0.2, 0.36], [-0.22, -0.04, 0.34], 0.2),
  loach: S(0.14, '#6a5632', '#b89a5e', '#ead9a8', '#c8a86a', [0.0, 0.1, 0.45], [-0.2, -0.1, 0.3], 0.4, { barbels: 1 }),
  halfbeak: S(0.10, '#6f8088', '#ccd6da', '#f2f4f0', '#d85a4a', [-0.28, -0.16, 0.5], [-0.28, -0.16, 0.5], 0.5, { beak: 1 }),
  puffer: S(0.5, '#5a6630', '#aab04e', '#f0eccc', '#8a8a4a', [-0.22, -0.14, 0.3], [-0.22, -0.14, 0.3], 0.1, { round: 1 }),
  ray: S(0.6, '#4c4034', '#7a6a56', '#d8ccb8', '#5a4c3e', null, null, 0, { ray: 1 }),
};
const mix = (hex, look, k) => { const n = parseInt(hex.slice(1), 16), f = (1 + look.light) * k; return `rgb(${Math.max(0, Math.min(255, ((n >> 16) & 255) * f + look.hue)) | 0},${Math.max(0, Math.min(255, ((n >> 8) & 255) * f)) | 0},${Math.max(0, Math.min(255, (n & 255) * f - look.hue)) | 0})`; };
const sprites = {}; export const drawn = {};                          // drawn: which species have a sprite file (from sprites/manifest.json)
const waiting = {}, tints = new Map();
function sprite(id) { if (!drawn[id]) return null; if (sprites[id] === undefined) { const im = new Image(); sprites[id] = null; im.onload = () => { sprites[id] = im; for (const f of waiting[id] || []) f(); delete waiting[id]; }; im.src = new URL(`../sprites/${id}.png`, import.meta.url).href /* found from this file, so any page may draw a fish */; } return sprites[id]; }
/** Call back once a species' sprite has loaded (for pictures drawn once, like a journal plate). Nothing happens if it has no sprite or is loaded already. */
export function whenSprite(id, f) { if (drawn[id] && !sprite(id)) (waiting[id] = waiting[id] || []).push(f); }
// One individual's tint of its species' sprite, made once and kept: the same sum as the drawn shapes use (lighter or darker, and warmer or cooler), a few steps of each.
function tinted(id, im, look) { const hq = Math.round(look.hue / 6), lq = Math.round(look.light * 16); if (!hq && !lq) return im; const key = id + '|' + hq + '|' + lq; let c = tints.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
  try { const d = x.getImageData(0, 0, c.width, c.height), p = d.data, f = 1 + lq / 16, h = hq * 6; for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; p[i] = Math.max(0, Math.min(255, p[i] * f + h)); p[i + 1] = Math.max(0, Math.min(255, p[i + 1] * f)); p[i + 2] = Math.max(0, Math.min(255, p[i + 2] * f - h)); } x.putImageData(d, 0, 0); } catch (e) { /* a page opened from a file cannot read pixels: the plain sprite will do */ }
  if (tints.size > 600) tints.clear(); tints.set(key, c); return c; }

// Until a species has its sprite, the ones known only from records are told apart by a colour of their own, worked out from the name: a placeholder, not a likeness.
const FINS = ['#e08a4e', '#d85a4a', '#e8c26a', '#8a949a', '#4c4842', '#c8a04a', '#f2f4ee', '#b05a5a', '#5a8ad8', '#3fa07a'], svar = {};
function spVar(sp) { if (svar[sp.id]) return svar[sp.id]; let h = 7; for (let i = 0; i < sp.id.length; i++) h = Math.imul(h ^ sp.id.charCodeAt(i), 2654435761) >>> 0; const rec = sp.tier === 'recorded';
  return svar[sp.id] = rec ? { hue: (h % 61) - 30, light: ((h >>> 6) % 31) / 100 - 0.15, fin: FINS[(h >>> 11) % FINS.length], stripe: (h >>> 15) % 3 === 0, bars: (h >>> 17) % 4 === 0 ? 3 + (h >>> 19) % 4 : 0, blotch: (h >>> 22) % 5 === 0 } : { hue: 0, light: 0, fin: null, stripe: false, bars: 0, blotch: false }; }
/** One fish, len pixels long, facing dir (+1 right). Individual look: body depth, fin length, tint, bars, spots, a scar, a nicked tail. */
export function drawFish(c, x, y, len, dir, sp, look, alpha, wag = 0) {
  const p = SHAPES[sp.shape] || SHAPES.barb, im = sprite(sp.id), L = len, hh = Math.max(1, L * p.d * look.deep / 2), sv = spVar(sp), own = look; if (!im && (sv.hue || sv.light)) look = Object.assign({}, own, { hue: own.hue + sv.hue, light: own.light + sv.light });
  c.save(); c.translate(Math.round(x), Math.round(y)); c.scale(dir, 1); c.globalAlpha = alpha;
  if (im) { const ih = L * im.height / im.width * look.deep; c.imageSmoothingEnabled = false; const ti = tinted(sp.id, im, look), tw = wag * L * 0.05; if (!wag || L < 10) c.drawImage(ti, -L / 2, -ih / 2, L, ih); else { const W0 = im.width, cuts = [0, 0.14, 0.28, 0.42, 1], offs = [1, 0.62, 0.3, 0]; /* a drawn fish swims too: the tail end is set off a little from the body, more towards the tail tip */ for (let q = 0; q < 4; q++) { const sx = Math.round(cuts[q] * W0), sw2 = Math.round(cuts[q + 1] * W0) - sx; c.drawImage(ti, sx, 0, sw2, im.height, -L / 2 + sx / W0 * L, -ih / 2 + Math.round(tw * offs[q]), sw2 / W0 * L + 0.5, ih); } } scars(c, L, hh, look); c.restore(); return; }
  if (L < 7) { c.fillStyle = mix(p.flank, look, 1); c.fillRect(-L / 2 + 1, -Math.max(1, hh), L - 1, Math.max(1, hh * 2)); c.fillStyle = mix(p.back, look, 1); c.fillRect(-L / 2 + 1, -Math.max(1, hh), L - 1, 1); c.fillStyle = mix(p.fin, look, 1); c.fillRect(-L / 2, -1, 1, 2); c.restore(); return; } // far too small for detail: a sliver with a tail
  const fin = mix(sv.fin || p.fin, look, 1), tw = wag * L * 0.05;
  if (p.ray) { c.fillStyle = mix(p.flank, look, 1); c.beginPath(); c.moveTo(L * 0.5, 0); c.quadraticCurveTo(L * 0.1, -hh * 0.9, -L * 0.1, -hh * 0.3); c.lineTo(-L * 0.5, tw); c.lineTo(-L * 0.1, hh * 0.3); c.quadraticCurveTo(L * 0.1, hh * 0.9, L * 0.5, 0); c.fill(); c.fillStyle = mix(p.back, look, 1); c.fillRect(L * 0.2, -2, 2, 1); c.restore(); return; }
  // fins behind the body
  c.fillStyle = fin; const finAt = (f, side) => { if (!f) return; const a = f[0] * L, b = f[1] * L, ht = f[2] * hh * 2 * look.fin, yy = side * hh * 0.82; c.beginPath(); c.moveTo(a, yy); c.lineTo(a + (b - a) * 0.25, yy + side * ht); c.lineTo(b, yy + side * ht * 0.45); c.lineTo(b, yy); c.fill(); if (L > 44) { c.save(); c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1; c.beginPath(); for (let q = 0.15; q < 1; q += 0.17) { const fx0 = a + (b - a) * q; c.moveTo(fx0, yy); c.lineTo(fx0 + (b - a) * 0.12, yy + side * ht * (q < 0.3 ? 0.9 : 1 - q * 0.5)); } c.stroke(); c.restore(); } };
  finAt(p.dorsal, -1); finAt(p.anal, 1);
  // tail
  const tx = -L * (p.eel || p.taper ? 0.5 : 0.36), th = p.eel || p.taper ? hh * 0.3 : hh * (0.9 + 0.5 * look.fin), cut = p.fork * L * 0.1 + (look.nick ? L * 0.03 : 0);
  if (!p.eel && !p.taper) { c.beginPath(); c.moveTo(tx + L * 0.04, tw * 0.3); c.lineTo(-L * 0.5, -th + tw); c.lineTo(-L * 0.5 + cut, tw); c.lineTo(-L * 0.5, th + tw); c.fill(); if (L > 44) { c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1; c.beginPath(); for (let q = -0.75; q <= 0.76; q += 0.3) { c.moveTo(tx + L * 0.03, tw * 0.3 + q * hh * 0.2); c.lineTo(-L * 0.5 + cut * (1 - Math.abs(q)) * 0.9, q * th + tw); } c.stroke(); } }
  // body
  const body = () => { c.beginPath(); if (p.eel) { c.moveTo(L * 0.5, 0); c.quadraticCurveTo(L * 0.3, -hh * 1.3, 0, -hh + tw * 0.4); c.quadraticCurveTo(-L * 0.3, -hh * 0.8, -L * 0.5, tw); c.quadraticCurveTo(-L * 0.3, hh * 0.8, 0, hh + tw * 0.4); c.quadraticCurveTo(L * 0.3, hh * 1.3, L * 0.5, 0); }
    else if (p.round) c.ellipse(L * 0.08, 0, L * 0.34, hh, 0, 0, 6.2832);
    else if (p.taper) { c.moveTo(L * 0.5, hh * 0.1); c.quadraticCurveTo(L * 0.34, -hh * 1.25, L * 0.08, -hh); c.quadraticCurveTo(-L * 0.25, -hh * 0.5, -L * 0.5, tw); c.quadraticCurveTo(-L * 0.2, hh * 0.9, L * 0.2, hh); c.quadraticCurveTo(L * 0.42, hh * 0.8, L * 0.5, hh * 0.1); }
    else { const nose = p.head ? 0.7 : 0.25; c.moveTo(L * 0.5, 0); c.bezierCurveTo(L * 0.44, -hh * nose, L * 0.3, -hh, L * 0.1, -hh); c.bezierCurveTo(-L * 0.12, -hh, -L * 0.28, -hh * 0.5, tx, -hh * 0.28 + tw * 0.3); c.lineTo(tx, hh * 0.28 + tw * 0.3); c.bezierCurveTo(-L * 0.28, hh * 0.55, -L * 0.1, hh, L * 0.12, hh); c.bezierCurveTo(L * 0.32, hh, L * 0.44, hh * 0.7, L * 0.5, 0); } };
  body(); c.fillStyle = mix(p.flank, look, 1); c.fill(); c.save(); body(); c.clip();
  c.fillStyle = mix(p.back, look, 1); c.fillRect(-L / 2, -hh * 1.4, L, hh * 0.95); c.fillStyle = mix(p.back, look, 1.25); c.fillRect(-L / 2, -hh * 0.46, L, Math.max(1, hh * 0.14));
  c.fillStyle = mix(p.belly, look, 1); c.fillRect(-L / 2, hh * 0.42, L, hh);
  if (sv.stripe) { c.fillStyle = 'rgba(10,14,10,0.45)'; c.fillRect(-L * 0.36, -hh * 0.12, L * 0.7, Math.max(1, hh * 0.2)); } if (sv.blotch) { c.fillStyle = 'rgba(10,14,10,0.5)'; c.fillRect(-L * 0.34, -hh * 0.3, Math.max(2, L * 0.06), Math.max(2, hh * 0.6)); }
  c.fillStyle = 'rgba(10,14,10,0.32)'; for (let i = 0; i < look.bars + sv.bars; i++) c.fillRect(-L * 0.24 + i * L * (sv.bars ? 0.09 : 0.14), -hh, Math.max(1, L * 0.035), hh * 1.7);
  for (let i = 0; i < look.spots; i++) { const q = h32(look.pattern, i); c.fillRect(-L * 0.3 + (q % 60) / 100 * L, -hh * 0.6 + ((q >>> 8) % 100) / 100 * hh * 0.9, Math.max(1, L * 0.022), Math.max(1, L * 0.022)); }
  if (L > 40 && alpha > 0.7) { c.fillStyle = 'rgba(255,255,255,0.10)'; for (let i = 0; i < 26; i++) for (let j = 0; j < 3; j++) c.fillRect(-L * 0.3 + i * L * 0.024 + (j % 2) * L * 0.012, -hh * 0.3 + j * hh * 0.3, Math.max(1, L * 0.008), Math.max(1, L * 0.008)); } // a hint of scales on a fish seen large
  if (L > 24) { c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(-L * 0.3, -hh * 0.3, L * 0.66, Math.max(1, hh * 0.1)); c.fillStyle = 'rgba(0,0,0,0.14)'; c.fillRect(-L / 2, hh * 0.78, L, hh); c.fillRect(-L * 0.3, -hh * 0.02, L * 0.56, 1); }   // a shine along the shoulder, shadow under the belly, the lateral line
  c.restore();
  if (L > 20) { body(); c.strokeStyle = mix(p.back, look, 0.5); c.lineWidth = 1; c.stroke(); }                                                                     // a dark edge, as the racing game's boats have
  if (L > 16) { c.fillStyle = fin; c.beginPath(); c.moveTo(L * 0.22, hh * 0.25); c.lineTo(L * 0.1, hh * 0.25 + hh * 0.7 * look.fin); c.lineTo(L * 0.14, hh * 0.2); c.fill();                                                     // pectoral fin
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(L * 0.27, -hh * 0.55, Math.max(1, L * 0.012), hh * 1.1);                                                                                                                       // gill cover
    if (p.barbels) { c.strokeStyle = mix(p.back, look, 0.8); c.lineWidth = Math.max(1, L * 0.008); c.beginPath(); c.moveTo(L * 0.48, hh * 0.1); c.quadraticCurveTo(L * 0.56, hh * 0.6, L * 0.4, hh * 1.2); c.moveTo(L * 0.48, 0); c.quadraticCurveTo(L * 0.6, -hh * 0.2, L * 0.56, hh * 0.9); c.stroke(); c.lineWidth = 1; }
    if (p.beak) { c.fillStyle = mix(p.back, look, 1); c.fillRect(L * 0.48, hh * 0.1, L * 0.14, Math.max(1, L * 0.012)); } }
  const er = Math.max(1, L * 0.022), exx = L * (p.head ? 0.4 : 0.36), ey = -hh * (p.ray ? 0 : 0.25); c.fillStyle = '#f2ecd0'; c.fillRect(exx - er, ey - er, er * 2, er * 2); c.fillStyle = '#0a0a0a'; c.fillRect(exx - er * 0.5, ey - er * 0.5, Math.max(1, er), Math.max(1, er)); if (er >= 2) { c.fillStyle = '#ffffff'; c.fillRect(exx - er * 0.5, ey - er * 0.5, 1, 1); } if (L > 30 && !p.ray) { c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(L * 0.44, hh * 0.12, Math.max(2, L * 0.05), 1); } /* the mouth */
  scars(c, L, hh, look); c.restore();
}
function scars(c, L, hh, look) { if (look.scar && L > 16) { c.strokeStyle = 'rgba(255,238,225,0.85)'; c.lineWidth = Math.max(1, L * 0.008); const sx = (look.scar - 0.5) * L * 0.5; c.beginPath(); c.moveTo(sx, -hh * 0.3); c.lineTo(sx + L * 0.05, hh * 0.15); c.stroke(); c.lineWidth = 1; } }

// ---------------------------------------------------------------- the bed: three bands of silt, stones and shell on top
let pats = null;
function bedPats(ctx) { if (pats) return pats; const mk = (cols, seed) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const q = h32(i + seed * 64, j); x.fillStyle = cols[q % 7 === 0 ? 1 : q % 13 === 0 ? 2 : 0]; x.fillRect(i, j, 1, 1); } return ctx.createPattern(c, 'repeat'); };
  return pats = [mk(['#523f28', '#4a3924', '#5e4a30'], 1), mk(['#3b2c1c', '#33261a', '#463524'], 2), mk(['#241a12', '#2a1f16', '#1c140e'], 3)]; }
function drawBed(ctx, sw, lvl) {
  const P = bedPats(ctx), k = Math.max(1, PPM / 14), ox = ((Math.round(CX * PPM) % 64) + 64) % 64, top = (px) => Math.round(Y(-depthAt(sw, Math.max(0, WX(px)), lvl)));
  ctx.save(); ctx.translate(-ox, 0);
  [0, 9, 24].forEach((off, n) => { ctx.beginPath(); ctx.moveTo(0, H); for (let px = -2; px <= W + 66; px += 2) { const wx = WX(px - ox); ctx.lineTo(px, top(px - ox) + (off ? Math.round(off * k + Math.sin(wx * 1.3 + n) * 2 * k + Math.sin(wx * 0.37) * 3 * k) : 0)); } ctx.lineTo(W + 66, H); ctx.fillStyle = P[n]; ctx.fill(); });
  ctx.restore();
  for (let px = 0; px < W; px++) { const y = top(px); ctx.fillStyle = '#7a6442'; ctx.fillRect(px, y, 1, 1); ctx.fillStyle = '#5e4a30'; ctx.fillRect(px, y + 1, 1, 1); }
  for (let i = Math.floor(WX(0) / 0.6), n = Math.ceil(WX(W) / 0.6); i <= n; i++) { const q = h32(i, 77); if (i < 0 || q % 3) continue; const x = i * 0.6 + ((q >>> 8) % 50) / 100, px = Math.round(X(x)), y = Math.round(Y(-depthAt(sw, x, lvl))), w = Math.round((2 + (q >>> 14) % 3) * k);
    if ((q >>> 3) % 4) { ctx.fillStyle = '#8a8474'; ctx.fillRect(px, y - Math.round(k), w, Math.round(2 * k)); ctx.fillStyle = '#b3ad9a'; ctx.fillRect(px, y - Math.round(k), Math.ceil(w / 2), Math.max(1, Math.round(k / 2))); } else { ctx.fillStyle = '#d8d0b8'; ctx.fillRect(px, y, w, Math.max(1, Math.round(k / 2))); } }
}
const motes = []; for (let i = 0; i < 70; i++) motes.push([h32(i, 1) % 1000 / 1000, h32(i, 2) % 1000 / 1000, 0.4 + (h32(i, 3) % 100) / 100]);
const STARS = []; for (let i = 0; i < 90; i++) STARS.push([h32(i, 11) % W, h32(i, 12) % 70, h32(i, 13) % 7]);

/** The whole frame. v: g (save), s (session or null), env, hour, t (seconds, for animation), water, sw, xray. */
export function draw(ctx, v) {
  const { s, env, hour, t, sw } = v, lvl = env.level, light = lightAt(hour), far = v.water.far || 'town'; ctx.imageSmoothingEnabled = false; setScale(sw, lvl, v);
  scenery.drawScenery(ctx, W, H, 6 + t * 0.02 + (far === 'town' ? CX * 0.15 : 0), t, FAR_Y);                                              // the racing game's river, as it is
  if (far !== 'town') { ctx.drawImage(farLayer(far), 0, 0); farLive(ctx, far, t); }                     // other waters have other banks
  // longtails going by on the far side, when the session says one is passing
  if (s) for (const p of s.o.traffic) { const d = s.t - p.t; if (Math.abs(d) < 25) longtail(ctx, W * (0.5 + d / 44), FAR_Y + (far === 'khlong' ? 16 : 9), t, p.loud); }
  // ---- below the near edge of the water: the river cut open
  const surf = (px) => Y0 - (s ? s.lane.sample(WX(px), s.t) : 0.03 * Math.sin(WX(px) * 2 + t * 2)) * PPM;
  const mud = 1 - env.clarity, tea = v.water.tea, top = tea ? '#6a3c14' : `rgb(${22 + mud * 70 | 0},${118 + mud * 4 | 0},${112 - mud * 44 | 0})`, bot = tea ? '#1a0c04' : `rgb(${6 + mud * 34 | 0},${38 + mud * 10 | 0},${52 - mud * 26 | 0})`; // peat water is clear and the colour of tea
  const wg = ctx.createLinearGradient(0, Y0, 0, H); wg.addColorStop(0, top); wg.addColorStop(1, bot); ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(0, H); for (let px = 0; px <= W; px += 2) ctx.lineTo(px, surf(px)); ctx.lineTo(W, H); ctx.fill();
  ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 7; i++) { const sx = (i * 83 + Math.sin(t * 0.3 + i) * 10 + 20) % W, a = 0.05 * env.clarity * (0.3 + light) * (0.6 + 0.4 * Math.sin(t * 0.7 + i * 2)); ctx.fillStyle = `rgba(220,255,230,${a})`; ctx.beginPath(); ctx.moveTo(sx, Y0); ctx.lineTo(sx + 14, Y0); ctx.lineTo(sx - 16, H); ctx.lineTo(sx - 40, H); ctx.fill(); } // light coming down
  ctx.globalCompositeOperation = 'source-over';
  for (const m of motes) { const px = ((m[0] * W + t * env.current * PPM * m[2]) % W + W) % W, py = Y0 + 3 + m[1] * (H - Y0 - 6) + Math.sin(t * 0.6 + m[0] * 40) * 2; ctx.fillStyle = `rgba(230,240,210,${0.10 + 0.25 * mud})`; ctx.fillRect(px | 0, py | 0, 1, 1); } // silt drifting with the current
  drawBed(ctx, sw, lvl);
  for (const q of sw.snags) snag(ctx, q, -depthAt(sw, q.x, lvl), t);
  { const ww = Math.max(1, Math.round(PPM / 13)); for (const q of sw.weed) for (let i = Math.ceil(q.x0 / 0.22), n = Math.floor(q.x1 / 0.22); i <= n; i++) { const x = i * 0.22, bx = Math.round(X(x)); if (bx < -4 || bx > W + 4) continue; const by = Math.round(Y(-depthAt(sw, x, lvl))), hgt = q.h * (0.55 + 0.45 * ((h32(i, 5) % 100) / 100)) * PPD; for (let k = 0; k < hgt; k += ww) { const sway = Math.round((Math.sin(t * 1.3 + x * 2 + k * 0.25 / ww) * (k / hgt) * 2.5 + env.current * k * 0.25) * Math.min(ww, 2)); ctx.fillStyle = k > hgt - 2 * ww ? '#7fc46a' : (i + ((k / ww) | 0)) % 3 ? '#2f7a3e' : '#3f9450'; ctx.fillRect(bx + sway, by - k - ww, ww, ww); } } }
  if (s) { for (const a of s.fish) { if (a.st === 'gone') continue; const depth = -a.y, vis = v.xray ? 0.95 : a.st === 'hooked' ? Math.min(0.97, 0.4 + env.clarity * 1.4 - depth * 0.1) : Math.max(0, Math.min(0.85, env.clarity * 1.6 * (0.3 + 0.7 * light) - depth * 0.28)); if (vis < 0.04) continue;
    drawFish(ctx, X(a.x), Y(a.y), Math.max(clamp(PPM * 0.45, 6, 14), a.L * PPM * clamp(2.6 - PPM * 0.045, 1.25, 2.4)), a.vx < 0 ? -1 : 1, a.sp, a.f.look, vis, Math.sin(t * (6 + a.i % 5) + a.i) * Math.min(1, 0.3 + Math.hypot(a.vx, a.vy))); } }
  ctx.fillStyle = 'rgba(235,255,245,0.55)'; for (let px = 0; px < W; px++) ctx.fillRect(px, Math.round(surf(px)), 1, 1); ctx.fillStyle = 'rgba(0,20,20,0.25)'; for (let px = 0; px < W; px += 1) ctx.fillRect(px, Math.round(surf(px)) + 1, 1, 1); // the surface, seen edge on
  if (s) for (const a of s.fish) { if (a.st === 'gone' || a.y < -0.3) continue; const ph = (t * 0.35 + (a.i * 0.37) % 1) % 1, on = h32(a.i, (t * 0.35 + (a.i * 0.37) % 1) | 0) % 5 === 0; if (!on || ph > 0.5) continue; const rx = Math.round(X(a.x)), w = Math.round(ph * 22 * Math.max(1, PPM / 16)); ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - ph * 2)})`; ctx.fillRect(rx - w, Y0, w * 2, 1); ctx.fillRect(rx - w / 2 | 0, Y0 - 1, w, 1); } // a fish just under the surface dimples it now and then
  if (s && s.feeds) for (const q of s.feeds) { const left = (q.until - s.t) / 900, age = 900 - (q.until - s.t), bx = X(q.x), by = Y(-depthAt(sw, q.x, lvl)), n = Math.round(26 * left) + 4; for (let i = 0; i < n; i++) { const h = h32(i, Math.round(q.x * 10)), fall = Math.min(1, age / (3 + (h % 5))), px = bx + ((h % 41) - 20) * 0.045 * PPM * (0.4 + 0.6 * fall) + Math.sin(t * 0.7 + i) * 1.5, py = Y0 + (by - Y0) * fall - (fall >= 1 ? ((h >>> 7) % 5) + Math.abs(Math.sin(t * 0.5 + i)) * 2 : 0); ctx.fillStyle = i % 3 ? 'rgba(214,180,120,0.75)' : 'rgba(150,110,70,0.8)'; ctx.fillRect(px | 0, py | 0, 1 + (i % 4 === 0), 1); } } // groundbait: a cloud going down, then a patch on the bed that thins out
  if (s) for (const sp of v.splashes) { const a = 1 - sp.age / 0.9; if (a <= 0) continue; ctx.fillStyle = `rgba(255,255,255,${a})`; for (let i = 0; i < (sp.big ? 9 : 5); i++) { const q = h32(i, sp.seed), dx = ((q % 13) - 6) * sp.age * (sp.big ? 2.2 : 1.2), dy = -((q >>> 4) % 9) * sp.age * (sp.big ? 2.4 : 1.4) + 12 * sp.age * sp.age; ctx.fillRect(X(sp.x) + dx | 0, Y0 + dy | 0, 1, 1); }
    ctx.fillStyle = `rgba(255,255,255,${a * 0.5})`; ctx.fillRect(X(sp.x) - sp.age * 14 | 0, Y0, sp.age * 28 | 0, 1); }
  for (const q of sw.lilies || []) for (let x = q[0], i = 0; x < q[1]; x += 0.42, i++) { const px = Math.round(X(x) + Math.sin(t * 0.8 + i) * 1), py = Math.round(surf(px)), lk = Math.max(1, Math.round(PPM / 20)), w = (5 + (h32(i, 9) % 4)) * lk; ctx.fillStyle = '#2f8a46'; ctx.fillRect(px, py - lk, w, 2 * lk); ctx.fillStyle = '#56b866'; ctx.fillRect(px, py - lk, w - 2 * lk, lk); if (h32(i, 8) % 4 === 0) { ctx.fillStyle = '#ff9ad0'; ctx.fillRect(px + 2 * lk, py - 4 * lk, 3 * lk, 3 * lk); ctx.fillStyle = '#ffe14a'; ctx.fillRect(px + 3 * lk, py - 3 * lk, lk, lk); } }
  if (sw.aerator) { const ax = Math.round(X(sw.aerator)); ctx.fillStyle = '#3a4350'; ctx.fillRect(ax - 9, Y0 - 3, 18, 3); ctx.fillStyle = '#ff7a1a'; for (let k = 0; k < 4; k++) { const a = t * 6 + k * 1.571; ctx.fillRect(ax + Math.round(Math.cos(a) * 6) - 1, Y0 - 3 + Math.round(Math.sin(a) * 6) - 1, 3, 3); } ctx.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = 0; i < 12; i++) { const q = h32(i, (t * 14) | 0); ctx.fillRect(ax - 12 + q % 24, Y0 - 2 - (q >>> 6) % 9, 1, 1); } }
  { const sx = v.s, tl = sx ? (sx.hooked >= 0 ? -0.1 - 0.4 * Math.min(1, sx.T / (sx.o.kit.line.lb * 4.448 * 0.85)) : sx.charge > 0 ? -0.45 * sx.charge : sx.rig.st === 'flying' ? 0.3 : Math.sin(t * 0.8) * 0.02) : Math.sin(t * 0.8) * 0.02; pose.lean += (tl - pose.lean) * Math.min(1, (v.dt || 0.016) * 9); }
  pier(ctx, sw, lvl, t, light, far);
  for (let i = bubbles.length - 1; i >= 0; i--) { const b = bubbles[i]; b.age += v.dt || 0.016; b.y += 0.7 * (v.dt || 0.016); if (b.y >= 0 || b.age > 12) { bubbles.splice(i, 1); continue; } ctx.fillStyle = 'rgba(220,255,250,0.7)'; ctx.fillRect(Math.round(X(b.x + Math.sin(b.age * 5 + i) * 0.03)), Math.round(Y(b.y)), 1 + (i % 2), 1 + (i % 2)); }
  if (light > 0.3 && far !== 'hills' && far !== 'mekong') for (let i = 0; i < 4; i++) { const bx = 70 + i * 97 + Math.sin(t * 0.31 + i * 2) * 26 + Math.sin(t * 2.3 + i) * 5, byy = Y0 - 9 - i * 4 + Math.sin(t * 1.7 + i * 3) * 5, f = Math.sin(t * 50 + i) > 0; ctx.fillStyle = ['#19e3ff', '#ff2e93', '#ffe14a', '#5dff8a'][i]; ctx.fillRect(bx | 0, byy | 0, 3, 1); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect((bx | 0) + 1, (byy | 0) - (f ? 1 : 0), 1, 1); ctx.fillRect((bx | 0) + 1, (byy | 0) + (f ? 0 : 1), 1, 1); } // dragonflies over the water by day
  if (!s) return grade(ctx, v, light);
  const k = s.o.kit, rig = s.rig, hooked = s.hooked >= 0 ? s.fish[s.hooked] : null, dt = v.dt || 0.016, lim = k.line.lb * 4.448 * 0.85 * s.wear, strain = Math.min(1, s.T / lim);
  if (hooked && !hooked.gone && h32((t * 30) | 0, 5) % 4 === 0 && hooked.y < -0.1) bubbles.push({ x: hooked.x + (h32((t * 60) | 0, 6) % 10 - 5) * 0.02, y: hooked.y, age: 0 });
  if (k.rig === 'net' && rig.st === 'fishing') { const ny = Y(rig.netY); ctx.strokeStyle = '#e8e2c8'; ctx.beginPath(); ctx.moveTo(X(NET.x0), ny); ctx.quadraticCurveTo(X(rig.x), ny + 6, X(NET.x1), ny); ctx.stroke(); ctx.strokeStyle = 'rgba(232,226,200,0.6)'; ctx.beginPath(); for (const ex of [NET.x0, NET.x1]) { ctx.moveTo(X(ex), ny); ctx.lineTo(X(1.3), Y(2.3)); } ctx.stroke(); ctx.fillStyle = 'rgba(232,226,200,0.25)'; for (let x = NET.x0 + 0.2; x < NET.x1; x += 0.2) ctx.fillRect(X(x), ny + 1, 1, 3); }
  // rod, bent by the load, and the line
  const bx = X(0.3), by = Y(1.2), tx = X(s.tipX), ty = Y(s.tipY), bend = Math.min(16, s.T / (k.rod.lb * 4.448 * 0.3 / 0.8) * PPM);
  const fy = Math.round(surf(X(rig.fx))) + Math.min(rig.dip * 2, 0.5) * PPM + (s.taker >= 0 && rig.dip < 0.03 ? Math.sin(t * 34) * 0.02 * PPM : 0), /* drawn deeper than it is, and trembling at a nibble, so that it can be read */ end = hooked ? [X(hooked.x), Y(hooked.y)] : rig.st === 'idle' ? null : rig.st === 'flying' ? [X(rig.x), Y(rig.y)] : (k.rig === 'float' || k.rod.pole) ? [X(rig.fx), fy] : [X(rig.x), Y(rig.y)];
  let ex = tx, ey = ty; if (end && bend > 0.3) { const dx = end[0] - tx, dy = end[1] - ty, d = Math.hypot(dx, dy) || 1; ex = tx + dx / d * bend; ey = ty + dy / d * bend; }
  ctx.strokeStyle = '#2a1c10'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + (tx - bx) * 0.3, by + (ty - by) * 0.3); ctx.stroke(); ctx.strokeStyle = k.rod.pole ? '#d8b86a' : '#c9a25a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo((bx + tx) / 2, (by + ty) / 2, ex, ey); ctx.stroke();
  if (k.reel) { ctx.fillStyle = '#c9d2dc'; ctx.fillRect(bx + 2, by, 3, 3); ctx.fillStyle = '#10121b'; ctx.fillRect(bx + 3, by + 1, 1, 1); }
  if (end && k.rig !== 'net') { const slack = Math.max(0, s.out - Math.hypot((end[0] - ex) / PPM, (end[1] - ey) / PPM)); ctx.strokeStyle = strain > 0.8 ? '#ff2e93' : strain > 0.5 ? '#ffe14a' : s.T > 0.2 ? 'rgba(255,255,255,0.9)' : 'rgba(240,240,240,0.6)'; /* the line shows its strain: white, yellow past half, pink near breaking */ ctx.beginPath(); ctx.moveTo(ex, ey); ctx.quadraticCurveTo((ex + end[0]) / 2, (ey + end[1]) / 2 + Math.min(34, slack * 4), end[0], end[1]); ctx.stroke();
    if (!hooked && rig.st === 'fishing' && (k.rig === 'float' || k.rod.pole)) { ctx.strokeStyle = 'rgba(240,240,240,0.35)'; ctx.beginPath(); ctx.moveTo(X(rig.fx), fy); ctx.lineTo(X(rig.x), Y(rig.y)); ctx.stroke(); const fxp = Math.round(X(rig.fx)), fyp = Math.round(fy) + (v.twitch > 0 ? Math.round(Math.sin(t * 40) * 1.6 * Math.max(1, PPM / 20)) : 0); // a knock: something small is at the bait
      const fk = clamp(Math.round(PPM / 18), 1, 2); ctx.save(); ctx.translate(fxp, fyp); ctx.scale(fk, fk);
      if (rig.lie) { ctx.fillStyle = '#ff5a2e'; ctx.fillRect(-4, -1, 5, 2); ctx.fillStyle = '#f4f4f4'; ctx.fillRect(1, -1, 3, 2); }
      else { ctx.fillStyle = '#10121b'; ctx.fillRect(0, -8, 1, 2); ctx.fillStyle = '#ff5a2e'; ctx.fillRect(-1, -6, 3, 3); ctx.fillStyle = '#ffe14a'; ctx.fillRect(-1, -3, 3, 1); ctx.fillStyle = '#f4f4f4'; ctx.fillRect(-1, -2, 3, 3); ctx.fillStyle = '#10121b'; ctx.fillRect(0, 1, 1, 3); } ctx.restore();
      if (fyp > Y0 + 2 * fk) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(fxp - 3 * fk, Y0, 6 * fk, 1); } } // the float: upright, lying flat, or gone under
    if (!hooked && rig.st !== 'idle' && k.rig === 'lure') { const lx = Math.round(X(rig.x)), ly = Math.round(Y(rig.y)), lk = clamp(Math.round(PPM / 14), 1, 3), fl = Math.sin(t * 30) > 0 && (rig.spd || 0) > 0.2; ctx.fillStyle = k.bait.id === 'frog' ? '#5dd06a' : fl ? '#ffffff' : '#c9d2dc'; ctx.fillRect(lx - 2 * lk, ly - lk, 4 * lk, 2 * lk); ctx.fillStyle = k.bait.id === 'frog' ? '#2f8a46' : '#ff2e93'; ctx.fillRect(lx - 3 * lk, ly - lk, lk, 2 * lk); }
    if (!hooked && rig.st !== 'idle' && k.rig === 'bottom') { ctx.fillStyle = '#8a8f98'; ctx.fillRect(Math.round(X(rig.x)) - 1, Math.round(Y(rig.y)) - 2, 3, 3); }
    if (!hooked && rig.bait && rig.st === 'fishing' && k.rig !== 'lure') { const bk = clamp(Math.round(PPM / 14), 1, 3); ctx.fillStyle = '#c9d2dc'; ctx.fillRect(Math.round(X(rig.x)) - bk, Math.round(Y(rig.y)) - bk, bk, bk); ctx.fillStyle = '#ffb0a0'; ctx.fillRect(Math.round(X(rig.x)), Math.round(Y(rig.y)), 2 * bk, 2 * bk); } }
  if (s.charge > 0) { ctx.fillStyle = '#10121b'; ctx.fillRect(18, H - 22, 82, 8); ctx.fillStyle = s.charge > 0.9 ? '#ff2e93' : '#ffe14a'; ctx.fillRect(19, H - 21, 80 * s.charge, 6); }
  grade(ctx, v, light);
}
function snag(c, q, by, t) { const x = X(q.x), y = Y(by), k = Math.max(1, PPM / 12);
  if (q.rock) { c.save(); c.translate(x, y + 2); c.scale(k, k); const R = (a, b, w, h, col) => { c.fillStyle = col; c.fillRect(a, b, w, h); }; const w = q.w * 6; R(-w, -6, w * 2, 8, '#4a4f58'); R(-w + 3, -11, w * 1.5, 6, '#5a606a'); R(-w * 0.4, -15, w * 0.9, 5, '#6a707a'); R(-w + 3, -11, w * 1.5, 1, '#8a909a'); R(-w * 0.4, -15, w * 0.9, 1, '#9aa0aa'); R(-w, -6, w * 2, 1, '#6a707a'); R(-w * 0.2, -9, 2, 6, '#2f343c'); R(w * 0.5, -5, 1, 5, '#2f343c'); R(-w * 0.7, -4, 3, 1, '#3f7a48'); c.restore(); return; }
  if (q.tall) { const top = Y0 - 16 - (h32(q.x | 0, 3) % 14); c.fillStyle = '#1d1712'; c.fillRect(x - 2, top, 4, y - top + 2); c.fillStyle = '#3a2e22'; c.fillRect(x - 2, top, 1, y - top + 2); c.strokeStyle = '#1d1712'; c.lineWidth = 2; c.beginPath();
    for (let i = 0; i < 7; i++) { const q2 = h32(i, q.x * 10 | 0), yy = top + 6 + i * ((y - top) / 8), dir = i % 2 ? 1 : -1, len = 6 + q2 % 12; c.moveTo(x, yy); c.lineTo(x + dir * len, yy - 4 - (q2 >>> 5) % 6); } c.stroke(); c.lineWidth = 1; c.fillStyle = '#2f7a3e'; for (let i = 0; i < 6; i++) c.fillRect(x - 3 + (h32(i, 4) % 6), Y0 + 6 + i * 9, 2, 1); return; }
  if (/pile|post/.test(q.name)) { for (let i = -1; i <= 1; i++) { const top = /bridge|post/.test(q.name) ? Y0 - 12 : y - 14 * k - (i + 1) * 3; c.fillStyle = '#2a1d12'; c.fillRect(x + i * 5 * k - 1, top, 3, y - top + 2); c.fillStyle = '#4a3622'; c.fillRect(x + i * 5 * k - 1, top, 1, y - top + 2); c.fillStyle = '#3f7a48'; c.fillRect(x + i * 5 * k - 1, Math.max(top, Y0) + 5, 3, 1); if (/post/.test(q.name)) break; } return; }
  c.save(); c.translate(x, y); c.scale(k, k); c.strokeStyle = '#21160d'; c.lineWidth = 3; c.beginPath(); c.moveTo(-q.w * 5, 1); c.lineTo(q.w * 4, -7); c.stroke(); c.lineWidth = 2; c.beginPath(); c.moveTo(-2, -3); c.lineTo(3, -15); c.moveTo(5, -5); c.lineTo(13, -12); c.stroke(); c.lineWidth = 1; c.beginPath(); c.moveTo(2, -11); c.lineTo(-5, -17); c.moveTo(9, -9); c.lineTo(10, -18); c.stroke();
  c.strokeStyle = '#4a3420'; c.beginPath(); c.moveTo(-q.w * 5, 0); c.lineTo(q.w * 4, -8); c.stroke(); c.restore(); }
function pier(c, sw, lvl, t, light, far) { // the staging, its posts going down to the bed, and the angler on it
  const py = Y(0.5), bedY = Y(-depthAt(sw, 0.5, lvl)), k = clamp(PPM / 10, 1, 3), wood = far === 'pond' ? ['#8a7a3a', '#b8a655', '#5a4e22'] : ['#6b5236', '#8a6c48', '#3a2a1a'];
  for (const px of [X(0.55) - 36 * k, X(0.55) - 18 * k, X(0.55)].map(Math.round)) { c.fillStyle = '#2f2114'; c.fillRect(px, py, 3, Math.max(4, bedY - py + 4)); c.fillStyle = '#57402a'; c.fillRect(px, py, 1, Math.max(4, bedY - py + 4)); c.fillStyle = '#3f7a48'; c.fillRect(px, Y0 + 1, 3, 2); }
  c.fillStyle = wood[0]; c.fillRect(0, py - 3, X(0.95), 3); c.fillStyle = wood[1]; c.fillRect(0, py - 3, X(0.95), 1); c.fillStyle = wood[2]; for (let px = 3; px < X(0.95); px += 7) c.fillRect(px, py - 2, 1, 2);
  c.save(); c.translate(Math.round(X(0)) - 1, py - 3); c.scale(k, k); const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  R(-18, -7, 9, 7, '#4a3626'); R(-18, -7, 9, 1, '#6b5236'); R(-17, -5, 7, 1, '#19e3ff'); R(-14, -9, 1, 2, '#8a8f98'); if (tuned.here) { const r = { valve: ['#6b3a1c', '#c9a56a', 6], pocket: ['#7a2f22', '#b2533c', 4], wave: ['#5b6650', '#8a977a', 6], taxi: ['#aeb6c0', '#22252c', 6], boom: ['#b9c0ca', '#1a1c22', 7] }[tuned.sets.bank]; R(-13, -12, r[2], 5, r[0]); R(-12, -11, r[2] - 3, 3, r[1]); if (tuned.on) R(-13 + r[2] - 1, -11, 1, 1, '#ffd24a'); R(-13 + r[2] - 1, -17, 1, 5, '#c4ccd6'); }                          // tackle box
  R(-24, -5, 5, 5, '#3f7a8a'); R(-24, -5, 5, 1, '#8ad0e0'); R(-23, -8, 3, 3, 'rgba(0,0,0,0)');                                                    // bait tub
  R(-6, -5, 9, 5, '#19e3ff'); R(-6, -6, 9, 2, '#f4f4f4'); R(-6, -3, 9, 1, '#0d8ea3');                                                              // the cool box he sits on
  R(-1, -9, 8, 3, '#26303f'); R(5, -9, 3, 8, '#26303f'); R(5, -1, 5, 1, '#8a6c48');                                                                // legs, sandal
  const hx = (X(0.3) - (Math.round(X(0)) - 1)) / k, hy = (Y(1.2) - (py - 3)) / k, lean = pose.lean;
  c.save(); c.translate(1, -8); c.rotate(lean);                                                                                                   // from the hips up: leaning back against a fish, or into a cast
  R(-4, -10, 7, 10, '#ff2e93'); R(-4, -6, 7, 1, '#ffe14a'); R(-4, -3, 7, 1, '#ffe14a'); R(-4, -10, 1, 10, '#c81e70');                              // shirt
  R(-2, -15, 5, 5, '#d9a878'); R(2, -13, 1, 1, '#10121b'); R(-2, -11, 4, 1, '#b8845a');                                                            // head
  R(-6, -16, 13, 2, '#e9d9a8'); R(-3, -19, 7, 3, '#e9d9a8'); R(-3, -17, 7, 1, '#ff7a1a'); R(-6, -15, 13, 1, '#b8a070');                            // straw hat with a band
  c.restore();
  const sx = 1 + Math.sin(lean) * 8 + 2, sy = -8 - Math.cos(lean) * 8; c.strokeStyle = '#d9a878'; c.lineWidth = 2; c.beginPath(); c.moveTo(sx, sy); c.lineTo((sx + hx) / 2 + 1, (sy + hy) / 2 + 2); c.lineTo(hx, hy); c.stroke(); c.lineWidth = 1; R(hx - 1, hy - 1, 3, 3, '#d9a878'); // the arm, down to the rod butt
  c.restore();
}
const pose = { lean: 0 }, bubbles = [], confetti = [];
/** A burst of paper for a fish landed: more of it for a new kind. Picture only. */
export function celebrate(n) { for (let i = 0; i < n; i++) { const q = h32(i, confetti.length + n); confetti.push({ x: X0 + 10 + (q % 60), y: Y0 - 30 - (q >>> 6) % 20, vx: ((q >>> 10) % 200 - 60) / 2, vy: -40 - (q >>> 18) % 110, col: ['#ff2e93', '#19e3ff', '#ffe14a', '#5dff8a', '#ffffff', '#ff7a1a'][q % 6], age: 0 }); } }
// ---------------------------------------------------------------- far banks for the waters that are not the town reach (painted once each, over the racing game's bank)
const FAR = {};
function farLayer(kind) { if (FAR[kind]) return FAR[kind]; const cv = FAR[kind] = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const palm = (x, y, hgt, col) => { R(x, y - hgt, 2, hgt, '#3a2a1c'); for (let i = 0; i < 7; i++) { const a = -2.9 + i * 0.45, len = 7 + (h32(x, i) % 5); for (let k = 1; k < len; k++) R(x + Math.cos(a) * k, y - hgt + Math.sin(a) * k * 0.6 + k * k * 0.05, 2, 1, i % 2 ? col : '#2f8a56'); } };
  if (kind === 'hills') { // forested hills down to a red laterite shore, a dam wall far off
    for (let px = 0; px < W; px++) { const h0 = 56 + 10 * Math.sin(px * 0.011 + 2) + 6 * Math.sin(px * 0.031); R(px, FAR_Y - h0, 1, h0, '#5a7fa8'); }
    for (let px = 0; px < W; px++) { const h1 = 34 + 12 * Math.sin(px * 0.021) + 7 * Math.sin(px * 0.053 + 2), h2 = 20 + 9 * Math.sin(px * 0.034 + 1) + 5 * Math.sin(px * 0.09), h3 = 9 + 4 * Math.sin(px * 0.06 + 4) + 2 * Math.sin(px * 0.21);
      R(px, FAR_Y - h1, 1, h1, '#3f6a8a'); R(px, FAR_Y - h2, 1, h2, '#2f6a5a'); R(px, FAR_Y - h3, 1, h3, h32(px, 2) % 3 ? '#1f5a3a' : '#2a6e44'); if (h32(px, 5) % 5 === 0) R(px, FAR_Y - h3 - 2, 2, 2, '#2f8a56'); }
    R(0, FAR_Y - 2, W, 2, '#b8623a'); R(0, FAR_Y - 1, W, 1, '#e08a52'); R(330, FAR_Y - 13, 120, 11, '#8e949c'); R(330, FAR_Y - 13, 120, 1, '#c9ced6'); for (let i = 0; i < 8; i++) R(338 + i * 14, FAR_Y - 9, 6, 7, '#5a6068'); R(318, FAR_Y - 22, 6, 20, '#aab0b8'); R(317, FAR_Y - 24, 8, 2, '#ff2e93');
    for (let i = 0; i < 9; i++) { const x = 30 + i * 47 + h32(i, 6) % 20, y = FAR_Y + 4 + h32(i, 7) % 22, hg = 8 + h32(i, 8) % 9; R(x, y - hg, 1, hg, '#2a2018'); R(x - 2, y - hg + 3, 2, 1, '#2a2018'); R(x + 1, y - hg + 5, 3, 1, '#2a2018'); R(x - 1, y + 1, 3, 1, 'rgba(255,255,255,0.3)'); } }
  else if (kind === 'khlong') { // the other side of a narrow canal: stilt houses seen close, nipa palm, a footbridge
    R(0, FAR_Y - 46, W, 48, '#1c5a40'); for (let px = 0; px < W; px += 3) R(px, FAR_Y - 46 - h32(px, 1) % 9, 3, 10, h32(px, 2) % 2 ? '#1c5a40' : '#237050');
    for (let i = 0; i < 9; i++) palm(14 + i * 55 + h32(i, 3) % 16, FAR_Y - 8, 30 + h32(i, 4) % 14, '#3fb070');
    const cols = ['#ff2e93', '#19e3ff', '#ffe14a', '#ff7a1a', '#8a6cff'];
    for (let i = 0; i < 5; i++) { const x = 34 + i * 92, wv = 52 + h32(i, 5) % 14, y = FAR_Y - 30; for (let k = 0; k < 4; k++) R(x + 3 + k * ((wv - 8) / 3), y + 18, 2, 16, '#2a1d12');
      R(x, y, wv, 19, '#6b4a30'); for (let k = 0; k < wv; k += 4) R(x + k, y, 1, 19, '#573a24'); R(x - 4, y - 9, wv + 8, 9, cols[i]); R(x - 4, y - 9, wv + 8, 2, '#ffffff55'); R(x - 2, y - 12, wv + 4, 3, cols[i]); R(x + 8, y + 5, 9, 9, '#ffd98a'); R(x + wv - 18, y + 5, 9, 9, '#10121b'); R(x - 2, y + 18, wv + 4, 2, '#8a6c48');
      R(x + wv + 4, y + 10, 26, 1, '#e8e2c8'); for (let k = 0; k < 4; k++) R(x + wv + 6 + k * 6, y + 11, 4, 6, cols[(i + k + 1) % 5]); R(x + 20, y + 19, 2, 13, '#8a6c48'); R(x + 14, y + 31, 14, 2, '#8a6c48'); }
    R(0, FAR_Y + 1, W, 3, '#3a2a1c'); for (let px = 0; px < W; px += 2) if (h32(px, 9) % 3) R(px, FAR_Y - 3 - h32(px, 10) % 4, 1, 6, '#56b866');
    R(228, FAR_Y - 20, 96, 3, '#c9a25a'); R(228, FAR_Y - 27, 96, 1, '#c9a25a'); for (let k = 0; k < 9; k++) R(230 + k * 11, FAR_Y - 27, 1, 8, '#8a6c48'); R(232, FAR_Y - 18, 3, 26, '#4a3622'); R(318, FAR_Y - 18, 3, 26, '#4a3622');
    for (let px = 0; px < W; px++) { const q = h32(px, 12); if (q % 9 === 0) R(px, FAR_Y + 6 + (q >>> 6) % 30, 4 + (q >>> 12) % 3, 2, '#2f8a46'); if (q % 37 === 0) R(px + 1, FAR_Y + 4 + (q >>> 6) % 30, 2, 2, '#ff9ad0'); } }
  else if (kind === 'mekong') { // a wide river: far hills in haze, a long sandbar, black rock standing out of the water
    for (let px = 0; px < W; px++) { const h0 = 58 + 9 * Math.sin(px * 0.009) + 6 * Math.sin(px * 0.027 + 1); R(px, FAR_Y - h0, 1, h0, '#8aa2c4'); }
    for (let px = 0; px < W; px++) { const h1 = 26 + 9 * Math.sin(px * 0.013 + 1) + 5 * Math.sin(px * 0.041), h2 = 13 + 5 * Math.sin(px * 0.027 + 3) + 3 * Math.sin(px * 0.08), h3 = 5 + 2 * Math.sin(px * 0.05) + (h32(px, 3) % 2);
      R(px, FAR_Y - h1, 1, h1, '#6a8ab0'); R(px, FAR_Y - h2, 1, h2, '#4a7a8a'); R(px, FAR_Y - h3, 1, h3, h32(px, 2) % 3 ? '#2a6a4a' : '#347a56'); }
    R(60, FAR_Y - 3, 250, 3, '#e8d9a8'); R(80, FAR_Y - 4, 190, 1, '#f4ead0'); R(0, FAR_Y, W, 1, '#c9b888');
    for (let i = 0; i < 5; i++) { const x = 96 + i * 38; R(x, FAR_Y - 9, 2, 6, '#3a2a1c'); R(x - 4, FAR_Y - 11, 10, 2, ['#ff2e93', '#19e3ff', '#ffe14a'][i % 3]); }                                 // shelters on the sandbar
    for (let i = 0; i < 7; i++) { const x = 20 + i * 66 + h32(i, 6) % 30, y = FAR_Y + 6 + h32(i, 7) % 26, w = 8 + h32(i, 8) % 14; R(x, y - 4, w, 5, '#2f343c'); R(x + 2, y - 7, w - 5, 3, '#3f444c'); R(x + 2, y - 7, w - 5, 1, '#6a707a'); R(x - 2, y + 1, w + 4, 1, 'rgba(255,255,255,0.45)'); }
    for (let px = 0; px < W; px++) R(px, FAR_Y + 14 + Math.round(4 * Math.sin(px * 0.02)), 1, 26, 'rgba(150,110,60,0.20)'); }                                                                                 // the brown water of the one river beside the green of the other
  else if (kind === 'pond') { // the far side of a fishing pond: a row of thatched shelters, banana trees, a painted fence, the office
    R(0, FAR_Y - 30, W, 32, '#2a6e44'); for (let px = 0; px < W; px += 4) R(px, FAR_Y - 30 - h32(px, 1) % 7, 4, 8, h32(px, 2) % 2 ? '#2a6e44' : '#34804f');
    for (let i = 0; i < 12; i++) { const x = 8 + i * 41 + h32(i, 3) % 10; R(x, FAR_Y - 24, 2, 20, '#5a7a3a'); for (let k = 0; k < 5; k++) { const a = -2.6 + k * 0.5; for (let q = 2; q < 12; q++) R(x + Math.cos(a) * q, FAR_Y - 24 + Math.sin(a) * q * 0.7, 3, 2, k % 2 ? '#56b866' : '#7fd07a'); } }
    R(0, FAR_Y - 9, W, 8, '#e8e2c8'); for (let px = 0; px < W; px += 6) R(px, FAR_Y - 9, 1, 8, '#b8b29a'); R(0, FAR_Y - 9, W, 1, '#19e3ff'); R(0, FAR_Y - 2, W, 1, '#ff2e93');
    for (let i = 0; i < 6; i++) { const x = 18 + i * 78; R(x + 2, FAR_Y - 20, 2, 20, '#4a3622'); R(x + 34, FAR_Y - 20, 2, 20, '#4a3622'); R(x - 4, FAR_Y - 27, 46, 4, '#c9a25a'); R(x, FAR_Y - 31, 38, 4, '#d8b86a'); R(x + 6, FAR_Y - 34, 26, 3, '#c9a25a'); R(x, FAR_Y - 3, 38, 3, '#8a6c48'); if (i % 2 === 0) { R(x + 12, FAR_Y - 12, 5, 9, ['#ff2e93', '#19e3ff', '#ffe14a'][i % 3]); R(x + 13, FAR_Y - 16, 3, 4, '#d9a878'); R(x + 17, FAR_Y - 22, 1, 12, '#c9a25a'); } }
    R(392, FAR_Y - 44, 70, 42, '#ff7a1a'); R(388, FAR_Y - 50, 78, 7, '#10121b'); R(392, FAR_Y - 44, 70, 2, '#ffe14a'); R(400, FAR_Y - 36, 54, 12, '#10121b'); for (let k = 0; k < 6; k++) R(404 + k * 8, FAR_Y - 33, 5, 6, k % 2 ? '#ffe14a' : '#ff2e93'); R(420, FAR_Y - 20, 14, 18, '#573a24'); // the office, with its sign
    R(0, FAR_Y + 1, W, 2, '#8a7a5a'); }
  else if (kind === 'forest') { // a hill stream: the forest is the far bank, close enough to touch; boulders, a fall of white water
    R(0, 0, W, FAR_Y + 14, '#0f3a2a'); for (let px = 0; px < W; px += 2) { const q = h32(px, 1), hh = 70 + 14 * Math.sin(px * 0.02) + q % 9; R(px, FAR_Y - hh, 2, hh, q % 3 ? '#14503a' : '#1a6044'); }
    for (let i = 0; i < 26; i++) { const q = h32(i, 2), x = (i * 19 + q % 13) % W, tw = 3 + q % 3, th = 46 + (q >>> 4) % 34; R(x, FAR_Y + 6 - th, tw, th, '#2a2018'); R(x, FAR_Y + 6 - th, 1, th, '#4a3a2a');
      for (let k = 0; k < 16; k++) { const q2 = h32(i, 10 + k), lx = x - 13 + q2 % 28, ly = FAR_Y + 6 - th - 8 + (q2 >>> 6) % 22; R(lx, ly, 5 + q2 % 4, 3, ['#1f7a4a', '#2f9a5a', '#56b866', '#18603c'][(q2 >>> 10) % 4]); } }
    for (let i = 0; i < 9; i++) { const q = h32(i, 3), x = 10 + i * 53 + q % 20; for (let k = 0; k < 6; k++) { const a = -2.7 + k * 0.45; for (let d = 2; d < 11; d++) R(x + Math.cos(a) * d, FAR_Y + 4 + Math.sin(a) * d * 0.8, 2, 1, k % 2 ? '#56b866' : '#7fd07a'); } }   // ferns at the water's edge
    R(0, FAR_Y + 6, W, 10, '#2a2c2a'); for (let i = 0; i < 30; i++) { const q = h32(i, 4), x = (i * 17 + q % 11) % W, w = 9 + q % 16, hgt = 5 + (q >>> 5) % 9; R(x, FAR_Y + 14 - hgt, w, hgt, '#4a4e52'); R(x + 1, FAR_Y + 14 - hgt, w - 3, 1, '#8a9096'); R(x + 1, FAR_Y + 15 - hgt, 2, hgt - 3, '#6a7076'); if (q % 3 === 0) R(x + 2, FAR_Y + 13 - hgt, w - 6, 1, '#3f9a5a'); }
    R(300, FAR_Y - 40, 14, 56, '#cfe8f0'); R(303, FAR_Y - 40, 3, 56, '#ffffff'); R(309, FAR_Y - 34, 2, 50, '#9fd0e0'); R(294, FAR_Y + 12, 28, 4, 'rgba(255,255,255,0.7)');
    R(0, FAR_Y + 16, W, 1, 'rgba(255,255,255,0.35)'); }
  else if (kind === 'karst') { // a green river under limestone towers
    for (let px = 0; px < W; px++) { const h0 = 54 + 7 * Math.sin(px * 0.012 + 1) + 4 * Math.sin(px * 0.04); R(px, FAR_Y - h0, 1, h0, '#9ab2d0'); }                    // far hills in haze, hiding the town
    for (let i = 0; i < 8; i++) { const q = h32(i, 1), w = 30 + (q >>> 4) % 34, x = -10 + i * 64 + q % 22, hh = 50 + (q >>> 9) % 30, col = i % 2 ? '#5f7ea2' : '#7190b2', lit = i % 2 ? '#7d9abb' : '#8dabc8';
      for (let px = 0; px < w; px++) { const e = Math.min(px, w - 1 - px), round = e < 7 ? (7 - e) * (7 - e) * 0.35 : 0, top = Math.max(0, hh - round - (h32(i, 40 + (px >> 2)) % 4)); R(x + px, FAR_Y - top, 1, top, px < w * 0.4 ? lit : col); if (h32(i, 80 + (px >> 1)) % 6 === 0) R(x + px, FAR_Y - top + 6, 1, top * 0.55, '#4f6c90'); if (e > 3 && h32(px, i + 9) % 2 === 0) R(x + px, FAR_Y - top - 2, 2, 3, '#3f7a5a'); } }
    for (let px = 0; px < W; px++) { const h2 = 15 + 6 * Math.sin(px * 0.03 + 1) + 4 * Math.sin(px * 0.09), h3 = 7 + 3 * Math.sin(px * 0.07 + 2) + h32(px, 3) % 2; R(px, FAR_Y - h2, 1, h2, '#2a6a52'); R(px, FAR_Y - h3, 1, h3, h32(px, 4) % 3 ? '#1f5a3a' : '#2f7a4c'); }
    for (let i = 0; i < 7; i++) palm(24 + i * 68 + h32(i, 5) % 20, FAR_Y - 2, 16 + h32(i, 6) % 8, '#3fb070');
    R(150, FAR_Y - 8, 46, 6, '#8a6c48'); R(146, FAR_Y - 13, 54, 5, '#c9a25a'); R(150, FAR_Y - 2, 46, 2, '#5a4630'); R(158, FAR_Y - 7, 5, 4, '#ffd98a'); R(176, FAR_Y - 7, 5, 4, '#19e3ff'); // a raft house on the far side
    R(0, FAR_Y, W, 1, '#3a5a3a'); }
  else if (kind === 'swamp') { // peat swamp forest: pale trunks standing in black water, pandan and sealing-wax palm, no far shore to see
    R(0, FAR_Y - 70, W, 110, '#0c2a22'); for (let px = 0; px < W; px += 3) { const q = h32(px, 1); R(px, FAR_Y - 78 - q % 12, 3, 20, q % 2 ? '#124a34' : '#186040'); }
    for (let i = 0; i < 34; i++) { const q = h32(i, 2), x = (i * 15 + q % 11) % W, base = FAR_Y + 2 + (q >>> 5) % 36, th = 60 + (q >>> 10) % 40, tw = 2 + q % 3; R(x, base - th, tw, th, i % 3 ? '#8a8676' : '#b8b2a0'); R(x - 3, base - 3, tw + 6, 3, '#5a5648'); R(x - 5, base - 1, tw + 10, 1, '#5a5648'); R(x - 4, base, tw + 8, 1, 'rgba(255,255,255,0.18)');
      for (let k = 0; k < 7; k++) { const q2 = h32(i, 20 + k); R(x - 9 + q2 % 20, base - th - 6 + (q2 >>> 6) % 16, 6, 3, ['#1f7a4a', '#2f9a5a', '#18603c'][(q2 >>> 10) % 3]); } }
    for (let i = 0; i < 8; i++) { const x = 20 + i * 60 + h32(i, 3) % 24, y = FAR_Y + 6 + h32(i, 4) % 26; R(x, y - 16, 2, 16, '#d8342a'); for (let k = 0; k < 6; k++) { const a = -2.8 + k * 0.5; for (let d = 2; d < 10; d++) R(x + Math.cos(a) * d, y - 16 + Math.sin(a) * d * 0.7, 2, 1, '#3fb070'); } } // red sealing-wax palms
    for (let px = 0; px < W; px++) R(px, FAR_Y + 1, 1, 43, 'rgba(40,18,4,0.55)'); }
  else if (kind === 'delta') { // a tidal river: a wall of nipa palm, fish-trap stakes, a temple roof and a chimney far off
    for (let px = 0; px < W; px++) { const h0 = 52 + 3 * Math.sin(px * 0.015) + 2 * Math.sin(px * 0.05 + 1); R(px, FAR_Y - h0, 1, h0, '#a9bfd6'); const h1 = 24 + 4 * Math.sin(px * 0.02) + h32(px >> 1, 1) % 4; R(px, FAR_Y - h1, 1, h1, '#5f95a0'); const h2 = 13 + 3 * Math.sin(px * 0.05 + 2) + h32(px, 7) % 3; R(px, FAR_Y - h2, 1, h2, '#3a7a6a'); } // flat country: haze, a far tree line, mangrove
    R(210, FAR_Y - 34, 30, 22, '#e8e2c8'); R(204, FAR_Y - 40, 42, 7, '#ff7a1a'); R(212, FAR_Y - 46, 26, 6, '#d8342a'); R(223, FAR_Y - 56, 3, 10, '#ffe14a'); R(380, FAR_Y - 48, 5, 36, '#8e949c'); R(379, FAR_Y - 50, 7, 2, '#ff2e93');
    for (let i = 0; i < 60; i++) { const q = h32(i, 2), x = (i * 8 + q % 7) % W; for (let k = 0; k < 5; k++) { const a = -2.5 + k * 0.45, len = 12 + (q >>> 4) % 8; for (let d = 1; d < len; d++) R(x + Math.cos(a) * d * 0.7, FAR_Y - 1 + Math.sin(a) * d, 2, 1, (k + i) % 2 ? '#2f8a56' : '#1f6a44'); } }
    R(0, FAR_Y - 1, W, 2, '#4a3a2a'); for (let i = 0; i < 16; i++) { const x = 250 + i * 6; R(x, FAR_Y + 4, 1, 9 + (i % 3), '#2a2018'); } R(250, FAR_Y + 6, 92, 1, '#2a2018');
    for (let px = 0; px < W; px++) R(px, FAR_Y + 1, 1, 43, 'rgba(120,96,56,0.28)'); }
  return cv; }
function farLive(c, kind, t) { // the few things on a far bank that move
  if (kind === 'khlong') { const x = 150 + Math.round(Math.sin(t * 0.15) * 40); c.fillStyle = '#3a2418'; c.fillRect(x, FAR_Y + 12, 22, 2); c.fillStyle = '#e9d9a8'; c.fillRect(x + 8, FAR_Y + 4, 6, 2); c.fillStyle = '#19e3ff'; c.fillRect(x + 9, FAR_Y + 6, 4, 6); c.strokeStyle = '#c9a25a'; c.beginPath(); c.moveTo(x + 11, FAR_Y + 8); c.lineTo(x + 18 + Math.sin(t * 2) * 3, FAR_Y + 15); c.stroke(); } // someone paddling a sampan
  if (kind === 'hills' || kind === 'mekong') { for (let i = 0; i < 3; i++) { const x = ((t * 6 + i * 170) % (W + 40)) - 20, y = 30 + i * 9 + Math.sin(t + i) * 3, f = Math.sin(t * 6 + i) > 0 ? 1 : -1; c.fillStyle = '#f4f4f4'; c.fillRect(x, y, 3, 1); c.fillRect(x - 2, y - f, 2, 1); c.fillRect(x + 3, y - f, 2, 1); } }                            // egrets going over
  if (kind === 'pond') { for (let i = 0; i < 3; i++) { const x = 30 + i * 156, up = Math.sin(t * 0.5 + i * 2) > 0.9; c.strokeStyle = '#c9a25a'; c.beginPath(); c.moveTo(x + 5, FAR_Y - 10); c.lineTo(x + 20, FAR_Y - (up ? 26 : 16)); c.stroke(); } }
}
function longtail(c, x, y, t, loud) { x = Math.round(x); const bob = Math.round(Math.sin(t * 5 + x) * 1); y += bob; c.fillStyle = '#3a2418'; c.fillRect(x - 20, y, 34, 2); c.fillRect(x + 14, y - 1, 5, 1); c.fillRect(x + 19, y - 2, 4, 1); c.fillStyle = '#ff2e93'; c.fillRect(x - 18, y - 1, 30, 1); c.fillStyle = '#19e3ff'; c.fillRect(x - 6, y - 5, 12, 1); c.fillStyle = '#10121b'; c.fillRect(x - 5, y - 4, 1, 3); c.fillRect(x + 4, y - 4, 1, 3);
  c.fillStyle = '#555c66'; c.fillRect(x - 16, y - 3, 5, 2); c.fillStyle = '#e8d2b0'; c.fillRect(x - 10, y - 4, 2, 2); c.strokeStyle = '#8a8f98'; c.beginPath(); c.moveTo(x - 16, y - 2); c.lineTo(x - 36, y + 2); c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = 0; i < 6 + loud * 8; i++) { const q = h32(i, (t * 12) | 0); c.fillRect(x - 36 - (q % 14), y + 1 - ((q >>> 5) % 4), 1, 1); } c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x - 60, y + 3, 40, 1); }

// The hours of the day: the same passes the racing game makes over its finished frame (day recolours the sky, dawn brings mist, night multiplies down and adds its own lights).
let skyGrad = null;
function grade(ctx, v, light) {
  const w = todWeights(v.hour), t = v.t, SX = Math.round(W * 0.66), SY = FAR_Y - 42;
  if (w.day > 0.01) { if (!skyGrad) { skyGrad = ctx.createLinearGradient(0, 0, 0, FAR_Y); skyGrad.addColorStop(0, 'rgba(40,120,235,1)'); skyGrad.addColorStop(0.55, 'rgba(90,170,240,0.9)'); skyGrad.addColorStop(0.8, 'rgba(150,200,235,0.35)'); skyGrad.addColorStop(1, 'rgba(150,200,235,0)'); }
    ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = w.day; ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, W, FAR_Y); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.1 * w.day; ctx.fillStyle = '#cfe8ff'; ctx.fillRect(0, 0, W, H); }
  if (w.dawn > 0.01) { ctx.globalCompositeOperation = 'color'; ctx.globalAlpha = 0.55 * w.dawn; ctx.fillStyle = '#e88ab0'; ctx.fillRect(0, 0, W, FAR_Y - 40); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.8 * w.dawn; ctx.fillStyle = '#9aa6dc'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#ffc8d8'; for (let i = 0; i < 7; i++) { ctx.globalAlpha = 0.08 * w.dawn; ctx.fillRect(0, FAR_Y - 8 + i * 8 + Math.round(Math.sin(t * 0.4 + i) * 2), W, 6); } }                       // mist on the water
  if (w.night > 0.01) { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = w.night; ctx.fillStyle = '#3a4590'; ctx.fillRect(0, 0, W, Y0); ctx.fillStyle = '#5a66b0'; ctx.fillRect(0, Y0, W, H - Y0); ctx.globalCompositeOperation = 'lighter'; // under the surface the night is drawn less dark than it is, or there would be nothing to look at
    for (const [x, y, k] of STARS) { const tw = 0.45 + 0.4 * Math.sin(t * (1 + k * 0.3) + x); ctx.globalAlpha = w.night * tw; ctx.fillStyle = k === 0 ? '#ffd9a0' : '#dfe8ff'; ctx.fillRect(x, y * FAR_Y / 118 | 0, k < 2 ? 2 : 1, 1); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = w.night; ctx.fillStyle = 'rgba(190,210,255,0.16)'; ctx.beginPath(); ctx.arc(SX, SY, 22, 0, 6.3); ctx.fill(); ctx.fillStyle = '#eef3ff'; ctx.beginPath(); ctx.arc(SX, SY, 16, 0, 6.3); ctx.fill(); ctx.fillStyle = '#c9d3ee'; ctx.fillRect(SX - 7, SY - 5, 5, 3); ctx.fillRect(SX + 3, SY + 3, 6, 4); ctx.fillRect(SX - 2, SY + 8, 3, 2);
    ctx.globalCompositeOperation = 'lighter'; for (let y = FAR_Y + 2, i = 0; y < Y0 - 2; y += 2, i++) { const d = (y - FAR_Y) / (Y0 - FAR_Y), half = 3 + ((i * 7 + ((t * 4) | 0)) % 9) + d * 10; if ((i + ((t * 5) | 0)) % 3 === 0) continue; ctx.globalAlpha = w.night * (0.5 - d * 0.3); ctx.fillStyle = '#cfdcff'; ctx.fillRect(SX - half + ((i * 5) % 7) - 3, y, half * 2, 1); }
    if ((v.water.far || 'town') === 'town') scenery.drawNightLights(ctx, W, 6 + t * 0.02, t, FAR_Y, w.night); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (/hills|mekong|forest|karst|swamp|delta/.test(v.water.far || 'town') ? 0 : 26); i++) { const q = h32(i, 31), x = (i * 19 + q % 9) % W, y = FAR_Y - 9 - ((q >>> 5) % 22), col = ['#ffcf6a', '#ff9a4a', '#ff6fa8', '#8af0ff'][(q >>> 11) % 4], fl = 0.75 + 0.25 * Math.sin(t * 5 + i); ctx.globalAlpha = w.night * 0.2 * fl; ctx.fillStyle = col; ctx.fillRect(x - 2, y - 1, 6, 4); ctx.globalAlpha = w.night * fl; ctx.fillRect(x, y, 2, 2); ctx.globalAlpha = w.night * 0.3 * fl; ctx.fillRect(x + Math.round(Math.sin(t * 3 + i)), FAR_Y + 2 + ((q >>> 5) % 22 >> 2), 2, 5); } // lanterns along the bank
    { const k = clamp(PPM / 10, 1, 3), lx = Math.round(X(0)) - 1 - 11 * k, ly = Y(0.5) - 3 - 9 * k; ctx.fillStyle = '#ffd98a'; for (let r = 5; r >= 1; r--) { ctx.globalAlpha = w.night * 0.055; ctx.beginPath(); ctx.arc(lx, ly, r * 7 * k, 0, 6.3); ctx.fill(); } ctx.globalAlpha = w.night * (0.85 + 0.15 * Math.sin(t * 9)); ctx.fillStyle = '#fff3c0'; ctx.fillRect(lx - k, ly - k, 2 * k, 3 * k); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#2a2018'; ctx.fillRect(lx - k, ly - 2 * k, 2 * k, k); ctx.fillRect(lx - k, ly + 2 * k, 2 * k, k); ctx.globalCompositeOperation = 'lighter'; }                                                              // a lamp on the pier
    for (let i = 0; i < 10; i++) { const fx = (i * 97 + Math.sin(t * 0.7 + i) * 8) % W, fy = Y0 - 14 - ((i * 37) % 30) + Math.sin(t * 1.1 + i * 2) * 4; ctx.globalAlpha = w.night * Math.max(0, Math.sin(t * 2 + i * 1.7)); ctx.fillStyle = '#d8ff6a'; ctx.fillRect(Math.round(fx), Math.round(fy), 1, 1); } }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  for (let i = confetti.length - 1; i >= 0; i--) { const q = confetti[i], d = v.dt || 0.016; q.age += d; q.vy += 160 * d; q.x += q.vx * d + Math.sin(q.age * 9 + i) * 0.4; q.y += q.vy * d; if (q.age > 2.2 || q.y > H) { confetti.splice(i, 1); continue; } ctx.fillStyle = q.col; ctx.fillRect(q.x | 0, q.y | 0, 2, (i + ((q.age * 8) | 0)) % 2 + 1); }
  if (v.env.weather !== 'clear') { const k = v.env.weather === 'rain' ? 1 : 0.45; ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#808890'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#8a94aa'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    if (v.env.weather === 'rain') { ctx.fillStyle = '#cfe0ff'; for (let i = 0; i < 200; i++) { const sp = 300 + (i % 7) * 40, x = (((i * 73.3 - t * (100 + v.env.wind * 14)) % (W + 60)) + W + 60) % (W + 60) - 30, y = ((i * 41.7 + t * sp) % (Y0 + 20)) - 10; ctx.globalAlpha = 0.4 + 0.25 * (i % 3) / 2; ctx.fillRect(Math.round(x), Math.round(y), 1, 4); }
      for (let i = 0; i < 40; i++) { const q = h32(i, (t * 8) | 0); ctx.globalAlpha = 0.5; ctx.fillRect(q % W, FAR_Y + 3 + (q >>> 9) % (Y0 - FAR_Y - 2), 3, 1); } } ctx.globalAlpha = 1; }
}
