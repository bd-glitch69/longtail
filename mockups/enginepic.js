// THE ENGINE, AS IT REALLY IS: the picture in the workshop and in free-build. The art bench (artbench/) puts an engine together out of painted pieces; this turns a boat into the order for one, keeps the
// result, and turns the turbo's wheel, the pulleys and belts and the flywheel by what the engine is doing. It reads the boat and never writes to it: nothing here can make her faster or slower.
import { drawShelfRadio, shelfKey } from './radio.js';
import { assemble, FLOOR } from '../artbench/assemble.js';
import { newRotor, stepRotor } from '../artbench/compressor.js';
import { coasting, stepDrives } from '../artbench/drives.js';
import { cleanText, KEYS, keyOf } from '../artbench/kit.js';
import { inferEngineId, inferGearboxId, inferTurboId } from '../src/audio-profiles.js';
import { recipeOf, whole } from '../src/engine-mods.js';
import { isDiesel } from '../src/cycle.js';

// ---- what each engine looks like until somebody paints it. The block takes the boat's engine colour, the tank her hull's, the name plate and the hoses her stripe and trim; the rest is the engine's own character.
// old: how hard a life it has had, 0 to 1. piece: which rocker cover. @ stands for the trim colour.
const SKIN = {
  pump: { kind: 'matte', exhaust: 'rust', fly: 'rust', fit: 'cast', old: 0.55 }, tiller: { exhaust: 'rust', own: 'paint@', old: 0.4 }, scooter: { cover: 'chrome', exhaust: 'chrome', own: 'paint@', old: 0.1 }, twin: { exhaust: 'black', cover: 'cast', old: 0.3 },
  kei: { exhaust: 'cast', old: 0.35 }, tractor: { kind: 'matte', exhaust: 'rust', fly: 'rust', fit: 'cast', old: 0.6 }, two6: { cover: 'anodised@', exhaust: 'burnt', piece: 'cover-ribbed' }, taxi: { cover: 'cast', exhaust: 'rust', old: 0.5 },
  pickup: { exhaust: 'cast', old: 0.4 }, four: { cover: 'chrome', exhaust: 'burnt', piece: 'cover-finned' }, rally: { cover: 'paint@', exhaust: 'rainbow', head: 'steel', piece: 'cover-twincam' }, moto: { kind: 'anodised', cover: 'black', exhaust: 'rainbow', head: 'steel', piece: 'cover-ribbed' },
  boxer: { cover: 'steel', exhaust: 'cast', own: 'cast', piece: 'cover-finned', old: 0.2 }, rotary: { exhaust: 'burnt', own: 'steel', head: 'steel' }, truck: { exhaust: 'chrome', old: 0.3 }, six: { cover: 'chrome', exhaust: 'burnt', intake: 'chrome', piece: 'cover-finned' },
  v6: { cover: 'black', exhaust: 'steel', old: 0.15 }, flat6: { cover: 'black', exhaust: 'burnt', own: 'steel', piece: 'cover-finned' }, bus: { kind: 'matte', exhaust: 'cast', old: 0.45 }, v8: { cover: 'chrome', exhaust: 'chrome', intake: 'chrome', piece: 'cover-finned' },
  v10: { exhaust: 'chrome', old: 0.35 }, banshee: { kind: 'matte', exhaust: 'burnt', cover: 'cast', fly: 'rust', fit: 'cast', old: 0.5 }, f1: { kind: 'anodised', cover: 'black', exhaust: 'rainbow', head: 'steel', fit: 'anodised@', piece: 'cover-ribbed' }, v12: { cover: 'brass', exhaust: 'chrome', piece: 'cover-carved' },
};
/** Every kind of forced air in the shop: which drawing, and what it is made of. */
const AIR = {
  small: ['small', 'cast', 'rust'], leaf: ['small', 'paint#ff7a1a', 'black', 'turbo-leaf'], big: ['big', 'cast', 'rust'], twin: ['big', 'anodised#3a7bd5', 'burnt', 'turbo-twin'], vnt: ['big', 'steel', 'burnt', 'turbo-vnt'], marine: ['big', 'paint#2f6d56', 'brass', 'turbo-marine'], rice: ['big', 'paint#f0ece0', 'chrome', 'turbo-rice'],
  jet: ['big', 'chrome', 'rainbow', 'turbo-jet'], compound: ['compound', 'steel', 'burnt'], charger: ['charger', 'chrome', 'cast'], screw: ['charger', 'anodised#8a5cff', 'cast', 'turbo-screw'], nitrous: ['nitrous', 'chrome', 'cast'],
};
const METAL = { ship: 'rust', alloy: 'steel', billet: 'chrome', mag: 'matte#b8a878' };
const colour = (c, or) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : or), light = (c) => parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11;
/** As much of her name as fits on the plate: all of it, or the words that do, or her number. */
function plateText(name, number, room) { const t = cleanText(String(name || '').replace(/ \*$/, ''), 40).trim(), most = Math.min(16, Math.floor((room + 1) / 4)); if (t.length <= most) return t;
  let s = ''; for (const w of t.split(/\s+/)) { if ((s ? s + ' ' + w : w).length > most) break; s = s ? s + ' ' + w : w; } return s || cleanText(number, most) || t.slice(0, most); }

