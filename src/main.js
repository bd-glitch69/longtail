// The game shell: garage, race loop, HUD, telemetry. The simulation (sim.js) knows nothing about any of this.
import { createRace, stepRace, buildBoat, torqueNA, topOf, holds, propLoad, DT, DEG, stateHash, dunked, START } from './sim.js';
import { DRIVE, tell } from './dyno.js';
import { blank, PRESETS, PARAMS, HINTS, cleanLivery, liveryEditor, liveryInput, HAIR_NAMES } from './presets.js';
import { ENGINE_PROFILES, TURBO_PROFILES, inferEngineId, inferTurboId } from './audio-profiles.js';
import { initCareerUI } from './careerui.js';
import { initOnlineUI } from './mpui.js';
import { wreckWater, buildSpec, TABLES, EXTRAS, GEARBOXES, rangeFor } from './career.js';
import { cleanMods, spinOf } from './engine-mods.js';
import { fireWords } from './cycle.js';
import { airAt } from './audio-feed.js';
import { drawFrame, drawBoatLocal, stepParticles, clearParticles, burst, todName, W, LANE_Z } from './render.js';

const $ = (id) => document.getElementById(id);
const ctx = $('c').getContext('2d');
let scenery = null, audio = null;
import('./scenery.js').then((m) => { scenery = m; }).catch((e) => console.warn('scenery', e));
import('./audio.js').then((m) => { audio = m.createAudio(); }).catch((e) => console.warn('audio', e));

const clone = (o) => JSON.parse(JSON.stringify(o));
const S = { spec: clone(PRESETS[1]), opp: 'diesel', distance: 200, chop: 1, wind: 0, hour: 17.6, race: null, cam: { x: 0, ppm: 9 }, paused: false, slow: 1, raceNo: 0, seed: 1,
  press: false, tele: false, forces: false, camMode: 0, best: {}, muted: false, fps: 60, simMs: 0, inGarage: true, shake: 0, lastRT: null };
try { const sv = JSON.parse(localStorage.getItem('longtail.v1') || 'null'); if (sv && sv.spec && sv.spec.livery) Object.assign(S, { spec: Object.assign(clone(PRESETS[1]), sv.spec), opp: sv.opp, distance: sv.distance, chop: sv.chop, wind: sv.wind || 0, hour: sv.hour === undefined ? 17.6 : sv.hour, structural: !!sv.structural }); } catch (e) { /* fresh start */ }
const save = () => { try { localStorage.setItem('longtail.v1', JSON.stringify({ spec: S.spec, opp: S.opp, distance: S.distance, chop: S.chop, wind: S.wind, hour: S.hour, structural: !!S.structural })); } catch (e) { /* private mode */ } };

