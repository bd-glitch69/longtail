// LONG/TAIL: the shops on the river, and the things only they make. Data only. The numbers are invented; what each part does on the water is whatever src/sim.js says
// (tools/partcheck.mjs runs every one of them). A shop's own design is not in the open catalogue: it is ordered from the shop, and some are only made for people it trusts.
import { addPart } from './career.js';

// kind: what the shop deals in. eye: what gets its attention, as weights on the evidence (src/shops.js). fits(t): how much a rival crew's boat is its sort of thing.
const S = (id, kind, name, who, place, style, eye, col, mark, makes, note) => ({ id, kind, name, who, place, style, eye, col, mark, makes, note });
export const SHOPS = [
  // ---- eight yards. Each builds some of the open catalogue's hulls (a hull always comes from somebody's slip) and designs of its own.
  S('khlong', 'hull', 'Khlong Toei Old Yard', 'Uncle Prem', 'Khlong Toei', 'Teak workboats, built to outlive the customer', { pace: 0.6, rely: 1.6, tech: 0.7 }, ['#7a4a22', '#f2e8c9'], 'KHLONG TOEI', ['sampan', 'barge', 'dugout', 'xh_long', 'xh_elder'], 'He taps every hull once before it leaves and will not say what he is listening for.'),
  S('rung', 'hull', 'Rungrueang Boats', 'Mae Rung', 'Nonthaburi', 'Honest racing hulls at a price a ferryman can pay', { pace: 1, rely: 1.1, tech: 0.8 }, ['#e8452c', '#ffe14a'], 'RUNGRUEANG', ['racer', 'skiff', 'canoe', 'xh_market', 'xh_twostep'], 'She remembers every boat she has sold and who still owes on it.'),
  S('templey', 'hull', 'Wat Tha Mai Boatshed', 'Brother Anek', 'Tha Mai', 'Long lance hulls to the temple\'s own lines', { pace: 0.8, rely: 1.2, tech: 1.1 }, ['#ff7a1a', '#ffffff'], 'WAT THA MAI', ['lance', 'storm', 'xh_dragon'], 'The lines are two hundred years old. The glue is not.'),
  S('ply', 'hull', 'Soi 9 Plywood', 'Tik and Tok', 'Thonburi', 'Light, cheap and slightly too short', { pace: 1.4, rely: 0.6, tech: 0.9 }, ['#b6ff1a', '#16161c'], 'SOI 9', ['stub', 'raft', 'xh_plank'], 'Two brothers, one tape measure, no agreement about which end is zero.'),
  S('alu', 'hull', 'Samut Sakhon Aluminium', 'Khun Wit', 'Samut Sakhon', 'Riveted alloy, squared off and quick to mend', { pace: 1, rely: 1, tech: 1 }, ['#c9d2dc', '#1f4e8c'], 'SAKHON ALLOY', ['dart', 'xh_rail', 'xh_tin'], 'Used to build fuel tanks. Still tests everything for leaks with a cigarette.'),
  S('glass', 'hull', 'Pattaya Fibreglass', 'Jimmy Mould', 'Pattaya', 'Moulded hulls with a shine on them', { pace: 1.2, rely: 0.8, tech: 0.8 }, ['#19e3ff', '#10121b'], 'PATTAYA GLASS', ['fibre', 'flyer', 'kingfisher', 'xh_wave'], 'Will put glitter in the resin unless you ask him, in writing, not to.'),
  S('lacquer', 'hull', 'Ayutthaya Lacquer House', 'Ajarn Suda', 'Ayutthaya', 'Needles, lacquered eleven times and sanded ten', { pace: 1.2, rely: 1, tech: 1.2 }, ['#8c1c2e', '#e0b84c'], 'AYUTTHAYA', ['needle', 'ferry', 'xh_eleven'], 'Paints the inside as well, where nobody will see it, and tells nobody.'),
  S('sky', 'hull', 'Don Mueang Composites', 'Dr. Ning', 'Don Mueang', 'Carbon and balsa, by people who used to build aircraft', { pace: 1.3, rely: 0.8, tech: 1.4 }, ['#f2f2f2', '#8a5cff'], 'DM COMPOSITES', ['wafer', 'carbon', 'xh_glider', 'xh_spine'], 'Refers to the river as the test medium.'),
  // ---- four prop makers, one category, in competition with each other
  S('bowl', 'prop', 'Temple Bowl Props', 'Lung Chai', 'Ban Bat', 'Hand-beaten bronze. Soft, quiet, forgiving', { pace: 0.7, rely: 1.4, tech: 1.1 }, ['#e0b84c', '#7a4a22'], 'TEMPLE BOWL', ['xp_lotus', 'xp_gong'], 'Tunes a propeller by ear and is offended by calipers.'),
  S('caliper', 'prop', 'Caliper Sisters', 'Fai and Fern', 'Lat Phrao', 'Measured, balanced and signed twice', { pace: 0.9, rely: 1, tech: 1.6 }, ['#19e3ff', '#f2f2f2'], 'CALIPER', ['xp_twin', 'xp_ruler'], 'One cuts, one checks, and they swap on Wednesdays.'),
  S('shark', 'prop', 'Shark Fin Propellers', 'Big Nok', 'Mahachai', 'Steep, thin and meant to be frightening', { pace: 1.5, rely: 0.6, tech: 0.9 }, ['#ff2e93', '#16161c'], 'SHARK FIN', ['xp_shark', 'xp_razor'], 'Has nine fingers and a very good story about it that is not true.'),
  S('dock', 'prop', 'Dockyard Bronze', 'Foreman Dej', 'Bang Kho Laem', 'Tug-boat propellers for people in a hurry', { pace: 0.8, rely: 1.3, tech: 0.8 }, ['#1f4e8c', '#ffd23a'], 'DOCKYARD', ['xp_anchor', 'xp_six'], 'Sells by weight. Will not be told that this is wrong.'),
  // ---- engine builders and machine shops
  S('piston', 'engine', 'Piston Paradise', 'Mama Oil', 'Bang Na', 'Petrol engines rebuilt for more than they were made for', { pace: 1.3, rely: 0.9, tech: 1 }, ['#ff7a1a', '#16161c'], 'PISTON PARADISE', ['xe_choir', 'xe_wasp', 'xe_twelve'], 'Calls every engine "my darling" until it breaks.'),
  S('nakhon', 'engine', 'Nakhon Diesel Clinic', 'Doctor Diesel', 'Nakhon Pathom', 'Diesels that outlast the boat, the crew and the argument', { pace: 0.8, rely: 1.5, tech: 0.9 }, ['#3d6b35', '#f2e8c9'], 'DIESEL CLINIC', ['xe_ox', 'xe_loco'], 'No relation to Doctor Death, and tired of being asked.'),
  S('lathe', 'machine', 'Night Lathe', 'Khun Mai', 'Bang Rak', 'Shafts turned after midnight, when the power is steady', { pace: 1, rely: 1.2, tech: 1.2 }, ['#8a5cff', '#ffe14a'], 'NIGHT LATHE', ['xs_midnight', 'xs_reed', 'xg_moon'], 'You leave the job and the money in a box. It is there in the morning.'),
  S('forge', 'machine', 'Rama III Forge', 'Sergeant Tong', 'Rama III', 'Forged, heavy and never seen again', { pace: 0.7, rely: 1.6, tech: 0.8 }, ['#8d99a6', '#16161c'], 'RAMA III', ['xs_sergeant', 'xg_mule'], 'Guarantees everything for life and does not say whose.'),
];
export const shopById = Object.fromEntries(SHOPS.map((s) => [s.id, s]));
export const KIND_WORDS = { hull: 'boatyard', prop: 'prop maker', engine: 'engine builder', machine: 'machine shop' };