/** What goes on a radial's cowl: her number, or a name short enough to go on whole. */
const cowlText = (name, number) => { const n = cleanText(String(number || ''), 4).trim(), t = cleanText(String(name || '').replace(/ \*$/, ''), 40).trim(); return n || (t.length <= 6 ? t : ''); };

/** The order for a picture, from a boat: what the art bench calls a look. */
export function lookOf(spec) {
  const id = recipeOf(spec.engineId) ? spec.engineId : inferEngineId(spec), mods = spec.mods && typeof spec.mods === 'object' ? spec.mods : null, m = whole(id, mods), liv = spec.livery || {}, k = SKIN[id] || {};
  const paint = colour(liv.engine, '#6a7078'), trim = colour(liv.trim, '#ffe14a'), stripe = colour(liv.stripe, '#19e3ff'), hull = colour(liv.hull, '#ff2e93'), f = (v) => v && v.replace('@', trim);
  const air = AIR[spec.boostBar > 0.01 || spec.turboId === 'nitrous' ? inferTurboId(spec) : 'none'], old = Math.min(1, (k.old || 0) + Math.round((spec.startDamage || 0) * 4) / 4 * 0.6), gear = inferGearboxId(spec);
  const wide = m.lay === 'rotor' ? m.n * 52 : m.lay === 'flat' ? Math.max(2, Math.ceil(m.n / 2)) * 44 : m.lay === 'radial' ? 0 : (m.lay === 'w' ? Math.ceil(m.n / 4) : m.lay === 'vee' ? Math.ceil(m.n / 2) : m.n) * (isDiesel(m.kind) ? Math.min(2, m.n) / m.n : 1) * 48;
  const dress = { block: (k.kind || 'paint') + paint, head: METAL[m.mat] || k.head || 'cast', cover: f(k.cover) || (k.kind || 'paint') + paint, exhaust: k.exhaust || 'steel', intake: k.intake || 'steel', fly: k.fly || 'cast', own: f(k.own) || (k.kind || 'paint') + paint, fit: f(k.fit) || 'steel', trim: 'brass',
    plate: 'paint' + stripe, tank: (old > 0.35 ? 'matte' : 'paint') + hull, text: m.lay === 'radial' ? cowlText(spec.name, liv.number) : wide ? plateText(spec.name, liv.number, wide - 14) : '', ink: '',
    hoses: { boost: { kind: old > 0.35 ? 'rubber' : 'silicone', colour: trim, end: 'clamp' }, water: { kind: old > 0.2 ? 'rubber' : 'silicone', colour: trim, end: 'clamp', r: 4 }, lead: { kind: 'lead', colour: old > 0.2 ? '#24262e' : trim, r: 1.3 } } };
  if (m.lay === 'radial') dress.cowl = dress.cone = dress.tank; // dressed in the boat's own colours
  if (k.piece && !(mods && (mods.head === 'multi' || mods.head === 'desmo')) && !isDiesel(m.kind)) dress.coverPiece = k.piece;
  { const plate = /finned|carved/.test(dress.coverPiece || '') || m.lay === 'flat', on = plate ? dress.plate : m.lay === 'rotor' ? dress.block : dress.cowl || dress.cover, c = on.split('#')[1]; dress.ink = (c ? light('#' + c) > 125 : /steel|chrome|brass/.test(on)) ? '#14161e' : '#ffffff'; } // letters that can be read on whatever they are painted on
  if (m.blower) dress.blower = 'cast'; // the one it came with, whatever else is bolted on
  if (air) { dress.turbo = air[1]; dress.turboHot = air[2]; dress.turboWheel = 'steel'; }
  if (old) dress.wear = { oil: old * 0.7, dust: old * 0.35, rust: old * 0.45, chips: old * 0.45 };
  return { id, mods, turbo: air ? air[0] : 'none', ...(air && air[3] ? { turboPiece: air[3] } : null), intercooler: !!(spec.extras && spec.extras.intercooler), gearbox: gear === 'direct' ? '' : gear, seed: 3, dress };
}

