// Career: money, parts, drivers, wear and a ladder of rival crews. Data and rules only (no DOM, no simulation):
// it hands the race a spec and reads the race's result, so it can be swapped for Witchball's living world later.
import { PRESETS, cleanLivery } from './presets.js';
import { hash32 } from './rng.js';
import { B_PETITION } from './names.js';
import { seatIn, skillOf } from './drivers.js';
import { pace, ticketOf } from './reach.js';
import { hullExtras, loadOf, loadOnto, make as makeWork, read as readWork } from './hullwork.js';
import { guest } from './strangers.js';
import { recipeOf, cleanMods, modded, billOf, costOf, heatOf } from './engine-mods.js';
const P = Object.fromEntries(PRESETS.map((p) => [p.key, p])), mod = (p, o) => Object.assign(JSON.parse(JSON.stringify(p)), o);

export const HULLS = {
  sampan: { name: 'Old fishing hull', mat: 'teak', price: 6000, hullLength: 8.5, hullMass: 150, beam: 1.1, note: 'Heavy, wide, forgiving.' },
  racer: { name: 'Teak racer', mat: 'teak', price: 8000, hullLength: 9.5, hullMass: 95, beam: 1.0, note: 'A proper narrow racing hull.' },
  stub: { name: 'Short sprint hull', mat: 'ply', price: 14000, hullLength: 7.0, hullMass: 58, beam: 0.95, note: 'Light and twitchy. Pitches like a see-saw.' },
  skiff: { name: 'Plywood skiff', mat: 'ply', price: 3500, hullLength: 7.5, hullMass: 118, beam: 1.15, note: 'Short, cheap and lighter than the fishing hull.' },
  barge: { name: 'Cut-down rice barge', mat: 'teak', price: 3000, hullLength: 11.5, hullMass: 215, beam: 1.3, note: 'Enormous and calm. Carries any engine. Carries it slowly.' },
  dugout: { name: 'Dugout log', mat: 'log', price: 1200, hullLength: 6.5, hullMass: 170, beam: 0.8, note: 'One tree. Narrow, heavy, and older than the engine.' },
  ferry: { name: 'Retired ferry tender', mat: 'teak', price: 6000, hullLength: 13.5, hullMass: 190, beam: 1.2, note: 'Thirteen and a half metres. Nothing on this river lifts its bow.' },
  dart: { name: 'Aluminium dart', mat: 'alu', price: 23000, hullLength: 7.8, hullMass: 54, beam: 0.85, note: 'Riveted aluminium. Narrow, light and nervous.' },
  fibre: { name: 'Fibreglass sprinter', mat: 'glass', price: 19000, hullLength: 9.0, hullMass: 70, beam: 0.95, note: 'A moulded racing hull. Light for its length.' },
  lance: { name: 'Temple lance', mat: 'teak', price: 32000, hullLength: 12.0, hullMass: 86, beam: 0.9, note: 'Twelve metres of hull to keep the bow down in rough water.' },
  flyer: { name: 'Wide-beam flyer', mat: 'glass', price: 36000, hullLength: 8.3, hullMass: 50, beam: 1.25, note: 'A wide, flat, very light bottom. The air loves it. Read the forecast.' },
  raft: { name: 'Bamboo raft with ambitions', mat: 'bamboo', price: 800, hullLength: 6.0, hullMass: 130, beam: 1.6, note: 'Wide, flat and short. Technically a hull.' },
  canoe: { name: 'Racing canoe', mat: 'teak', price: 11000, hullLength: 8.8, hullMass: 78, beam: 0.8, note: 'Narrow enough to sit astride.' },
  kingfisher: { name: 'Kingfisher', mat: 'glass', price: 52000, hullLength: 11.2, hullMass: 58, beam: 0.85, note: 'Long, narrow and light: the calm-water record hull.' },
  storm: { name: 'Storm hull', mat: 'teak', price: 28000, hullLength: 12.5, hullMass: 120, beam: 1.0, note: 'Long and weighty. Built for the monsoon meets nobody else finishes.' },
  wafer: { name: 'Balsa wafer', mat: 'balsa', price: 60000, hullLength: 7.2, hullMass: 36, beam: 1.0, note: 'Thirty-six kilograms and seven metres. The lightest thing afloat.' },
  carbon: { name: 'Carbon needle', mat: 'carbon', price: 95000, hullLength: 10.5, hullMass: 42, beam: 0.9, note: 'Forty-two kilograms. Do not sneeze near it.' },
  needle: { name: 'Lacquered needle', mat: 'teak', price: 30000, hullLength: 10.5, hullMass: 62, beam: 0.95, note: 'Long, light and stable. The air gets under it at speed.' },
};
export const ENGINES = {
  pump: { name: 'Farm pump single', price: 4000, engineKw: 24, engineMass: 115, redline: 2900, peakTorqueRpm: 1800, inertia: 0.5, strength: 1.6, diesel: true, gov: true, note: 'Governed. Unkillable.' },
  tiller: { name: 'Two-stroke tiller', price: 1500, engineKw: 11, engineMass: 38, redline: 5600, peakTorqueRpm: 4400, inertia: 0.06, strength: 1.1, diesel: false, gov: false, note: 'Off a rice-field cultivator. Thirty-eight kilograms of noise.' },
  twin: { name: 'V-twin generator', price: 6500, engineKw: 36, engineMass: 68, redline: 4800, peakTorqueRpm: 3200, inertia: 0.18, strength: 1.5, diesel: false, gov: true, note: 'Light for its power. Governed, so it will not hurt itself.' },
  taxi: { name: 'Taxi 2.0 gas four', price: 17000, engineKw: 85, engineMass: 138, redline: 6000, peakTorqueRpm: 4000, inertia: 0.22, strength: 1.7, diesel: false, gov: false, note: 'A million kilometres on gas and still pulling.' },
  pickup: { name: 'Pickup 2.5 diesel', price: 9000, engineKw: 70, engineMass: 190, redline: 4200, peakTorqueRpm: 2400, inertia: 0.4, strength: 2.2, diesel: true, gov: true, note: 'Torque everywhere. Loves a turbo.' },
  four: { name: 'Twin-carb 1.6 four', price: 20000, engineKw: 110, engineMass: 120, redline: 7800, peakTorqueRpm: 5600, inertia: 0.15, strength: 1.4, diesel: false, gov: false, note: 'Light and revvy. No limiter unless you buy one.' },
  kei: { name: 'Kei-truck triple', price: 4500, engineKw: 34, engineMass: 62, redline: 7200, peakTorqueRpm: 4800, inertia: 0.08, strength: 1.3, diesel: false, gov: false, note: 'Small, light, revs for ever. No governor.' },
  tractor: { name: 'Tractor three diesel', price: 5000, engineKw: 45, engineMass: 210, redline: 2600, peakTorqueRpm: 1500, inertia: 0.6, strength: 3.2, diesel: true, gov: true, note: 'All torque, no revs. Overdrive gearing wakes it up. Takes any turbo.' },
  rally: { name: 'Rally 2.0 sixteen-valve', price: 34000, engineKw: 150, engineMass: 132, redline: 8400, peakTorqueRpm: 6200, inertia: 0.11, strength: 2.0, diesel: false, gov: false, note: 'Built for boost and it shows.' },
  moto: { name: 'Superbike 1000', price: 42000, engineKw: 135, engineMass: 74, redline: 11000, peakTorqueRpm: 9000, inertia: 0.05, strength: 1.2, diesel: false, gov: true, note: 'Seventy-four kilograms, eleven thousand rpm. Happy on direct drive with a small prop.' },
  rotary: { name: 'Twin-rotor rotary', price: 54000, engineKw: 170, engineMass: 105, redline: 9000, peakTorqueRpm: 6600, inertia: 0.07, strength: 1.3, diesel: false, gov: false, note: 'Spins like a turbine, weighs nothing, hates being lugged.' },
  truck: { name: 'Truck six diesel', price: 32000, engineKw: 150, engineMass: 300, redline: 4000, peakTorqueRpm: 2200, inertia: 0.5, strength: 3.0, diesel: true, gov: true, note: 'An anvil. Takes huge boost.' },
  six: { name: 'Straight-six twin-cam', price: 44000, engineKw: 180, engineMass: 190, redline: 7200, peakTorqueRpm: 5000, inertia: 0.2, strength: 1.8, diesel: false, gov: false, note: 'The racer\'s choice.' },
  scooter: { name: 'Scooter 150', price: 1000, engineKw: 9, engineMass: 30, redline: 9000, peakTorqueRpm: 7000, inertia: 0.03, strength: 1.2, diesel: false, gov: true, note: 'Thirty kilograms. Sounds like a wasp in a tin.' },
  boxer: { name: 'Flat-four boxer', price: 22000, engineKw: 100, engineMass: 112, redline: 6800, peakTorqueRpm: 4400, inertia: 0.13, strength: 2.1, diesel: false, gov: false, note: 'Low and tough. Was a rally car once.' },
  two6: { name: 'Two-stroke triple', price: 38000, engineKw: 120, engineMass: 66, redline: 9500, peakTorqueRpm: 8200, inertia: 0.05, strength: 1.1, diesel: false, gov: false, note: 'All its power lives in the last thousand rpm.' },
  v6: { name: 'Minivan V6', price: 30000, engineKw: 160, engineMass: 165, redline: 6600, peakTorqueRpm: 4600, inertia: 0.2, strength: 1.9, diesel: false, gov: true, note: 'Smooth, sensible, governed. The family choice.' },
  v10: { name: 'Lorry V10 diesel', price: 85000, engineKw: 330, engineMass: 480, redline: 3000, peakTorqueRpm: 1700, inertia: 1.0, strength: 3.8, diesel: true, gov: true, note: 'Nearly half a tonne. The strongest block in the shop.' },
  f1: { name: 'Three-litre race V10', price: 400000, engineKw: 560, engineMass: 98, redline: 11000, peakTorqueRpm: 9200, inertia: 0.05, strength: 1.4, diesel: false, gov: true, note: 'Ninety-eight kilograms. Turns 18,000, geared down to 11,000 at the shaft. Nobody will say where it came from.' },
  flat6: { name: 'Air-cooled flat six', price: 90000, engineKw: 240, engineMass: 168, redline: 7800, peakTorqueRpm: 5800, inertia: 0.18, strength: 1.7, diesel: false, gov: false, note: 'Low, light and howling.' },
  bus: { name: 'Bus eight diesel', price: 48000, engineKw: 225, engineMass: 420, redline: 3200, peakTorqueRpm: 1800, inertia: 0.8, strength: 3.6, diesel: true, gov: true, note: 'Four hundred kilograms. Wants overdrive gearing to reach any speed, and takes any boost.' },
  v12: { name: 'Marine V12', price: 260000, engineKw: 480, engineMass: 380, redline: 6500, peakTorqueRpm: 4500, inertia: 0.4, strength: 2.4, diesel: false, gov: true, note: 'Out of a patrol boat. Nobody asked which one.' },
  v8: { name: 'Big-block V8', price: 140000, engineKw: 300, engineMass: 230, redline: 7000, peakTorqueRpm: 4800, inertia: 0.25, strength: 2.2, diesel: false, gov: false, note: 'Too much.' },
};
export const TURBOS = {
  none: { name: 'No turbo', price: 0, boostBar: 0, turboLag: 1, spool: 0.5 },
  small: { name: 'Scrapyard turbo', price: 9000, boostBar: 0.8, turboLag: 0.4, spool: 0.45, note: '+0.8 bar, quick to spool.' },
  big: { name: 'Lorry turbo', price: 22000, boostBar: 1.6, turboLag: 0.9, spool: 0.52, note: '+1.6 bar and a second of nothing first.' },
  nitrous: { name: 'Whipped-cream charger', price: 5000, boostBar: 0.4, turboLag: 0.1, spool: 0.05, note: '+0.4 bar from the first turn of the crank. A small, instant shove.' },
  compound: { name: 'Compound twins', price: 68000, boostBar: 2.6, turboLag: 0.7, spool: 0.45, note: '+2.6 bar: a small turbo feeding a big one.' },
  charger: { name: 'Roots supercharger', belt: true, price: 24000, boostBar: 0.7, turboLag: 0.1, spool: 0.12, note: '+0.7 bar the instant you ask. Belt driven: no waiting.' },
  twin: { name: 'Twin-scroll turbo', price: 30000, boostBar: 1.2, turboLag: 0.35, spool: 0.4, note: '+1.2 bar and awake early.' },
  leaf: { name: 'Leaf-blower turbo', price: 3000, boostBar: 0.3, turboLag: 0.2, spool: 0.3, note: '+0.3 bar. Safe on almost anything.' },
  marine: { name: 'Tug-boat turbo', price: 38000, boostBar: 2.0, turboLag: 1.4, spool: 0.5, note: '+2.0 bar, eventually. Made for engines that run all day.' },
  screw: { name: 'Twin-screw blower', belt: true, price: 52000, boostBar: 1.3, turboLag: 0.1, spool: 0.1, note: '+1.3 bar with no lag at all.' },
  vnt: { name: 'Variable-vane turbo', price: 46000, boostBar: 1.5, turboLag: 0.25, spool: 0.34, note: '+1.5 bar with almost no lag. Off a modern lorry.' },
  jet: { name: 'The Jet Engine Core', price: 110000, boostBar: 3.4, turboLag: 1.8, spool: 0.66, note: '+3.4 bar after two seconds of silence.' },
  rice: { name: 'The Rice Cooker', price: 48000, boostBar: 2.6, turboLag: 1.3, spool: 0.6, note: '+2.6 bar.' },
};
export const DRIVERS = {
  lek: { name: 'Uncle Lek', wage: 0, driverMass: 78, skill: 0.5, reckless: 0.2, steady: 0.7, care: 0.8, note: 'Family. Careful. Free.' },
  somchai: { name: '"Mad" Somchai', wage: 400, driverMass: 62, skill: 0.65, reckless: 0.95, steady: 0.3, care: 0.1, note: 'Never lifts. Ever.' },
  ploy: { name: 'Nong Ploy', wage: 700, driverMass: 48, skill: 0.78, reckless: 0.5, steady: 0.6, care: 0.55, note: '48 kg and sharp hands.' },
  bua: { name: 'Granny Bua', wage: 150, driverMass: 50, skill: 0.62, reckless: 0.05, steady: 0.92, care: 0.85, note: 'Fifty kilograms. Will not be hurried.' },
  kid: { name: 'The Kid', wage: 450, driverMass: 44, skill: 0.45, reckless: 0.85, steady: 0.15, care: 0.2, note: 'Forty-four kilograms and no fear. No sense either.' },
  noi: { name: 'Jockey Lek Noi', wage: 1200, driverMass: 41, skill: 0.74, reckless: 0.7, steady: 0.75, care: 0.6, note: 'Rode horses. The lightest hands on the river, attached to the lightest man.' },
  prasert: { name: 'Captain Prasert', wage: 800, driverMass: 86, skill: 0.9, reckless: 0.15, steady: 0.95, care: 0.9, note: 'Ferry captain, thirty years. Never bent a boat.' },
  monk: { name: 'Novice Tham', wage: 0, driverMass: 52, skill: 0.5, reckless: 0.0, steady: 0.5, care: 0.95, note: 'Drives for merit, not money. Will not take a risk of any kind.' },
  twins: { name: 'Fah of the Twins', wage: 900, driverMass: 47, skill: 0.8, reckless: 0.5, steady: 0.8, care: 0.6, note: 'Light, quick and level-headed.' },
  ghost: { name: 'The Ghost of Bang Sai', wage: 2200, driverMass: 60, skill: 0.97, reckless: 0.9, steady: 0.7, care: 0.05, note: 'The best hands on the river and no regard for your engine.' },
  anan: { name: 'Khun Anan', wage: 2500, driverMass: 70, skill: 0.96, reckless: 0.35, steady: 0.9, care: 0.4, note: 'Three-time river champion. Charges like it.' },
};
export const EXTRAS = { limiter: { name: 'Rev limiter', price: 2500, note: 'Cuts fuel at the redline. Saves petrol engines from themselves.' }, forged: { name: 'Forged internals', price: 15000, note: '+0.8 block strength on whatever engine is fitted. No faster by itself: it is what lets the block live with more boost.' },
  intercooler: { name: 'Intercooler', price: 8000, note: 'Cooler, denser charge: 12% more boost from the same turbo, and it answers a quarter sooner. Does nothing without a turbo. More boost is more strain on the block.' },
  studs: { name: 'Head studs and copper gasket', price: 6000, note: '+0.4 block strength. Stacks with forged internals. Protection, not speed.' },
  strip: { name: 'Stripped and sanded hull', price: 3000, note: 'Every spare plank, seat and coat of paint off: hull mass x0.85.' },
  dryice: { name: 'Lightweight ancillaries', price: 9000, note: 'Alloy pulleys, no alternator, small tank: 9% off the engine weight.' },
  flywheel: { name: 'Lightened flywheel', price: 3000, note: 'Engine inertia x0.6. Revs rise faster, and run away faster when the prop comes out.' } };
