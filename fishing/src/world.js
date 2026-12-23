// The fishable world as data: basins hold waters (river reaches, tributaries, reservoirs, ponds), waters hold swims.
// Six basins, sixteen waters. The waters marked away are far from the town: no weekly match and no market order is ever set there.
// Their names are real rivers or plain descriptions; the exact spots are made up, and are described as outside the parks and sanctuaries, where fishing is not allowed.
import { hash32, RNG } from '../../src/rng.js';
import { dsin } from '../../src/dmath.js';
export const BASINS = [
  { id: 'chao-phraya', name: 'Chao Phraya', region: 'central', open: true }, { id: 'mae-klong', name: 'Mae Klong', region: 'west', open: true },
  { id: 'mekong', name: 'Mekong (Mun, Chi, Songkhram)', region: 'northeast', open: true }, { id: 'salween', name: 'Salween', region: 'north', open: true },
  { id: 'east', name: 'Bang Pakong and the east', region: 'central', open: true }, { id: 'peninsula', name: 'The south', region: 'south', open: true },
];
// bed: [metres from the pier, depth]. snags and weed are places on the bed. current in m/s at normal level.
// far: which far bank the picture paints. fare and hours: what it costs to get there from town. boats: longtails an hour. levelK: how much of the flood it feels.
export const WATERS = [
  { id: 'cp-mill-reach', basin: 'chao-phraya', kind: 'river', lowland: true, name: 'The Rice Mill reach', open: true, km: 2, current: 0.25, clarity: 0.5, far: 'town', fare: 0, hours: 0, boats: 4, levelK: 1,
    about: 'The big river below the mill. Deep water a long cast out, a sunken tree, old piles, and longtails all day.',
    swims: [{ id: 'mill-pier', name: 'The mill pier', len: 42, bed: [[0, 0.8], [3, 1.4], [8, 2.6], [14, 3.4], [20, 4.6], [27, 5.2], [34, 4.0], [42, 3.6]], snags: [{ x: 15.5, w: 2.2, name: 'sunken tree' }, { x: 30, w: 1.6, name: 'old piles' }], weed: [{ x0: 1.5, x1: 6.5, h: 0.8 }, { x0: 22, x1: 25, h: 0.5 }] },
      { id: 'ferry-steps', name: 'The ferry steps', about: 'A long gravel shallow upstream of the ferry. Nothing deep, weed everywhere: small fish and the things that eat them.', len: 30, bed: [[0, 0.5], [4, 0.9], [10, 1.4], [18, 1.9], [24, 2.4], [30, 2.6]], snags: [{ x: 21, w: 1.4, name: 'old piles' }], weed: [{ x0: 1, x1: 8, h: 0.6 }, { x0: 11, x1: 17, h: 0.8 }, { x0: 25, x1: 29, h: 0.5 }] }] },
  { id: 'cp-noi-canal', basin: 'chao-phraya', kind: 'tributary', lowland: true, name: 'Khlong Noi', open: true, km: 6, current: 0.08, clarity: 0.34, far: 'khlong', fare: 20, hours: 0.5, boats: 1, levelK: 0.5,
    about: 'A narrow canal between stilt houses. Shallow, weedy, lilies both sides. The place for a pole and the smallest hooks.',
    swims: [{ id: 'noi-bridge', name: 'By the footbridge', len: 16, bed: [[0, 0.5], [2, 1.0], [5, 1.8], [9, 2.2], [13, 1.5], [16, 0.6]], snags: [{ x: 11.2, w: 1.2, name: 'bridge piles' }], weed: [{ x0: 1, x1: 4.2, h: 0.7 }, { x0: 12.4, x1: 15.6, h: 0.9 }], lilies: [[1.6, 4.4], [12.2, 15.8]] },
      { id: 'noi-basin', name: 'The turning basin', about: 'Where the rice barges used to turn: wider, a hole three metres deep, old mooring posts.', len: 24, bed: [[0, 0.6], [3, 1.3], [7, 2.4], [12, 3.2], [17, 2.6], [21, 1.4], [24, 0.7]], snags: [{ x: 9, w: 1.2, name: 'mooring posts' }, { x: 15.5, w: 1.2, name: 'mooring posts' }], weed: [{ x0: 0.8, x1: 3, h: 0.6 }, { x0: 20, x1: 23.4, h: 0.8 }], lilies: [[19.5, 23.6]] }] },
  { id: 'cp-pasak-res', basin: 'chao-phraya', kind: 'reservoir', lowland: true, name: 'Pa Sak reservoir', open: true, km: 12, current: 0, clarity: 0.78, far: 'hills', fare: 120, hours: 2.5, boats: 0, levelK: 1.4,
    about: 'Still, clear and very deep, with a drowned forest standing in it. Big predators, and nothing to hide your line from them.',
    swims: [{ id: 'drowned-forest', name: 'The drowned forest', len: 42, bed: [[0, 1.2], [4, 2.6], [10, 4.4], [18, 6.6], [28, 8.4], [36, 7.8], [42, 8.2]], snags: [{ x: 9, w: 2, name: 'drowned tree', tall: 1 }, { x: 21, w: 2.4, name: 'drowned tree', tall: 1 }, { x: 33.5, w: 2, name: 'drowned tree', tall: 1 }], weed: [{ x0: 0.5, x1: 3.5, h: 0.6 }] },
      { id: 'dam-wall', name: 'The dam wall', about: 'Off the stone of the dam the bottom falls away at your feet: twelve metres within a short cast. Bare, cold and deep.', len: 36, bed: [[0, 2.0], [3, 5.5], [8, 9.5], [14, 12.0], [24, 12.4], [36, 11.6]], snags: [{ x: 4.5, w: 2.4, name: 'dam stone', rock: 1 }, { x: 19, w: 2.6, name: 'drowned tree', tall: 1 }], weed: [] }] },
  { id: 'cp-pay-pond', basin: 'chao-phraya', kind: 'pond', name: 'Uncle Somchai\'s pay pond', open: true, km: 0.5, current: 0, clarity: 0.3, far: 'pond', fare: 40, hours: 1, boats: 0, levelK: 0.05, stocked: true, fee: 250,
    stock: ['pangasianodon-gigas', 'catlocarpio-siamensis', 'pangasianodon-hypophthalmus', 'pangasius-sanitwongsei', 'probarbus-jullieni', 'barbonymus-gonionotus', 'oreochromis-niloticus', 'clarias-macrocephalus', 'channa-micropeltes', 'leptobarbus-rubripinna', 'anabas-testudineus', 'trichopodus-pectoralis', 'piaractus-brachypomus', 'labeo-rohita', 'cyprinus-carpio'],
    about: 'A stocked pond with a day ticket. The giants here were bred in ponds, not taken from the river. Uncle Somchai\'s rule: every fish goes back.',
    swims: [{ id: 'platform', name: 'The bamboo platform', len: 30, bed: [[0, 1.2], [3, 2.0], [10, 2.8], [20, 3.0], [27, 2.2], [30, 1.0]], snags: [{ x: 17, w: 1.0, name: 'aerator post' }], weed: [], aerator: 17 }] },
  // The second basin: other fish, other closed-season dates, a night on the bus to get there.
  { id: 'mk-khong-chiam', basin: 'mekong', kind: 'river', name: 'The Mekong at Khong Chiam', open: true, km: 8, current: 0.45, clarity: 0.4, far: 'mekong', fare: 650, hours: 10, boats: 2, levelK: 1.6,
    about: 'Where the Mun meets the Mekong: fast water over rock, a pool nine metres deep, and Laos on the other bank. Other fish than the Chao Phraya has, and some of the biggest.',
    swims: [{ id: 'two-colour', name: 'The two-colour river', len: 48, bed: [[0, 1.0], [4, 2.2], [9, 4.5], [16, 7.5], [24, 9.2], [33, 8.0], [40, 5.5], [48, 4.2]], snags: [{ x: 7.5, w: 2.4, name: 'rock ledge', rock: 1 }, { x: 28, w: 3, name: 'rock pile', rock: 1 }, { x: 42, w: 2, name: 'rock ledge', rock: 1 }], weed: [] },
      { id: 'sandbar', name: 'The sandbar', about: 'A long flat of sand under a metre or two of quick water, and then the edge of the channel.', len: 44, bed: [[0, 0.5], [6, 0.9], [16, 1.3], [26, 1.8], [32, 2.6], [37, 5.0], [44, 7.0]], snags: [{ x: 35, w: 2, name: 'rock ledge', rock: 1 }], weed: [{ x0: 3, x1: 6, h: 0.3 }] }] },
  // ---- Far waters. Hill streams hold the fish of fast clear water that the lowland never sees; the other four basins hold fish found nowhere else in the country.
  { id: 'cp-hill-stream', basin: 'chao-phraya', region: 'north', away: true, kind: 'tributary', name: 'A hill stream of the upper Ping', open: true, km: 3, current: 0.3, clarity: 0.92, far: 'forest', fare: 420, hours: 11, boats: 0, levelK: 0.6,
    about: 'Cold clear water over stones, a day north by train. Nothing here weighs a kilo, and almost nothing here lives in the big river.',
    swims: [{ id: 'boulder-pool', name: 'The boulder pool', len: 16, bed: [[0, 0.3], [3, 0.7], [6, 1.5], [9, 1.9], [12, 1.2], [16, 0.5]], snags: [{ x: 5, w: 1.6, name: 'boulder', rock: 1 }, { x: 10.5, w: 1.8, name: 'boulder', rock: 1 }, { x: 14, w: 1.2, name: 'boulder', rock: 1 }], weed: [] },
      { id: 'riffle', name: 'The riffle', about: 'Ankle to knee deep over cobbles, and quick. The loaches and stone-suckers hold in it.', len: 14, bed: [[0, 0.2], [4, 0.4], [8, 0.6], [11, 0.9], [14, 0.5]], snags: [{ x: 7, w: 1.2, name: 'boulder', rock: 1 }], weed: [{ x0: 1, x1: 3, h: 0.2 }] }] },
  { id: 'mk-loei-stream', basin: 'mekong', region: 'north', away: true, kind: 'tributary', name: 'A forest stream in Loei', open: true, km: 3, current: 0.25, clarity: 0.85, far: 'forest', fare: 480, hours: 9, boats: 0, levelK: 0.6,
    about: 'A stream out of the Loei hills on its way to the Mekong: pools under tree roots, gravel runs between them.',
    swims: [{ id: 'root-pool', name: 'The root pool', len: 15, bed: [[0, 0.4], [3, 1.0], [6, 1.8], [9, 2.1], [12, 1.1], [15, 0.4]], snags: [{ x: 8.5, w: 2, name: 'tree roots' }, { x: 12.5, w: 1.2, name: 'boulder', rock: 1 }], weed: [{ x0: 1, x1: 3.5, h: 0.4 }] },
      { id: 'gravel-run', name: 'The gravel run', about: 'A straight shallow run over clean gravel, with one fallen tree across it.', len: 18, bed: [[0, 0.3], [5, 0.6], [10, 0.9], [14, 1.2], [18, 0.7]], snags: [{ x: 13, w: 2, name: 'fallen tree' }], weed: [{ x0: 2, x1: 6, h: 0.3 }] }] },
  { id: 'mkl-khwae-noi', basin: 'mae-klong', away: true, kind: 'river', name: 'The Khwae Noi below Thong Pha Phum', open: true, km: 6, current: 0.4, clarity: 0.62, far: 'karst', fare: 180, hours: 4, boats: 1, levelK: 1,
    about: 'A green river under limestone, west towards Burma, downstream of the park boundary. The Mae Klong has fish of its own, and some that came over the hills from the Salween.',
    swims: [{ id: 'raft-house', name: 'The raft house', len: 36, bed: [[0, 0.9], [4, 2.0], [9, 3.4], [16, 4.8], [24, 5.6], [30, 4.4], [36, 3.0]], snags: [{ x: 12, w: 2.2, name: 'sunken bamboo' }, { x: 27, w: 2.4, name: 'rock ledge', rock: 1 }], weed: [{ x0: 1, x1: 5, h: 0.6 }] },
      { id: 'limestone-bend', name: 'The limestone bend', about: 'The outside of a bend, cut under the rock: deep at your feet, and fast.', len: 30, bed: [[0, 1.8], [3, 3.6], [8, 5.8], [14, 6.6], [22, 5.0], [30, 2.8]], snags: [{ x: 4, w: 2.4, name: 'undercut rock', rock: 1 }, { x: 18, w: 2, name: 'rock pile', rock: 1 }], weed: [] }] },
  { id: 'mkl-stream', basin: 'mae-klong', away: true, kind: 'tributary', name: 'A side stream of the Khwae', open: true, km: 2, current: 0.28, clarity: 0.9, far: 'forest', fare: 220, hours: 5, boats: 0, levelK: 0.5,
    about: 'Water the colour of pale jade over limestone steps, outside the park. Small bright fish in every pool.',
    swims: [{ id: 'travertine', name: 'The limestone steps', len: 14, bed: [[0, 0.3], [3, 0.9], [5, 0.5], [8, 1.4], [10, 0.8], [14, 1.6]], snags: [{ x: 4.6, w: 1.2, name: 'limestone step', rock: 1 }, { x: 9.6, w: 1.2, name: 'limestone step', rock: 1 }], weed: [] },
      { id: 'bamboo-pool', name: 'The bamboo pool', about: 'A still pool under leaning bamboo, a metre and a half of clear water.', len: 13, bed: [[0, 0.4], [3, 1.0], [7, 1.6], [10, 1.3], [13, 0.5]], snags: [{ x: 6, w: 1.6, name: 'sunken bamboo' }], weed: [{ x0: 10, x1: 12.5, h: 0.4 }] }] },
  { id: 'sw-salween', basin: 'salween', away: true, kind: 'river', name: 'The Salween at Mae Sam Laep', open: true, km: 10, current: 0.45, clarity: 0.22, far: 'mekong', fare: 560, hours: 14, boats: 1, levelK: 1.8,
    about: 'A great brown river in a gorge, the border with Burma. It runs to the Andaman Sea, not the Gulf, and its fish are Burmese and Indian kinds that no other Thai river has.',
    swims: [{ id: 'gorge-eddy', name: 'The eddy', len: 44, bed: [[0, 1.2], [4, 3.0], [10, 6.0], [18, 9.0], [28, 10.5], [36, 8.0], [44, 6.0]], snags: [{ x: 8, w: 3, name: 'rock ledge', rock: 1 }, { x: 24, w: 3, name: 'rock pile', rock: 1 }], weed: [] },
      { id: 'sand-beach', name: 'The sand beach', about: 'The inside of the bend: sand shelving slowly out into the brown water.', len: 40, bed: [[0, 0.5], [6, 1.1], [14, 2.0], [22, 3.2], [30, 5.0], [40, 7.5]], snags: [{ x: 33, w: 2.2, name: 'drift log' }], weed: [] }] },
  { id: 'sw-stream', basin: 'salween', away: true, kind: 'tributary', name: 'A stream of the Pai', open: true, km: 3, current: 0.32, clarity: 0.9, far: 'forest', fare: 520, hours: 13, boats: 0, levelK: 0.6,
    about: 'A mountain stream in Mae Hong Son that ends in the Salween. Cold, fast, and full of fish with suckers for mouths.',
    swims: [{ id: 'plunge-pool', name: 'The plunge pool', len: 14, bed: [[0, 0.4], [2, 1.2], [5, 2.2], [8, 1.8], [11, 0.9], [14, 0.4]], snags: [{ x: 3, w: 1.8, name: 'boulder', rock: 1 }, { x: 9.5, w: 1.6, name: 'boulder', rock: 1 }], weed: [] },
      { id: 'cobble-run', name: 'The cobble run', about: 'Fast water a hand deep over cobbles.', len: 14, bed: [[0, 0.2], [5, 0.4], [9, 0.7], [14, 0.4]], snags: [{ x: 6, w: 1.2, name: 'boulder', rock: 1 }, { x: 11, w: 1.2, name: 'boulder', rock: 1 }], weed: [] }] },
  { id: 'e-bang-pakong', basin: 'east', away: true, kind: 'river', lowland: true, name: 'The Bang Pakong', open: true, km: 5, current: 0.3, clarity: 0.3, far: 'delta', fare: 90, hours: 2, boats: 3, levelK: 0.8,
    about: 'A slow muddy river through nipa palm, east of the city, with the tide in it. Fish of the estuary come up this far.',
    swims: [{ id: 'nipa-bank', name: 'The nipa bank', len: 38, bed: [[0, 0.8], [4, 1.8], [10, 3.2], [18, 4.6], [26, 5.4], [32, 4.6], [38, 3.8]], snags: [{ x: 6, w: 2, name: 'nipa roots' }, { x: 22, w: 1.6, name: 'fish-trap stakes' }], weed: [{ x0: 0.5, x1: 4, h: 0.7 }] },
      { id: 'temple-pier', name: 'The temple pier', about: 'Fish are fed from this pier and not caught within sight of it; you fish the far end, by custom.', len: 34, bed: [[0, 1.4], [5, 2.8], [12, 4.2], [20, 5.0], [28, 4.4], [34, 3.6]], snags: [{ x: 9, w: 1.6, name: 'old piles' }, { x: 25, w: 1.6, name: 'old piles' }], weed: [] }] },
  { id: 'e-stream', basin: 'east', away: true, kind: 'tributary', name: 'A stream of the Chanthaburi hills', open: true, km: 2, current: 0.28, clarity: 0.9, far: 'forest', fare: 260, hours: 5, boats: 0, levelK: 0.6,
    about: 'Rain-forest water off the eastern hills, below the park. Short, steep, and with fish that are found only on this coast.',
    swims: [{ id: 'granite-pool', name: 'The granite pool', len: 14, bed: [[0, 0.4], [3, 1.1], [6, 2.0], [9, 1.6], [12, 0.8], [14, 0.4]], snags: [{ x: 4, w: 2, name: 'granite boulder', rock: 1 }, { x: 10.5, w: 1.6, name: 'granite boulder', rock: 1 }], weed: [] },
      { id: 'fern-run', name: 'The fern run', about: 'A shaded run under ferns, shin deep.', len: 13, bed: [[0, 0.3], [4, 0.5], [8, 0.8], [13, 0.5]], snags: [{ x: 9, w: 1.4, name: 'fallen branch' }], weed: [{ x0: 1, x1: 3, h: 0.3 }] }] },
  { id: 'pn-tapi', basin: 'peninsula', region: 'north', away: true, kind: 'river', name: 'The Tapi', open: true, km: 6, current: 0.3, clarity: 0.45, far: 'karst', fare: 620, hours: 12, boats: 2, levelK: 1.1,
    about: 'The big river of the south, a night on the train. South of the isthmus the fish are Malay: other barbs, other catfish, other snakeheads.',
    swims: [{ id: 'rubber-bank', name: 'The rubber-tree bank', len: 38, bed: [[0, 0.9], [4, 2.0], [10, 3.6], [18, 5.0], [26, 5.6], [32, 4.2], [38, 3.2]], snags: [{ x: 13, w: 2.2, name: 'sunken tree' }, { x: 29, w: 2, name: 'drift log' }], weed: [{ x0: 1, x1: 5, h: 0.7 }] },
      { id: 'backwater', name: 'The backwater', about: 'A dead arm of the river, still and weedy, joined to it only in flood.', len: 24, bed: [[0, 0.6], [4, 1.2], [9, 2.0], [15, 2.4], [20, 1.6], [24, 0.8]], snags: [{ x: 12, w: 1.8, name: 'sunken tree' }], weed: [{ x0: 1, x1: 6, h: 0.8 }, { x0: 17, x1: 23, h: 0.9 }], lilies: [[16.5, 23.5]] }] },
  { id: 'pn-swamp', basin: 'peninsula', away: true, kind: 'tributary', lowland: true, name: 'A blackwater swamp in the far south', open: true, km: 1, current: 0.03, clarity: 0.5, tea: true, far: 'swamp', fare: 780, hours: 18, boats: 0, levelK: 0.4,
    about: 'Peat swamp forest: water the colour of strong tea, soft and sour, a metre deep under the trees. This is the edge of it, outside the sanctuary. Its fish are tiny, strange, and live nowhere else in the country.',
    swims: [{ id: 'boardwalk', name: 'The end of the boardwalk', len: 14, bed: [[0, 0.5], [3, 0.9], [7, 1.3], [11, 1.0], [14, 0.6]], snags: [{ x: 5, w: 1.8, name: 'tree roots' }, { x: 10.5, w: 1.8, name: 'tree roots' }], weed: [{ x0: 0.5, x1: 3, h: 0.5 }, { x0: 12, x1: 13.8, h: 0.6 }] },
      { id: 'black-channel', name: 'The black channel', about: 'An old logging channel cut straight through the peat: two metres deep and as dark as coffee.', len: 16, bed: [[0, 0.6], [3, 1.4], [7, 2.1], [11, 2.0], [14, 1.2], [16, 0.6]], snags: [{ x: 8, w: 2, name: 'sunken log' }], weed: [{ x0: 0.5, x1: 2.5, h: 0.5 }] }] },
  { id: 'pn-stream', basin: 'peninsula', region: 'north', away: true, kind: 'tributary', name: 'A hill stream in the south', open: true, km: 2, current: 0.28, clarity: 0.88, far: 'forest', fare: 660, hours: 13, boats: 0, levelK: 0.6,
    about: 'A stream off the spine of the peninsula, below the park, in forest that is wet all year.',
    swims: [{ id: 'fig-pool', name: 'The fig-tree pool', len: 14, bed: [[0, 0.4], [3, 1.0], [6, 1.9], [9, 1.5], [12, 0.8], [14, 0.4]], snags: [{ x: 7.5, w: 2, name: 'tree roots' }, { x: 11.5, w: 1.4, name: 'boulder', rock: 1 }], weed: [] },
      { id: 'sand-run', name: 'The sand run', about: 'A shallow run over pale sand, with leaf litter in the slack.', len: 14, bed: [[0, 0.3], [5, 0.5], [9, 0.8], [14, 0.5]], snags: [{ x: 10, w: 1.4, name: 'fallen branch' }], weed: [{ x0: 1, x1: 3, h: 0.3 }] }] },
];
export const waterById = (id) => WATERS.find((w) => w.id === id);
/** How well a place on a water suits a species, for choosing who is in the swim: a fish of deep water is seldom on a shallow, a fish of cover wants snags and weed. A rule of thumb. */
export function swimFit(sp, swim) { let deep = 0; for (const p of swim.bed) if (p[1] > deep) deep = p[1]; const cover = swim.snags.length + swim.weed.length;
  let f = sp.depthM[0] > deep ? 0.12 : sp.depthM[0] > deep * 0.6 ? 0.5 : 1; if (sp.depthM[1] < deep * 0.25) f *= 0.4; if (sp.cover > 0.5) f *= cover >= 3 ? 1.5 : cover <= 1 ? 0.6 : 1; return f; }