// ---------------------------------------------------------------- garage
function buildGarage() {
  $('presets').innerHTML = PRESETS.map((p, i) => `<button data-p="${i}" class="${i >= 3 ? 'pk' : ''}">${i + 1}. ${p.name}</button>`).join('') + '<button id="dice" class="alt">ROLL THE DICE</button>';
  $('presets').onclick = (e) => { const i = e.target.dataset.p; if (e.target.id === 'dice') { rollDice(); return; } if (i === undefined) return; S.spec = clone(PRESETS[i]); syncSliders(); refresh(); };
  $('sliders').innerHTML = PARAMS.map(([k, label, min, max, step, unit]) => `<div class="row" title="${HINTS[k] || ''}"><label for="s_${k}">${label}</label><input id="s_${k}" data-k="${k}" autocomplete="off" type="range" min="${min}" max="${max}" step="${step}"><output id="o_${k}"></output></div>`).join('')
    + `<div class="row"><label for="s_lim">Rev limiter fitted</label><input id="s_lim" type="checkbox" style="width:auto;justify-self:start"><output></output></div>`;
  if ($('s_engid')) {
    $('s_engid').innerHTML = Object.entries(ENGINE_PROFILES).map(([id, p]) => `<option value="${id}">${p.name} (${p.cyl}-cyl${fireWords(p) ? ' ' + fireWords(p) : ''})</option>`).join('');
    $('s_engid').onchange = () => {
      const id = $('s_engid').value;
      fitPart('engine', id);
    };
  }
  if ($('s_tbid')) {
    $('s_tbid').innerHTML = Object.entries(TURBO_PROFILES).map(([id, p]) => `<option value="${id}">${p.name}</option>`).join('');
    $('s_tbid').onchange = () => {
      fitPart('turbo', $('s_tbid').value);
    };
  }
  for (const kind of ['hull', 'shaft', 'gearbox', 'prop']) { $('p_' + kind).innerHTML = '<option value="">as built</option>' + Object.entries(TABLES[kind]).map(([id, p]) => `<option value="${id}" title="${(p.note || '').replace(/"/g, '&quot;')}">${p.name}</option>`).join(''); $('p_' + kind).onchange = () => { if ($('p_' + kind).value) fitPart(kind, $('p_' + kind).value); }; }
  $('p_extras').innerHTML = Object.entries(EXTRAS).filter(([id]) => id !== 'limiter').map(([id, x]) => `<label title="${(x.note || '').replace(/"/g, '&quot;')}" style="cursor:pointer"><input type="checkbox" data-x="${id}" style="width:auto"> ${x.name}</label>`).join('');
  $('p_extras').onchange = (e) => { const id = e.target.dataset.x; if (!id) return; fitExtra(id, e.target.checked); };
  $('lib_save').onclick = saveBoat; $('lib_load').onclick = () => loadBoat($('lib_pick').value); $('lib_del').onclick = () => deleteBoat($('lib_pick').value);
  wireDynoAudition('da', () => S.spec, () => $('dyno'));
  $('sliders').oninput = (e) => { const k = e.target.dataset.k; if (k) { S.spec[k] = +e.target.value; S.spec.name = S.spec.name.replace(/ \*$/, '') + ' *'; } else S.spec.limiter = $('s_lim').checked; syncPreviewAudioSpec(); refresh(); };
  fillLibrary();
  $('opp').value = S.opp; if (!$('opp').value) { S.opp = 'diesel'; $('opp').value = S.opp; } $('opp').onchange = () => { S.opp = $('opp').value; save(); };
  $('dist').value = S.distance; $('dist').onchange = () => { S.distance = +$('dist').value; save(); };
  if ($('struct')) { $('struct').checked = !!S.structural; $('struct').onchange = () => { S.structural = $('struct').checked; save(); }; }
  $('chop').value = S.chop; $('chop').oninput = () => { S.chop = +$('chop').value; $('chopv').textContent = S.chop; save(); }; $('chopv').textContent = S.chop;
  $('race').onclick = () => { S.meet = null; showGarage(false); startRace(false); };
  $('tocareer').onclick = () => { if (S.shell) { location.href = 'mockups/app.html'; return; } showGarage(false); S.mode = 'career'; showGarage(true); };
  $('hour').value = S.hour; $('hour').onchange = () => { S.hour = +$('hour').value; save(); };
  $('wind').value = S.wind; $('wind').oninput = () => { S.wind = +$('wind').value; $('windv').textContent = S.wind + ' m/s'; save(); }; $('windv').textContent = S.wind + ' m/s';
  const livEv = (e) => { const r = liveryInput(S.spec.livery, e.target); if (r === 'rebuild') $('livbox').innerHTML = liveryEditor(S.spec.livery); if (r) refresh(); };
  $('livbox').addEventListener('input', livEv); $('livbox').addEventListener('click', (e) => { if (e.target.dataset.scheme !== undefined) livEv(e); });
  $('bname').oninput = () => { S.spec.name = clean($('bname').value) || 'Nameless'; refresh(true); };
  syncSliders(); refresh();
}
// ---- the sandbox fits any part in the game, and keeps the boats you build
// A part is fitted by building the boat the career would build from these six parts and taking over the numbers that part decides.
// Whatever the sliders had been moved to for those numbers is replaced; every other slider stays where it was.
const PART_ID = { hull: 'hullId', engine: 'engineId', turbo: 'turboId', shaft: 'shaftId', gearbox: 'gearboxId', prop: 'propId' };
const OWNS = { hull: ['hullLength', 'hullMass', 'beam', 'hullMat', 'hullId'], shaft: ['shaftCd', 'coreD', 'coreS', 'tubeD', 'tubeK', 'tubeS', 'tubeE', 'tubeRho', 'shaftId'], prop: ['propBlades', 'propS', 'propTf', 'propInertia', 'propId'],
  engine: ['engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'limiter', 'strength', 'diesel', 'engineId', 'spoolRpm'], turbo: ['boostBar', 'turboLag', 'turboId'], gearbox: ['gearboxId'] };
function fitPart(kind, id) {
  if (kind === 'engine') delete S.spec.mods; /* what was done to the old engine stays with it (src/engine-mods.js) */
  const s = S.spec, x = s.extras || {}, has = (k, d) => (TABLES[k][s[PART_ID[k]]] ? s[PART_ID[k]] : d), r2 = (v) => +v.toFixed(2);
  const c = Object.assign({ name: s.name, hull: has('hull', 'racer'), engine: inferEngineId(s), turbo: inferTurboId(s), shaft: has('shaft', 'tube'), gearbox: has('gearbox', 'direct'), prop: has('prop', 'brass'), driver: 'lek', xp: {}, engDmg: {}, livery: s.livery, limiter: !!s.limiter,
    tune: { enginePos: s.enginePos, shaftLength: s.shaftLength, shaftAngle: s.shaftAngle, propDiameter: s.propDiameter, propPitch: s.propPitch, gearRatio: s.gearRatio || 1 } }, x);
  const oldBox = GEARBOXES[c.gearbox].mass, hadBoost = s.boostBar > 0, oldProp = s.propInertia === undefined ? TABLES.prop[kind === 'prop' ? id : c.prop].inertia : s.propInertia; c[kind] = id;
  const b = buildSpec(c); for (const k of OWNS[kind]) if (b[k] !== undefined) s[k] = b[k];
  if (kind === 'turbo') { s.spoolRpm = Math.round(TABLES.turbo[id].spool * s.redline / 100) * 100; s.engineMass += (s.boostBar > 0 ? 12 : 0) - (hadBoost ? 12 : 0); }   // a turbo weighs 12 kg, as in the career
  if (kind === 'gearbox') { const g = GEARBOXES[id]; s.gearRatio = Math.max(g.gMin, Math.min(g.gMax, s.gearRatio || 1)); s.engineMass += g.mass - oldBox; }
  if (kind === 'prop') s.inertia = r2(Math.max(0.05, s.inertia + TABLES.prop[id].inertia - oldProp));                                   // the propeller's own flywheel effect goes with it
  s.name = s.name.replace(/ \*$/, '') + ' *'; syncSliders(); syncPreviewAudioSpec(); refresh(true);
}
/** A workshop extra, on or off: the same change the career makes, applied to whatever the sliders say now. */
function fitExtra(id, on) {
  const s = S.spec, f = (k, m, d = 2) => { s[k] = +(on ? s[k] * m : s[k] / m).toFixed(d); };
  s.extras = Object.assign({}, s.extras, { [id]: on });
  if (id === 'forged') s.strength = +(s.strength + (on ? 0.8 : -0.8)).toFixed(2); else if (id === 'studs') s.strength = +(s.strength + (on ? 0.4 : -0.4)).toFixed(2);
  else if (id === 'intercooler') { f('boostBar', 1.12); f('turboLag', 0.75, 3); } else if (id === 'strip') f('hullMass', 0.85, 0); else if (id === 'dryice') f('engineMass', 0.91, 0); else if (id === 'flywheel') f('inertia', 0.6, 3);
  s.name = s.name.replace(/ \*$/, '') + ' *'; syncSliders(); syncPreviewAudioSpec(); refresh(true);
}
const BOATS_KEY = 'longtail.boats.v1';
function boats() { try { const l = JSON.parse(localStorage.getItem(BOATS_KEY) || '[]'); return Array.isArray(l) ? l.filter((b) => b && b.spec && b.spec.livery && typeof b.name === 'string') : []; } catch (e) { return []; } }
function fillLibrary() {
  const l = boats(), was = $('lib_pick').value;
  $('lib_pick').innerHTML = l.length ? l.map((b) => `<option value="${b.name}">${b.name}</option>`).join('') : '<option value="">no boats saved yet</option>'; if (was && l.some((b) => b.name === was)) $('lib_pick').value = was;
  $('lib_load').disabled = $('lib_del').disabled = !l.length;
  $('opp').innerHTML = '<optgroup label="The river\'s boats">' + PRESETS.map((p) => `<option value="${p.key}">${p.name}</option>`).join('') + '</optgroup><optgroup label="Yours"><option value="mirror">A copy of the boat you are building</option>' + l.map((b) => `<option value="mine:${b.name}">${b.name}</option>`).join('') + '</optgroup>';
  $('opp').value = S.opp; if (!$('opp').value) { S.opp = 'diesel'; $('opp').value = S.opp; }
}
function saveBoat() {
  const name = clean(S.spec.name.replace(/ \*$/, '')) || 'Nameless', l = boats(), i = l.findIndex((b) => b.name === name);
  if (PRESETS.some((p) => p.name === name)) { flashLib('Give it a name of its own first.'); $('bname').focus(); return; }
  S.spec.name = name; const rec = { name, spec: clone(S.spec) }; if (i >= 0) l[i] = rec; else l.push(rec);
  try { localStorage.setItem(BOATS_KEY, JSON.stringify(l)); } catch (e) { flashLib('No room to save.'); return; }
  fillLibrary(); $('lib_pick').value = name; $('bname').value = name; save(); refresh(true); flashLib(i >= 0 ? `Saved over "${name}".` : `Saved "${name}". It is in the opponent list too.`);
}
function loadBoat(name) { const b = boats().find((q) => q.name === name); if (!b) return; S.spec = Object.assign(clone(PRESETS[1]), clone(b.spec)); syncSliders(); syncPreviewAudioSpec(); refresh(); flashLib(`Loaded "${name}".`); }
function deleteBoat(name) { if (!name || !confirm(`Delete "${name}"?`)) return; try { localStorage.setItem(BOATS_KEY, JSON.stringify(boats().filter((b) => b.name !== name))); } catch (e) { /* */ } if (S.opp === 'mine:' + name) S.opp = 'diesel'; fillLibrary(); save(); }
function flashLib(t) { $('blurb').textContent = t; }
function rollDice() { // an arbitrary machine from the middle of the slider ranges
  const r = (a, b, d = 2) => +(a + Math.random() * (b - a)).toFixed(d), s = S.spec;
  Object.assign(s, { name: ['Mad Carp', 'Tuk-Tuk Missile', 'Uncle Lek Regrets', 'River Ghost', 'Durian Express', 'Som Tam Rocket'][Math.floor(Math.random() * 6)], blurb: 'Rolled on the dice. Nobody has tested this.',
    hullLength: r(5.5, 11), hullMass: r(40, 140, 0), beam: r(0.8, 1.4), enginePos: r(0.05, 0.5), engineKw: r(60, 600, 0), engineMass: r(90, 280, 0), redline: Math.round(r(3000, 10000, 0) / 100) * 100, inertia: r(0.08, 0.6), strength: r(1.5, 4, 1),
    boostBar: Math.random() < 0.4 ? 0 : r(0.5, 3, 1), turboLag: r(0.3, 1.8, 1), limiter: Math.random() < 0.6, propPitch: r(0.2, 0.6), propDiameter: r(0.17, 0.32), shaftAngle: r(4, 16, 0), shaftLength: r(2.4, 4.5, 1), gearRatio: 1,
    driverMass: r(45, 110, 0), skill: r(0.2, 1), reckless: r(0.2, 1), steady: r(0.1, 1), care: r(0, 1), diesel: Math.random() < 0.4 });
  s.peakTorqueRpm = Math.round(s.redline * r(0.5, 0.8) / 100) * 100; s.spoolRpm = Math.round(s.redline * r(0.4, 0.65) / 100) * 100;
  const cols = ['#ff2e93', '#19e3ff', '#ffe14a', '#ff7a1a', '#b6ff1a', '#f2f2f2', '#16161c', '#8a5cff', '#2e6fb5', '#e8452c'], pick = () => cols[Math.floor(Math.random() * cols.length)];
  s.livery = cleanLivery({ hull: pick(), stripe: pick(), trim: pick(), engine: pick(), helmet: pick(), hairCol: pick(), hairStyle: Object.keys(HAIR_NAMES)[Math.floor(Math.random() * 6)], hairLen: 0.3 + Math.random() * 1.6, hairWild: Math.random(), noHelmet: Math.random() < 0.4, pattern: ['darts', 'none', 'checks', 'flames', 'bands', 'scales', 'eye'][Math.floor(Math.random() * 7)], number: Math.random() < 0.5 ? String(1 + Math.floor(Math.random() * 99)) : '', garlands: Math.floor(Math.random() * 10) });
  syncSliders(); refresh();
}
function syncSliders() {
  for (const [k] of PARAMS) { if (S.spec[k] === undefined) S.spec[k] = blank(k); $('s_' + k).value = S.spec[k]; }
  $('s_lim').checked = !!S.spec.limiter;
  if ($('s_engid')) $('s_engid').value = inferEngineId(S.spec);
  if (!S.spec.turboId) S.spec.turboId = inferTurboId(S.spec); /* a label only: the simulation reads the numbers, not the name */
  if ($('s_tbid')) $('s_tbid').value = S.spec.turboId;
  { const off = S.spec.turboId === 'none'; /* no turbo fitted: nothing to make boost with, so those three sliders are locked until one is picked */
    for (const k of ['boostBar', 'turboLag', 'spoolRpm']) { const el = $('s_' + k); if (el) { el.disabled = off; el.closest('.row').style.opacity = off ? 0.4 : ''; el.closest('.row').title = off ? 'Fit a turbo first (Parts, above).' : ''; } } }
  for (const kind of ['hull', 'shaft', 'gearbox', 'prop']) if ($('p_' + kind)) $('p_' + kind).value = TABLES[kind][S.spec[PART_ID[kind]]] ? S.spec[PART_ID[kind]] : '';
  if ($('p_extras')) for (const el of $('p_extras').querySelectorAll('input')) el.checked = !!(S.spec.extras && S.spec.extras[el.dataset.x]);
  $('livbox').innerHTML = liveryEditor(S.spec.livery); $('bname').value = S.spec.name;
}
function describe(s) { // settle the boat on flat water to read its static trim
  let rest = null;
  try { rest = createRace({ specs: [s, s], distance: 100, seed: 1, chop: 0 }).boats[0]; if (rest.status) rest.th = Math.max(-0.5, Math.min(0.5, rest.th)); } catch (e) { console.warn(e); }
  const M = s.hullMass + s.engineMass + s.driverMass, kw = s.engineKw * (1 + 0.85 * s.boostBar), warn = [];
  if (rest) { if (rest.status) warn.push('at rest: ' + rest.status); if (rest.restPitch / DEG > 6) warn.push('sits very bow-high'); if (rest.restPitch / DEG < -3) warn.push('sits bow-down'); }
  if (s.startDamage > 0.02) warn.push('engine already worn ' + (s.startDamage * 100).toFixed(0) + '%');
  return { rest, text: `All-up mass ${M.toFixed(0)} kg   peak ${kw.toFixed(0)} kW (${(kw / M * 1000).toFixed(0)} kW/t)\n`
    + (rest ? `Static trim ${(rest.restPitch / DEG).toFixed(1)} deg   CG ${((rest.cgx + rest.L / 2) / rest.L * 100).toFixed(0)}% from stern\n` : '')
    + `Prop: no-slip speed at redline ${(s.propPitch * s.redline / 60 / (s.gearRatio || 1) * 3.6).toFixed(0)} km/h` + (warn.length ? '\n! ' + warn.join('\n! ') : '') };
}
function drawPreview(canvas, s, rest) { // from the same parts the race draws
  if (rest === undefined) rest = describe(s).rest;
  const b = rest || buildBoat(s, 0); if (s.livery) cleanLivery(s.livery);
  PV.canvas = canvas; PV.s = s; PV.b = b; PV.pitch = rest ? rest.restPitch : 0; paintPreview();
}
const PV = {};
function paintPreview() { // also called on a timer, with a gusting breeze, so the hair in the editor moves
  const { canvas, s, b } = PV; if (!canvas || !canvas.isConnected) return;
  const pc = canvas.getContext('2d'), ppm = Math.min(22, 300 / (b.L + 4.5)), t = performance.now() / 1000, breeze = 5 + 5 * Math.sin(t * 0.8) + 3 * Math.sin(t * 2.3);
  if (b.spec !== s) b.spec = Object.assign({}, b.spec, { livery: s.livery });
  pc.imageSmoothingEnabled = false; pc.clearRect(0, 0, 320, 110);
  pc.save(); pc.translate(160 + 1.2 * ppm, 68); pc.scale(ppm, -ppm); pc.rotate(PV.pitch); pc.translate(0, -0.12);
  drawBoatLocal(pc, b, ppm, t, { th: PV.pitch, vy: 0, alpha: s.shaftAngle * DEG, lean: 0, rpm: 0, speed: Math.max(0, breeze) }); pc.restore();
  pc.fillStyle = 'rgba(23,81,63,0.7)'; pc.fillRect(0, 68, 320, 42);
}
setInterval(() => { const g = $('garage'), k = $('career'); if ((g && g.classList.contains('on')) || (k && k.classList.contains('on'))) paintPreview(); }, 50);
function hiRes(canvas, cssH) { // size a graph's backing store to the screen's real pixels; draw in CSS pixels
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1)), w = Math.max(200, Math.round(canvas.clientWidth || canvas.parentElement.clientWidth || 320));
  canvas.style.height = cssH + 'px'; canvas.style.imageRendering = 'auto';
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(cssH * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(cssH * dpr); }
  const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.imageSmoothingEnabled = true; c.lineJoin = 'round'; c.lineCap = 'round';
  return { c, W: w, H: cssH };
}
const GFONT = '11px ui-monospace, Menlo, Consolas, monospace';
DRIVE.soon = true; let dynoSeen = null; tell(() => { if (dynoSeen && dynoSeen[0].isConnected) drawDyno(...dynoSeen); }); // a new engine's own curve is worked out between frames, and the graph drawn again
function drawDyno(canvas, s) { dynoSeen = [canvas, s]; // engine torque against what the propeller asks for: where they cross is where the engine sits
  const { c, W: Wd, H: Hd } = hiRes(canvas, 210), b = buildBoat(s, 0), rmax = s.redline * 1.2, o = { thrust: 0, Q: 0, J: 0 };
  const L = 40, R = 10, T = 66, B = 32, pw = Wd - L - R, ph = Hd - T - B;
  const eng = (rpm, boost) => torqueNA(b, rpm) * (1 + 0.85 * boost), tmax = Math.max(50, topOf(b) * (1 + 0.85 * s.boostBar) * 1.2), X = (rpm) => L + rpm / rmax * pw, Y = (t) => T + ph - Math.min(1, Math.max(0, t / tmax)) * ph;
  c.fillStyle = '#0b0d14'; c.fillRect(0, 0, Wd, Hd); c.font = GFONT; c.textBaseline = 'alphabetic';
  // grid and axes
  const tstep = [10, 20, 50, 100, 200, 500, 1000, 2000].find((q) => tmax / q <= 5) || 5000, rstep = rmax > 7000 ? 2000 : 1000;
  c.lineWidth = 1; c.strokeStyle = '#1d2333'; c.fillStyle = '#7d879c'; c.beginPath();
  for (let t = 0; t <= tmax; t += tstep) { const y = Math.round(Y(t)) + 0.5; c.moveTo(L, y); c.lineTo(L + pw, y); } for (let r = 0; r <= rmax; r += rstep) { const x = Math.round(X(r)) + 0.5; c.moveTo(x, T); c.lineTo(x, T + ph); } c.stroke();
  c.textAlign = 'right'; for (let t = 0; t <= tmax; t += tstep) c.fillText(String(t), L - 5, Y(t) + 4);
  c.textAlign = 'center'; for (let r = rstep; r <= rmax; r += rstep) c.fillText(String(r / 1000), X(r), T + ph + 13); c.fillText('rpm x1000', L + pw / 2, Hd - 4); c.textAlign = 'right'; c.fillText('N m', L - 5, T - 8); c.textAlign = 'left';
  c.fillStyle = 'rgba(255,46,74,0.10)'; c.fillRect(X(s.redline), T, L + pw - X(s.redline), ph); c.strokeStyle = '#c2364a'; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(X(s.redline), T); c.lineTo(X(s.redline), T + ph); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#c2364a'; c.textAlign = 'right'; c.fillText('redline ' + s.redline + (spinOf(s.engineId) > 1 ? ' (engine ' + Math.round(s.redline * spinOf(s.engineId)) + ')' : ''), X(s.redline) - 4, T + 11); c.textAlign = 'left';
  const plot = (f, col, w) => { c.save(); c.beginPath(); c.rect(L, T - 1, pw, ph + 2); c.clip(); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let x = 0; x <= pw; x += 1) { const rpm = x / pw * rmax, v = f(rpm), y = T + ph - Math.max(0, v / tmax) * ph; if (x === 0) c.moveTo(L + x, y); else c.lineTo(L + x, y); } c.stroke(); c.restore(); };
  if (s.boostBar > 0) plot((r) => eng(r, 0), '#7b8794', 1.5);
  plot((r) => eng(r, s.boostBar), '#ffe14a', 2.2);
  plot((r) => propLoad(s, r, 0, o).Q, '#ff2e93', 2); plot((r) => propLoad(s, r, 20, o).Q, '#19e3ff', 2);
  let sit = 0, sit2 = 0; for (let r = 500; r < rmax; r += 25) { if (!sit && propLoad(s, r, 0, o).Q > eng(r, s.boostBar)) sit = r; if (!sit2 && propLoad(s, r, 20, o).Q > eng(r, s.boostBar)) sit2 = r; }
  for (const [r, col] of [[sit, '#ff2e93'], [sit2, '#19e3ff']]) if (r) { c.fillStyle = '#0b0d14'; c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.arc(X(r), Y(eng(r, s.boostBar)), 4, 0, 6.3); c.fill(); c.stroke(); }
  // Live dyno audition RPM dot
  if (DYNO.on && DYNO.canvas === canvas) {
    const rx = X(Math.min(rmax, DYNO.rpm)), ry = Y(Math.max(0, DYNO.torque));
    c.strokeStyle = 'rgba(255,225,74,0.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(rx, T); c.lineTo(rx, T + ph); c.stroke();
    c.fillStyle = DYNO.cut ? '#ff2e2e' : '#ffe14a'; c.strokeStyle = '#ffffff'; c.lineWidth = 2;
    c.beginPath(); c.arc(rx, ry, 5.5, 0, 6.3); c.fill(); c.stroke();
    c.fillStyle = '#ffe14a'; c.textAlign = 'right';
    c.fillText(`${Math.round(DYNO.rpm)} rpm${DYNO.boost > 0.05 ? '  ' + DYNO.boost.toFixed(2) + ' bar' : ''}${DYNO.pulling ? '  [PULL]' : ''}`, L + pw - 2, T + 24);
    c.textAlign = 'left';
  }
  const key = (y, col, text) => { c.fillStyle = col; c.fillRect(8, y - 7, 14, 3); c.fillText(text, 28, y); };
  key(14, '#ffe14a', 'engine torque' + (s.boostBar > 0 ? ' at full boost (grey: off boost)' : ''));
  key(28, '#ff2e93', 'prop load at rest' + (sit ? ': holds it to ' + sit + ' rpm' : ': engine runs away'));
  key(42, '#19e3ff', 'prop load at 72 km/h' + (sit2 ? ': ' + sit2 + ' rpm' : ': past the redline'));
}
function refresh(keepName) {
  const s = S.spec; if (!keepName && document.activeElement !== $('bname')) $('bname').value = s.name;
  for (const [k, , , , step, unit] of PARAMS) $('o_' + k).textContent = (+s[k]).toFixed(step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0) + (unit ? ' ' + unit : '');
  $('blurb').textContent = s.name + ': ' + (s.blurb || '');
  const d = describe(s); $('stats').textContent = d.text; drawPreview($('preview'), s, d.rest); drawDyno($('dyno'), s); challengeBanner();
  save();
}
// ---------------------------------------------------------------- Live Dyno Audition (uses real sim.js torque/prop curves)
const DYNO = { on: false, wot: false, pulling: false, pullT: 0, rpm: 850, boost: 0, thr: 0.08, torque: 0, cut: false, spec: null, canvas: null, getSpec: null, getCanvas: null, boat: null, timer: null };
const DYNO_PL = { thrust: 0, Q: 0, J: 0 };

