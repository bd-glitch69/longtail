import { dpow } from '../../src/dmath.js';
// The species catalogue: what a row must hold, the behavioural families that turn a row into a living fish, and the sprite manifest.
// A species is data. Its behavioural family supplies the code. Nothing here knows any species by name.
export const ENUM = {
  beh: ['grazer', 'rivercarp', 'giantcarp', 'predbarb', 'migrant', 'ambush', 'featherback', 'sheatfish', 'sharkcat', 'bagrid', 'walker', 'labyrinth', 'loach', 'oddity', 'ray', 'cichlid', 'shoaler'],
  shape: ['barb', 'carp', 'snakehead', 'featherback', 'catfish', 'sheatfish', 'eel', 'gourami', 'perch', 'loach', 'halfbeak', 'puffer', 'ray', 'cichlid', 'minnow'],
  basins: ['chao-phraya', 'mae-klong', 'mekong', 'salween', 'peninsula', 'east'], waters: ['river', 'tributary', 'reservoir', 'pond', 'floodplain', 'hillstream'],
  zone: ['surface', 'mid', 'bed'], diet: ['fish', 'insect', 'crustacean', 'worm', 'plant', 'algae', 'detritus', 'fruit', 'mollusc', 'plankton'],
  active: ['day', 'dusk', 'night', 'any'], guild: ['black', 'white', 'grey'], iucn: ['LC', 'NT', 'VU', 'EN', 'CR', 'DD', 'NE'],
  licence: ['none', 'predator', 'specimen', 'heritage'], methods: ['rod', 'micro', 'net'], tier: ['headline', 'documented', 'recorded'],
};
const DATA_FIELDS = ['sci', 'en', 'th', 'taxFamily', 'beh', 'shape', 'maxCm', 'commonCm', 'lwA', 'lwB', 'native', 'basins', 'waters', 'zone', 'cover', 'flow', 'depthM', 'diet', 'active', 'guild', 'spawnMonths', 'iucn', 'protected', 'licence', 'methods', 'priceKg'];

/** Every fault in the catalogue, as plain sentences. An empty list means it may be loaded. */
export function validate(rows, sources) {
  const bad = [], src = new Set(sources.map((s) => s.id)), ids = new Set();
  const one = (r, f) => { if (!ENUM[f].includes(r[f])) bad.push(`${r.id}: ${f} "${r[f]}" is not a known value`); };
  const many = (r, f) => { if (!Array.isArray(r[f]) || !r[f].length || r[f].some((v) => !ENUM[f].includes(v))) bad.push(`${r.id}: ${f} has an unknown or missing value`); };
  for (const s of sources) for (const f of ['id', 'name', 'licence', 'commercialUse', 'permissionVerified']) if (s[f] === undefined) bad.push(`source ${s.id}: no ${f}`);
  for (const r of rows) {
    if (!r.id || ids.has(r.id)) bad.push(`${r.id}: missing or repeated id`); ids.add(r.id);
    for (const f of DATA_FIELDS) if (r[f] === undefined || r[f] === null) bad.push(`${r.id}: no ${f}`);
    for (const f of ['beh', 'shape', 'zone', 'active', 'guild', 'iucn', 'licence', 'tier']) one(r, f);
    for (const f of ['basins', 'waters', 'diet', 'methods']) many(r, f);
    if (!(r.maxCm > 0 && r.commonCm > 0 && r.commonCm <= r.maxCm)) bad.push(`${r.id}: lengths do not make sense`);
    if (!(r.lwA > 0 && r.lwB > 2 && r.lwB < 4)) bad.push(`${r.id}: length to weight numbers do not make sense`);
    if (!Array.isArray(r.depthM) || !(r.depthM[0] >= 0 && r.depthM[1] > r.depthM[0])) bad.push(`${r.id}: depth range`);
    if (r.protected && r.licence !== 'heritage') bad.push(`${r.id}: a protected fish must need the heritage licence`);
    for (const f of DATA_FIELDS) { const p = r.prov && r.prov[f]; if (!p) bad.push(`${r.id}: no source recorded for ${f}`); else if (!src.has(p)) bad.push(`${r.id}: ${f} names an unknown source "${p}"`); }
    for (const f of r.inferred || []) if (!DATA_FIELDS.includes(f)) bad.push(`${r.id}: inferred lists an unknown field ${f}`);
  }
  return bad;
}
/** May this catalogue be given to other people? Only when every source used allows it and somebody has checked. */
export function distributable(rows, sources) {
  const by = Object.fromEntries(sources.map((s) => [s.id, s])), used = new Set(); for (const r of rows) for (const f in r.prov) used.add(r.prov[f]);
  const why = []; for (const id of used) { const s = by[id]; if (!s) continue; if (s.commercialUse !== true) why.push(`${s.name}: commercial use is ${s.commercialUse}`); if (!s.permissionVerified) why.push(`${s.name}: nobody has confirmed its terms yet`); }
  return { ok: !why.length, why, used: [...used] };
}