export const START_DOY = 304;                                     // a career begins on 1 November, as the floods fall
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
export function dateOf(day) { const doy = (START_DOY + day - 1) % 365, year = 1 + Math.floor((START_DOY + day - 1) / 365); let m = 11; while (MONTH_START[m] > doy) m--; return { doy, year, month: m + 1, dom: doy - MONTH_START[m] + 1, week: Math.floor((day - 1) / 7) + 1, dow: (day - 1) % 7 }; }
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// The inland closed season, by region, as announced for 2026 (day of year, first and last). Rod and line and small scoop nets stay legal.
// Ubon Ratchathani, where the north-eastern river water is, falls in the June-to-August group with the central plain (catalogue/law.json).
// A water may name its own region where its province is in another group than its basin: Chiang Mai, Loei and Surat Thani are in the mid-May group.
const CLOSED = { north: [135, 226], west: [135, 226], northeast: [151, 242], central: [151, 242], south: [243, 333] };

/** The water on a given day: level, temperature, colour, weather, and whether the spawning season is closed. Seeded by the day. */
export function envOf(water, day, seed) {
  const d = dateOf(day), r = new RNG(hash32('weather', seed, water.id, day)), basin = BASINS.find((b) => b.id === water.basin);
  const flood = Math.max(0, dsin((d.doy - 150) / 365 * 6.283185307179586)), wet = d.doy > 130 && d.doy < 300; // one rise a year, highest about September
  const u = r.next(), weather = wet ? (u < 0.35 ? 'rain' : u < 0.7 ? 'overcast' : 'clear') : (u < 0.06 ? 'rain' : u < 0.3 ? 'overcast' : 'clear');
  const temp = 27.5 + 2.5 * dsin((d.doy - 60) / 365 * 6.283185307179586) - (weather === 'rain' ? 1 : 0) + (r.next() - 0.5); // warmest about May, coolest about December
  const c = CLOSED[water.region || basin.region], closed = !water.stocked && d.doy >= c[0] && d.doy <= c[1], lk = water.levelK === undefined ? 1 : water.levelK; // a private pond is not public water
  return { date: d, flood, level: flood * 1.8 * lk, temp, weather, clarity: Math.max(0.08, water.clarity * (1 - 0.75 * flood * Math.min(1, lk)) * (weather === 'rain' ? 0.7 : 1)), current: water.current * (1 + 2.5 * flood), wind: (r.next() - 0.3) * 4, chop: 0.3 + r.next() * 0.6 + (weather === 'rain' ? 0.4 : 0), closed };
}
/** How light it is (0 night to 1 noon). */
export const lightAt = (hour) => Math.max(0, Math.min(1, 0.5 + 1.6 * dsin((hour - 6) / 24 * 6.283185307179586)));
/** Depth of the bed below the surface at x, on a swim, with the day's water level added. */
export function depthAt(swim, x, level) { const b = swim.bed; if (x <= b[0][0]) return b[0][1] + level; for (let i = 1; i < b.length; i++) if (x <= b[i][0]) { const f = (x - b[i - 1][0]) / (b[i][0] - b[i - 1][0]); return b[i - 1][1] + (b[i][1] - b[i - 1][1]) * f + level; } return b[b.length - 1][1] + level; }