function openAudioBench(spec) {
  try {
    if (spec) localStorage.setItem('longtail.bench.spec', JSON.stringify(spec));
  } catch (e) { /* ignore */ }
  window.open('bench.html', '_blank');
}

function stopDynoAudition() {
  DYNO.on = false; DYNO.wot = false; DYNO.pulling = false;
  if (DYNO.timer) { clearInterval(DYNO.timer); DYNO.timer = null; }
  if (audio) audio.stopPreview();
  for (const p of ['da', 'cda']) {
    const t = $(p + '_toggle'), r = $(p + '_rev'), pl = $(p + '_pull');
    if (t) { t.textContent = 'START ENGINE'; t.classList.remove('on'); }
    if (r) r.disabled = true;
    if (pl) { pl.disabled = true; pl.classList.remove('on'); }
  }
  if (DYNO.canvas && DYNO.canvas.isConnected && DYNO.spec) drawDyno(DYNO.canvas, DYNO.spec);
}

function syncPreviewAudioSpec() {
  if (!DYNO.on || !DYNO.getSpec) return;
  DYNO.spec = DYNO.getSpec();
  DYNO.boat = buildBoat(DYNO.spec, 0);
  if (audio) audio.updatePreview(null, DYNO.spec);
}

function stepDynoAudition() {
  if (!DYNO.on || !DYNO.spec) return;
  const s = DYNO.spec, b = DYNO.boat || (DYNO.boat = buildBoat(s, 0));
  const subSteps = 6, dt = 1 / 240; // ~25 ms timer -> 6 ticks of 240 Hz
  let lastLoad = 0, lastQ = 0, lastOverboost = 0, lastCut = false;
  for (let i = 0; i < subSteps; i++) {
    let thrT = 0.08, loaded = false, va = 0;
    if (DYNO.pulling) {
      DYNO.pullT += dt;
      if (DYNO.pullT < 0.45) { thrT = 0.08; loaded = true; }
      else if (DYNO.pullT < 4.2) { thrT = 1.0; loaded = true; va = Math.min(24, (DYNO.pullT - 0.45) * 6.5); }
      else if (DYNO.pullT < 5.4) { thrT = 0.0; loaded = false; }
      else { DYNO.pulling = false; thrT = 0.08; const pl = document.querySelector('#da_pull,#cda_pull'); if (pl) pl.classList.remove('on'); }
    } else if (DYNO.wot) {
      thrT = 1.0;
    }
    DYNO.thr += (thrT - DYNO.thr) * 0.14;
    const cut = !!(s.limiter && DYNO.rpm > s.redline);
    const thr = cut ? 0 : DYNO.thr;
    const fric = b.Tpk * (0.05 + 0.09 * DYNO.rpm / s.redline);
    if (s.boostBar > 0) {
      const flow = DYNO.rpm * (0.35 + 0.65 * thr);
      const tg = Math.max(0, Math.min(1, (flow - 0.55 * s.spoolRpm) / (0.55 * s.spoolRpm))) * (0.15 + 0.85 * thr) * s.boostBar;
      const tau = tg > DYNO.boost ? Math.max(0.05, s.turboLag) : 0.2 * s.turboLag + 0.05;
      DYNO.boost += (tg - DYNO.boost) * dt / tau;
    } else DYNO.boost = 0;
    const tNA = torqueNA(b, DYNO.rpm);
    const tGross = tNA * (1 + 0.85 * DYNO.boost) * thr;
    let Te = tGross - fric;
    if (DYNO.rpm < 850) Te += Math.min(b.Tpk * 0.6, (850 - DYNO.rpm) * 0.4);
    const qProp = loaded ? propLoad(s, DYNO.rpm, va, DYNO_PL).Q * 0.62 : 0;
    DYNO.rpm = Math.max(550, Math.min(s.redline * 1.15, DYNO.rpm + (Te - qProp) / Math.max(0.03, s.inertia) * dt * 60 / (Math.PI * 2)));
    lastLoad = Math.min(1.5, qProp / Math.max(1, tNA * (1 + 0.85 * DYNO.boost)));
    lastQ = Te; lastCut = cut;
    lastOverboost = Math.max(0, tGross / Math.max(1, holds(b)));
  }
  DYNO.torque = Math.max(0, lastQ); DYNO.cut = lastCut;
  if (audio) {
    audio.updatePreview({
      rpm: DYNO.rpm, throttle: DYNO.thr, boost: s.boostBar > 0 ? DYNO.boost / s.boostBar : 0,
      load: lastLoad, torque: lastQ, speed: DYNO.pulling ? 18 : 0,
      immersion: DYNO.pulling ? 0.92 : 0.0, wetLen: 0, shaftDrag: 0,
      dmg: s.startDamage || 0, overboost: lastOverboost, cut: lastCut,
      launched: DYNO.pulling, blown: false, stalled: false, crashed: false, slow: 1,
    }, s);
  }
  if (DYNO.getCanvas) DYNO.canvas = DYNO.getCanvas();
  if (DYNO.canvas && DYNO.canvas.isConnected) drawDyno(DYNO.canvas, s);
}