/** Shaft housings. shaftCd is the drag coefficient of the wetted shaft (most of the drag at speed); each allows a range of lengths. */
export const SHAFTS = {
  tube: { name: 'Bare steel tube', coreD: 0.022, coreS: 400e6, tubeD: 0.05, tubeK: 0.84, tubeS: 300e6, price: 0, shaftCd: 0.6, lenMin: 2.4, lenMax: 3.6, note: 'What every longtail starts with.' },
  pipe: { name: 'Long water-pipe shaft', coreD: 0.032, coreS: 400e6, tubeD: 0.06, tubeK: 0.82, tubeS: 250e6, price: 2500, shaftCd: 0.66, lenMin: 3.0, lenMax: 5.2, note: 'Reaches flat water from a long way forward. Thick, so it drags.' },
  sleeve: { name: 'Greased sleeve', coreD: 0.026, coreS: 500e6, tubeD: 0.054, tubeK: 0.84, tubeS: 300e6, price: 6000, shaftCd: 0.45, lenMin: 2.2, lenMax: 4.0, note: 'A smooth outer sleeve over the tube.' },
  faired: { name: 'Faired housing', coreD: 0.030, coreS: 600e6, tubeD: 0.055, tubeK: 0.84, tubeS: 450e6, price: 16000, shaftCd: 0.25, lenMin: 2.2, lenMax: 4.0, note: 'A streamlined section. Roughly halves the shaft drag. More speed means more air under the hull.' },
  bamboo: { name: 'Bamboo pole', coreD: 0.020, coreS: 400e6, tubeD: 0.07, tubeK: 0.7, tubeS: 60e6, tubeE: 15e9, tubeRho: 700, price: 400, shaftCd: 0.75, lenMin: 2.6, lenMax: 4.4, note: 'Thick and rough. Cheap reach.' },
  carbon: { name: 'Carbon aerofoil', coreD: 0.032, coreS: 700e6, tubeD: 0.053, tubeK: 0.8, tubeS: 600e6, tubeE: 70e9, tubeRho: 1550, price: 34000, shaftCd: 0.2, lenMin: 2.0, lenMax: 4.2, note: 'A moulded wing section around the shaft.' },
  knife: { name: 'Knife-edge titanium', coreD: 0.030, coreS: 900e6, tubeD: 0.045, tubeK: 0.7, tubeS: 880e6, tubeE: 110e9, tubeRho: 4500, price: 62000, shaftCd: 0.16, lenMin: 1.8, lenMax: 4.5, note: 'Thin enough to shave with.' },
};
/** Gearboxes: the range of ratios you may set (engine turns : prop turns) and the weight they add at the engine. */
export const GEARBOXES = {
  direct: { name: 'Direct drive', price: 0, gMin: 1, gMax: 1, mass: 0, note: 'Shaft bolted to the crank. One ratio: 1 to 1.' },
  tractor: { name: 'Tractor reduction box', price: 4500, gMin: 1, gMax: 2.5, mass: 26, note: 'Slows the prop so the engine can turn a bigger one. Heavy. Wins short sprints on heavy hulls; on a light racing hull over 300 m it never beat direct drive.' },
  chain: { name: 'Overdrive chain case', price: 8000, gMin: 0.7, gMax: 1, mass: 13, note: 'Spins a small prop faster than the engine. A small prop sits shallow and drags less shaft.' },
  bike: { name: 'Motorbike primary drive', price: 3000, gMin: 1, gMax: 1.6, mass: 9, note: 'A light, mild reduction.' },
  step: { name: 'Step-up belt drive', price: 12000, gMin: 0.5, gMax: 1, mass: 8, note: 'Belt overdrive down to 0.5. Light.' },
  quick: { name: 'Quick-change box', price: 26000, gMin: 0.6, gMax: 2.5, mass: 18, note: 'Both directions, swappable at the slip.' },
  mag: { name: 'Magnesium race box', price: 72000, gMin: 0.5, gMax: 3, mass: 7, note: 'Every ratio, seven kilograms.' },
};
/** Propellers: what sizes the blank can be cut to, and the spinning mass it adds to the engine. */
export const PROPS = {
  brass: { name: 'Hand-beaten brass two-blade', blades: 2, propS: 110e6, propTf: 0.06, price: 0, dMin: 0.22, dMax: 0.30, pMax: 0.28, inertia: 0.03, note: 'Made by the prop man from a temple bowl.' },
  alloy: { name: 'Cast alloy three-blade', blades: 3, propS: 140e6, propTf: 0.06, price: 3500, dMin: 0.20, dMax: 0.34, pMax: 0.36, inertia: 0.02, note: 'More pitch than brass will hold.' },
  tug: { name: 'Tug-boat bronze', blades: 3, propS: 250e6, propTf: 0.07, price: 7000, dMin: 0.30, dMax: 0.50, pMax: 0.52, inertia: 0.09, note: 'Huge and heavy. A big prop shoves a heavy boat off the line, then sits deep and drags its shaft at speed.' },
  weedless: { name: 'Weedless two-blade', blades: 2, propS: 180e6, propTf: 0.05, price: 1800, dMin: 0.24, dMax: 0.32, pMax: 0.3, inertia: 0.015, note: 'Light, swept blades. A little more than brass in every direction.' },
  paddle: { name: 'Five-blade paddle', blades: 5, propS: 220e6, propTf: 0.05, price: 9500, dMin: 0.26, dMax: 0.44, pMax: 0.34, inertia: 0.06, note: 'Big and shallow-pitched. Hauls heavy boats off the line.' },
  cleaver: { name: 'Stainless cleaver', blades: 3, propS: 500e6, propTf: 0.045, price: 14000, dMin: 0.16, dMax: 0.36, pMax: 0.62, inertia: 0.02, note: 'Thin blades, steep pitch. The racer\'s prop.' },
  mini: { name: 'Needle sprint prop', blades: 2, propS: 500e6, propTf: 0.06, price: 9000, dMin: 0.12, dMax: 0.2, pMax: 0.4, inertia: 0.005, note: 'Tiny. Sits shallow, drags almost no shaft, needs revs.' },
  chopper: { name: 'Surface chopper', blades: 4, propS: 600e6, propTf: 0.055, price: 22000, dMin: 0.2, dMax: 0.34, pMax: 0.75, inertia: 0.012, note: 'Very steep pitch for big power.' },
  billet: { name: 'Billet racing cleaver', blades: 3, propS: 900e6, propTf: 0.05, price: 38000, dMin: 0.12, dMax: 0.40, pMax: 0.9, inertia: 0.008, note: 'Any size, any pitch, almost no spinning mass.' },
};
export const TABLES = { hull: HULLS, engine: ENGINES, turbo: TURBOS, shaft: SHAFTS, gearbox: GEARBOXES, prop: PROPS };
export const KINDS = Object.keys(TABLES), STARTER = { hull: 'sampan', engine: 'pump', turbo: 'none', shaft: 'tube', gearbox: 'direct', prop: 'brass' };
/** How far a part goes in the player's hands. The card (dMin, pMax, gMin...) is what it was made for: the shops, the prop man and the rival crews keep to it.
 *  Past the card nothing in the workshop says no; the river does. A propeller can be cut down as far as you like and twisted as steep as you like (past its card the blades are weaker: propSAt),
 *  a shaft sawn short or sleeved longer, a gearbox given other cogs. A propeller made to measure was paid for by its size, so it does not grow; direct drive has no cogs to change. */
