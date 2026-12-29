// Preset boats. Every number is a garage parameter the simulation reads mechanically; nothing here scripts an outcome.
export const PRESETS = [
  { key: 'starter', name: 'Baan Suan Special', blurb: 'A farm pump engine on a fishing hull. Honest, slow, unkillable.',
    hullLength: 8.5, hullMass: 150, beam: 1.1, engineKw: 24, engineMass: 115, redline: 2900, peakTorqueRpm: 1800, inertia: 0.5, limiter: true, strength: 1.6,
    boostBar: 0, turboLag: 1, spoolRpm: 2000, enginePos: 0.24, shaftLength: 3.0, shaftAngle: 9, propDiameter: 0.27, propPitch: 0.22, gearRatio: 1,
    engineId: 'pump', turboId: 'none', gearboxId: 'direct', shaftId: 'tube', propId: 'brass',
    driverMass: 68, skill: 0.6, reckless: 0.2, diesel: true, livery: { hull: '#2e6fb5', stripe: '#ffd23a', trim: '#e8452c', engine: '#4d6b3a', helmet: '#f2f2f2' } },
  { key: 'na', name: 'Pink Mosquito', blurb: 'Featherweight racing hull, high-revving naturally aspirated four.',
    hullLength: 9.5, hullMass: 95, beam: 1.0, engineKw: 150, engineMass: 125, redline: 8200, peakTorqueRpm: 6000, inertia: 0.14, limiter: true, strength: 1.3,
    boostBar: 0, turboLag: 1, spoolRpm: 4000, enginePos: 0.22, shaftLength: 3.3, shaftAngle: 8, propDiameter: 0.19, propPitch: 0.25, gearRatio: 1,
    engineId: 'four', turboId: 'none', gearboxId: 'direct', shaftId: 'faired', propId: 'cleaver',
    driverMass: 58, skill: 0.85, reckless: 0.45, diesel: false, livery: { hull: '#ff2e93', stripe: '#19e3ff', trim: '#ffe14a', engine: '#c9d2dc', helmet: '#19e3ff' } },
  { key: 'diesel', name: 'Chao Phraya Thunder', blurb: 'A truck diesel with a turbo the size of a rice cooker. Wait for it.',
    hullLength: 10.5, hullMass: 165, beam: 1.1, engineKw: 120, engineMass: 260, redline: 4400, peakTorqueRpm: 2600, inertia: 0.45, limiter: true, strength: 2.6,
    boostBar: 1.6, turboLag: 0.9, spoolRpm: 2200, enginePos: 0.26, shaftLength: 3.5, shaftAngle: 8, propDiameter: 0.29, propPitch: 0.40, gearRatio: 1,
    engineId: 'truck', turboId: 'rice', gearboxId: 'direct', shaftId: 'pipe', propId: 'tug',
    driverMass: 75, skill: 0.75, reckless: 0.5, diesel: true, livery: { hull: '#ff7a1a', stripe: '#19e3ff', trim: '#ff2e93', engine: '#30343c', helmet: '#ffd23a' } },
  { key: 'experiment', name: 'Nong Tai (Little Death)', blurb: 'Short hull, engine hung off the stern, three bar of boost, no limiter. Do not.',
    hullLength: 7.0, hullMass: 70, beam: 0.95, engineKw: 300, engineMass: 210, redline: 9000, peakTorqueRpm: 6500, inertia: 0.12, limiter: false, strength: 2.6,
    boostBar: 2.5, turboLag: 0.5, spoolRpm: 5000, enginePos: 0.18, shaftLength: 3.2, shaftAngle: 8, propDiameter: 0.24, propPitch: 0.40, gearRatio: 1,
    engineId: 'v8', turboId: 'rice', gearboxId: 'direct', shaftId: 'carbon', propId: 'billet',
    propS: 900e6, propTf: 0.05, driverMass: 52, skill: 0.7, reckless: 0.95, diesel: false, livery: { hull: '#16161c', stripe: '#b6ff1a', trim: '#ff2e93', engine: '#e9c46a', helmet: '#ff2e2e' } },
  { key: 'buffalo', name: 'Flying Buffalo', blurb: 'Found by the test rig: 49 kg of hull, a metre-wide planing bottom and 1300 kW. It tends to take off.',
    hullLength: 8.3, hullMass: 49, beam: 0.95, engineKw: 380, engineMass: 103, redline: 9000, peakTorqueRpm: 6500, inertia: 0.12, limiter: true, strength: 4,
    boostBar: 2.9, turboLag: 0.5, spoolRpm: 5000, enginePos: 0.21, shaftLength: 2.5, shaftAngle: 8, propDiameter: 0.27, propPitch: 0.33, gearRatio: 1,
    engineId: 'f1', turboId: 'compound', gearboxId: 'direct', shaftId: 'knife', propId: 'billet',
    propS: 900e6, propTf: 0.05, hullMat: 'glass', driverMass: 67, skill: 0.34, reckless: 0.88, diesel: false, livery: { hull: '#f2f2f2', stripe: '#ff2e2e', trim: '#19e3ff', engine: '#8a5cff', helmet: '#ffe14a' } },
];