function wireDynoAudition(prefix, getSpec, getCanvas) {
  const tg = $(prefix + '_toggle'), rv = $(prefix + '_rev'), pl = $(prefix + '_pull'), bn = $(prefix + '_bench');
  if (!tg) return;
  tg.onclick = () => {
    if (DYNO.on && DYNO.getSpec === getSpec) { stopDynoAudition(); return; }
    stopDynoAudition();
    DYNO.on = true; DYNO.getSpec = getSpec; DYNO.getCanvas = getCanvas;
    DYNO.spec = getSpec(); DYNO.canvas = getCanvas(); DYNO.boat = buildBoat(DYNO.spec, 0);
    DYNO.rpm = 850; DYNO.boost = 0; DYNO.thr = 0.08; DYNO.pulling = false; DYNO.wot = false;
    if (audio) audio.startPreview(DYNO.spec);
    tg.textContent = 'STOP ENGINE'; tg.classList.add('on');
    if (rv) rv.disabled = false;
    if (pl) pl.disabled = false;
    DYNO.timer = setInterval(stepDynoAudition, 25);
  };
  if (rv) {
    const down = (e) => { e.preventDefault(); DYNO.pulling = false; DYNO.wot = true; if (pl) pl.classList.remove('on'); };
    const up = () => { DYNO.wot = false; };
    rv.onpointerdown = down; rv.onpointerup = up; rv.onpointerleave = up; rv.onpointercancel = up;
  }
  if (pl) pl.onclick = () => { DYNO.pulling = !DYNO.pulling; DYNO.pullT = 0; DYNO.rpm = 900; DYNO.boost = 0; pl.classList.toggle('on', DYNO.pulling); };
  if (bn) bn.onclick = () => { stopDynoAudition(); openAudioBench(getSpec()); };
}

function showGarage(on) { // "garage" = whichever home screen the current mode has
  if (on && S.meet && S.meet.online) { stopDynoAudition(); S.meet = null; S.inGarage = true; S.paused = true; career.hide(); $('garage').classList.remove('on'); document.body.classList.remove('meet'); online.show(); return; } /* an online race goes back to the online screen */
  if (on) online.hide();
  if (!on) stopDynoAudition();
  S.inGarage = on; S.paused = on;
  if (S.mode === 'career') { $('garage').classList.remove('on'); if (on) career.show(); else career.hide(); }
  else { career.hide(); $('garage').classList.toggle('on', on); if (on) refresh(); }
}

// ---------------------------------------------------------------- async challenges: a run packed into a link, no server
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (t) => JSON.parse(decodeURIComponent(escape(atob(t.replace(/-/g, '+').replace(/_/g, '/')))));
function readChallenge() {
  try { const m = location.hash.match(/c=([A-Za-z0-9_-]+)/); if (!m) return null; const c = dec(m[1]);
    if (c && c.v === 1 && c.spec && typeof c.spec.hullLength === 'number' && c.spec.livery) { { const m = TABLES.engine[c.spec.engineId] && cleanMods(c.spec.engineId, c.spec.mods); if (m) c.spec.mods = m; else delete c.spec.mods; } for (const [k, , a, b] of PARAMS) { const [min, max] = rangeFor(c.spec, k, a, b); c.spec[k] = Math.max(min, Math.min(max, +c.spec[k] || (k === 'shaftCd' ? 0.6 : min))); } c.spec.name = clean(c.spec.name) || 'Nameless'; c.by = clean(c.by) || 'A stranger'; cleanLivery(c.spec.livery);
      if (c.spec.engineId && !ENGINE_PROFILES[c.spec.engineId]) delete c.spec.engineId;
      if (c.spec.turboId && !TURBO_PROFILES[c.spec.turboId]) delete c.spec.turboId;
      delete c.spec.heat; // the old garage has no engine heat
      c.spec.limiter = !!c.spec.limiter; c.spec.diesel = !!c.spec.diesel; c.d = Math.max(50, Math.min(1600, +c.d || 200)); c.chop = Math.max(0, Math.min(4, +c.chop || 0)); c.wind = Math.max(-10, Math.min(20, +c.wind || 0)); c.seed = (+c.seed || 1) >>> 0; c.rt = Math.max(-1, Math.min(5, +c.rt || 0.3)); c.et = +c.et || null; c.p = +c.p || 1; return c; } } catch (e) { console.warn('bad challenge link', e); }
  return null;
}
function challengeLink(r) { // your boat, the river and your reaction: enough for anyone to re-run you
  const b = r.boats[0], R = r.result.boats[0], spec = clone(b.spec); delete spec.blurb; delete spec.startDamage;
  return location.origin + location.pathname + '#c=' + enc({ v: 1, p: START, by: S.handle || 'A stranger', spec, d: r.distance, chop: r.opts.chop, wind: r.opts.wind || 0, seed: r.seed, rt: b.launched ? Math.floor(b.rt * 1e5) / 1e5 : 0.3, et: R.et, total: R.total, status: R.status });
}
function challengeBanner() {
  const c = S.challenge, el = $('chal'); if (!el) return;
  if (!c) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = `<b>CHALLENGE from ${esc(c.by)}</b>: beat "${esc(c.spec.name)}" over ${c.d} m (river chop ${c.chop}, headwind ${c.wind} m/s). They ran ${c.et ? c.et.toFixed(3) + ' s' : 'a ' + esc(String(c.status))} with a ${(+c.rt).toFixed(3)} s reaction.
    <small>Their boat is simulated again in the far lane from their parts, their driver and their reaction, on the same river.</small><br><button id="chgo" class="pk">ACCEPT WITH THIS BOAT</button> <button id="chtake" class="alt">LOAD THEIR BOAT INTO MY GARAGE</button> <button id="chno">DISMISS</button>`;
  $('chgo').onclick = () => { S.meet = { specs: [clone(S.spec), clone(c.spec)], distance: c.d, chop: c.chop, wind: c.wind, seed: c.seed, dunk: dunked(c.p) ? [false, true] : undefined, aiRT: c.rt, challenge: c, rival: { name: c.by } }; S.inGarage = false; S.paused = false; $('garage').classList.remove('on'); startRace('meet'); };
  $('chtake').onclick = () => { S.spec = clone(c.spec); S.spec.blurb = 'Copied from ' + c.by + "'s challenge."; syncSliders(); refresh(); };
  $('chno').onclick = () => { S.challenge = null; history.replaceState(null, '', location.pathname); challengeBanner(); };
}
const clean = (t) => String(t || '').replace(/[^A-Za-z0-9 _.,!?()\-\u0E00-\u0E7F]/g, '').slice(0, 24); // names travel in links and are shown on screen
const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ---------------------------------------------------------------- race
function oppSpec() { if (String(S.opp).startsWith('mine:')) { const b = boats().find((q) => 'mine:' + q.name === S.opp); if (b) return Object.assign(clone(PRESETS[2]), clone(b.spec)); } if (S.opp === 'mirror') { const o = clone(S.spec); o.name = 'Mirror ' + o.name; return o; } return clone(PRESETS.find((p) => p.key === S.opp) || PRESETS[2]); }
function startRace(sameSeed, replayTick) {
  stopDynoAudition();
  S.replaying = replayTick !== undefined && replayTick !== null;
  const m = S.meet;
  if (m && !m.challenge && !m.test && !S.replaying && sameSeed !== 'meet') return; // a career race is run once
  if (m) S.seed = m.seed; else if (!sameSeed) { S.raceNo++; S.seed = (Date.now() & 0xffff) + S.raceNo * 7919; }
  S.race = createRace({ dunk: m ? m.dunk : undefined, specs: S.replaying ? S.lastSpecs : m ? clone(m.specs) : [clone(S.spec), oppSpec()], distance: m ? m.distance : S.distance, seed: S.seed, chop: m ? m.chop : S.chop, wind: m ? m.wind : S.wind, structural: S.replaying ? S.lastStructural : m ? !!m.structural : !!S.structural, aiRT: m && m.aiRT !== undefined ? m.aiRT : undefined, playerRT: m && m.watch && !S.replaying ? m.watchRT : undefined, playerLaunchTick: S.replaying ? replayTick : undefined });
  S.fin = [null, null]; S.lastOpts = S.race.opts; S.slowFin = null; $('msg').classList.remove('low');
  S.lastSpecs = S.race.opts.specs; S.lastStructural = !!S.race.opts.structural; S.log = [[], []]; S.slamCd = 0; S.creakCd = 0; S.diag = [{}, {}].map(() => ({ n: 0, bog: 0, lim: 0, out: 0, vent: 0, lift: 0, lag: 0, over: 0, flat: 0, air: 0, rev: 0, sd: 0, td: 0 }));
  document.body.classList.toggle('meet', !!m && !m.challenge && !m.test);
  if (m) flash(m.test ? 'TEST RUN' : m.watch ? (m.title || 'UNDERCARD: WATCH') : 'v ' + String(m.rival.name).toUpperCase(), 1500);
  S.cam.x = 2; S.cam.ppm = 9; S.press = false; S.paused = false; clearParticles(); $('result').style.display = 'none'; $('msg').textContent = ''; S.launchTick = null;
  if (audio) audio.event('stage');
}
function pressLaunch() { if (audio) audio.resume(); if (S.inGarage || !S.race || S.replaying) return; if (S.race.result || (S.meet && S.meet.watch)) return; S.press = true; }

function handleEvents(r) {
  for (const e of r.events) {
    if (e.type === 'amber') audio && audio.event('amber');
    else if (e.type === 'green') { audio && audio.event('green'); flash('GO!', 500); }
    else if (e.type === 'foul') { audio && audio.event('foul'); if (e.boat === 0) flash('RED LIGHT', 1500); }
    else if (e.type === 'launch' && e.boat === 0) S.launchTick = r.tick - 1; // the tick the launch happened on (the counter has already moved on by the time events are read; recording that made every replay launch one tick late)
    else if (e.type === 'blow') { audio && audio.event('blow'); burst(r, e.boat, 40, 3); burst(r, e.boat, 30, 4); S.shake = 0.5; flash(r.boats[e.boat].spec.name + ': ' + (e.heat ? r.boats[e.boat].status : 'ENGINE BLOWN'), 1600); }
    else if (e.type === 'crash') { audio && audio.event('crash'); burst(r, e.boat, 120, 0); S.shake = 0.7; flash(r.boats[e.boat].spec.name + ': ' + r.boats[e.boat].status, 1600); }
    else if (e.type === 'struct') { const b = r.boats[e.boat], key = e.part + '.' + e.cause; audio && audio.event(e.part === 'prop' ? 'ping' : e.part === 'shaft' ? 'snap' : 'crack', { hullMat: b.spec.hullMat }); burst(r, e.boat, e.part === 'hull' ? 60 : 25, 0); S.shake = Math.max(S.shake || 0, e.part === 'hull' ? 0.6 : 0.35);
      if (key !== 'hull.bending') flash(b.spec.name + ': ' + ({ 'hull.holed': 'HOLED', 'shaft.torsion': 'SHAFT TWISTED OFF', 'shaft.bending': 'TAIL FOLDED', 'prop.blade': 'THREW A BLADE' })[key], 1600); }
    else if (e.type === 'stall') { audio && audio.event('stall'); flash(r.boats[e.boat].spec.name + ': STALLED', 1400); }
    else if (e.type === 'finish') audio && audio.event('finish');
    else if (e.type === 'result') showResult(r);
  }
  r.events.length = 0;
}
let flashT = 0;
function flash(txt, ms) { $('msg').textContent = txt; flashT = performance.now() + ms; }