const r05 = (x) => Math.round(x * 20) / 20;
export const REACH = {
  prop: (p) => ({ d: [Math.min(0.12, p.dMin), p.work ? p.dMax : +Math.min(0.5, p.dMax * 1.2).toFixed(2)], p: [0.08, 0.9] }),
  gearbox: (g) => (g.gMin === g.gMax ? [g.gMin, g.gMax] : [Math.max(0.35, r05(g.gMin * 0.7)), Math.min(4, r05(g.gMax * 1.4))]),
  shaft: (s) => [1.5, s.work ? s.lenMax : +Math.min(6.5, s.lenMax * 1.3).toFixed(1)],
};
/** What the blades of a propeller will stand at this pitch. Twisted steeper than it was cast for, the metal has been worked where it is thinnest. */
export const propSAt = (p, pitch) => (pitch > p.pMax + 1e-9 ? p.propS * p.pMax / pitch : p.propS);
const reach = (c, k) => (k === 'shaftLength' ? REACH.shaft(SHAFTS[c.shaft]) : k === 'gearRatio' ? REACH.gearbox(GEARBOXES[c.gearbox]) : k === 'propDiameter' ? REACH.prop(PROPS[c.prop]).d : k === 'propPitch' ? REACH.prop(PROPS[c.prop]).p : null);
/** The screws on the engine: kept in the tune only when somebody has turned them, each as a share of what the part came with. */
const SCREW = { wastegate: [0.3, 1.6], housing: [0.6, 1.6], cutAt: [0.7, 1.2] };
export function screwsOf(o) { const out = {}; for (const [k, [a, b]] of Object.entries(SCREW)) { const v = o && o[k] !== null && Number.isFinite(+o[k]) ? +Math.max(a, Math.min(b, +o[k])).toFixed(4) : 1; if (Math.abs(v - 1) > 1e-4) out[k] = v; } return out; }
/** The same in words: [what, how it is, whether it has been turned]. */
export function screwWords(o) { const x = screwsOf(o), p = (k) => `${Math.round((x[k] || 1) * 100)}%`; return [['Boost', `${p('wastegate')} of what the part came with`, !!x.wastegate], ['Turbo housing', `${p('housing')} of its size`, !!x.housing], ['Rev limit', `${p('cutAt')} of the redline`, !!x.cutAt]]; }
/** What a tune holds besides the six settings: where the weight is, and the screws. */
export const oddsOf = (o) => Object.assign(loadOf(o), screwsOf(o));
/** One screw as the workshop shows it: { v, lo, hi, stock, off }, in bar, times and rpm; off is why it cannot be turned. */
export function screw(c, k) {
  const t = TURBOS[c.turbo], e = engineOf(c) || ENGINES[c.engine], one = k === 'wastegate' ? t.boostBar * (c.intercooler ? 1.12 : 1) : k === 'cutAt' ? e.redline : 1, x = screwsOf(c.tune)[k] || 1, n = k === 'cutAt' ? 0 : 2;
  const off = k === 'cutAt' ? (e.gov || c.limiter ? '' : 'Fit a rev limiter first: the shops have it under EXTRAS.') : !(t.boostBar > 0) ? 'Fit a turbo first.' : k === 'housing' && t.belt ? 'A supercharger is driven by a belt: it has no housing to change.' : '';
  const st = k === 'cutAt' ? 50 : 0.05, at = (q) => +(one * q).toFixed(n), even = (q, f) => +(f(one * q / st + (f === Math.ceil ? -1e-6 : 1e-6)) * st).toFixed(n); /* the slider's ends on its own steps */ return off ? { v: at(1), lo: at(1), hi: at(1), stock: at(1), off } : { v: at(x), lo: even(SCREW[k][0], Math.ceil), hi: even(SCREW[k][1], Math.floor), stock: at(1), off };
}
/** What to say about a propeller twisted past its card, or nothing. */
export function twisted(c) { const p = PROPS[c.prop], x = c.tune.propPitch; return x > p.pMax + 1e-9 ? `Twisted past the ${p.pMax} m she was cast for: the blades hold ${Math.round(100 * propSAt(p, x) / p.propS)}% of what they did.` : ''; }
/** The rev limit of a boat that is only a sheet of numbers (free-build), in rpm, and moving it. */
export const cutOf = (s) => Math.round(s.redline * (s.cutAt > 0 ? s.cutAt : 1)), cutSpan = (s) => [Math.ceil(s.redline * SCREW.cutAt[0] / 50) * 50, Math.floor(s.redline * SCREW.cutAt[1] / 50) * 50];
export function setCut(s, rpm) { const x = screwsOf({ cutAt: Math.abs(rpm - s.redline) < 1 ? 1 : rpm / s.redline }).cutAt; if (x) s.cutAt = x; else delete s.cutAt; return cutOf(s); }
export function turn(c, k, v) { const s = screw(c, k); if (s.off) return s.v; const one = k === 'housing' ? 1 : s.stock, x = Math.abs(v - s.stock) < 1e-9 ? 1 : v / one, w = screwsOf({ [k]: x }); delete c.tune[k]; Object.assign(c.tune, w); return screw(c, k).v; }
/** What the screws do to her. Boost: below what it is set to, a turbo blows what the gas gives it, so a higher setting is not sooner, only further: full boost comes at more revs, and a lower one at fewer.
 *  Housing: a small one spins the wheel up early and chokes the engine flat out; a large one the other way about. How much power the choke costs is a round figure, not a measured one. */
function screwed(c, s) {
  const x = screwsOf(c.tune), t = TURBOS[c.turbo], w = x.wastegate || 1, h = t.belt ? 1 : x.housing || 1;
  if (t.boostBar > 0 && w !== 1) { s.boostBar = +(s.boostBar * w).toFixed(3); if (!t.belt) s.spoolRpm = Math.round(s.spoolRpm * (1 + w) / 2); }
  if (t.boostBar > 0 && h !== 1) { s.spoolRpm = Math.round(s.spoolRpm * h); s.turboLag = +(s.turboLag * h).toFixed(3); s.engineKw = +(s.engineKw * (h < 1 ? 1 - 0.3 * (1 - h) : 1 + 0.06 * (h - 1))).toFixed(2); }
  if (s.limiter && x.cutAt) s.cutAt = x.cutAt;
  return s;
}
/** The setup range the fitted parts allow for one tuning value, or null if the part does not limit it: as far as it goes for the player, and what is on the card for everybody else. */
export function tuneRange(c, k) { return isYou(c) ? reach(c, k) : cardRange(c, k); }
export function cardRange(c, k) {
  const sh = SHAFTS[c.shaft], g = GEARBOXES[c.gearbox], pr = PROPS[c.prop];
  return k === 'shaftLength' ? [sh.lenMin, sh.lenMax] : k === 'gearRatio' ? [g.gMin, g.gMax] : k === 'propDiameter' ? [pr.dMin, pr.dMax] : k === 'propPitch' ? [pr.pMin || 0.08, pr.pMax] : null;
}
/** Put a set-up that was written down back on her: also where the driver sat and what sand there was, or that there was none. */
export function putTune(c, tune) { const t = Object.assign({}, c.tune, tune); loadOnto(t, tune); for (const k of Object.keys(SCREW)) delete t[k]; c.tune = Object.assign(t, screwsOf(tune)); return c; }
export function clampTune(c) { for (const k of Object.keys(c.tune)) { const r = tuneRange(c, k); if (r) c.tune[k] = Math.max(r[0], Math.min(r[1], +c.tune[k] || r[0])); } return c; }
/** Parts that are not in the open catalogue: a shop's own designs (src/shopdata.js) and one-off parts made for one boat (c.custom, kept in the save).
 *  They sit in the same tables, so every rule reads them like any other part, but they are not enumerable: the scrapyard's deals, the rival crews'
 *  shopping and the workshop's lists, which walk the tables, never see them. A shop sells or lends them (src/shops.js). */
