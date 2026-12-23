// Tackle and bait as data. Prices in baht. Strengths in pounds because that is how line is sold.
export const RODS = [
  { id: 'pole', name: 'Bamboo pole, 2.4 m', len: 2.4, lb: 1.5, pole: true, price: 0, note: 'No reel: the line is tied to the tip. For the smallest fish.' },
  { id: 'light', name: 'Light rod, 2.7 m', len: 2.7, lb: 6, price: 350 }, { id: 'medium', name: 'Medium rod, 3.0 m', len: 3.0, lb: 15, price: 900 },
  { id: 'heavy', name: 'Heavy rod, 3.0 m', len: 3.0, lb: 40, price: 2400 }, { id: 'stump', name: 'Catfish rod, 2.7 m', len: 2.7, lb: 90, price: 5200 },
];
export const REELS = [ // spool in metres, the most the clutch can be set to in newtons, metres wound a second
  { id: 'small', name: 'Small reel', spool: 90, maxDrag: 25, rate: 0.8, price: 250 }, { id: 'mid', name: 'Medium reel', spool: 150, maxDrag: 70, rate: 0.9, price: 800 },
  { id: 'big', name: 'Big reel', spool: 220, maxDrag: 180, rate: 1.0, price: 2600 }, { id: 'winch', name: 'Catfish reel', spool: 300, maxDrag: 400, rate: 0.8, price: 6000 },
];
export const LINES = [1, 2, 4, 6, 10, 15, 20, 30, 50, 80].map((lb) => ({ id: 'n' + lb, name: `${lb} lb nylon`, lb, braid: false, price: 20 + lb * 4 })).concat([20, 50, 100].map((lb) => ({ id: 'b' + lb, name: `${lb} lb braid`, lb, braid: true, price: 150 + lb * 9 })));
export const HOOKS = [ // w: width of the hook in centimetres. A fish must be able to get it in its mouth.
  { id: 'h26', name: 'Size 26 (micro)', w: 0.22, price: 30 }, { id: 'h18', name: 'Size 18', w: 0.45, price: 20 }, { id: 'h12', name: 'Size 12', w: 0.7, price: 20 }, { id: 'h6', name: 'Size 6', w: 1.1, price: 25 },
  { id: 'h1', name: 'Size 1', w: 1.7, price: 30 }, { id: 'h40', name: 'Size 4/0', w: 2.6, price: 45 }, { id: 'h80', name: 'Size 8/0', w: 3.6, price: 70 },
];
export const hookHold = (h) => 40 * h.w * Math.sqrt(h.w);          // newtons before it tears out or opens; scales with the wire
export const FLOATS = [{ id: 'f05', name: 'Quill float, 0.5 g', g: 0.5, price: 15 }, { id: 'f2', name: 'Stick float, 2 g', g: 2, price: 20 }, { id: 'f8', name: 'Bodied float, 8 g', g: 8, price: 30 }, { id: 'f25', name: 'Pike bung, 25 g', g: 25, price: 45 }];
export const WEIGHTS = [{ id: 'w10', name: '10 g lead', g: 10, price: 10 }, { id: 'w30', name: '30 g lead', g: 30, price: 15 }, { id: 'w80', name: '80 g lead', g: 80, price: 25 }];
// eats: how much each kind of feeder wants it. smell and sight: how the bait is found. size in centimetres across.
/* soft: the chance a fish that cannot swallow the bait takes it off the hook at each visit. Paste comes off; a worm is tough. An approximation. */
export const BAITS = [
  { id: 'bran', soft: 0.3, name: 'Rice bran paste', eats: { plant: 1, detritus: 1, plankton: 0.8, algae: 0.8, fruit: 0.5 }, smell: 0.7, sight: 0.2, size: 0.4, price: 2 },
  { id: 'bread', soft: 0.28, name: 'Bread', eats: { plant: 1, fruit: 0.8, detritus: 0.6, algae: 0.5 }, smell: 0.4, sight: 0.5, size: 1.2, price: 2 },
  { id: 'worm', soft: 0.07, name: 'Earthworm', eats: { worm: 1, insect: 0.7, crustacean: 0.6, mollusc: 0.4, detritus: 0.3 }, smell: 0.6, sight: 0.5, size: 0.6, price: 3 },
  { id: 'bloodworm', soft: 0.1, name: 'Bloodworm (micro)', eats: { worm: 1, insect: 1, plankton: 0.7, crustacean: 0.6 }, smell: 0.4, sight: 0.4, size: 0.15, price: 3 },
  { id: 'cricket', soft: 0.1, name: 'Cricket', eats: { insect: 1, worm: 0.4 }, smell: 0.2, sight: 0.8, size: 1.5, price: 4 },
  { id: 'shrimp', soft: 0.06, name: 'River shrimp', eats: { crustacean: 1, fish: 0.6, insect: 0.5, worm: 0.5 }, smell: 0.6, sight: 0.6, size: 2, price: 6 },
  { id: 'cut', soft: 0.04, name: 'Cut fish', eats: { fish: 0.8, crustacean: 0.5, detritus: 0.5 }, smell: 1, sight: 0.2, size: 4, price: 8 },
  { id: 'live', soft: 0.02, name: 'Live baitfish (caught yourself)', eats: { fish: 1 }, smell: 0.3, sight: 1, size: 5, price: 0, caught: true },
  // Lures: bought one at a time, cast and wound back. A fish takes one only while it moves. smell 0; buzz is what a fish feels of it in water too coloured to see through. sink in m/s; w is its casting weight in grams.
  { id: 'spinner', name: 'Spinner, 7 g', lure: true, eats: { fish: 1, insect: 0.6, crustacean: 0.3 }, smell: 0, sight: 0.8, buzz: 1, size: 2.2, sink: 0.45, w: 9, price: 60 },
  { id: 'spoon', name: 'Spoon, 18 g', lure: true, eats: { fish: 1 }, smell: 0, sight: 1, buzz: 0.5, size: 4.5, sink: 0.9, w: 18, price: 80 },
  { id: 'frog', name: 'Rubber frog (floats)', lure: true, eats: { fish: 0.7, insect: 0.5, frog: 1 }, smell: 0, sight: 0.9, buzz: 0.8, size: 4.5, sink: -0.3, w: 14, price: 90 },
];
export const NET = { id: 'scoop', name: 'Lift net, 2 m', price: 300, x0: 1.2, x1: 3.2, holdCm: 18 };
const find = (list, id) => list.find((x) => x.id === id);
/** A kit as the simulation wants it, from the ids in the save. */
export function kitOf(k) { return { rod: find(RODS, k.rod), reel: find(REELS, k.reel), line: find(LINES, k.line), hook: find(HOOKS, k.hook), float: find(FLOATS, k.float), weight: find(WEIGHTS, k.weight), bait: find(BAITS, k.bait), rig: k.rig, depthSet: k.depthSet }; }