const f2 = (x, d = 2) => (x === null || x === undefined ? '-' : x.toFixed(d));
/** How the winner was as its bow crossed the line. */
function photoCard(r) {
  const R = r.result, w = R.winner, f = S.fin && S.fin[w]; if (w < 0 || !f) return '';
  const b = r.boats[w], x = R.boats[w], o = R.boats[1 - w], deg = Math.atan2(Math.sin(f.th), Math.cos(f.th)) / DEG, up = Math.cos(f.th) >= 0; // a wreck may have turned right over more than once: the angle is taken within half a turn either way
  const orient = !up ? 'Inverted' : f.crashed ? `Tumbling, bow ${deg >= 0 ? 'up' : 'down'} ${Math.abs(deg).toFixed(0)}&deg;` : deg > 15 ? `Bow up ${deg.toFixed(0)}&deg;` : deg < -8 ? `Bow down ${(-deg).toFixed(0)}&deg;` : 'Upright';
  const d = b.blown ? 1 : Math.min(0.99, b.dmg + wreckWater(b)), cond = b.blown ? 'Scrap' : d >= 0.5 ? 'Critical' : d >= 0.25 ? 'Poor' : d >= 0.08 ? 'Worn' : 'Sound';
  const bad = !up || f.crashed, line = (k, v, hot) => `<div style="display:flex;justify-content:space-between;gap:12px"><span>${k}</span><b style="color:${hot ? '#ff7a1a' : '#fff'}">${v}</b></div>`;
  if (!S.slowFin) { S.finTick = f.tick; S.finW = w; }
  return `<div style="margin:8px 0;padding:8px 10px;border:1px solid ${bad ? '#ff7a1a' : '#ffffff33'};border-left:4px solid ${bad ? '#ff7a1a' : '#ffe14a'};background:#0b0d14">
    <b style="letter-spacing:0.06em">PHOTO FINISH &mdash; ${esc(x.name).toUpperCase()}</b>
    ${line('Winning margin', o.et ? R.marginS.toFixed(3) + ' s' : 'the other boat did not finish')}${line('Speed at the line', (f.v * 3.6).toFixed(0) + ' km/h')}${line('Orientation', orient, bad)}${line('Engine condition', cond, d >= 0.5)}
    <button id="r7" class="alt" style="margin-top:6px">THE FINISH IN SLOW MOTION</button></div>`;
}
/** Run the same race again without drawing it up to a second before the winner reached the line, then show the finish at about a seventh of the speed, camera on the winner. */
function slowFinish() {
  if (!S.lastOpts || S.finTick === undefined) return;
  const o = Object.assign({}, S.lastOpts, { specs: clone(S.lastOpts.specs) }); if (o.playerRT === undefined && S.launchTick !== null && S.launchTick !== undefined) o.playerLaunchTick = S.launchTick; // your own launch is repeated by its tick; a watched race by its recorded reaction
  S.replaying = true; S.race = createRace(o); S.fin = [null, null]; S.log = [[], []]; S.slamCd = 0; S.creakCd = 0; S.diag = [{}, {}].map(() => ({ n: 0, bog: 0, lim: 0, out: 0, vent: 0, lift: 0, lag: 0, over: 0, flat: 0, air: 0, rev: 0, sd: 0, td: 0 }));
  const r = S.race, from = S.finTick - 144; let guard = 240 * 120; while (!r.result && r.tick < from && guard-- > 0) { stepRace(r, false); r.events.length = 0; }
  S.slowFin = { until: S.finTick + 120, cam: S.camMode }; S.camMode = S.finW + 1; S.cam.x = r.boats[S.finW].x + 2; S.cam.ppm = 13; S.press = false; S.paused = false; clearParticles(); $('result').style.display = 'none';
  r.hideTree = true; $('msg').classList.add('low'); flash('PHOTO FINISH: ' + String(r.boats[S.finW].spec.name).toUpperCase(), 600000);
}
function showResult(r) {
  if (S.meet && S.meet.onResult && !S.replaying && !S.meet.told) { S.meet.told = true; try { S.meet.onResult(r); } catch (e) { /* the online screen's business */ } }
  const R = r.result, w = R.winner, you = w === 0, B = R.boats, kmh = (v) => (v * 3.6).toFixed(1);
  const cell = (k, f) => `<td style="color:${k === 0 ? '#ff8ac0' : '#8eefff'}">${f(B[k], k)}</td>`, row = (label, f) => `<tr><td>${label}</td>${cell(0, f)}${cell(1, f)}</tr>`;
  let best = '';
  try { const key = 'longtail.best.' + r.distance + '.' + B[0].name; const prev = +localStorage.getItem(key) || 0; if (S.meet && S.meet.watch) best = ''; else if (B[0].et && !B[0].foul && !S.replaying && (!prev || B[0].et < prev)) { localStorage.setItem(key, B[0].et); best = prev ? ` NEW BEST for this boat (was ${prev.toFixed(3)})` : ' first time on the board for this boat'; } else if (prev) best = ` (this boat's best ${prev.toFixed(3)})`; } catch (e) { /* no storage */ }
  const marks = r.marks.map((m, i) => row(m + ' m', (b) => (b.splits[i] ? `${b.splits[i].t.toFixed(3)} <small>@${kmh(b.splits[i].v)}</small>` : '-'))).join('');
  const m = S.meet; let money = '';
  if (m && m.idx !== undefined && !m.settled && !S.replaying) { m.settled = true; m.sum = career.settle(m.idx, r, m.bet, m.daily); }
  if (m && m.champ === 'me' && !m.settled && !S.replaying) { m.settled = true; m.sum = career.champSettle(r); }
  if (m && m.watch && !m.champ && !m.settled && !S.replaying) { m.settled = true; m.sum = career.settleCard(r, m.pick, m.stake, m.pays); }
  if (m && m.sum) money = `<div style="border:1px solid #ffe14a;padding:6px;margin:6px 0;color:#ffe14a"><b>${m.watch ? '' : 'v '}${m.rival.name}: ${m.sum.delta >= 0 ? '+' : ''}${(m.sum.delta || 0).toLocaleString()} baht</b><br>${m.sum.lines.join('<br>')}</div>`;
  else if (m && m.challenge) { const c = m.challenge, me = R.boats[0]; money = `<div style="border:1px solid #19e3ff;padding:6px;margin:6px 0"><b>CHALLENGE from ${esc(c.by)}</b>: on their own run they did ${c.et ? c.et.toFixed(3) + ' s' : esc(String(c.status))}. Today, re-simulated beside you, their boat did ${R.boats[1].et ? R.boats[1].et.toFixed(3) + ' s' : R.boats[1].status}. ${me.et && c.et ? (me.et < c.et ? 'Your ET beats theirs by ' + (c.et - me.et).toFixed(3) + ' s.' : 'Their ET stands by ' + (me.et - c.et).toFixed(3) + ' s.') : ''} Send your run back with the link below.</div>`; }
  else if (m && m.test) {
    const sp = r.boats[0].spec, me = R.boats[0]; S.tests = (S.tests || []).filter((x) => x.seed === r.seed); // a new day is new water: old runs no longer compare
    if (!m.logged && !S.replaying) { m.logged = true; S.tests.unshift({ seed: r.seed, d: r.distance, et: me.et, st: me.status, trap: me.trap, dmg: me.dmg, set: `prop ${sp.propDiameter} x ${sp.propPitch}, gear ${sp.gearRatio}, engine at ${sp.enginePos}, shaft ${sp.shaftLength} m at ${sp.shaftAngle} deg`, kit: `${sp.engineKw} kW${sp.boostBar ? ' +' + sp.boostBar + ' bar' : ''}, ${sp.hullLength} m hull` }); S.tests.length = Math.min(S.tests.length, 6); }
    const best = Math.min(...S.tests.filter((x) => x.d === r.distance && x.et).map((x) => x.et));
    money = '<div style="border:1px solid #19e3ff;padding:6px;margin:6px 0"><b>TEST RUN</b> against a copy of your own boat, same water every time today. Nothing booked. ET does not include your reaction, so runs compare fairly.<table style="margin-top:4px">'
      + S.tests.map((x, i) => `<tr style="color:${x.et && x.et === best ? '#7dff8a' : i ? '#9aa' : '#fff'}"><td>${i ? 'earlier' : 'this run'}</td><td>${x.et ? x.et.toFixed(3) + ' s' : x.st}</td><td>${x.d} m</td><td>${kmh(x.trap)} km/h</td><td>${x.dmg > 0.02 ? (x.dmg * 100).toFixed(0) + '% wear' : ''}</td><td style="text-align:left"><small>${x.set}; ${x.kit}</small></td></tr>`).join('') + '</table></div>';
  }
  $('result').className = w < 0 ? 'nr' : (m && m.watch ? m.champ || m.pick === w : you) ? 'win' : 'lose';
  $('result').innerHTML = `<h2 class="${w < 0 ? 'nr' : (m && m.watch ? m.champ || m.pick === w : you) ? 'win' : 'lose'}">${S.replaying ? 'REPLAY: ' : ''}${w < 0 ? 'NO RESULT' : m && m.watch ? esc(B[w].name).toUpperCase() + ' WINS' + (m.champ ? '' : m.pick === w ? ': YOUR BET PAYS' : ': YOUR BET IS LOST') : you ? 'YOU WIN' : 'YOU LOSE'}</h2><div>${R.reason}${R.marginS ? ` by ${R.marginS.toFixed(3)} s` : ''}${R.marginM ? ` (${R.marginM.toFixed(1)} m)` : ''}.${best}</div>${photoCard(r)}${money}
  <table><tr><th>TIME SLIP</th><th style="color:#ff8ac0">${B[0].name}</th><th style="color:#8eefff">${B[1].name}</th></tr>
  ${row('reaction', (b) => (b.foul ? 'RED ' + f2(b.rt, 3) : f2(b.rt, 3)))}${marks}${row(r.distance + ' m ET', (b) => `<b>${f2(b.et, 3)}</b>`)}${row('trap km/h', (b) => (b.trap === null ? '-' : kmh(b.trap)))}
  ${row('green to line', (b) => f2(b.total, 3))}${row('top speed', (b) => kmh(b.maxSpeed))}${row('pitch range', (b) => `${b.minPitch.toFixed(1)} to ${b.maxPitch.toFixed(1)}&deg;`)}${row('max rpm', (b, k) => b.maxRpm.toFixed(0) + (b.maxRpm > r.boats[k].spec.redline * 1.01 ? ' !!' : ''))}
  ${row('engine damage', (b) => (b.dmg * 100).toFixed(0) + '%')}${B[0].struct ? row('left: hull / shaft / prop', (b) => { const t = b.struct, pc = (x) => Math.max(0, 100 - 100 * Math.min(1, x)).toFixed(0) + '%'; return `${t.broke >= 0 ? 'BROKEN' : t.holed ? 'HOLED' : pc(Math.max(t.hull, t.skin))} / ${t.drive === 0 ? 'BROKEN' : pc(t.shaft)} / ${t.bladesLeft < t.blades ? t.bladesLeft + '/' + t.blades + ' blades' : pc(t.prop)}`; }) + row('peak load %<br><small>hull skin shaft tube blade</small>', (b) => { const p = b.struct.pk, q = (x) => (100 * x).toFixed(0); return `${q(p.hull)} ${q(p.skin)} ${q(p.tors)} ${q(p.tube)} ${q(p.blade)}`; }) : ''}${row('', (b) => b.status)}</table>
  <div style="margin-top:6px;color:#cfe"><b>MECHANIC'S NOTES</b> <small>(your boat)</small><br>${mechanic(r, 0).map((x) => '&bull; ' + x).join('<br>')}</div>
  <canvas id="chart" style="width:100%;display:block;margin-top:6px;background:#0b0d14"></canvas>
  ${S.replaying ? '' : `<div style="margin-top:6px"><b>CHALLENGE A FRIEND</b> <small>(this run as a link: your boat, this river, your reaction. No server; it works wherever this page is hosted.)</small><br>
    <input id="hname" maxlength="24" placeholder="your name" value="${esc(S.handle || '')}" style="font:inherit;background:#10121b;color:#fff;border:1px solid #fff5;padding:3px;width:9em"> <button id="clink" class="alt">COPY LINK</button> <input id="ctext" readonly style="font:inherit;font-size:9px;background:#10121b;color:#8eefff;border:1px solid #fff5;padding:3px;width:48%"></div>`}
  <div><small>${r.distance} m, chop ${r.opts.chop}, headwind ${r.opts.wind || 0} m/s, seed ${r.seed}, your launch tick ${S.launchTick === null ? '-' : S.launchTick}, final state ${stateHash(r)}. Same seed and launch tick give this exact race again.</small></div>
  <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${m && m.challenge ? '<button id="r2">TRY AGAIN [R]</button><button id="r4" class="pk">GARAGE [G]</button>' : m ? '<button id="r4" class="pk">BACK TO THE RIVER [G]</button>' : '<button id="r2">REMATCH [R]</button><button id="r3" class="alt">SAME SEED [E]</button><button id="r4" class="pk">GARAGE [G]</button>'}<button id="r5" class="alt">WATCH REPLAY [W]</button><button id="r6" class="alt">HIDE [H]</button></div>`;
  $('result').style.display = 'block';
  if ($('r2')) $('r2').onclick = () => actions.rematch(); if ($('r3')) $('r3').onclick = () => startRace(true); $('r4').onclick = () => showGarage(true); $('r5').onclick = () => actions.watch(); $('r6').onclick = () => { $('result').style.display = 'none'; }; if ($('r7')) $('r7').onclick = slowFinish;
  drawChart(r);
  if ($('clink')) { const upd = () => { S.handle = clean($('hname').value.trim()); try { localStorage.setItem('longtail.handle', S.handle); } catch (e) { /* */ } $('ctext').value = challengeLink(r); }; upd(); $('hname').oninput = upd;
    $('clink').onclick = () => { upd(); $('ctext').select(); const done = () => { $('clink').textContent = 'COPIED'; }; if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText($('ctext').value).then(done, () => document.execCommand('copy') && done()); else if (document.execCommand('copy')) done(); }; }
}
function drawChart(r) { // speed, revs, pitch and prop immersion against distance, both boats
  const rows = [['speed, km/h', (p) => p.v * 3.6, 0, Math.ceil(Math.max(60, ...S.log[0].concat(S.log[1]).map((p) => p.v * 3.6)) / 20) * 20, [0.5, 1]], ['rpm / redline', (p) => p.rpm, 0, 1.3, [1]], ['pitch, degrees', (p) => p.th, -15, 30, [0, 15]], ['prop in water', (p) => p.imm, 0, 1.05, [0.5, 1]]];
  const rh = 78, gap = 8, { c, W: Wc, H } = hiRes($('chart'), rows.length * (rh + gap) + 16), L = 34, R = 8, pw = Wc - L - R;
  c.clearRect(0, 0, Wc, H); c.font = GFONT;
  rows.forEach(([label, f, lo, hi, marks], i) => { const y0 = i * (rh + gap), h = rh, Yv = (v) => y0 + h - 3 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (h - 20);
    c.fillStyle = '#121622'; c.fillRect(0, y0, Wc, h);
    c.lineWidth = 1; c.textAlign = 'right';
    for (const m of (i === 0 ? marks.map((q) => q * hi) : marks)) { const y = Math.round(Yv(m)) + 0.5; c.strokeStyle = i === 1 && m === 1 ? '#8a2f40' : '#242b3d'; c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); c.fillStyle = '#7d879c'; c.fillText(i === 3 ? Math.round(m * 100) + '%' : String(+m.toFixed(1)), L - 4, y + 4); }
    c.strokeStyle = '#1d2333'; for (let d = 50; d < r.distance; d += r.distance > 250 ? 100 : 50) { const x = Math.round(L + d / r.distance * pw) + 0.5; c.beginPath(); c.moveTo(x, y0 + 16); c.lineTo(x, y0 + h); c.stroke(); }
    for (const k of [1, 0]) { c.strokeStyle = k === 0 ? '#ff2e93' : '#19e3ff'; c.lineWidth = 1.8; c.beginPath(); let on = false; for (const p of S.log[k]) { const x = L + p.x / r.distance * pw; if (x < L || x > L + pw) continue; const y = Yv(f(p)); if (on) c.lineTo(x, y); else { c.moveTo(x, y); on = true; } } c.stroke(); }
    c.textAlign = 'left'; c.fillStyle = '#cfd6e6'; c.fillText(label, L + 4, y0 + 12); });
  c.fillStyle = '#7d879c'; c.textAlign = 'center'; for (let d = r.distance > 250 ? 100 : 50; d <= r.distance; d += r.distance > 250 ? 100 : 50) c.fillText(d + ' m', Math.min(Wc - 18, L + d / r.distance * pw), H - 3);
  c.textAlign = 'left';
}