export function addPart(kind, id, rec) { Object.defineProperty(TABLES[kind], id, { value: Object.assign({ special: true }, rec), enumerable: false, configurable: true, writable: true }); }
/** Parts nobody sells new. They turn up second-hand (src/readymade.js), and free-build has them because free-build has everything. Always the same ones, so a save, a link or the judge knows them anywhere. */
const BARN = { engine: ['banshee'] }; export const barn = (kind) => Object.fromEntries((BARN[kind] || []).map((id) => [id, TABLES[kind][id]]));
addPart('engine', 'banshee', { name: 'Banshee two-stroke diesel six', price: 66000, engineKw: 190, engineMass: 500, redline: 2600, peakTorqueRpm: 1200, inertia: 1.1, strength: 4.0, diesel: true, gov: true, barn: true, special: false, note: 'Out of a harbour tug. Seven litres of iron with a blower it cannot run without, and a bang from every cylinder on every turn. Half a tonne. People hear it coming from the next province.' });
const PART_NUMS = ['price', 'hullLength', 'hullMass', 'beam', 'engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'strength'];
export function knowParts(c) { const X = c && c.custom; if (!X || typeof X !== 'object') return; for (const k of ['hull', 'engine', 'shaft', 'prop']) for (const [id, r] of Object.entries(X[k] || {})) if (/^x_\w+$/.test(id) && r && typeof r.name === 'string' && PART_NUMS.every((f) => r[f] === undefined || Number.isFinite(r[f]))) { const d = r.work && readWork(k, r.work); if (r.work && !d) continue; addPart(k, id, Object.assign({ custom: true }, r, d ? { ...makeWork(k, d), name: r.name.slice(0, 40), price: Math.max(0, r.price) } : {})); } } /* one made to measure is worked out again from its drawing */
/** What a shop has agreed to pay, asked at the till. src/shops.js answers (setTradeHook); with no shop in it the bill is the bill. tag: 'mend:engine', 'tune', 'buy:hull:racer'. */
let TRADE = null; export function setTradeHook(t) { TRADE = t; }
export function quote(c, tag, price) { const q = TRADE && c.trade && price > 0 ? TRADE.quote(c, tag, price) : null; return q ? Object.assign({ tag, price }, q, { due: price - q.share }) : { tag, price, share: 0, due: price }; }
function pay(c, q) { if (c.money < q.due) return false; c.money -= q.due; if (q.share) TRADE.paid(c, q); return true; }
const PROP_MAN = 500; export const tuneQuote = (c) => quote(c, 'tune', PROP_MAN); export const payTune = (c) => pay(c, tuneQuote(c));
/** A race or a test you have just run, written down once for whoever is watching (src/shops.js reads and empties the list). Facts only. */
export function raceNote(c, n) { c.evq = Array.isArray(c.evq) ? c.evq : []; c.evq.push(Object.assign({ day: c.day, hull: c.hull, engine: c.engine, prop: c.prop, shaft: c.shaft }, n)); if (c.evq.length > 40) c.evq.splice(0, c.evq.length - 40); }
export const kwOf = (s) => Math.round(s.engineKw * (1 + 0.85 * s.boostBar));
export const noteOf = (race, me = 0) => { const b = race.boats[me], o = race.boats[1 - me], R = race.result, r = R.boats[me], q = R.boats[1 - me]; return { won: R.winner === me, et: r.et && !r.foul ? +r.et.toFixed(3) : 0, oet: q.et && !q.foul ? +q.et.toFixed(3) : 0, rt: r.rt === null ? 0 : +r.rt.toFixed(3), kw: kwOf(b.spec), okw: kwOf(o.spec), wreck: !!b.crashed, blown: !!b.blown, foul: !!r.foul, broke: !!(r.struct && r.struct.fails.length), d: race.distance, chop: race.opts.chop }; };
/** Bring any save up to the current parts list (older saves had no shafts, gearboxes or props, and a 'fairing' extra). */
const WEARS = ['wearHull', 'wearSkin', 'wearShaft', 'wearProp'];
/** A driver hired from the river (src/river.js) is not in the table above. The career keeps a copy of who they are (c.hired), and
 *  the table learns them here, so a save with such a driver in the seat loads anywhere this file does. */
export function knowDriver(c) { const h = c && c.hired; if (h && h.id === c.driver && !DRIVERS[h.id] && typeof h.wage === 'number' && typeof h.skill === 'number') DRIVERS[h.id] = { name: String(h.name), wage: h.wage, driverMass: +h.driverMass || 70, skill: h.skill, reckless: +h.reckless || 0, steady: num5(h.steady, 0.7), care: num5(h.care, 0.5), note: String(h.note || ''), river: true }; }
export function migrate(c) {
  knowDriver(c); knowParts(c); if (c.tickets && (typeof c.tickets !== 'object' || Array.isArray(c.tickets))) delete c.tickets;
  c.owned = c.owned && typeof c.owned === 'object' ? c.owned : {};
  for (const k of KINDS) { c.owned[k] = (Array.isArray(c.owned[k]) ? c.owned[k] : []).filter((id) => TABLES[k][id]); if (!TABLES[k][c[k]]) c[k] = STARTER[k]; if (!c.owned[k].includes(c[k])) c.owned[k].push(c[k]); if (!c.owned[k].includes(STARTER[k])) c.owned[k].unshift(STARTER[k]); }
  if (c.fairing) { if (!c.owned.shaft.includes('faired')) c.owned.shaft.push('faired'); c.shaft = 'faired'; delete c.fairing; }
  if (c.gearbox === 'direct' && c.tune && c.tune.gearRatio !== 1 && !c.migrated) { c.owned.gearbox.push('quick'); c.gearbox = 'quick'; } // an old save that was already running a ratio keeps it
  for (const k of WEARS) c[k] = c[k] && typeof c[k] === 'object' ? c[k] : {}; c.structural = !!c.structural;
  if (c.mods || c.modBox) { const M = {}, X = {}; for (const id of c.owned.engine) { const m = modsOf(c, id), b = c.modBox && c.modBox[id]; if (m) M[id] = m; if (b && typeof b === 'object') X[id] = Object.fromEntries(Object.keys(b).filter((q) => /^[a-z]+:-?\w+$/.test(q)).map((q) => [q, 1])); } c.mods = M; c.modBox = X; }
  c.migrated = 2; return clampTune(c);
}

export const RIVALS = [
  { name: 'Auntie Daeng', say: "'Slow down, dear, you will frighten the ducks.'", boat: 'The Duck Boat', dist: 100, purse: 3000, entry: 0, spec: mod(P.starter, { name: 'The Duck Boat', engineId: 'pump', turboId: 'none', engineKw: 16, hullMass: 190, skill: 0.4, reckless: 0.1, livery: { hull: '#e8c547', stripe: '#ffffff', trim: '#e8452c', engine: '#4d6b3a', helmet: '#ff8ac0' } }) },
  { name: 'The Temple School', say: "'We race for merit. And the purse. Mostly the purse.'", boat: 'Merit Maker', dist: 100, purse: 5000, entry: 300, spec: mod(P.starter, { name: 'Merit Maker', engineId: 'twin', turboId: 'none', engineKw: 30, hullMass: 120, skill: 0.6, reckless: 0.3, propPitch: 0.24, livery: { hull: '#f2f2f2', stripe: '#ff7a1a', trim: '#ffd23a', engine: '#30343c', helmet: '#ff7a1a' } }) },
  { name: 'The Pickup Brothers', say: "'Our pickup did 400,000 km before we cut it in half.'", boat: 'Isuzu Dreams', dist: 200, purse: 9000, entry: 600, spec: mod(P.starter, { name: 'Isuzu Dreams', engineId: 'pickup', turboId: 'none', engineKw: 70, engineMass: 190, redline: 4200, peakTorqueRpm: 2400, strength: 2.2, propDiameter: 0.27, propPitch: 0.3, hullMass: 140, skill: 0.6, reckless: 0.5, livery: { hull: '#2e8b57', stripe: '#ffe14a', trim: '#ff2e93', engine: '#23262d', helmet: '#ffffff' } }) },
  { name: 'Bang Pakong Marine', say: "'We sell boats. Yours looks like it needs replacing.'", boat: 'Bang Pakong Bullet', dist: 200, purse: 16000, entry: 1200, spec: mod(P.na, { name: 'Bang Pakong Bullet', engineId: 'four', turboId: 'none', engineKw: 110, redline: 7800, peakTorqueRpm: 5600, hullMass: 110, skill: 0.7, reckless: 0.4, propPitch: 0.23, livery: { hull: '#19e3ff', stripe: '#ff2e93', trim: '#ffffff', engine: '#c9d2dc', helmet: '#ffe14a' } }) },
  { name: 'Big Chai', say: "'Hear that? That is the turbo. You will hear it from behind.'", boat: 'Chao Phraya Thunder', dist: 200, purse: 28000, entry: 2500, spec: mod(P.diesel, { engineId: 'truck', turboId: 'rice' }) },
  { name: 'Miss Fon', say: "'Try to keep up. I have a salon appointment at six.'", boat: 'Pink Mosquito', dist: 300, purse: 42000, entry: 4000, spec: mod(P.na, { engineId: 'four', turboId: 'none' }) },
  { name: 'The Six Brothers', say: "'Six brothers, six cylinders, six trophies. You are number seven.'", boat: 'Six Brothers Six', dist: 300, purse: 75000, entry: 8000, spec: mod(P.na, { name: 'Six Brothers Six', engineId: 'six', turboId: 'small', engineKw: 180, engineMass: 190, redline: 7200, peakTorqueRpm: 5000, strength: 1.8, boostBar: 0.8, turboLag: 0.4, spoolRpm: 3300, hullLength: 10.5, hullMass: 90, propDiameter: 0.22, propPitch: 0.36, skill: 0.9, reckless: 0.5, livery: { hull: '#8a5cff', stripe: '#b6ff1a', trim: '#ffffff', engine: '#e9c46a', helmet: '#b6ff1a' } }) },
  { name: 'Doctor Death', say: "'My boats rarely finish. Neither do the people who race them.'", boat: 'Nong Tai (Little Death)', dist: 400, purse: 160000, entry: 15000, spec: mod(P.experiment, { engineId: 'v8', turboId: 'rice', enginePos: 0.28, propPitch: 0.384, coreD: 0.032, coreS: 700e6, tubeD: 0.07, tubeK: 0.84, tubeS: 600e6 }) }, // his drive shaft carries about 1.6 times his peak torque, where a careful crew allows three // his engine sits further forward than the sandbox preset's, and he finishes nearly always
];
[[0.9, 0.9], [0.6, 0.85], [0.55, 0.6], [0.6, 0.15], [0.5, 0.3], [0.8, 0.7], [0.85, 0.85], [0.35, 0.05]].forEach(([steady, care], i) => Object.assign(RIVALS[i].spec, { steady, care })); // as in the championship (src/champ.js TEAMS)

// How each rival wears their hair (drawn only; nothing in the race reads it).
const LOOKS = [{ hairStyle: 'braids', hairLen: 0.5, hairCol: '#b9b9c2', hairWild: 0.2, noHelmet: true }, { hairStyle: 'none', noHelmet: true, skin: '#b87a4a' }, { hairStyle: 'mohawk', hairLen: 0.6, hairCol: '#1a1016', hairWild: 0.4, noHelmet: true },
  { hairStyle: 'ponytail', hairLen: 0.6, hairCol: '#1a1016', hairWild: 0.3 }, { hairStyle: 'mane', hairLen: 0.7, hairCol: '#3a2a1a', hairWild: 0.5, noHelmet: true }, { hairStyle: 'ponytail', hairLen: 1.5, hairCol: '#ff7ac8', hairWild: 0.8, noHelmet: true },
  { hairStyle: 'mohawk', hairLen: 0.9, hairCol: '#19e3ff', hairWild: 0.6, noHelmet: true }, { hairStyle: 'comet', hairLen: 1.8, hairCol: '#f2f2f2', hairWild: 1, noHelmet: true }];
/** The ladder's eight rivals are the first eight championship crews. These are their crew ids there, and who drove at the founding. */
export const LADDER_IDS = ['daeng', 'temple', 'pickup', 'marine', 'chai', 'fon', 'six', 'death'];
const LADDER_DRIVERS = ['Auntie Daeng', 'Novice Sak', 'Elder Brother Dam', 'Khun Preecha', 'Big Chai', 'Miss Fon', 'Third Brother Kiet', 'Doctor Death'];
/** Ladder rival i as they are today: three separate things. owner (who has the boat: a person, a family or a firm, and the name the
 *  rival goes by), driver (who is in it) and boat (what it is called now). They start as the founding table has them and change only
 *  when the drivers' book (src/river.js) writes a change of seat, owner or boat into the championship. The ladder boat's machinery is
 *  the ladder's own fixed spec; the driver's weight, skill and nerve are the present driver's. */
let rivalHook = null;
/** The championship (src/champ.js) says here what a ladder rival's boat really is today: { spec, out }. */
export const setRivalHook = (fn) => { rivalHook = fn; };
export function rivalAt(c, i) {
  const R = RIVALS[i]; if (!R) return R; const s = c && c.champ && c.champ.seat && c.champ.seat[LADDER_IDS[i]], D0 = LADDER_DRIVERS[i];
  const o = Object.assign({}, R, { name: (s && s.team) || R.name, owner: (s && s.team) || R.name, driver: (s && s.driver) || D0, boat: (s && s.boat) || R.boat, founder: R.name, out: '' });
  o.say = o.driver !== D0 ? `"${R.boat}" was ${D0}'s boat.` : R.say; o.moved = o.name !== R.name || o.boat !== R.boat || o.driver !== D0;
  let live = null; try { live = rivalHook && c && c.champ ? rivalHook(c, i) : null; } catch (e) { live = null; }
  // The boat on the ladder is the boat the crew races in the championship: the same hull, engine, parts, tune, wear and driver.
  // (Without a championship to ask, it is the ladder's own founding spec.)
  if (live) { o.spec = live.spec; o.out = live.out || ''; }
  else if (s) { o.spec = Object.assign({}, R.spec, { name: o.boat }); if (Array.isArray(s.drv) && o.driver !== D0) { seatIn(o.spec, s.drv); } }
  return o;
}
/** What each of them has hung on her. */
const DRESS = [{ seat: 'cushion', charm: 'bell', top: 'flower', hat: 'straw' }, { pattern: 'lotus', bow: 'naga', garlands: 7, top: 'singlet' }, { seat: 'crate', charm: 'dog', top: 'work' }, { pattern: 'waves', seat: 'cushion', charm: 'flag', vest: 'on' }, { pattern: 'tiger', seat: 'crate', top: 'singlet' }, { pattern: 'swallow', charm: 'lamp', scarf: 'on' }, { charm: 'flag', number: '6', top: 'football' }, { pattern: 'scroll', bow: 'naga', top: 'race', goggles: 'on' }];
RIVALS.forEach((R, i) => { R.spec.livery = cleanLivery(Object.assign({}, R.spec.livery, LOOKS[i], DRESS[i])); });
export const SPONSORS = ['Auntie Daeng Duck Eggs', 'Wat Tha Mai Fair', 'Isuzu Dreams Garage', 'Bang Pakong Marine', 'Red Buffalo Tonic', 'Fon Beauty Salon', 'Six Brothers Ice', 'Lucky 9 Batteries'];
const KEY = 'longtail.career.v1';
export function newCareer() {
  return { v: 1, money: 10000, day: 1, beaten: RIVALS.map(() => false), wins: 0, losses: 0, hull: 'sampan', engine: 'pump', turbo: 'none', shaft: 'tube', gearbox: 'direct', prop: 'brass', limiter: false, forged: false, migrated: 2,
    owned: { hull: ['sampan'], engine: ['pump'], turbo: ['none'], shaft: ['tube'], gearbox: ['direct'], prop: ['brass'] }, engDmg: {}, hullBroken: false, structural: true, heat: true, wearHull: {}, wearSkin: {}, wearShaft: {}, wearProp: {}, driver: 'lek', name: 'Baan Suan Special',
    tune: { shaftAngle: 9, enginePos: 0.24, propDiameter: 0.27, propPitch: 0.22, gearRatio: 1, shaftLength: 3.0 },
    livery: { hull: '#2e6fb5', stripe: '#ffd23a', trim: '#e8452c', engine: '#4d6b3a', helmet: '#f2f2f2', seat: 'crate' }, log: ['Day 1. Uncle Lek hands you the keys to the family boat and 10,000 baht.'], champion: false };
}
/** Is there a boat in this save? Its own one-off parts are looked up first: they are in no catalogue until the save has been read. One whose drawing is lost does not cost anybody the career: migrate puts the first boat's part in its place. */
export function hasBoat(c) { knowParts(c); const ok = (k) => TABLES[k][c[k]] || /^x_\w+$/.test(c[k]); return !!(ok('hull') && ok('engine') && TURBOS[c.turbo]); }
export function loadCareer() { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.v === 1 && c.tune && hasBoat(c)) return migrate(c); } catch (e) { /* fresh */ } return newCareer(); }
export function saveCareer(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* private mode */ } }