// Behavioural families. Illustrative numbers, tuned by feel: they are gameplay, not measurement.
//  burst, stamina: strength of a sprint and how long it lasts.   deep, cover, leap, shake: what a hooked fish tries.
//  bite: nibble (pecks and lets go), run (grabs and bolts), carry (picks up and moves off), sip (takes at the surface).
//  hold: seconds it keeps a bait that does not feel wrong.   shy: pull in newtons per kilo of fish at which it lets go.
//  hear: how strongly sound puts it off (carps and catfishes hear well).   school: how many travel together.   gape: mouth width as a share of length.
const B = (burst, stamina, deep, cover, leap, shake, bite, hold, shy, hear, school, gape) => ({ burst, stamina, deep, cover, leap, shake, bite, hold, shy, hear, school, gape });
export const BEH = {
  grazer:      B(0.9, 0.8, 0.4, 0.2, 0.0, 0.2, 'nibble', 1.2, 2.0, 0.9, 5, 0.055),
  rivercarp:   B(1.0, 1.1, 0.6, 0.1, 0.0, 0.1, 'carry', 4.0, 1.2, 0.9, 3, 0.07),
  giantcarp:   B(0.8, 1.8, 0.9, 0.1, 0.0, 0.1, 'carry', 6.0, 0.8, 0.9, 1, 0.08),
  predbarb:    B(1.2, 0.7, 0.2, 0.3, 0.9, 0.7, 'run', 2.0, 3.0, 0.9, 3, 0.11),
  migrant:     B(0.9, 0.9, 0.5, 0.0, 0.0, 0.2, 'nibble', 1.0, 2.0, 0.9, 8, 0.05),
  ambush:      B(1.3, 0.5, 0.3, 1.0, 0.2, 0.5, 'run', 3.0, 4.0, 0.4, 1, 0.14),
  featherback: B(1.1, 0.6, 0.3, 0.6, 0.7, 0.9, 'run', 2.0, 2.5, 0.6, 1, 0.10),
  sheatfish:   B(1.1, 0.9, 0.6, 0.4, 0.0, 0.4, 'run', 3.0, 3.0, 1.0, 1, 0.16),
  sharkcat:    B(0.9, 2.0, 0.8, 0.1, 0.0, 0.2, 'carry', 5.0, 1.5, 1.0, 4, 0.09),
  bagrid:      B(1.0, 1.3, 1.0, 0.7, 0.0, 0.3, 'carry', 5.0, 2.5, 1.0, 1, 0.13),
  walker:      B(0.8, 1.0, 1.0, 0.6, 0.0, 0.3, 'carry', 5.0, 3.0, 1.0, 2, 0.12),
  labyrinth:   B(0.7, 0.5, 0.1, 0.8, 0.1, 0.3, 'sip', 1.5, 2.0, 0.4, 2, 0.06),
  loach:       B(0.8, 0.5, 1.0, 0.9, 0.0, 0.2, 'nibble', 1.0, 2.0, 0.8, 3, 0.05),
  oddity:      B(0.8, 0.6, 0.5, 0.7, 0.0, 0.3, 'nibble', 1.5, 2.0, 0.5, 1, 0.07),
  ray:         B(0.7, 2.5, 1.0, 0.0, 0.0, 0.0, 'carry', 8.0, 1.0, 0.5, 1, 0.07),
  cichlid:     B(0.9, 0.7, 0.4, 0.4, 0.0, 0.4, 'nibble', 1.5, 2.5, 0.5, 4, 0.07),
  shoaler:     B(1.0, 0.4, 0.1, 0.3, 0.2, 0.3, 'nibble', 0.8, 2.0, 0.8, 9, 0.06),
};
export const weightG = (sp, cm) => sp.lwA * dpow(cm, sp.lwB); // the game's own exact power, so a fish weighs the same on every device

/** What the sprite pipeline is asked for: one row per species, enough to draw it without reading anything else. */
export function spriteManifest(rows) {
  return { version: 1, note: 'One side view per species, facing right, transparent background, the fish filling the frame from snout to tail tip. File: sprites/<id>.png. The game scales it to the fish\'s length, and varies each individual from its identity number (body depth, fin length, tint, markings, scars), so draw the typical adult. Optional extra files: <id>.young.png and <id>.great.png.',
    sprites: rows.map((r) => ({ id: r.id, file: `sprites/${r.id}.png`, sci: r.sci, en: r.en, th: r.th, shape: r.shape, family: r.taxFamily, commonCm: r.commonCm, maxCm: r.maxCm, px: r.maxCm < 15 ? [48, 24] : r.maxCm < 60 ? [96, 40] : r.maxCm < 150 ? [160, 64] : [256, 96], tier: r.tier })) };
}