function diagSample(d, b) { // what the run was spent doing, for the mechanic's notes
  const T = b.tele, s = b.spec; d.n++;
  if (T.imm < 0.3) d.out++; else if (T.imm < 0.85) d.vent++;
  if (T.cut) d.lim++; if (b.rpm > s.redline * 1.01) d.over++;
  if (s.boostBar > 0 && b.throttle > 0.7 && b.boost < 0.5 * s.boostBar) d.lag++;
  if (T.load > 0.95 && b.rpm < s.peakTorqueRpm * 0.8 && b.throttle > 0.8) d.bog++;
  if (b.vx > 12) { d.sd += T.shaftDrag || 0; d.td += Math.max(0, T.drag || 0); }
  if (b.throttle < 0.85) { d.lift++; if (b.rpm > s.redline * 0.88 && T.imm > 0.6) d.rev++; } if (T.wetLen > b.L * 0.45 && b.vx > 10) d.flat++; if (T.aeroLift > 0.25 * b.M * 9.81) d.air++;
}
function mechanic(r, k) {
  const d = S.diag[k], b = r.boats[k], s = b.spec, o = [], pc = (x) => (100 * x / Math.max(1, d.n)).toFixed(0) + '%';
  if (!d.n) return ['The boat never left the line.'];
  const stn = structNotes(r, k);
  if (d.bog / d.n > 0.2) o.push(`Bogged for ${pc(d.bog)} of the run: the prop is too big for the engine at those revs. Less diameter or pitch${s.boostBar ? ', or a quicker turbo' : ''}.`);
  if (d.lim / d.n > 0.25) o.push(`On the limiter for ${pc(d.lim)} of the run: the engine has more to give. More pitch or diameter.`);
  if (d.over / d.n > 0.05) o.push(`Over the redline for ${pc(d.over)} of the run${s.limiter ? '' : ' with no limiter'}: that is where the damage came from.`);
  if (d.out / d.n > 0.08) o.push(`Prop clear of the water for ${pc(d.out)} of the run. A longer shaft, a deeper angle, or less pitching.`);
  else if (d.vent / d.n > 0.3) o.push(`Prop only part-buried for ${pc(d.vent)} of the run.`);
  if (d.lag / d.n > 0.2) o.push(`Waiting on the turbo for ${pc(d.lag)} of the run.`);
  if (d.rev / d.n > 0.25) o.push(`The driver held the engine back at the redline for ${pc(d.rev)} of the run with the prop buried: the prop is too small for the engine. More pitch or diameter and it will pull a taller gear.`);
  else if (d.lift / d.n > 0.25) o.push(`The driver was off full throttle for ${pc(d.lift)} of the run (pitch, revs or a dry prop frightened him).`);
  if (d.flat / d.n > 0.5) o.push(`Running wet: more than half the hull in the water for ${pc(d.flat)} of the run. It is not planing cleanly: more thrust at that speed, or less weight, lifts it out.`);
  if (d.air / d.n > 0.03) o.push(`The air was carrying a quarter of the boat's weight for ${pc(d.air)} of the run. Next stop: blowover.`);
  { const tot = b.dmgRev + b.dmgBoost + b.dmgWear; if (tot > 0.05) { const parts = [[b.dmgRev, 'over-revving' + (s.limiter ? ' (the prop came out and the engine ran away faster than the limiter could catch it)' : ' with no limiter')], [b.dmgBoost, 'more torque than the block can hold (too much boost for this engine: forged internals, a smaller turbo, or less prop so it is not lugged)'], [b.dmgWear, 'ordinary wear from being held flat out near the redline']].filter((x) => x[0] / tot > 0.15).sort((x, y) => y[0] - x[0]); o.push(`Engine damage this run ${(100 * Math.min(1, tot)).toFixed(0)}%: ` + parts.map((x) => `${(100 * x[0] / tot).toFixed(0)}% from ${x[1]}`).join('; ') + '.'); } }
  if (d.td > 0 && d.sd / d.td > 0.4) o.push(`Above 45 km/h, ${(100 * d.sd / d.td).toFixed(0)}% of the drag was the shaft and skeg in the water, not the hull. ${(s.shaftCd === undefined ? 0.6 : s.shaftCd) > 0.3 ? 'A faired shaft housing cuts that, and so does' : 'The housing is already faired; what is left comes down with'} a smaller prop spun faster (overdrive gearing), which sits shallower.`);
  if (b.maxPitch / DEG > 15) o.push(`Peak pitch ${(b.maxPitch / DEG).toFixed(0)} degrees.`);
  if (b.waterAboard > 25) o.push(`Shipped ${b.waterAboard.toFixed(0)} kg of river.`);
  return stn.concat(o.length ? o : [stn.length ? 'Otherwise a clean run.' : 'A clean run. Nothing to report.']);
}
/** What the structure went through, in the mechanic's words: every breakage with its cause and numbers, then anything that ran above 60% of its strength. */
function structNotes(r, k) {
  const t = r.result && r.result.boats[k].struct; if (!t) return [];
  const o = [], P = t.pk, C = t.caps, pc = (x) => (100 * x).toFixed(0) + '%', kmh = (v) => (v * 3.6).toFixed(0) + ' km/h', broke = (part, cause) => t.fails.some((f) => f.part === part && (!cause || f.cause === cause));
  for (const f of t.fails) o.push('<b style="color:#ff8a8a">BROKE:</b> ' + f.text + '. ' + ({ 'hull.bending': 'A heavier or shorter hull carries more; so does a calmer day, or less speed into the chop.', 'hull.holed': 'Thicker skin (a heavier hull, or a tougher material) takes harder landings. Light hulls are for flat water.',
    'shaft.torsion': 'A thicker drive shaft, less reduction gearing, or a prop that stays in the water: the worst twist comes when a racing engine bites back in.', 'shaft.bending': 'It is the water dragging on the tail at speed. A faired or stronger housing, or a smaller prop that runs shallower.', 'prop.blade': 'A stronger prop, or keep it buried: blades take double when they break the surface under power.' })[f.part + '.' + f.cause]);
  if (!broke('hull', 'bending') && P.hull > 0.6) o.push(`Hull bending reached ${pc(P.hull)} of its strength (${(P.hullM / 1000).toFixed(1)} of ${(C.M / 1000).toFixed(1)} kN m, ${(P.hullAt * 100).toFixed(0)}% of the way forward, at ${kmh(P.hullV)}).`);
  if (!broke('hull', 'holed') && P.skin > 0.6) o.push(`The bottom took ${(P.skinP / 1000).toFixed(0)} kPa on a landing at ${kmh(P.skinV)}: ${pc(P.skin)} of what ${(C.skinT * 1000).toFixed(1)} mm of ${C.mat} carries.`);
  if (!broke('shaft', 'torsion') && P.tors > 0.6) o.push(`The drive shaft reached ${pc(P.tors)} of its strength (${P.torsQ.toFixed(0)} of ${C.T.toFixed(0)} N m at ${P.torsRpm.toFixed(0)} rpm${P.torsDlf > 1.15 ? ', ' + P.torsDlf.toFixed(1) + ' times the steady torque as the prop bit back in' : ''}).`);
  if (!broke('shaft', 'bending') && P.tube > 0.6) o.push(`The tail's tube reached ${pc(P.tube)} of its strength in bending (${P.tubeM.toFixed(0)} of ${C.B.toFixed(0)} N m): drag on the shaft at speed.`);
  if (!broke('prop') && P.blade > 0.6) o.push(`The blade roots reached ${pc(P.blade)} of their strength${P.bladeImm < 1 ? ' with the prop breaking the surface' : ''} at ${P.bladeRpm.toFixed(0)} rpm.`);
  const used = [['hull', Math.max(t.hull - t.start.hull, t.skin - t.start.skin)], ['shaft', t.shaft - t.start.shaft], ['prop', t.prop - t.start.prop]].filter((x) => x[1] > 0.01 && x[1] < 1);
  if (used.length) o.push('Used up this race: ' + used.map(([n, v]) => `${n} ${pc(Math.min(1, v))}`).join(', ') + '. Damage starts above 60% of strength and adds up from race to race until mended.');
  if (!o.length) o.push(`Structure: nothing above 60% of its strength (hull ${pc(P.hull)}, skin ${pc(P.skin)}, shaft ${pc(P.tors)}, tube ${pc(P.tube)}, blades ${pc(P.blade)}).`);
  return o;
}
function why(b) { // a plain-words reading of the numbers
  const T = b.tele, s = b.spec, o = [];
  if (b.crashed) return b.status; if (b.blown) return b.status || 'ENGINE BLOWN'; if (b.stalled) return 'STALLED';
  if (!b.launched) return 'staged: prop held clear';
  if (T.imm < 0.3) o.push('PROP OUT: no thrust, engine unloaded'); else if (T.imm < 0.85) o.push('prop ventilating');
  if (T.cut) o.push('on the limiter'); else if (b.rpm > s.redline) o.push('OVER-REV');
  if (s.boostBar > 0 && b.throttle > 0.7 && b.boost < 0.5 * s.boostBar) o.push('turbo lag');
  if (T.load > 0.97 && b.rpm < s.peakTorqueRpm * 0.8) o.push('bogged: prop too big for these revs');
  if (b.throttle < 0.9 && !b.finished) o.push('driver lifting');
  if (T.wetLen < b.L * 0.3 && b.vx > 8) o.push('planing on ' + T.wetLen.toFixed(1) + ' m'); else if (b.vx > 4) o.push('ploughing, ' + T.wetLen.toFixed(1) + ' m wet');
  if (T.aeroLift > 0.25 * b.M * 9.81) o.push('AIR UNDER THE HULL');
  if (b.dmg > 0.3) o.push('engine hurt ' + (b.dmg * 100).toFixed(0) + '%');
  if (b.waterAboard > 25) o.push('shipping water');
  if (b.st) { const u = b.st.u, st = b.st; if (st.drive === 0) o.push(st.tail ? 'SHAFT BROKEN' : 'TAIL GONE'); else if (st.bladesLeft < st.blades) o.push('BLADE LOST'); if (st.holed) o.push('HOLED'); const hot = [['hull', u.hull], ['skin', u.skin], ['shaft', u.tors], ['tube', u.tube], ['blade', u.blade]].filter((x) => x[1] > 0.6).map((x) => x[0] + ' ' + (x[1] * 100).toFixed(0) + '%'); if (hot.length) o.push('LOADED: ' + hot.join(' ')); }
  return o.join(', ') || 'clean';
}
function teleText(r) {
  const col = (b) => { const T = b.tele, d = r.drivers[b.lane]; return [
    b.spec.name.slice(0, 22), `speed   ${(b.vx * 3.6).toFixed(1)} km/h  ${f2(T.accel)} g`, `rpm     ${b.rpm.toFixed(0)} / ${b.spec.redline}`, `power   ${f2(T.kw, 0)} kW  boost ${f2(b.boost)} bar`,
    `thrust  ${f2(T.thrust, 0)} N`, `drag    ${f2(T.drag, 0)} N`, `lift    ${f2(T.lift, 0)} N dyn / ${f2(T.buoy, 0)} N buoy`, `pitch   ${f2(T.pitch, 1)} deg  wet ${f2(T.wetLen, 1)} m`,
    `prop    ${((T.imm || 0) * 100).toFixed(0)}% in  J ${f2(T.J)}`, `load    ${((T.load || 0) * 100).toFixed(0)}%  stress ${(b.dmg * 100).toFixed(0)}%`,
    b.st ? `struct  hull ${(100 - 100 * Math.min(1, Math.max(b.st.hull, b.st.skin))).toFixed(0)}% shaft ${(100 - 100 * Math.min(1, Math.max(b.st.shaft, b.st.tube))).toFixed(0)}% prop ${b.st.bladesLeft}/${b.st.blades}` : 'struct  off',
    `driver  thr ${(b.throttle * 100).toFixed(0)}% shaft ${(b.alpha / DEG).toFixed(1)} lean ${b.lean >= 0 ? '+' : ''}${b.lean.toFixed(2)} m`, `        wants thr ${(d.thrT * 100).toFixed(0)}% shaft ${(d.shaftT / DEG).toFixed(1)}`, `> ${why(b)}`]; };
  const a = col(r.boats[0]), b = col(r.boats[1]);
  return `YOU                                   | OPPONENT\n` + a.map((l, i) => l.padEnd(38).slice(0, 38) + '| ' + b[i]).join('\n')
    + `\n${S.fps.toFixed(0)} fps   sim ${(S.simMs * 1000).toFixed(0)} us/tick (${(S.simMs * 240 / 10).toFixed(1)}% of real time)   t ${r.t.toFixed(2)}   x${S.slow}`
    + (() => { if (!audio) return '\nsound: not loaded'; const q = audio.getState(); return `\nsound: ${!q.ready ? 'not started (it starts on LAUNCH)' : (q.running ? 'on' : 'held by the browser') + ', made ' + (q.synth === 'worklet' ? 'in a worklet' : q.synth.startsWith('worker') ? 'in a ' + q.synth + ', ' + Math.round((q.played[0] + q.played[1]) / 2 / (q.sampleRate || 1)) + ' s played' : 'on the page')}${S.muted ? ', MUTED' : ''}`; })();
}