/** The shops' lettering on a boat (src/shops.js marks). Paint only: src/sim.js never reads a livery. */
let MARKS = null; export function setMarksHook(f) { MARKS = f; }
// ---- the engine taken apart (src/engine-mods.js). c.mods[engine id] is what has been changed on that engine; c.modBox[engine id] is every piece ever paid for on it, so putting one back is free.
/** Whose recipe an engine is built from: its own, or for a shop's special, the engine it was made out of. */
export const recipeId = (id) => { const e = ENGINES[id], r = (e && e.snd) || id; return recipeOf(r) ? r : null; };
export const modsOf = (c, id = c.engine) => { const r = recipeId(id); return r && c.mods && c.mods[id] ? cleanMods(r, c.mods[id]) : null; };
/** The engine on the boat as it now is: the catalogue's own entry when nothing has been changed. */
export const engineOf = (c, id = c.engine) => { const m = modsOf(c, id); return m ? modded(ENGINES[id], recipeId(id), m, !!(TURBOS[c.turbo] && TURBOS[c.turbo].boostBar > 0)) : ENGINES[id]; };
/** The player's own career, not a rival crew's: work made to order costs what it costs. */
export const isYou = (c) => Array.isArray(c.beaten);
export const modValue = (c, id = c.engine, one = false) => { const m = modsOf(c, id), r = recipeId(id); return m ? Object.keys(m).reduce((n, k) => n + costOf(r, k, m[k], ENGINES[id].price, m, undefined, one), 0) : 0; };
export const modBill = (c, mods) => { const r = recipeId(c.engine); return r ? billOf(r, mods, ENGINES[c.engine].price, (c.modBox || {})[c.engine], isYou(c)) : []; };
/** Rebuild the engine that is on the boat. All of the bill or none of it. */
export function rebuild(c, mods) {
  const id = c.engine, r = recipeId(id); if (!r || onLoan(c, 'engine', id)) return false;
  const m = cleanMods(r, mods), bill = modBill(c, m), due = bill.reduce((n, x) => n + x.cost, 0); if (c.money < due) return false;
  c.money -= due; c.mods = c.mods || {}; c.modBox = c.modBox || {}; const box = c.modBox[id] = c.modBox[id] || {}; for (const x of bill) box[x.k + ':' + x.v] = 1;
  if (m) c.mods[id] = m; else delete c.mods[id];
  c.log.push(due ? `Rebuilt the ${ENGINES[id].name} for ${due.toLocaleString()} baht.` : `Rebuilt the ${ENGINES[id].name} out of what was on the shelf.`); return true;
}
/** The widest an engine number may honestly be on a boat that came from somewhere else (a link, another player): the slider's own range, or what the engine it says it has really makes. */
export function rangeFor(spec, k, lo, hi) {
  if (!['engineKw', 'engineMass', 'redline', 'peakTorqueRpm', 'inertia', 'strength', 'spoolRpm'].includes(k)) return [lo, hi];
  const m = spec && ENGINES[spec.engineId] && cleanMods(spec.engineId, spec.mods); if (!m) return [lo, hi];
  const e = modded(ENGINES[spec.engineId], spec.engineId, m, spec.boostBar > 0), v = k === 'spoolRpm' ? e.redline : e[k], over = { engineMass: 60, inertia: 0.3, strength: 1.2 }[k] || 0; return [Math.min(lo, v * 0.9), Math.max(hi, v + over)];
}
/** A boat from anywhere (free-build, the river, a link) with its heat put in or taken out. engine: which catalogue engine it is, when the boat does not say.
 *  Its cooling is built for the power on its own sheet before anything was rebuilt (so a number moved by hand brings its cooling with it, and a rebuild or boost does not),
 *  and is the kind that engine has. An engine the catalogue does not know is water-cooled. */
export function heatSpec(spec, on, engine) {
  if (!on) { delete spec.heat; return spec; }
  const q = spec.engineId || engine, id = recipeOf(q) && ENGINES[q] ? q : null, m = id ? cleanMods(id, spec.mods) : null, kw = m ? spec.engineKw * ENGINES[id].engineKw / modded(ENGINES[id], id, m).engineKw : spec.engineKw;
  spec.heat = heatOf({ engineKw: kw, diesel: spec.diesel }, id, m, !!(spec.extras && spec.extras.intercooler)); return spec;
}
export function buildSpec(c) {
  const h = HULLS[c.hull], md = modsOf(c), e = md ? engineOf(c) : ENGINES[c.engine], t = TURBOS[c.turbo], d = DRIVERS[c.driver] || DRIVERS.lek, sh = SHAFTS[c.shaft] || SHAFTS.tube, g = GEARBOXES[c.gearbox] || GEARBOXES.direct, pr = PROPS[c.prop] || PROPS.brass;
  return screwed(c, { name: c.name, blurb: '', hullLength: h.hullLength, hullMass: Math.round(h.hullMass * (c.strip ? 0.85 : 1)), beam: h.beam, engineKw: e.engineKw, engineMass: Math.round(e.engineMass * (c.dryice ? 0.91 : 1)) + (t.boostBar > 0 ? 12 : 0) + g.mass + (sh.mass || 0), redline: e.redline, peakTorqueRpm: e.peakTorqueRpm,
    inertia: +(e.inertia * (c.flywheel ? 0.6 : 1) + pr.inertia).toFixed(4), limiter: e.gov || c.limiter, strength: +(e.strength + (c.forged ? 0.8 : 0) + (c.studs ? 0.4 : 0)).toFixed(2), boostBar: +(t.boostBar * (c.intercooler ? 1.12 : 1)).toFixed(2), turboLag: +(t.turboLag * (c.intercooler ? 0.75 : 1) * (md && t.boostBar > 0 ? e.lagMul : 1)).toFixed(3), spoolRpm: Math.round(t.spool * e.redline * (md ? e.spoolMul : 1)), diesel: e.diesel,
    enginePos: c.tune.enginePos, shaftLength: c.tune.shaftLength, shaftAngle: c.tune.shaftAngle, propDiameter: c.tune.propDiameter, propPitch: c.tune.propPitch, gearRatio: c.tune.gearRatio,
    driverMass: d.driverMass, skill: driverSkill(c, c.driver), reckless: d.reckless, steady: num5(d.steady, 0.7), care: num5(d.care, 0.5), livery: MARKS && c.trade ? Object.assign({}, c.livery, { marks: MARKS(c) }) : c.livery, shaftCd: sh.shaftCd, startDamage: c.engDmg[c.engine] || 0,
    // structure (read only when a race has structural failure switched on)
    hullMat: h.mat, coreD: sh.coreD, coreS: sh.coreS, tubeD: sh.tubeD, tubeK: sh.tubeK, tubeS: sh.tubeS, tubeE: sh.tubeE, tubeRho: sh.tubeRho, propBlades: pr.blades, propS: propSAt(pr, c.tune.propPitch), propTf: pr.propTf, propInertia: pr.inertia,
    // acoustic metadata (read only by audio engine; never touches physics or stateHash)
    engineId: e.snd || c.engine, turboId: c.turbo, gearboxId: g.snd || c.gearbox, shaftId: sh.snd || c.shaft, propId: pr.snd || c.prop, hullId: c.hull,
    extras: { forged: !!c.forged, intercooler: !!c.intercooler, studs: !!c.studs, strip: !!c.strip, dryice: !!c.dryice, flywheel: !!c.flywheel }, ...(md ? { mods: md } : {}),
    // heat (src/heat.js), only when the career has engine heat switched on. A boat that carries it puts the whole race under it
    ...(c.heat ? { heat: heatOf(ENGINES[c.engine], recipeId(c.engine), md, !!c.intercooler) } : {}),
    ...hullExtras(h), ...loadOf(c.tune), ...(sh.work ? { shaftWork: sh.work, shaftMass: sh.mass } : {}), ...(pr.work ? { propWork: pr.work } : {}),
    hullWear: (c.wearHull || {})[c.hull] || 0, skinWear: (c.wearSkin || {})[c.hull] || 0, shaftWear: (c.wearShaft || {})[c.shaft] || 0, propWear: (c.wearProp || {})[c.prop] || 0 });
}
/** Drivers learn the river: +0.01 skill a race with you, up to +0.15. */
const num5 = (x, d) => (Number.isFinite(x) ? x : d);
export const driverSkill = (c, id) => Math.min(1, +(DRIVERS[id].skill + Math.min(0.15, 0.01 * ((c.xp || {})[id] || 0))).toFixed(2));
const r10 = (x) => Math.ceil(x / 10) * 10;
export const engineRepairCost = (c, id = c.engine) => r10((c.engDmg[id] || 0) * (Math.max(6000, ENGINES[id].price) + 0.5 * modValue(c, id, isYou(c))) * 0.4);
/** A wreck puts a turning engine in the river. The wear that adds: the engine's speed as it went in, as a share of its redline, times 0.3 for a petrol engine with the throttle shut
 *  (the plate keeps most of the water out) or 0.6 for a diesel (no throttle plate) or any engine still on the throttle. The two factors are invented; the engine speed is the race's own.
 *  Measured on 120 wrecks: every blown-over boat had its throttle shut by then and the engine at about 44% of the redline, so a petrol engine takes about 13% and a diesel about 26%. */