/** The garage's sliders: key, label, min, max, step, unit. */
export const PARAMS = [
  ['engineKw', 'Engine power (before boost)', 10, 600, 5, 'kW'],
  ['engineMass', 'Engine mass', 40, 500, 5, 'kg'],
  ['redline', 'Redline', 2000, 11000, 100, 'rpm'],
  ['peakTorqueRpm', 'Torque peak', 1000, 9000, 100, 'rpm'],
  ['inertia', 'Engine inertia', 0.05, 1.2, 0.01, 'kg m2'],
  ['strength', 'Block strength (x stock torque)', 1, 4, 0.1, ''],
  ['boostBar', 'Turbo boost', 0, 6, 0.05, 'bar'],
  ['turboLag', 'Turbo lag', 0.05, 4, 0.05, 's'],
  ['spoolRpm', 'Turbo spool', 500, 12000, 100, 'rpm'],
  ['hullLength', 'Hull length', 5, 16, 0.25, 'm'],
  ['hullMass', 'Hull mass', 40, 600, 5, 'kg'],
  ['beam', 'Hull beam', 0.6, 2.2, 0.05, 'm'],
  ['enginePos', 'Engine position (0 stern, 1 bow)', 0.04, 0.8, 0.01, ''],
  ['shaftLength', 'Shaft length', 1.5, 8, 0.05, 'm'],
  ['shaftAngle', 'Shaft running angle', 0, 40, 0.5, 'deg'],
  ['propDiameter', 'Propeller diameter', 0.1, 0.6, 0.005, 'm'],
  ['propPitch', 'Propeller pitch', 0.05, 1.2, 0.005, 'm'],
  ['gearRatio', 'Reduction gear (engine : prop)', 0.3, 4, 0.05, ': 1'],
  ['shaftCd', 'Shaft housing drag (0.6 bare tube, 0.25 faired)', 0.2, 1, 0.05, 'Cd'],
  ['driverMass', 'Driver weight', 40, 140, 1, 'kg'],
  ['skill', 'Driver skill', 0, 1, 0.05, ''],
  ['reckless', 'Driver recklessness', 0, 1, 0.05, ''],
  ['steady', 'Driver steadiness', 0, 1, 0.05, ''],
  ['care', 'Driver care for engines', 0, 1, 0.05, ''],
];

/** The career workshop's screws on the engine: the same shape as PARAMS. Their ranges come from what is fitted (src/career.js: screw), so the ends written here are only the widest they can be. */
export const SCREWS = [
  ['wastegate', 'Boost', 0, 6, 0.05, 'bar'],
  ['housing', 'Turbo housing (small to large)', 0.6, 1.6, 0.05, '\u00d7'],
  ['cutAt', 'Rev limit', 500, 16000, 50, 'rpm'],
];