const integ = (b) => { const st = b.st; if (!st) return ''; const w = Math.max(st.hull, st.skin, st.shaft, st.tube, st.prop); return st.drive === 0 ? '  NO DRIVE' : st.holed ? '  HOLED' : st.bladesLeft < st.blades ? '  BLADE LOST' : w > 0.05 ? '  struct ' + (100 - 100 * Math.min(1, w)).toFixed(0) + '%' : ''; };
function tach(b) { const n = 14, f = Math.min(1.15, b.rpm / b.spec.redline), k = Math.round(f * n / 1.15); return 'RPM ' + '\u25ae'.repeat(k) + '\u25af'.repeat(n - k) + ' ' + (b.rpm * spinOf(b.spec.engineId) / 1000).toFixed(1) + (b.rpm > b.spec.redline ? ' !!' : '') + (b.spec.boostBar > 0 ? '  ' + b.boost.toFixed(1) + ' bar' : '') + (b.dmg > 0.05 ? '  hurt ' + (b.dmg * 100).toFixed(0) + '%' : '') + (b.ht ? '  ' + b.ht.Tm.toFixed(0) + ' C' + (b.ht.x > 0 ? ' HOT' : '') : '') + integ(b); }
// ---------------------------------------------------------------- loop
let last = performance.now(), acc = 0, teleN = 0;
/** One simulation tick plus the shell's bookkeeping (event sounds, run log, mechanic's samples). */
function tickOnce(r) {
  stepRace(r, S.press); S.press = false;
  if (S.fin) for (let k = 0; k < 2; k++) { const b = r.boats[k]; if (b.finished && !S.fin[k]) S.fin[k] = { tick: r.tick, th: b.th, v: b.vx, crashed: b.crashed }; } // how each boat was as its bow crossed the line
  handleEvents(r);
      if (r.tick % 8 === 0 && !r.result) for (let k = 0; k < 2; k++) { const b = r.boats[k]; if (b.launched) { S.log[k].push({ x: b.bowX, v: b.vx, rpm: b.rpm / b.spec.redline, th: b.th / DEG, imm: b.tele.imm || 0 }); if (!b.finished && !b.crashed && !b.blown) diagSample(S.diag[k], b); } }
      S.creakCd -= DT; { const st = r.boats[0].st; if (st && S.creakCd <= 0 && !r.boats[0].crashed) { const u = Math.max(st.u.hull, st.u.skin, st.u.tors, st.u.tube); if (u > 0.6) { S.creakCd = 0.3; if (audio) audio.event('creak', { intensity: Math.min(1, (u - 0.6) / 0.5), hullMat: r.boats[0].spec.hullMat }); } } } // the boat complains before it breaks
      S.slamCd -= DT; for (let k = 0; k < 2; k++) { const b = r.boats[k]; if (!b.crashed && b.tele.slam > 30000 && b.vy < -0.4 && S.slamCd <= 0) { S.slamCd = 0.25; if (audio) audio.event('splash', Math.min(1, b.tele.slam / 120000) * (k === 0 ? 1 : 0.6)); } }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dtReal = Math.min(0.25, (now - last) / 1000) /* a slow phone still runs the race at full speed down to 4 frames a second */; last = now; S.fps += (1 / Math.max(0.001, dtReal) - S.fps) * 0.05;
  const r = S.race; if (!r) { if (audio) audio.update({ paused: true, boats: [] }); /* no race yet: the river and the boats stay quiet in the garage */ return; }
  if (!S.paused) {
    // photo finish: the last few metres of a close race run in slow motion
    const lead = Math.max(r.boats[0].bowX, r.boats[1].bowX), gap = Math.abs(r.boats[0].bowX - r.boats[1].bowX);
    const photo = !r.result && r.phase === 'running' && gap < 4 && lead > r.distance - 12 && !(r.boats[0].finished && r.boats[1].finished) && r.boats[0].launched && r.boats[1].launched;
    if (photo && !S.photo) flash('PHOTO FINISH', 1200); S.photo = photo;
    const sf = S.slowFin, slow = sf ? 0.15 : photo ? Math.min(S.slow, 0.2) : S.slow;
    acc += dtReal * slow; let n = 0; const t0 = performance.now();
    while (acc >= DT && n < 60) { tickOnce(r); acc -= DT; n++; }
    if (n >= 60) acc = 0;
    if (n) S.simMs += ((performance.now() - t0) / n - S.simMs) * 0.1;
    stepParticles(r, dtReal * slow);
    if (sf && (r.result || r.tick > sf.until)) { S.slowFin = null; S.camMode = sf.cam; r.hideTree = false; $('msg').classList.remove('low'); $('msg').textContent = ''; flashT = 0; } // the finish has been shown: the rest of the race plays out at speed
  }
  // spectator camera: keep both boats in frame while they are close, otherwise stay with the leader that is still racing
  const [a, b] = r.boats, sep = Math.abs(a.x - b.x);
  let tx, tp;
  if (S.camMode) { const f = r.boats[S.camMode - 1]; tx = f.x + 2; tp = 13; }
  else if (sep < 70) { tx = (a.x + b.x) / 2 + 3; tp = Math.max(4.2, Math.min(13, 430 / (sep + 18))); } else { const f = a.crashed ? b : a; tx = f.x + 3; tp = 7; }
  const k = 1 - Math.exp(-dtReal * 6); S.cam.x += (tx - S.cam.x) * k; S.cam.ppm += (tp - S.cam.ppm) * k;
  ctx.save(); if (S.shake > 0) { S.shake -= dtReal; ctx.translate(Math.round((Math.random() - 0.5) * 6), Math.round((Math.random() - 0.5) * 4)); }
  const hour = S.meet && S.meet.hour !== undefined ? S.meet.hour : S.hour < 0 ? (now / 1000 * 0.6) % 24 : S.hour; // -1 = a day every 40 seconds
  drawFrame(ctx, r, S.cam, now / 1000, scenery, S.forces, hour); ctx.restore();
  if (flashT && now > flashT) { $('msg').textContent = ''; flashT = 0; }
  if (r.phase === 'staging' && !flashT) $('msg').textContent = S.replaying ? 'REPLAY' : 'STAGING';
  else if (r.phase === 'tree' && ($('msg').textContent === 'STAGING' || $('msg').textContent === 'REPLAY')) $('msg').textContent = '';
  const tg = r.t - r.tree.green;
  $('clock').innerHTML = `<b>${r.distance} m</b>  ${tg > 0 ? tg.toFixed(2) : '0.00'} s<br><span class="p">${a.spec.name.slice(0, 18)} ${(a.vx * 3.6).toFixed(0)} km/h  ${Math.max(0, a.dist).toFixed(0)} m${a.launched ? '  RT ' + (a.foul ? 'RED' : a.rt.toFixed(3)) : ''}</span><br><span class="p">${tach(a)}</span><br><span class="o">${b.spec.name.slice(0, 18)} ${(b.vx * 3.6).toFixed(0)} km/h  ${Math.max(0, b.dist).toFixed(0)} m${b.launched ? '  RT ' + (b.foul ? 'RED' : b.rt.toFixed(3)) : ''}</span>`;
  if (S.tele && (teleN++ % 4) === 0) $('tele').textContent = teleText(r);
  const slowEff = S.slowFin ? 0.15 : S.photo ? Math.min(S.slow, 0.2) : S.slow;
  if (audio) audio.update({
    paused: S.paused || S.inGarage,
    slow: slowEff,
    ear: S.cam.x,
    boats: r.boats.map((x) => {
      const tNA = torqueNA(x, x.rpm);
      const tGross = tNA * (1 + 0.85 * x.boost) * x.throttle;
      const overboost = Math.max(0, tGross / Math.max(1, holds(x)));
      const dist = Math.abs(x.x - S.cam.x);
      return {
        spec: x.spec,
        x: x.x,
        across: LANE_Z[x.lane],
        rpm: x.rpm,
        redline: x.spec.redline,
        throttle: x.throttle,
        boost: x.spec.boostBar > 0 ? x.boost / x.spec.boostBar : 0,
        load: Math.min(1.5, x.tele.load || 0),
        torque: x.tele.torque || 0,
        speed: Math.abs(x.vx), airK: airAt(hour),
        immersion: x.tele.imm !== undefined ? x.tele.imm : (x.launched ? 1 : 0),
        launched: !!x.launched,
        cut: !!x.tele.cut,
        dmg: x.dmg || 0,
        overboost,
        wetLen: x.tele.wetLen || 0,
        shaftDrag: x.tele.shaftDrag || 0,
        waterAboard: x.waterAboard || 0,
        blown: !!x.blown,
        stalled: !!x.stalled,
        crashed: !!x.crashed,
        st: x.st ? { drive: x.st.drive, tail: x.st.tail, holed: x.st.holed, bladesLeft: x.st.bladesLeft, blades: x.st.blades } : null,
        dist,
        gain: Math.max(0.14, 1 - dist / 68) * (x.lane === 0 ? 1 : 0.72),
        pan: Math.max(-1, Math.min(1, (x.x - S.cam.x) * S.cam.ppm / (W / 2))),
      };
    }),
  });
}