export const wreckWater = (boat) => (boat.crashed && !boat.blown && boat.wreckRpm ? +Math.min(0.6, boat.wreckRpm / boat.spec.redline * (boat.spec.diesel || boat.wreckThr > 0.1 ? 0.6 : 0.3)).toFixed(3) : 0);
export const hullRepairCost = (c) => (c.hullBroken ? r10(Math.max(2500, HULLS[c.hull].price * 0.3)) : 0);
export const canRace = (c) => !c.stored && !c.hullBroken && (c.engDmg[c.engine] || 0) < 1 && (!c.structural || STRUCT_PARTS.every((p) => structWear(c, p) < 1));
// ---- structure (only when the career has structural failure switched on). Wear is kept per part, like engine wear; 1 means broken.
export const STRUCT_PARTS = ['hull', 'shaft', 'prop'];
export const STRUCT_NAMES = { hull: 'Hull', shaft: 'Shaft and tail', prop: 'Propeller' };
export const structWear = (c, part) => (part === 'hull' ? Math.max((c.wearHull || {})[c.hull] || 0, (c.wearSkin || {})[c.hull] || 0) : part === 'shaft' ? (c.wearShaft || {})[c.shaft] || 0 : (c.wearProp || {})[c.prop] || 0);
/** Mending costs a share of what the part is worth, by how much of it is used up: a quarter of a hull, half of a shaft or a prop. A wrecked hull is mended whole by the wreck repair. */
export const structRepairCost = (c, part) => { const w = structWear(c, part); if (w < 0.02 || (part === 'hull' && c.hullBroken)) return 0;
  return r10(w * (part === 'hull' ? Math.max(2500, HULLS[c.hull].price) * 0.25 : part === 'shaft' ? Math.max(1500, SHAFTS[c.shaft].price) * 0.5 : Math.max(1200, PROPS[c.prop].price) * 0.5)); };
export const purseFor = (c, i) => Math.round(RIVALS[i].purse * (c.beaten[i] ? 0.35 : 1));
export const unlocked = (c, i) => i === 0 || c.beaten[i - 1];

/** The river on a given day for a given meet: the same day gives the same water (no reloading for a calm one). */
export function conditions(c, i) {
  let h = (c.day * 2654435761 + i * 40503) >>> 0; const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  const chop = +(0.3 + r() * r() * 2.6).toFixed(1), wind = Math.round((r() - 0.35) * 12);
  const hour = [6.4, 9.5, 12, 15, 17.6, 17.6, 18.9, 21, 23.5][Math.floor(r() * 9)], when = hour < 7 ? 'Dawn meet' : hour < 16 ? 'Day meet' : hour < 18.5 ? 'Sunset meet' : hour < 20 ? 'Dusk meet' : 'Night meet under the lanterns';
  return { chop, wind, hour, when, seed: (c.day * 7919 + i * 31) >>> 0, words: when + ': ' + (chop < 0.7 ? 'glassy' : chop < 1.3 ? 'a light chop' : chop < 2 ? 'choppy' : 'rough') + (wind >= 1 ? `, ${wind} m/s headwind` : wind <= -1 ? `, ${-wind} m/s tailwind` : ', still air') };
}

/** How far a stranger would like to race you: as far as their boat has the pace for (reach.js), or 0. Whether it will last is nobody's business until the day. */
const longRun = (spec, want) => [1600, 800].find((d) => d <= want && pace(spec, d).ok) || 0;

/** Whoever has the Diesel Skillets on this river comes looking for a race now and then, once you are worth racing. Nine times in ten there is a retired two-stroke diesel in it; the tenth it is in pieces and
 *  they have borrowed an engine off a bus. The day decides, on a draw of its own: on every other day the stranger is who it always was. */
function skillets(c) {
  const lvl = c.beaten.filter(Boolean).length, d = lvl >= 2 && c.river && Array.isArray(c.river.drivers) ? c.river.drivers.find((x) => x.boat === B_PETITION && x.status === 'racing') : null; if (!d || hash32('skillets', c.day) % 12) return null;
  const n = hash32('skillets engine', c.day), engId = (n >>> 9) % 10 ? 'banshee' : 'bus', e = ENGINES[engId], h = HULLS.racer, tbId = lvl >= 6 ? 'big' : lvl >= 4 ? 'twin' : 'none', t = TURBOS[tbId], kw = e.engineKw * (1 + 0.85 * t.boostBar), D = 0.25, g = 0.5;
  const spec = { name: B_PETITION, engineId: engId, turboId: tbId, gearboxId: 'step', shaftId: 'pipe', propId: 'chopper', hullId: 'racer', hullMat: h.mat, hullLength: h.hullLength, hullMass: h.hullMass, beam: h.beam, engineKw: e.engineKw, engineMass: e.engineMass + GEARBOXES.step.mass, redline: e.redline, peakTorqueRpm: e.peakTorqueRpm,
    inertia: e.inertia, limiter: true, strength: e.strength, boostBar: t.boostBar, turboLag: t.turboLag, spoolRpm: Math.round(t.spool * e.redline), diesel: true, enginePos: 0.24, shaftLength: 3.4, shaftAngle: 9, propDiameter: D, propPitch: 0.44, gearRatio: g, driverMass: Math.round(d.mass || 70), skill: +(d.talent ? skillOf(d) : 0.6).toFixed(2), reckless: +((d.pers && d.pers.reck) || 0.4).toFixed(2), steady: d.talent ? d.talent.cons : 0.7, care: d.talent ? d.talent.symp : 0.5,
    livery: { hull: '#2f6d56', stripe: '#f2f2f2', trim: '#e8452c', engine: '#5f8f6a', helmet: '#ffe14a' } };
  const purse = Math.round((1500 + kw * 60) / 100) * 100; return { name: String(d.shown), boat: B_PETITION, dist: [200, 200, 300][n % 3], purse, entry: Math.round(purse * 0.1 / 50) * 50, spec, daily: true, say: engId === 'banshee' ? "'You will want something in your ears. No, more than that.'" : "'It is in bits. This one is off a bus. I am not enjoying the quiet.'" };
}