/** What each slider does to the machine, for the garage's hover text. */
export const HINTS = {
  engineKw: 'Peak power before any boost. The torque curve is scaled to hit it.', engineMass: 'Weight on the engine mount. Moves the centre of gravity and the pitch inertia.',
  redline: 'Past this the engine damages itself. With a limiter fitted, fuel is cut here.', peakTorqueRpm: 'Where the torque curve peaks. Far below the redline = tractor; close to it = peaky.',
  inertia: 'Flywheel effect. Low = revs flare instantly when the prop breaks out of the water.', strength: 'How much more than stock torque the block survives. Boost beyond it accumulates damage.',
  boostBar: 'Each bar adds about 85% torque, once the turbo has spooled.', turboLag: 'Time constant of the turbo. Long lag = a hole after the prop drops in.', spoolRpm: 'Exhaust flow needed for full boost.',
  hullLength: 'Longer = more pitch inertia and planing area, and more wetted drag.', hullMass: 'Spread along the hull.', beam: 'Width of the planing bottom: more lift and buoyancy, more drag, more area for the air to get under.',
  enginePos: 'Where the engine sits along the hull. Aft = bow-high and lively; forward = planted, and prone to stuffing the bow.',
  shaftLength: 'Longer reaches the water at a flatter angle but swings the prop further with every pitch.', shaftAngle: 'The angle the driver aims for under way. He trims around it to keep the prop just buried.',
  shaftCd: 'At speed most of the drag is the shaft and skeg in the water, not the hull. A faired housing roughly halves it.',
  propDiameter: 'Load on the engine rises with the 5th power of diameter.', propPitch: 'Distance per turn. More pitch = more top speed if the engine can pull it.', gearRatio: 'Above 1 the prop turns slower than the engine and the engine feels less load. Below 1 is an overdrive: a small prop spun fast sits shallower and drags less shaft through the water.',
  wastegate: 'How hard the turbo is allowed to blow. The part was sold with a number on it; you can screw it past that. More boost is more torque, later, and more strain and heat in the block.',
  housing: 'Small: boost comes early and quickly, and the engine is choked at the top. Large: it breathes, and you wait.',
  cutAt: 'Where the limiter cuts the fuel. Above the redline she revs on, and wears for every second of it.',
  driverMass: 'He is movable ballast: he slides fore and aft to hold the trim.', skill: 'Reaction lag on what he sees and how firmly he corrects.', reckless: 'How much pitch and over-rev he tolerates before lifting, and how high he revs on the line.',
  steady: 'How alike the runs are. Low = brilliant one race and hopeless the next, with a wandering hand on the tiller. Test runs always show the usual self.', care: 'High = shifts early, feeds the throttle in, eases a hot or hurt engine. Low = quicker while it lasts.',
};

for (const p of PRESETS) if (p.shaftCd === undefined) p.shaftCd = 0.6;
/** What a number is when a boat was written down without it. */
export const blank = (k) => ({ gearRatio: 1, shaftCd: 0.6, steady: 0.7, care: 0.5 })[k] || 1.05;
{ const who = { starter: [0.7, 0.8], experiment: [0.35, 0.05], buffalo: [0.25, 0.2] }; for (const p of PRESETS) [p.steady, p.care] = who[p.key] || [0.7, 0.5]; }