// ---------------------------------------------------------------- input
const tog = (id, on) => $(id).classList.toggle('on', on);
const actions = {
  go: pressLaunch, rematch: () => { if (S.meet && (S.meet.challenge || S.meet.test)) startRace('meet'); else startRace(false); }, replay: () => { if (S.meet) startRace('meet'); else startRace(true); },
  watch: () => { if (S.meet && S.meet.watch) startRace('meet'); else if (S.launchTick !== null && S.launchTick !== undefined) startRace(true, S.launchTick); }, // a watched race has no launch of yours to repeat: it is run again from its own reaction times (repeating it by launch tick gave a race one tick different)
  forces: () => { S.forces = !S.forces; tog('forces', S.forces); }, cam: () => { S.camMode = (S.camMode + 1) % 3; $('cam').textContent = ['CAM: BOTH [C]', 'CAM: YOU [C]', 'CAM: OPP [C]'][S.camMode]; },
  pause: () => { S.paused = !S.paused; tog('pause', S.paused); }, slow: () => { S.slow = S.slow === 1 ? 0.25 : S.slow === 0.25 ? 0.05 : 1; tog('slow', S.slow !== 1); $('slow').textContent = S.slow === 1 ? 'SLOW-MO [S]' : 'x' + S.slow + ' [S]'; },
  telb: () => { S.tele = !S.tele; $('tele').classList.toggle('on', S.tele); tog('telb', S.tele); }, mute: () => { S.muted = !S.muted; if (audio) { audio.resume(); audio.setMuted(S.muted); } tog('mute', S.muted); },
  abench: () => { stopDynoAudition(); openAudioBench(S.race && S.race.boats[0] ? S.race.boats[0].spec : S.spec); },
  gar: () => { if (S.meet && S.race && !S.race.result && !S.inGarage && !S.meet.test) { flash('FINISH THE RACE FIRST', 900); return; } showGarage(!S.inGarage); },
};
for (const id of Object.keys(actions)) if ($(id)) $(id).addEventListener('click', (e) => { if (audio) audio.resume(); actions[id](); e.target.blur(); });
$('go').addEventListener('pointerdown', (e) => { e.preventDefault(); pressLaunch(); });
$('c').addEventListener('pointerdown', pressLaunch);
addEventListener('keydown', (e) => {
  if (e.repeat) return; const k = e.key.toLowerCase();
  const el = e.target, tag = el && el.tagName; /* typing in a box, or working a picker or a button, is not a shortcut */
  if (tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable) || (tag === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(el.type))) return;
  if (k === ' ' && tag === 'BUTTON') return;
  if (k === ' ') { e.preventDefault(); if (S.inGarage) { if (S.mode !== 'career') { S.meet = null; showGarage(false); startRace(false); } } else if (S.race && S.race.result) { if (S.meet && !S.meet.challenge && !S.meet.test) showGarage(true); else actions.rematch(); } else pressLaunch(); }
  else if (S.inGarage && k !== 'g') return;
  else if (k === 'r') actions.rematch(); else if (k === 'e') actions.replay(); else if (k === 'p') actions.pause(); else if (k === 's') actions.slow(); else if (k === 't') actions.telb(); else if (k === 'm') actions.mute(); else if (k === 'g') actions.gar(); else if (k === 'v') actions.forces(); else if (k === 'c') actions.cam(); else if (k === 'w') actions.watch(); else if (k === 'h') $('result').style.display = 'none';
});

const career = initCareerUI({ stats: (spec) => describe(spec).text, preview: (cv, spec) => { drawPreview(cv, spec); const dy = document.getElementById('cdyno'); if (dy) drawDyno(dy, spec); },
  wireDyno: (prefix, getSpec, getCanvas) => wireDynoAudition(prefix, getSpec, getCanvas),
  syncDyno: () => syncPreviewAudioSpec(),
  openBench: (spec) => { stopDynoAudition(); openAudioBench(spec); },
  sandbox: () => { S.mode = 'sandbox'; S.meet = null; showGarage(true); },
  online: () => openOnline(),
  race: (meet) => { S.meet = meet; S.inGarage = false; S.paused = false; startRace('meet'); } });
const online = initOnlineUI({ stats: (spec) => describe(spec).text, getSpec: () => clone(S.spec), boats, handle: () => S.handle || '',
  addBoat: (spec) => { const list = boats(); let name = String(spec.name || 'Won boat').slice(0, 24), n = 2; while (list.some((b) => b.name === name) || PRESETS.some((p) => p.name === name)) name = String(spec.name).slice(0, 21) + ' ' + n++; list.push({ name, spec: Object.assign(clone(PRESETS[1]), clone(spec), { name }) }); try { localStorage.setItem(BOATS_KEY, JSON.stringify(list)); } catch (e) { /* full */ } fillLibrary(); return name; },
  back: () => showGarage(true),
  race: (meet) => { stopDynoAudition(); career.hide(); $('garage').classList.remove('on'); S.meet = meet; S.inGarage = false; S.paused = false; if (meet.hour !== undefined) S.hour = meet.hour; startRace('meet'); } });
const openOnline = () => { stopDynoAudition(); career.hide(); $('garage').classList.remove('on'); S.inGarage = true; S.paused = true; online.show(); };
if ($('toonline')) $('toonline').onclick = openOnline;
S.mode = 'career';
try { S.handle = localStorage.getItem('longtail.handle') || ''; } catch (e) { S.handle = ''; }
S.challenge = readChallenge(); if (S.challenge) S.mode = 'sandbox';
buildGarage();
startRace(false); showGarage(true);
addEventListener('pageshow', () => setTimeout(() => { syncSliders(); $('opp').value = S.opp; $('dist').value = S.distance; $('chop').value = S.chop; $('wind').value = S.wind; $('hour').value = S.hour; }, 0)); // browsers put old form values back after a reload
addEventListener('hashchange', () => { const c = readChallenge(); if (c) { S.challenge = c; S.meet = null; showGarage(false); S.mode = 'sandbox'; showGarage(true); } });
// A browser will not make a sound until the page has been touched. Any first touch or key switches the sound on, not only LAUNCH.
for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, () => { if (audio) audio.resume(); }, { passive: true });
if (/^#(sandbox|online)$/.test(location.hash)) { S.shell = true; S.meet = null; showGarage(false); S.mode = 'sandbox'; showGarage(true); if (location.hash === '#online') openOnline(); } /* arriving from the river shell */
requestAnimationFrame(frame);
window.LT = { S, startRace, PRESETS, ff(sec) { for (let i = 0; i < sec * 240 && S.race && !S.race.result; i++) tickOnce(S.race); return S.race && S.race.t; }, get audio() { return audio; } }; // for poking at from the console

window.addEventListener('resize', () => { if ($('garage').classList.contains('on')) refresh(true); if (PV.canvas && PV.canvas.isConnected && PV.canvas.id === 'cpreview') { const dy = document.getElementById('cdyno'); if (dy) drawDyno(dy, PV.s); } if ($('chart') && S.race && S.race.result) drawChart(S.race); });