/** A stranger turns up most days with something home-made: a seeded boat built from the same parts list, scaled to how far you have got. */
export function challenger(c) {
  const loud = skillets(c); if (loud) return loud;
  let h = (c.day * 2246822519 + 77) >>> 0; const r = () => { h = Math.imul(h ^ (h >>> 15), 2654435761) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; }, pick = (a) => a[Math.floor(r() * a.length)];
  const lvl = c.beaten.filter(Boolean).length, engs = ['pump', 'pickup', 'four', 'truck', 'six', 'v8'].slice(Math.max(0, Math.min(4, lvl - 3)), Math.min(6, lvl + 1)), engId = pick(engs), e = ENGINES[engId], hullId = pick(Object.keys(HULLS)), hl = HULLS[hullId];
  const tbId = lvl > 2 && r() < 0.5 ? pick(['small', 'big', 'rice'].slice(0, Math.max(1, lvl - 3))) : 'none', t = TURBOS[tbId], kw = e.engineKw * (1 + 0.85 * t.boostBar);
  const first = pick(['Uncle', 'Captain', 'Young', 'Old', 'Lucky', 'Sergeant', 'Auntie', 'Professor']), last = pick(['Noi', 'Somsak', 'Wichai', 'Malee', 'Prasit', 'Kanya', 'Boonmee', 'Lamai']);
  const boat = pick(['River Ghost', 'Durian Express', 'Som Tam Rocket', 'Tuk-Tuk Missile', 'Mad Carp', 'Naga Breath', 'Monsoon Baby', 'Gecko', 'Sticky Rice', 'Ninety Baht']);
  const cols = ['#ff2e93', '#19e3ff', '#ffe14a', '#ff7a1a', '#b6ff1a', '#f2f2f2', '#16161c', '#8a5cff', '#2e6fb5', '#e8452c'];
  const D = kw < 50 ? 0.27 : kw < 130 ? 0.21 + r() * 0.06 : 0.2 + r() * 0.08, made = { name: boat, engineId: engId, turboId: tbId, hullId, hullMat: hl.mat, hullLength: hl.hullLength, hullMass: hl.hullMass + Math.round(r() * 40), beam: hl.beam, engineKw: e.engineKw, engineMass: e.engineMass, redline: e.redline, peakTorqueRpm: e.peakTorqueRpm,
    inertia: e.inertia, limiter: e.gov || r() < 0.6, strength: e.strength + (r() < 0.3 ? 0.8 : 0), boostBar: t.boostBar, turboLag: t.turboLag, spoolRpm: Math.round(t.spool * e.redline), diesel: e.diesel, enginePos: +(0.1 + r() * 0.25).toFixed(2), shaftLength: +(2.8 + r() * 1).toFixed(1),
    shaftAngle: Math.round(7 + r() * 6), propDiameter: +D.toFixed(2), propPitch: +(D * (0.85 + r() * 0.7)).toFixed(2), gearRatio: 1, driverMass: Math.round(50 + r() * 40), skill: +(0.4 + r() * 0.55).toFixed(2), reckless: +(0.15 + r() * 0.8).toFixed(2), steady: +(0.15 + r() * 0.8).toFixed(2), care: +(0.05 + r() * 0.9).toFixed(2),
    livery: { hull: pick(cols), stripe: pick(cols), trim: pick(cols), engine: pick(cols), helmet: pick(cols) } };
  const who = guest(c.day, lvl), spec = who ? who.aboard(made) : made, power = spec.engineKw * (1 + 0.85 * spec.boostBar);
  const n = hash32('long river', c.day) % 10, dist0 = pick([100, 200, 200, 300]), wants = n < 3 ? longRun(spec, n < 1 && lvl >= 3 ? 1600 : lvl >= 2 ? 800 : 0) : 0, dist = Math.min(wants, ticketOf(c)) || dist0; // some days it is a long one, if you have earned it on a shakedown run
  const purse = Math.round((1500 + power * 60) * (dist === 1600 ? 1.6 : dist === 800 ? 1.3 : 1) / 100) * 100;
  return { name: who ? who.name : first + ' ' + last, boat: spec.name, dist, purse, entry: Math.round(purse * 0.1 / 50) * 50, spec, say: who ? `'${who.say}'` : "'Built it myself. Mostly.'", daily: true, ...(wants > dist ? { wants } : null) };
}
/** The scrapyard has three parts in cheap each day: 35% off, chosen by the day number alone. Returns [[kind, id], ...]. */
export function deals(c) {
  const all = []; for (const k of KINDS) for (const id of Object.keys(TABLES[k])) if (TABLES[k][id].price > 0) all.push([k, id]);
  const out = []; for (let i = 0; out.length < 3 && i < 12; i++) { const d = all[hash32('deal', c.day, i) % all.length]; if (!out.some((o) => o[0] === d[0] && o[1] === d[1])) out.push(d); }
  return out;
}
export const priceOf = (c, kind, id) => { const p = (kind === 'extra' ? EXTRAS[id] : TABLES[kind][id]).price; return kind !== 'extra' && deals(c).some((d) => d[0] === kind && d[1] === id) ? r10(p * 0.65) : p; };
export function buy(c, kind, id) {
  const table = TABLES[kind];
  if (kind === 'extra' ? !EXTRAS[id] : !table || !table[id]) return false;
  if (kind === 'extra') { if (c[id] || c.money < EXTRAS[id].price) return false; c.money -= EXTRAS[id].price; c[id] = true; c.log.push(`Bought ${EXTRAS[id].name}.`); return true; }
  if (kind === 'hull' && c.hullBroken && id !== c.hull) return false; // the wreck has to be mended before it leaves the slip
  if (!c.owned[kind].includes(id)) { const q = quote(c, `buy:${kind}:${id}`, priceOf(c, kind, id)); if (!pay(c, q)) return false; c.owned[kind].push(id); if (kind === 'engine') { if (c.mods) delete c.mods[id]; if (c.modBox) delete c.modBox[id]; } c.log.push(`Bought ${table[id].name} for ${q.due.toLocaleString()} baht${q.share ? ` (${q.price.toLocaleString()} less ${q.share.toLocaleString()} from ${q.who})` : ''}.`); }
  c[kind] = id; clampTune(c); return true;
}
/** A hull, shaft or propeller made to measure (src/hullwork.js): what it would cost this career. One you have had made before is in the shed and costs nothing. */
export const madeAlready = (c, kind, work) => c.owned[kind].find((id) => TABLES[kind][id] && TABLES[kind][id].work === work) || null;
export const workPrice = (c, kind, work) => { const d = readWork(kind, work); return !d ? Infinity : madeAlready(c, kind, work) ? 0 : makeWork(kind, d).price; };
/** Put a part that is in no catalogue into this career, and onto the boat. */
export function takeIn(c, kind, rec) {
  c.custom = c.custom || {}; const X = c.custom[kind] = c.custom[kind] || {}, tag = { hull: 'x_h', shaft: 'x_s', prop: 'x_b', engine: 'x_e' }[kind]; let n = 1; while (X[tag + n]) n++; const id = tag + n;
  X[id] = rec; addPart(kind, id, Object.assign({ custom: true }, rec)); c.owned[kind].push(id); c[kind] = id; clampTune(c); return id;
}
export function commission(c, kind, work) {
  const have = madeAlready(c, kind, work), due = workPrice(c, kind, work); if (c.money < due || (kind === 'hull' && c.hullBroken && have !== c.hull)) return false;
  if (have) { c[kind] = have; clampTune(c); return true; } c.money -= due; const rec = makeWork(kind, readWork(kind, work)); takeIn(c, kind, rec); c.log.push(`Had a part made to measure for ${due.toLocaleString()} baht: ${rec.name}.`); return true;
}
export function repair(c, what) {
  if (what === 'shaft' || what === 'prop' || what === 'hullwear') { const part = what === 'hullwear' ? 'hull' : what, cost = structRepairCost(c, part), q = quote(c, 'mend:' + part, cost); if (!cost || !pay(c, q)) return false;
    if (part === 'hull') { c.wearHull[c.hull] = 0; c.wearSkin[c.hull] = 0; } else if (part === 'shaft') c.wearShaft[c.shaft] = 0; else c.wearProp[c.prop] = 0;
    c.log.push(`Paid ${q.due.toLocaleString()} baht to mend the ${STRUCT_NAMES[part].toLowerCase()}${q.share ? ` (${q.who} paid ${q.share.toLocaleString()})` : ''}.`); return true; }
  const cost = what === 'engine' ? engineRepairCost(c) : hullRepairCost(c), q = quote(c, 'mend:' + what, cost); if (!cost || !pay(c, q)) return false;
  if (what === 'engine') c.engDmg[c.engine] = 0; else { c.hullBroken = false; if (c.wearHull) c.wearHull[c.hull] = 0; if (c.wearSkin) c.wearSkin[c.hull] = 0; } c.log.push(`Paid ${q.due.toLocaleString()} baht to mend the ${what}${q.share ? ` (${q.who} paid ${q.share.toLocaleString()})` : ''}.`); return true;
}
export function ferryDay(c) { c.money += 800; c.day++; c.log.push(`Day ${c.day}. Worked the ferry: +800 baht.`); }

/** Count a ladder or undercard race for rival i: [races, races won]. Only a count; nothing in the game reads it back but the drivers' book. */
export function ladNote(c, i, won) { c.lad = c.lad && typeof c.lad === 'object' ? c.lad : {}; const L = Array.isArray(c.lad[i]) ? c.lad[i] : (c.lad[i] = [0, 0]); L[0]++; if (won) L[1]++; }
/** What the mechanic finds in a dead engine, in a line: the true cause and what would have stopped it. '' if it was not blown. The other teams are told the same (src/champ.js: postMortem). */
export function whyBlown(boat) {
  if (!boat || !boat.blown) return ''; if (/COOKED|SEIZED/.test(String(boat.status || ''))) return 'The mechanic says: it overheated. It wants more cooling, or less asked of it.';
  const s = boat.spec, over = Math.round(((1 + 0.85 * (s.boostBar || 0)) / s.strength - 1) * 100), [why, much] = [['boost', boat.dmgBoost || 0], ['revs', boat.dmgRev || 0], ['wear', boat.dmgWear || 0]].sort((a, b) => b[1] - a[1])[0];
  if (much <= 0.2) return 'The mechanic says: it was nearly worn out before the start. Mending the wear would have saved it.';
  if (why === 'boost') return s.boostBar > 0 && over > 0 ? `The mechanic says: too much turbo. It makes ${over}% more shove than the block can hold. A smaller turbo, or a stronger block (studs, forged internals).` : 'The mechanic says: more shove than the block can hold. A stronger block would take it (studs, forged internals).';
  return why === 'revs' ? `The mechanic says: it went over the red line. ${s.limiter && s.cutAt > 1 ? 'Somebody had turned the rev limit up past it.' : s.limiter ? 'The propeller came out of the water, and it ran away faster than the limiter could catch it.' : 'A rev limiter would have caught it.'}` : 'The mechanic says: worn out, from being held flat out near the red line.';
}
/** Book the result of a finished race into the career. Returns the lines for the result sheet. */
export function settle(c, i, race, bet, daily) {
  const R = daily || rivalAt(c, i), res = race.result, me = race.boats[0], won = res.winner === 0, d = DRIVERS[c.driver], lines = [];
  raceNote(c, Object.assign(noteOf(race), { k: daily ? (R.cup ? 'cup' : 'challenger') : 'ladder', opp: daily ? (R.cup ? 'cup' : 'x') : LADDER_IDS[i], oname: R.name, margin: +(res.marginS || 0).toFixed(3) }));
  if (!daily) ladNote(c, i, !won); /* the rival's own record of ladder races (src/river.js reads it) */
  let delta = -R.entry - d.wage; if (R.entry) lines.push(`Entry fee -${R.entry.toLocaleString()}`); if (d.wage) lines.push(`${d.name}'s fee -${d.wage.toLocaleString()}`);
  if (won) { const p = daily ? R.purse : purseFor(c, i); delta += p; if (p) lines.push(`Purse +${p.toLocaleString()}${!daily && c.beaten[i] ? ' (rematch money)' : ''}`); c.wins++; } else c.losses++;
  const sp = c.beaten.filter(Boolean).length; if (sp) { const pay = sp * 250; delta += pay; lines.push(`Sponsors (${SPONSORS.slice(0, sp).join(', ')}) +${pay.toLocaleString()}`); }
  if (bet) { delta += won ? bet : -bet; lines.push(`Side bet with ${R.name} ${won ? '+' : '-'}${bet.toLocaleString()}`); }
  const water = wreckWater(me); c.engDmg[c.engine] = me.blown ? 1 : Math.min(0.99, me.dmg + water); if (me.crashed) c.hullBroken = true;
  if (water) lines.push(`The engine went into the river turning: +${(water * 100).toFixed(0)}% wear`);
  if (me.blown) lines.push(`The engine is scrap until rebuilt: ${engineRepairCost(c).toLocaleString()} baht`, whyBlown(me)); else if (c.engDmg[c.engine] > 0.02) lines.push(`Engine wear ${(c.engDmg[c.engine] * 100).toFixed(0)}% (mend for ${engineRepairCost(c).toLocaleString()}, or race it hurt)`);
  if (me.crashed) lines.push(`The hull is wrecked (${me.status.toLowerCase()}): ${hullRepairCost(c).toLocaleString()} baht to mend`);
  const stc = res.boats[0].struct;
  if (stc) { // what the race did to the hull, the shaft and the prop is carried forward, like engine wear
    for (const k of WEARS) c[k] = c[k] || {}; const w3 = (x) => +Math.min(0.99, x).toFixed(3);
    c.wearHull[c.hull] = stc.broke >= 0 ? 1 : w3(stc.hull); c.wearSkin[c.hull] = stc.holed ? 1 : w3(stc.skin); c.wearShaft[c.shaft] = stc.drive === 0 ? 1 : w3(stc.shaft); c.wearProp[c.prop] = stc.bladesLeft < stc.blades ? 1 : w3(stc.prop);
    for (const f of stc.fails) lines.push('Broke: ' + f.text + '.');
    for (const part of STRUCT_PARTS) { const w = structWear(c, part), cost = structRepairCost(c, part); if (cost) lines.push(`${STRUCT_NAMES[part]} ${w >= 1 ? 'broken' : (w * 100).toFixed(0) + '% used up'} (mend for ${cost.toLocaleString()}${w >= 1 ? '' : ', or race it as it is'})`); }
  }
  c.xp = c.xp || {}; c.xp[c.driver] = (c.xp[c.driver] || 0) + 1;
  const rec = c.rec = c.rec || { et: {}, top: 0, pitch: 0, blown: 0, wrecks: 0, purse: 0, fouls: 0 }, mine = res.boats[0];
  if (mine.et && !mine.foul && (!rec.et[R.dist] || mine.et < rec.et[R.dist])) { rec.et[R.dist] = +mine.et.toFixed(3); lines.push(`New personal best over ${R.dist} m: ${mine.et.toFixed(3)} s`); }
  rec.top = Math.max(rec.top, +(mine.maxSpeed * 3.6).toFixed(1)); if (!me.crashed) rec.pitch = Math.max(rec.pitch, +mine.maxPitch.toFixed(1)); if (me.blown) rec.blown++; if (me.crashed) rec.wrecks++; if (mine.foul) rec.fouls++; if (delta > rec.purse) rec.purse = delta;
  delta = delta || 0; // never minus zero
  c.money += delta; const first = !daily && won && !c.beaten[i]; if (won && !daily) c.beaten[i] = true;
  c.log.push(`Day ${c.day}. ${won ? 'Beat' : 'Lost to'} ${R.name} over ${R.dist} m (${res.reason}). ${delta >= 0 ? '+' : ''}${delta.toLocaleString()} baht.`);
  { // the river paper's line on it
    const m = res.marginM ? res.marginM.toFixed(1) + ' m' : '', you = c.name.toUpperCase(), them = R.boat.toUpperCase();
    const sf = stc && stc.fails.length ? stc.fails[0] : null;
    const head = sf && sf.part === 'hull' && sf.cause === 'bending' ? `${you} BREAKS IN TWO, CREW SWIMS HOME` : me.crashed ? `${you} ${me.status} IN FRONT OF THE WHOLE VILLAGE` : sf && sf.part === 'shaft' ? `${you} LEAVES ITS TAIL IN THE RIVER` : sf && sf.part === 'prop' ? `${you} THROWS A PROPELLER BLADE ACROSS THE RIVER` : sf ? `${you} HOLED, BAILING ALL THE WAY HOME` : me.blown ? `BANG: ${you} SCATTERS ITS ENGINE ACROSS THE RIVER` : me.foul ? `${you} JUMPS THE LIGHTS, ${R.name.toUpperCase()} LAUGHS` : won && race.boats[1].crashed ? `${them} WRECKED, ${you} CRUISES HOME`
      : won && race.boats[1].blown ? `${them} BLOWS UP, ${you} INHERITS THE PURSE` : won ? (res.marginM < 2 ? `${you} BY A GARLAND: ${m}` : `${you} BEATS ${them} BY ${m}`) : (res.marginM < 2 ? `HEARTBREAK: ${you} LOSES BY ${m}` : `${them} TOO QUICK FOR ${you}`);
    c.log.push('   RIVER GAZETTE: "' + head + '"'); lines.push('River Gazette: "' + head + '"');
  }
  if (first && i === RIVALS.length - 1) { c.champion = true; lines.push('YOU ARE KING OF THE RIVER.'); c.log.push('King of the River.'); }
  else if (first) lines.push(`${rivalAt(c, i + 1).name} wants a race.`);
  if (c.money < 0) { lines.push(`You are ${(-c.money).toLocaleString()} baht in debt to the boatyard. The ferry is hiring.`); }
  c.day++; lines.push(`Balance ${c.money.toLocaleString()} baht`); saveCareer(c);
  return { won, delta, lines };
}