// ---- the painted pieces, fetched once
const where = (f) => new URL('../artbench/pieces/' + f, import.meta.url).href;
let pieces = null, failed = false, asked = null;
/** Some browsers shift a picture's colours by a hair when a page reads them back, so that it cannot recognise the machine. The key colours have to be exact, or that part stops taking paint: put them back. */
function exact(d) { const near = new Map(), all = [...KEYS.keys()].map((c) => [c >> 16, (c >> 8) & 255, c & 255]);
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i + 3] = d[i + 3] < 128 ? 0 : 255; if (keyOf(d[i], d[i + 1], d[i + 2])) continue; const h = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    if (!near.has(h)) near.set(h, all.find((c) => Math.abs(c[0] - d[i]) < 3 && Math.abs(c[1] - d[i + 1]) < 3 && Math.abs(c[2] - d[i + 2]) < 3) || null); const c = near.get(h); if (c) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; } }
  return d; }
function load() {
  if (asked) return; asked = (async () => { const list = await (await fetch(where('pieces.json'))).json(), P = {};
    await Promise.all(Object.entries(list).map(async ([k, v]) => { const im = new Image(); im.src = where(k + '.png'); await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); P[k] = Object.assign({ w: im.width, h: im.height, d: exact(x.getImageData(0, 0, im.width, im.height).data) }, v); }));
    pieces = P; })().catch((e) => { console.warn('the engine pictures did not load:', e); failed = true; });
}

/** The painted pieces, once they are here; null if they will not come. */
export const piecesReady = () => { load(); return asked.then(() => pieces); };