// ---------------------------------------------------------------- livery and driver look (paint and hair: scenery only)
export const HAIR_NAMES = { none: 'None (helmet only)', ponytail: 'Ponytail', mane: 'Mane', mohawk: 'Mohawk', braids: 'Braids', comet: 'Comet (very long)' };
const LIV_COL = [['hull', 'Hull'], ['stripe', 'Stripe and shirt'], ['trim', 'Trim and beads'], ['engine', 'Engine'], ['helmet', 'Helmet'], ['hairCol', 'Hair'], ['skin', 'Skin']];
const LIV_DEF = { hull: '#ff2e93', stripe: '#19e3ff', trim: '#ffe14a', engine: '#4d6b3a', helmet: '#f2f2f2', hairCol: '#1a1016', skin: '#c88858', hairStyle: 'none', hairLen: 0.8, hairWild: 0.6, noHelmet: false, pattern: 'darts', number: '', garlands: 5, bow: 'none', seat: 'none', charm: 'none', top: 'none', hat: 'none', goggles: 'none', scarf: 'none', vest: 'none' };
export const PATTERN_NAMES = { darts: 'Darts', none: 'Plain', checks: 'Chequers', flames: 'Flames', bands: 'Slanted bands', scales: 'Naga scales', eye: 'Prow eye', lotus: 'Lotus border', scroll: 'Gold scrollwork', waves: 'Waves', tiger: 'Tigers', swallow: 'Swallows' };
/** What else can be put on her: looks only, like the paint. */
const FANCY = { bow: ['Bow', { none: 'Garlands only', naga: 'Naga head' }], seat: ['Seat', { none: 'The floor', crate: 'Beer crate', cushion: 'Cushion' }], charm: ['Lucky charm', { none: 'None', dog: 'Nodding dog', bell: 'Brass bell', flag: 'Pennant', lamp: 'Festival bulbs' }],
  top: ['Shirt', { none: 'T-shirt', singlet: 'Singlet', flower: 'Flowered shirt', football: 'Football shirt', work: 'Work jacket', race: 'Race jacket' }], hat: ['On the head', { none: 'Full helmet', open: 'Open helmet', mx: 'Motocross helmet', cap: 'Backwards cap', straw: 'Straw hat', bucket: 'Bucket hat' }],
  goggles: ['Goggles', { none: 'None', on: 'Goggles' }], scarf: ['Scarf', { none: 'None', on: 'Scarf' }], vest: ['Life jacket', { none: 'None', on: 'Life jacket' }] };