/** Tonight's undercard: two rival crews race each other and you may put money on one. One card a night, and
 *  watching it does not use up the day. The result is whatever the simulation does with those two boats. */
export function undercard(c) {
  const h = hash32((c.day * 2654435761) >>> 0), a = h % (RIVALS.length - 1), b = a + 1; // a is the lower crew on the ladder
  return { a, b, dist: RIVALS[b].dist, seed: (h ^ 0x5bd1e995) >>> 0, rtA: 0.12 + ((h >>> 8) % 100) / 500, cond: conditions(c, 50), pays: [3, 0.3], cap: 2000, done: c.cardDay === c.day };
}
export function settleCard(c, race, pick, stake, pays) {
  const U = undercard(c); if (pays) U.pays = pays; const res = race.result, w = res.winner, names = [rivalAt(c, U.a), rivalAt(c, U.b)], lines = []; let delta = 0;
  ladNote(c, U.a, w === 0); ladNote(c, U.b, w === 1);
  if (w < 0) lines.push('Neither boat got a result. Stakes returned.');
  else if (w === pick) { delta = Math.round(stake * U.pays[pick]); lines.push(`${names[w].name} won. Your ${stake.toLocaleString()} on them pays +${delta.toLocaleString()}`); }
  else { delta = -stake; lines.push(`${names[w].name} won. Your ${stake.toLocaleString()} on ${names[pick].name} is gone.`); }
  c.money += delta; c.cardDay = c.day; c.log.push(`Day ${c.day}. Undercard: ${names[0].name} v ${names[1].name}${w >= 0 ? ', ' + names[w].name + ' won' : ', no result'} (${res.reason}). ${delta >= 0 ? '+' : ''}${delta.toLocaleString()} baht.`);
  lines.push(`Balance ${c.money.toLocaleString()} baht`); saveCareer(c); return { delta, lines };
}

/** The Lantern Cup: every fifth day, four boats, knockout. You race a semi-final; the other semi is run by the
 *  same simulation with nobody watching; the final is the next day (miss that day and you forfeit). */
export function cup(c) {
  const copy = (R, o) => Object.assign({}, R, { spec: JSON.parse(JSON.stringify(R.spec)) }, o);
  if (c.cup && c.cup.day === c.day) { const R = rivalAt(c, c.cup.opp); return { stage: 'final', R: copy(R, { cup: 'final', entry: 0, purse: Math.round(RIVALS[c.cup.lo + 2].purse * 0.35), name: R.name }), cond: conditions(c, 70) }; }
  if (c.day % 5 !== 0) return { stage: 'none', inDays: 5 - (c.day % 5) };
  const next = c.beaten.findIndex((b) => !b), lo = Math.max(0, Math.min(RIVALS.length - 3, (next < 0 ? RIVALS.length : next) - 1)), R = rivalAt(c, lo);
  return { stage: 'semi', lo, R: copy(R, { cup: 'semi', lo, entry: R.entry + 500, purse: 0 }), others: [rivalAt(c, lo + 1), rivalAt(c, lo + 2)], prize: Math.round(RIVALS[lo + 2].purse * 0.35), cond: conditions(c, 70) };
}
/** After settle() has booked a cup race. `sim(specA, specB, dist, seed)` runs the unseen semi and returns its result. */
export function cupAfter(c, R, won, sum, sim) {
  const add = [];
  if (R.cup === 'semi') {
    if (!won) add.push('Out of the Lantern Cup at the semi-final.');
    else { const A = rivalAt(c, R.lo + 1), B = rivalAt(c, R.lo + 2), res = sim(JSON.parse(JSON.stringify(A.spec)), JSON.parse(JSON.stringify(B.spec)), B.dist, (c.day * 104729) >>> 0), w = res.winner === 0 ? 0 : 1, W = w ? B : A, L = w ? A : B;
      c.cup = { opp: R.lo + 1 + w, day: c.day, lo: R.lo }; add.push(`Into the Lantern Cup final. In the other semi ${W.name} beat ${L.name} (${res.reason}${res.marginS ? ' by ' + res.marginS.toFixed(2) + ' s' : ''}).`, `The final is TOMORROW against ${W.name}. Race anything else first and you forfeit.`);
      c.log.push(`   Lantern Cup: into the final against ${W.name}.`); }
  } else { c.cup = null; if (won) { c.cups = (c.cups || 0) + 1; add.push('YOU WIN THE LANTERN CUP.'); c.log.push('   Won the Lantern Cup.'); } else { const ru = Math.round(R.purse * 0.2); c.money += ru; sum.delta += ru; add.push(`Beaten in the Lantern Cup final. Runner-up money +${ru.toLocaleString()}`); sum.lines[sum.lines.length - 1] = `Balance ${c.money.toLocaleString()} baht`; } }
  sum.lines.splice(-1, 0, ...add); saveCareer(c);
}

/** What the scrap man gives for a part you own but have not fitted: 40% of its price, less its wear. */
/** A part a shop has lent you (src/shops.js keeps c.loans[kind:id] = shop). It is on their books, so it cannot be sold. */
export const onLoan = (c, kind, id) => (c.loans && c.loans[kind + ':' + id]) || null;
export function sellValue(c, kind, id) {
  const t = TABLES[kind]; if (!t || !t[id] || !t[id].price || c[kind] === id || !c.owned[kind].includes(id) || onLoan(c, kind, id)) return 0;
  return Math.round((t[id].price * 0.4 + (kind === 'engine' ? modValue(c, id) * 0.25 : 0)) * (kind === 'engine' ? 1 - (c.engDmg[id] || 0) : 1) / 10) * 10;
}
export function sell(c, kind, id) {
  const v = sellValue(c, kind, id); if (!v) return false; const t = TABLES[kind];
  c.owned[kind] = c.owned[kind].filter((x) => x !== id); if (kind === 'engine') { delete c.engDmg[id]; if (c.mods) delete c.mods[id]; if (c.modBox) delete c.modBox[id]; } c.money += v; c.log.push(`Sold the ${t[id].name} to the scrap man for ${v.toLocaleString()} baht.`); return true;
}
/** A career as a short code, to carry it between the PC and a phone (each device keeps its own save). */
export function exportCareer(c) { return btoa(unescape(encodeURIComponent(JSON.stringify(c)))); }
export function importCareer(code) {
  try { const c = JSON.parse(decodeURIComponent(escape(atob(String(code).trim())))), n = newCareer(); knowDriver(c); knowParts(c);
    if (!c || c.v !== 1 || !hasBoat(c) || !DRIVERS[c.driver] || typeof c.money !== 'number' || !Array.isArray(c.beaten) || c.beaten.length !== RIVALS.length) return null;
    const clean = (x) => String(x).replace(/[^\w .,:'"!?()\-+/%\u0E00-\u0E7F]/g, '').slice(0, 160), hex = (x, d) => (/^#[0-9a-fA-F]{6}$/.test(x) ? x : d);
    c.name = clean(c.name || n.name).slice(0, 28) || n.name; c.log = (Array.isArray(c.log) ? c.log : []).slice(-200).map(clean);
    c.livery = cleanLivery(Object.assign({}, n.livery, c.livery && typeof c.livery === 'object' ? c.livery : {}));
    c.tune = Object.assign(oddsOf(c.tune), Object.fromEntries(Object.keys(n.tune).map((k) => [k, Number.isFinite(+c.tune[k]) ? +c.tune[k] : n.tune[k]]))); c.engDmg = c.engDmg && typeof c.engDmg === 'object' ? c.engDmg : {}; c.day = Math.max(1, c.day | 0); migrate(c);
    const num = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => /^\w+$/.test(k) && Number.isFinite(+v)).map(([k, v]) => [k, +v]));
    c.xp = num(c.xp); c.engDmg = num(c.engDmg); for (const k of WEARS) c[k] = num(c[k]); c.structural = !!c.structural; if (c.rec) { const et = num(c.rec.et); c.rec = Object.assign({ top: 0, pitch: 0, blown: 0, wrecks: 0, purse: 0, fouls: 0 }, num(c.rec), { et }); }
    c.cup = c.cup && Number.isInteger(c.cup.opp) && RIVALS[c.cup.opp] && Number.isInteger(c.cup.lo) && RIVALS[c.cup.lo + 2] ? { opp: c.cup.opp, lo: c.cup.lo, day: c.cup.day | 0 } : null;
    c.wins |= 0; c.losses |= 0; c.cups |= 0; c.beaten = c.beaten.map(Boolean); c.hullBroken = !!c.hullBroken; c.limiter = !!c.limiter; c.forged = !!c.forged; c.intercooler = !!c.intercooler; c.flywheel = !!c.flywheel; c.studs = !!c.studs; c.strip = !!c.strip; c.dryice = !!c.dryice; c.champion = !!c.champion;
    return c;
  } catch (e) { return null; }
}