// ---- the picture itself. Putting an engine together takes a moment, so it is done once for each engine and paint, and only when the choosing has stopped; after that only the wheel is drawn again.
const kept = new Map();
function built(key, look) {
  if (kept.has(key)) { const e = kept.get(key); kept.delete(key); kept.set(key, e); return e; }
  let e = null; try { const sh = assemble(look, pieces), img = new ImageData(sh.w, sh.h); img.data.set(sh.d); sh.d = img.data; let x0 = sh.w, x1 = -1, y0 = sh.h, y1 = -1; for (let y = 0; y < sh.h; y++) for (let x = 0; x < sh.w; x++) if (sh.d[(y * sh.w + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const art = document.createElement('canvas'); art.width = sh.w; art.height = sh.h; art.getContext('2d').putImageData(img, 0, 0); if (x1 >= 0) e = { sh, img, art, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, rotor: newRotor(), big: null, bigK: 0 }; } catch (er) { console.warn('this engine could not be drawn:', er); }
  kept.set(key, e); while (kept.size > 6) kept.delete(kept.keys().next().value); return e;
}
const KEY = 'longtail.bigengine';
export class EnginePic {
  constructor() { this.key = ''; this.next = ''; this.since = 0; this.e = null; this.cv = null; this.looked = -1e9; this.last = 0; this.t = 0; this.done = 0; this.took = 0; }
  /** live: { on, rpm, throttle, boost, blown }, and in the exhaust shop quick (draw every change at once) and hold (do not move the engine about while somebody has hold of it). Called for every picture the screen draws. */
  frame(cv, spec, live) {
    if (!cv || !cv.isConnected || !spec || !cv.offsetWidth) return; load(); const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now;
    const said = failed ? 'The engine pictures did not load. Reload the page to try again.' : pieces ? '' : 'Fetching the spanners…', note = cv.nextElementSibling; if (note && note.textContent !== said) note.textContent = said; if (!pieces) return;
    if (live.quick || !(now - this.looked < 120)) { this.looked = now; const look = lookOf(spec), key = JSON.stringify(look); if (key !== this.next) { this.next = key; this.want = look; this.since = now; } }
    let fresh = this.cv !== cv; this.cv = cv; if (this.next !== this.key && (!this.key || (live.quick ? now - this.done > this.took * 1.4 : now - this.since > 120))) { this.key = this.next; const e = built(this.key, this.want); this.done = performance.now(); this.took = this.done - now; if (e && this.e && e !== this.e) Object.assign(e.rotor, this.e.rotor); this.e = e; fresh = true; }
    const e = this.e, dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.max(40, Math.round(cv.clientWidth * dpr)), H = Math.max(40, Math.round(cv.clientHeight * dpr)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; fresh = true; this.view = null; }
    const c = cv.getContext('2d'); if (!e) { if (fresh) c.clearRect(0, 0, W, H); return; }
    // the wheel, by the engine's own revs, throttle and boost
    const runs = live.on && !live.blown && live.rpm > 0, sp = e.rotor.speed; let turned = false, swung = false;
    if (e.sh.wheels && e.sh.wheels.length && (runs || sp > 0.0005)) { stepRotor(e.sh, e.rotor, { rpm: runs ? live.rpm : 0, throttle: live.throttle, boost: live.boost || 0, stalled: !runs, blown: false }, spec, dt); const a = e.art.getContext('2d'); for (const w of e.sh.wheels) a.putImageData(e.img, 0, 0, w.x - w.r, w.y - w.r, 2 * w.r + 1, 2 * w.r + 1); turned = true; }
    if (e.sh.drives && (runs || coasting(e.rotor)) && stepDrives(e.sh, e.rotor, { rpm: runs ? live.rpm : 0, throttle: live.throttle }, spec, dt)) { const a = e.art.getContext('2d'); for (const w of e.sh.drives) a.putImageData(e.img, 0, 0, w.x, w.y, w.w, w.h); swung = true; }
    const shelf = !live.quick && W > 230 * dpr && H > 170 * dpr ? shelfKey() : ''; if (shelf !== this.shelf) { this.shelf = shelf; fresh = true; } const still = !!live.hold && !!this.view; if (still !== !!this.still) { this.still = still; fresh = true; } if (!fresh && !turned && !swung && !runs && !this.shook && !this.gliding) return;
    // as large as there is room for. Pixels are first drawn whole and then brought to size, so they stay even
    const room = 10 * dpr; let s = still ? this.view.s : Math.min((W - room * 2) / e.w, (H - room * 2) / e.h, 2.6 * dpr);
    const low = e.sh.floor || FLOOR, foot = low - e.y0, side = e.sh.drive[0] - e.x0; let crank = still ? this.view.crank : (W - e.w * s) / 2 + side * s, ground = still ? this.view.floor : Math.min((H - e.h * s) * 0.6, H - e.h * s - room) + foot * s;
    this.gliding = false; if (live.quick && !still && this.view) { const v = this.view, g = 1 - Math.exp(-14 * dt), far = Math.max(Math.abs(s - v.s) * Math.max(e.w, e.h), Math.abs(crank - v.crank), Math.abs(ground - v.floor)); if (far > 1.5) { this.gliding = true; s = v.s + (s - v.s) * g; crank = v.crank + (crank - v.crank) * g; ground = v.floor + (ground - v.floor) * g; } } // a new size is walked to, not jumped to
    const K = Math.min(4, Math.ceil(s - 0.02)); let from = e.art, q = 1;
    if (s > 1 && K > 1) { if (e.bigK !== K) { e.big = document.createElement('canvas'); e.big.width = e.w * K; e.big.height = e.h * K; e.bigK = K; e.bigNew = true; } const b = e.big.getContext('2d'); b.imageSmoothingEnabled = false;
      if (e.bigNew) { b.clearRect(0, 0, e.big.width, e.big.height); b.drawImage(e.art, e.x0, e.y0, e.w, e.h, 0, 0, e.w * K, e.h * K); e.bigNew = false; } else { if (swung) for (const w of e.sh.drives) { const x = (w.x - e.x0) * K, y = (w.y - e.y0) * K; b.clearRect(x, y, w.w * K, w.h * K); b.drawImage(e.art, w.x, w.y, w.w, w.h, x, y, w.w * K, w.h * K); } if (turned) for (const w of e.sh.wheels) { const n = 2 * w.r + 1; b.drawImage(e.art, w.x - w.r, w.y - w.r, n, n, (w.x - w.r - e.x0) * K, (w.y - w.r - e.y0) * K, n * K, n * K); } } from = e.big; q = K; }
    this.t += dt; const f = runs ? Math.min(1.1, live.rpm / Math.max(1000, spec.redline)) : 0, amp = runs ? (0.35 + 0.35 * f) * Math.max(1, s) : 0, dx = amp * 0.6 * Math.sin(this.t * (31 + 60 * f)), dy = amp * Math.sin(this.t * (43 + 90 * f)); this.shook = runs; // it trembles on its mounts
    const ew = e.w * s, eh = e.h * s, X = crank - side * s, Y = ground - foot * s, floor = Math.round(ground);
    this.view = { s, X, Y, x0: e.x0, y0: e.y0, crank, floor: ground }; // where the drawing is on the screen, for a hand that wants to take hold of it
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.fillStyle = '#ffffff07'; const g = Math.round(16 * dpr); for (let y = floor % g; y < floor; y += g) c.fillRect(0, y, W, 1); for (let x = (W / 2) % g; x < W; x += g) c.fillRect(Math.round(x), 0, 1, floor);
    c.fillStyle = '#4a3726'; c.fillRect(0, floor, W, Math.max(2, Math.round(3 * dpr))); c.fillStyle = '#2a1f17'; c.fillRect(0, floor + Math.max(2, Math.round(3 * dpr)), W, H - floor); // the bench it stands on
    if (shelf) drawShelfRadio(c, W, Math.max(1, Math.round(Math.min(W / 190, 2.4 * dpr)))); c.setTransform(1, 0, 0, 1, 0, 0); // and what is playing over it
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; if (q > 1) c.drawImage(from, 0, 0, from.width, from.height, X + dx, Y + dy, ew, eh); else c.drawImage(from, e.x0, e.y0, e.w, e.h, X + dx, Y + dy, ew, eh);
  }
}
const isBig = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
/** The engine's place beside the graph. Press it and it has the whole width; press again and the graph is back. */
export const enginePlace = (id) => `<button type="button" class="eng-pic" data-engpic aria-label="Your engine. Press to make it larger or smaller" title="Your engine, live. Press to make it larger or smaller"><canvas id="${id}"></canvas><span class="mut sec-txt"></span></button>`;
export const engineBig = () => (isBig() ? ' big' : '');
export function wireEngine(host) { const b = host.querySelector('[data-engpic]'); if (b) b.onclick = () => { const big = b.parentElement.classList.toggle('big'); try { localStorage.setItem(KEY, big ? '1' : '0'); } catch (e) { /* only for this visit */ } }; }