export const FANCIES = Object.fromEntries(Object.entries(FANCY).map(([k, v]) => [k, Object.keys(v[1])]));
/** Make any livery object safe and complete (saves and challenge links come from outside). Returns the same object. */
export function cleanLivery(l) {
  if (!l || typeof l !== 'object') l = {};
  for (const [k] of LIV_COL) if (!/^#[0-9a-fA-F]{6}$/.test(l[k])) l[k] = LIV_DEF[k];
  if (!HAIR_NAMES[l.hairStyle]) l.hairStyle = 'none';
  if (!PATTERN_NAMES[l.pattern]) l.pattern = 'darts'; for (const k in FANCY) if (!Object.prototype.hasOwnProperty.call(FANCY[k][1], l[k])) l[k] = 'none'; l.number = String(l.number === undefined || l.number === null ? '' : l.number).replace(/[^0-9A-Za-z]/g, '').slice(0, 2); l.garlands = Math.max(0, Math.min(9, Number.isFinite(+l.garlands) ? Math.round(+l.garlands) : 5));
  l.hairLen = Math.max(0.2, Math.min(2.2, Number.isFinite(+l.hairLen) ? +l.hairLen : LIV_DEF.hairLen)); l.hairWild = Math.max(0, Math.min(1, Number.isFinite(+l.hairWild) ? +l.hairWild : LIV_DEF.hairWild)); l.noHelmet = !!l.noHelmet;
  for (const k of Object.keys(l)) if (!(k in LIV_DEF)) delete l[k];
  return l;
}
export const LIVERY_SCHEMES = [['Hot pink', '#ff2e93', '#19e3ff', '#ffe14a', '#3a3f4a', '#ffffff'], ['Chrome', '#c9d2dc', '#10121b', '#ff2e93', '#8a94a0', '#10121b'], ['Cyan', '#19e3ff', '#ffe14a', '#ff2e93', '#22303a', '#ffe14a'], ['Taxi', '#ffe14a', '#1f9d55', '#10121b', '#4d6b3a', '#1f9d55'], ['Monk', '#ff7a1a', '#7a1f1f', '#ffe14a', '#5a3a22', '#ff7a1a'], ['Royal', '#3b2a8c', '#ffd23a', '#ffffff', '#2a2a33', '#ffd23a'], ['Jade', '#0f8f6f', '#f4e4c4', '#ff7a1a', '#2f3b35', '#f4e4c4'], ['Black flag', '#15161c', '#ff2e2e', '#c9d2dc', '#15161c', '#ff2e2e']];
/** The editor's markup. Every control carries data-liv; the screen that hosts it listens for input events. */
export function liveryEditor(l) {
  cleanLivery(l);
  return `<div class="livgrid">${LIV_COL.map(([k, n]) => `<label class="sw"><input type="color" data-liv="${k}" value="${l[k]}"><span>${n}</span></label>`).join('')}</div>
    <div class="presets" style="margin:8px 0">${LIVERY_SCHEMES.map((sc, i) => `<button data-scheme="${i}" class="swatch" title="${sc[0]}" style="background:linear-gradient(135deg, ${sc[1]} 0 50%, ${sc[2]} 50% 75%, ${sc[3]} 75%)">${sc[0]}</button>`).join('')}</div>
    <div class="row"><label>Hull pattern</label><select data-liv="pattern">${Object.entries(PATTERN_NAMES).map(([k, n]) => `<option value="${k}" ${l.pattern === k ? 'selected' : ''}>${n}</option>`).join('')}</select><output></output></div>
    <div class="row"><label>Race number</label><input type="text" data-liv="number" maxlength="2" value="${l.number}" placeholder="none" style="width:5em"><output></output></div>
    <div class="row"><label>Prow garlands</label><input type="range" autocomplete="off" data-liv="garlands" min="0" max="9" step="1" value="${l.garlands}"><output data-out="garlands">${l.garlands}</output></div>
    ${Object.entries(FANCY).map(([q, [name, of]]) => `<div class="row"><label>${name}</label><select data-liv="${q}">${Object.entries(of).map(([k, v]) => `<option value="${k}" ${l[q] === k ? 'selected' : ''}>${v}</option>`).join('')}</select><output></output></div>`).join('')}
    <div class="row"><label>Hair</label><select data-liv="hairStyle">${Object.entries(HAIR_NAMES).map(([k, n]) => `<option value="${k}" ${l.hairStyle === k ? 'selected' : ''}>${n}</option>`).join('')}</select><output></output></div>
    <div class="row"><label>Hair length</label><input type="range" autocomplete="off" data-liv="hairLen" min="0.2" max="2.2" step="0.05" value="${l.hairLen}"><output data-out="hairLen">${(+l.hairLen).toFixed(2)} m</output></div>
    <div class="row"><label>Wildness</label><input type="range" autocomplete="off" data-liv="hairWild" min="0" max="1" step="0.05" value="${l.hairWild}"><output data-out="hairWild">${Math.round(l.hairWild * 100)}%</output></div>
    <div class="row"><label>No helmet</label><span><input type="checkbox" data-liv="noHelmet" ${l.noHelmet ? 'checked' : ''}> <small>bare head, hair on top. The hair is drawn physics: it never touches the race.</small></span><output></output></div>`;
}
/** Apply one editor event to a livery. Returns true if it changed something. */
export function liveryInput(l, t) {
  if (t.dataset.scheme !== undefined) { const sc = LIVERY_SCHEMES[+t.dataset.scheme]; if (!sc) return false; Object.assign(l, { hull: sc[1], stripe: sc[2], trim: sc[3], engine: sc[4], helmet: sc[5] }); return 'rebuild'; }
  const k = t.dataset.liv; if (!k) return false;
  l[k] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; cleanLivery(l);
  const o = t.parentElement && t.parentElement.querySelector('[data-out]'); if (o) o.textContent = k === 'hairLen' ? l.hairLen.toFixed(2) + ' m' : k === 'garlands' ? l.garlands : Math.round(l.hairWild * 100) + '%';
  if (t.type === 'text') t.value = l[k];
  return true;
}
/** The distances there are to race over, in metres. */
export const DISTANCES = [100, 200, 300, 400, 800, 1600];