// ---- what only they make. need: how well the shop must know you before it will sell you one (0 anybody, 1 knows you, 2 trusts you, 3 its own people).
const H = (id, name, mat, price, hullLength, hullMass, beam, need, note) => addPart('hull', id, { name, mat, price, hullLength, hullMass, beam, need, note });
H('xh_long', 'The Long Barge', 'teak', 18000, 16.0, 230, 1.25, 0, 'Sixteen metres of teak. Nothing on the river can lift its bow, including the river.');
H('xh_elder', 'Elder Brother', 'teak', 34000, 14.5, 138, 1.0, 1, 'A workboat with the work planed off it. Carries a lorry engine and does not notice.');
H('xh_market', 'Market Runner', 'teak', 12000, 10.5, 98, 0.95, 0, 'Built to get to the floating market first. Longer than the teak racer and hardly heavier.');
H('xh_twostep', 'Rung\'s Two-Step', 'teak', 46000, 13.0, 92, 0.9, 2, 'Thirteen metres and under a hundred kilograms. She only builds it for people who pay their bills.');
H('xh_dragon', 'Dragon Lance', 'teak', 68000, 15.5, 104, 0.88, 2, 'The temple\'s festival hull with one tiller in place of forty paddles.');
H('xh_plank', 'The Very Long Plank', 'ply', 9000, 12.5, 104, 0.9, 0, 'Two sprint hulls joined end to end after an argument. It should not work as well as it does.');
H('xh_rail', 'Alloy Rail', 'alu', 58000, 12.8, 78, 0.8, 1, 'Riveted aluminium, thirteen metres, narrow as a railway line.');
H('xh_tin', 'The Fuel Tank', 'alu', 26000, 11.0, 96, 1.05, 0, 'It was going to be a fuel tank. It has never leaked.');
H('xh_wave', 'Pattaya Big Wave', 'glass', 49000, 13.5, 96, 1.0, 1, 'Moulded in one piece in a shed that had to be taken apart to get it out.');
H('xh_eleven', 'Eleven Coats', 'teak', 82000, 13.8, 74, 0.86, 2, 'A needle nearly fourteen metres long. The lacquer is doing some of the structural work.');
H('xh_glider', 'Glider', 'balsa', 98000, 11.5, 44, 0.9, 2, 'Forty-four kilograms of balsa and good intentions.');
H('xh_spine', 'Carbon Spine', 'carbon', 185000, 14.5, 66, 0.82, 3, 'The nearest thing to a works hull a private person can own.');
const E = (id, name, price, engineKw, engineMass, redline, peakTorqueRpm, inertia, strength, diesel, gov, need, snd, note) => addPart('engine', id, { name, price, engineKw, engineMass, redline, peakTorqueRpm, inertia, strength, diesel, gov, need, snd, note });
E('xe_choir', 'The Choir', 78000, 215, 158, 8800, 6600, 0.13, 2.0, false, false, 1, 'six', 'A straight six that sings in thirds. Louder than it is powerful, and it is powerful.');
E('xe_wasp', 'Wasp Three', 16000, 78, 58, 9800, 7800, 0.05, 1.5, false, true, 0, 'two6', 'Three little cylinders and a grudge. The most power anybody sells under sixty kilograms.');
E('xe_twelve', 'Mama\'s Twelve', 310000, 520, 240, 8600, 6400, 0.2, 2.3, false, true, 3, 'v12', 'Two of her sixes that fell in love.');
E('xe_ox', 'Red Ox Diesel', 14000, 88, 176, 3800, 2000, 0.4, 2.8, true, true, 0, 'pickup', 'A pickup diesel, rebuilt by somebody who minds. Takes boost like medicine.');
E('xe_loco', 'Shunting Engine', 128000, 420, 520, 2600, 1500, 1.3, 4.6, true, true, 2, 'v10', 'Out of a railway yard at Thon Buri. The railway has asked for it back.');
const Sh = (id, name, price, coreD, coreS, tubeD, tubeK, tubeS, shaftCd, lenMin, lenMax, need, snd, note, x) => addPart('shaft', id, Object.assign({ name, price, coreD, coreS, tubeD, tubeK, tubeS, shaftCd, lenMin, lenMax, need, snd, note }, x));
Sh('xs_midnight', 'Midnight Shaft', 27000, 0.034, 720e6, 0.056, 0.82, 620e6, 0.23, 2.2, 4.6, 1, 'faired', 'Faired, and true to a hair along its whole length. She checks it by candle.');
Sh('xs_reed', 'The Reed', 74000, 0.031, 950e6, 0.044, 0.7, 900e6, 0.145, 2.0, 5.0, 2, 'knife', 'The slipperiest thing in the water that is not a fish.', { tubeE: 110e9, tubeRho: 4500 });
Sh('xs_sergeant', 'Sergeant\'s Bar', 15000, 0.044, 760e6, 0.068, 0.86, 560e6, 0.5, 2.6, 5.4, 0, 'pipe', 'Forty-four millimetres of forged bar. It drags. It does not break.');
const Gb = (id, name, price, gMin, gMax, mass, need, snd, note) => addPart('gearbox', id, { name, price, gMin, gMax, mass, need, snd, note });
Gb('xg_moon', 'Moon Box', 48000, 0.5, 2.6, 10, 2, 'mag', 'Ten kilograms, every useful ratio, and cut so finely it whispers.');
Gb('xg_mule', 'The Mule', 9000, 0.7, 2, 34, 0, 'tractor', 'Both directions, cheap, and as heavy as it sounds.');
const Pr = (id, name, price, blades, propS, propTf, dMin, dMax, pMax, inertia, need, snd, note) => addPart('prop', id, { name, price, blades, propS, propTf, dMin, dMax, pMax, inertia, need, snd, note });
Pr('xp_lotus', 'Lotus Four', 6000, 4, 190e6, 0.065, 0.22, 0.38, 0.4, 0.035, 0, 'brass', 'Four soft petals. Bites early and lets go politely.');
Pr('xp_gong', 'The Gong', 21000, 3, 330e6, 0.07, 0.24, 0.42, 0.6, 0.05, 1, 'tug', 'You can hear it from the temple. That is how he knows it is right.');
Pr('xp_twin', 'Matched Pair', 11000, 2, 480e6, 0.055, 0.18, 0.32, 0.52, 0.01, 0, 'cleaver', 'Two blades that weigh the same to the gram. They have a certificate.');
Pr('xp_ruler', 'Straight Edge', 44000, 3, 950e6, 0.05, 0.14, 0.42, 0.85, 0.009, 2, 'billet', 'Cut to a drawing with four signatures on it.');
Pr('xp_shark', 'Shark Fin', 24000, 3, 640e6, 0.045, 0.16, 0.34, 0.8, 0.012, 0, 'chopper', 'All pitch and no manners.');
Pr('xp_razor', 'Razor Five', 52000, 5, 1000e6, 0.045, 0.16, 0.36, 0.95, 0.014, 2, 'chopper', 'Five blades you should not touch, and a certificate you should not read.');
Pr('xp_anchor', 'The Anchor', 13000, 4, 380e6, 0.075, 0.32, 0.56, 0.6, 0.1, 0, 'tug', 'Half a metre of tug bronze. Shoves anything off the line, once.');
Pr('xp_six', 'Dockyard Six', 30000, 6, 520e6, 0.06, 0.26, 0.46, 0.62, 0.05, 1, 'paddle', 'Six blades. Nobody else thought it needed six.');
export const SPECIALS = SHOPS.flatMap((s) => s.makes.filter((m) => /^x/.test(m)).map((id) => ({ shop: s.id, id, kind: { h: 'hull', e: 'engine', s: 'shaft', g: 'gearbox', p: 'prop' }[id[1]] })));
/** The yard a hull model comes from. Every hull somebody buys was built on one of these slips. */
export const yardOf = (hull) => (SHOPS.find((s) => s.kind === 'hull' && s.makes.includes(hull)) || null);