// What sort of fish a species is, in a word, for the many that have no English name on record. By genus where the genus is well known, else by family.
// Written from general knowledge for the reader's sake; it is not a catalogue field and names no species.
const KIND_GENUS = { Rasbora: 'a rasbora', Boraras: 'a dwarf rasbora', Trigonostigma: 'a rasbora', Puntius: 'a barb', Barbodes: 'a barb', Systomus: 'a barb', Poropuntius: 'a hill barb', Hypsibarbus: 'a river barb', Cyclocheilichthys: 'a river barb', Mystacoleucus: 'a barb', Labeo: 'a labeo', Garra: 'a garra', Danio: 'a danio', Devario: 'a danio', Neolissochilus: 'a mahseer', Tor: 'a mahseer', Osteochilus: 'a bonylip barb', Crossocheilus: 'an algae eater', Esomus: 'a flying barb', Opsarius: 'a hill trout', Barilius: 'a hill trout', Paralaubuca: 'a glass barb', Parachela: 'a glass barb', Lobocheilos: 'a lipped barb', Scaphiodonichthys: 'a stone-scraping barb', Onychostoma: 'a stone-scraping barb', Labiobarbus: 'a long-finned barb', Henicorhynchus: 'a mud carp', Cirrhinus: 'a mud carp', Schistura: 'a stone loach', Nemacheilus: 'a stone loach', Mystus: 'a mystus catfish', Hemibagrus: 'a river catfish', Pseudomystus: 'a bumblebee catfish', Leiocassis: 'a bagrid catfish', Ompok: 'a butter catfish', Kryptopterus: 'a glass catfish', Glyptothorax: 'a sucker catfish', Pangio: 'a kuhli loach', Lepidocephalichthys: 'a spined loach', Acantopsis: 'a horseface loach', Betta: 'a fighting fish', Trichopsis: 'a croaking gourami', Parosphromenus: 'a licorice gourami', Pao: 'a river puffer', Homaloptera: 'a lizard loach', Homalopteroides: 'a lizard loach', Akysis: 'a stream catfish', Macrognathus: 'a spiny eel', Mastacembelus: 'a spiny eel', Pangasius: 'a shark catfish', Channa: 'a snakehead', Oryzias: 'a ricefish', Rhinogobius: 'a stream goby', Brachygobius: 'a bumblebee goby', Syncrossus: 'a tiger loach', Yasuhikotakia: 'a botia loach', Botia: 'a botia loach' };
const KIND_FAMILY = { Cyprinidae: 'a carp or barb', Danionidae: 'a danio or rasbora', Xenocyprididae: 'a sharpbelly', Nemacheilidae: 'a stone loach', Bagridae: 'a bagrid catfish', Siluridae: 'a sheatfish', Sisoridae: 'a hillstream catfish', Cobitidae: 'a loach', Botiidae: 'a botia loach', Gobiidae: 'a goby', Oxudercidae: 'a goby', Osphronemidae: 'a gourami', Tetraodontidae: 'a pufferfish', Balitoridae: 'a hillstream loach', Akysidae: 'a stream catfish', Mastacembelidae: 'a spiny eel', Pangasiidae: 'a shark catfish', Schilbeidae: 'a schilbid catfish', Ambassidae: 'a glassfish', Amblycipitidae: 'a torrent catfish', Ariidae: 'a sea catfish', Eleotridae: 'a sleeper', Butidae: 'a sleeper', Cichlidae: 'a cichlid', Loricariidae: 'a suckermouth catfish', Channidae: 'a snakehead', Dasyatidae: 'a stingray', Nandidae: 'a leaffish', Polynemidae: 'a threadfin', Soleidae: 'a sole', Adrianichthyidae: 'a ricefish', Badidae: 'a chameleon fish', Clariidae: 'a walking catfish', Clupeidae: 'a river herring', Datnioididae: 'a tigerfish', Ellopostomatidae: 'an enigmatic loach', Engraulidae: 'an anchovy', Odontobutidae: 'a freshwater sleeper', Phallostethidae: 'a priapium fish', Serpenticobitidae: 'a serpent loach', Syngnathidae: 'a pipefish', Pristigasteridae: 'a river herring', Chacidae: 'a frogmouth catfish', Gyrinocheilidae: 'an algae eater', Poeciliidae: 'a livebearer', Synbranchidae: 'a swamp eel', Toxotidae: 'an archerfish', Zenarchopteridae: 'a halfbeak', Plotosidae: 'an eeltail catfish', Belonidae: 'a needlefish', Cynoglossidae: 'a tonguefish', Batrachoididae: 'a toadfish', Ophichthidae: 'a snake eel', Notopteridae: 'a featherback', Anabantidae: 'a climbing perch', Hemiramphidae: 'a halfbeak', Mugilidae: 'a mullet' };
export const kindOf = (sp) => KIND_GENUS[sp.sci.split(' ')[0]] || KIND_FAMILY[sp.taxFamily] || 'a fish of the family ' + sp.taxFamily;
