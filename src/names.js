// LONG/TAIL names: people of the river and the boats they race. Everything is drawn from a named seed (src/rng.js), so a world
// names itself the same way every time. The lists are written for this game: romanised Thai name parts put together the way Thai
// names are put together (a given name, a long family name, and the nickname everybody actually uses), with the nicknames and the
// boats leaning on the absurd. Nothing here is taken from a names database.
//
// How deep it is: sizes() counts the combinations. The callers keep a set of what has been used, and take() never hands the same
// name out twice; if a pool were ever exhausted it would start numbering ("Uncle Turbo II"), which is itself in keeping.

import { RNG, hash32 } from './rng.js';

// ---- people ---------------------------------------------------------------------------------------------------------------
const GIVEN_A = ['Som', 'Kitti', 'Thana', 'Wira', 'Chai', 'Pra', 'Sura', 'Nat', 'Phon', 'Sak', 'Anu', 'Boon', 'Chat', 'Decha', 'Ekka', 'Kamon', 'Mana', 'Narong', 'Pira', 'Rat',
  'Siri', 'Sutha', 'Thawee', 'Udom', 'Wich', 'Yot', 'Amon', 'Chan', 'Krit', 'Nop', 'Pong', 'Pree', 'Sathit', 'Supha', 'Wan', 'Wisit', 'Aphi', 'Itthi', 'Noppha', 'Rung',
  'Sombat', 'Thong', 'Wora', 'Jira', 'Kanok', 'Malee', 'Nittaya', 'Orn', 'Pim', 'Ratcha', 'Sunee', 'Tippa', 'Ubon', 'Wilai', 'Yupa', 'Busa', 'Chom', 'Duang', 'Kanda', 'Lamai'];
const GIVEN_B = ['chai', 'sak', 'porn', 'wat', 'phong', 'rat', 'thep', 'wit', 'det', 'korn', 'nan', 'phat', 'sit', 'thorn', 'wut', 'yot', 'kit', 'chart', 'boon', 'phan',
  'rit', 'suk', 'sin', 'kiat', 'mongkhon', 'anan', 'charoen', 'narong', 'wan', 'phon', 'lak', 'mat', 'nee', 'thip', 'ya', 'rak', 'siri', 'phan', 'wadee', 'jit', 'kamon', 'nut', 'da', 'on'];
const FAM = ['Sri', 'Boon', 'Thong', 'Charoen', 'Suk', 'Wong', 'Rattana', 'Phet', 'Sawat', 'Mongkhon', 'Thana', 'Siri', 'Wattana', 'Chai', 'Phon', 'Saeng', 'Kaew', 'Dee', 'Yot',
  'Rung', 'Rueang', 'Phan', 'Mee', 'Jit', 'Jai', 'Prasert', 'Wiset', 'Udom', 'Sombun', 'Sap', 'Lert', 'Phanit', 'Kit', 'Thawon', 'Nakhon', 'Pracha', 'Thep', 'Maha', 'Sunthon',
  'Phithak', 'Rak', 'Amnuai', 'Manee', 'Nin', 'Ngoen', 'Thip', 'Chok', 'Mankhong', 'Phanom', 'Kham', 'Intha', 'Phrom', 'Chan', 'Suwan', 'Kasem', 'Niyom', 'Phakdee', 'Sathian', 'Wichian', 'Yuen'];
const FAM_END = ['kul', 'wong', 'sakul', 'phan', 'suk', 'wattana', 'anan', 'charoen', 'phaisan', 'thaworn', 'rungrueang', 'sombat', 'chokchai', 'mahasap', 'phanit', 'wiriya', 'prasit', 'yingyong'];

// Nicknames. Thai nicknames really are short everyday words, very often English ones; these lean towards the river and the engine shed.
const NICKS = ['Beer', 'Golf', 'Bank', 'Ice', 'Pancake', 'Guitar', 'Boat', 'Bird', 'Ball', 'Oil', 'Gift', 'Mint', 'Cream', 'Donut', 'Nut', 'Earth', 'First', 'Game', 'Jazz', 'Kong',
  'Mew', 'Moo', 'Kai', 'Pla', 'Noo', 'Chang', 'Lek', 'Yai', 'Daeng', 'Dam', 'Uan', 'Tui', 'Pui', 'Nueng', 'Bass', 'Fluke', 'Film', 'Frame', 'Fern', 'Fah', 'Fon', 'Nam', 'Tao', 'Tong',
  'Top', 'Tee', 'Arm', 'Art', 'Atom', 'Aom', 'Big', 'Bomb', 'Boss', 'Champ', 'Cake', 'Diesel', 'Turbo', 'Nitro', 'Piston', 'Gasket', 'Sump', 'Two-Stroke', 'Carburettor', 'Spanner',
  'Clutch', 'Flywheel', 'Camshaft', 'Bearing', 'Sparkplug', 'Manifold', 'Propeller', 'Rudder', 'Bilge', 'Anchor', 'Barnacle', 'Catfish', 'Prawn', 'Squid', 'Crab', 'Eel', 'Gecko', 'Buffalo',
  'Mango', 'Durian', 'Papaya', 'Coconut', 'Chilli', 'Noodle', 'Dumpling', 'Omelette', 'Sticky Rice', 'Fish Sauce', 'Ovaltine', 'Milk', 'Toast', 'Butter', 'Jelly', 'Pudding', 'Waffle', 'Biscuit',
  'Lottery', 'Bingo', 'Jackpot', 'Bonus', 'Overtime', 'Invoice', 'Receipt', 'Deposit', 'Karaoke', 'Disco', 'Tango', 'Bongo', 'Banjo', 'Trombone', 'Whistle', 'Siren', 'Klaxon',
  'Monday', 'April', 'Winter', 'Monsoon', 'Thunder', 'Drizzle', 'Typhoon', 'Fog', 'Sunny', 'Shadow', 'Moon', 'Comet', 'Rocket', 'Satellite', 'Radar', 'Laser', 'Robot', 'Fax', 'Modem',
  'Captain', 'Sergeant', 'Minister', 'Professor', 'Referee', 'Dentist', 'Plumber', 'Postman', 'Bishop', 'Duke', 'Baron', 'Mayor', 'Pilot', 'Wizard', 'Ninja', 'Cowboy', 'Viking', 'Pirate',
  'Tiny', 'Jumbo', 'Maximum', 'Minimum', 'Medium', 'Extra', 'Super', 'Mega', 'Ultra', 'Turbo Two', 'Number Nine', 'Seven', 'Zero', 'Double', 'Half', 'Plus', 'Minus',
  'Brick', 'Hammer', 'Bucket', 'Ladder', 'Wrench', 'Chisel', 'Shovel', 'Tarpaulin', 'Plywood', 'Cement', 'Gravel', 'Rust', 'Solder', 'Grease', 'Petrol', 'Kerosene', 'Smoke', 'Backfire',
  'Lucky', 'Happy', 'Sleepy', 'Grumpy', 'Hungry', 'Dizzy', 'Wobbly', 'Soggy', 'Crispy', 'Spicy', 'Salty', 'Sweetie', 'Honey', 'Sugar', 'Pepper', 'Ginger', 'Garlic', 'Basil', 'Lemongrass'];
// What the river calls them, by age. Family words, the way everybody on a Thai river is somebody's uncle.
// A title ending in :m or :f is only given to a man or a woman; the rest go to anybody.
const TITLES = { young: ['Nong', 'Little', 'Young', 'Apprentice', 'Cadet'], mid: ['Pee', 'Mister:m', 'Miss:f', 'Big', 'Captain', 'Sergeant', 'Doctor', 'Professor'], old: ['Uncle:m', 'Auntie:f', 'Headman:m', 'Headwoman:f', 'Ajarn', 'Old'], elder: ['Granny:f', 'Grandpa:m', 'Great-Uncle:m', 'Great-Auntie:f'] };
const GIVEN_F = ['Malee', 'Nittaya', 'Orn', 'Pim', 'Sunee', 'Tippa', 'Ubon', 'Wilai', 'Yupa', 'Busa', 'Chom', 'Duang', 'Kanda', 'Lamai', 'Siri', 'Wan', 'Rat', 'Supha', 'Kanok', 'Jira', 'Chan', 'Rung', 'Thong', 'Kamon'];
const GIVEN_FB = ['porn', 'wan', 'nee', 'thip', 'ya', 'siri', 'wadee', 'jit', 'nut', 'da', 'on', 'rat', 'lak', 'mat', 'phan', 'kamon'];
const EPITHETS = ['Mad', 'Lucky', 'Unlucky', 'Oily', 'One-Sandal', 'Never-Lifts', 'Half-Throttle', 'Full-Throttle', 'Late-Brake', 'No-Brake', 'Wet', 'Dry', 'Smoky', 'Sideways', 'Upside-Down',
  'Quiet', 'Loud', 'Polite', 'Rude', 'Honest', 'Dishonest', 'Sleepless', 'Seasick', 'Sunburnt', 'Borrowed', 'Second-Hand', 'Uninsured', 'Overdue', 'Barefoot', 'Two-Helmet', 'Bent-Shaft', 'Short-Fuse',
  'Long-Lunch', 'Early', 'Late', 'Almost', 'Nearly', 'Definitely', 'Probably', 'Allegedly', 'Reverend', 'Reformed', 'Notorious', 'Beloved', 'Banned', 'Unbanned', 'Twice-Sunk', 'Unsinkable',
  'Flammable', 'Waterproof', 'Fireproof', 'Bulletproof', 'Foolproof', 'Tax-Free', 'Duty-Free', 'Left-Handed', 'Overconfident', 'Iron', 'Rubber', 'Plastic', 'Golden', 'Silver', 'Bronze', 'Tin'];

// ---- places ---------------------------------------------------------------------------------------------------------------
const TOWNS = ['Ayutthaya', 'Nakhon Sawan', 'Samut Songkhram', 'Bang Pakong', 'Pak Kret', 'Nonthaburi', 'Pathum Thani', 'Ang Thong', 'Sing Buri', 'Chai Nat', 'Uthai Thani', 'Suphan Buri', 'Ratchaburi',
  'Amphawa', 'Chachoengsao', 'Samut Sakhon', 'Nakhon Pathom', 'Phichit', 'Phitsanulok', 'Kamphaeng Phet', 'Tak', 'Lop Buri', 'Saraburi', 'Prachin Buri', 'Chanthaburi', 'Trat', 'Surat Thani', 'Chumphon',
  'Nakhon Si Thammarat', 'Phatthalung', 'Songkhla', 'Krabi', 'Phang Nga', 'Ranong', 'Nong Khai', 'Nakhon Phanom', 'Mukdahan', 'Ubon Ratchathani', 'Khon Kaen', 'Chiang Rai', 'Nan', 'Phrae', 'Lampang'];
const VILL_A = ['Ban', 'Bang', 'Tha', 'Khlong', 'Nong', 'Don', 'Hua', 'Pak', 'Ko', 'Wang', 'Huai', 'Khok'];
const VILL_B = ['Phai', 'Makham', 'Kluai', 'Pla', 'Kung', 'Chang', 'Sai', 'Hin', 'Bua', 'Kaeo', 'Daeng', 'Khao', 'Muang', 'Takhian', 'Yang', 'Krathum', 'Lamphu', 'Chak', 'Sakae', 'Pho', 'Sai Thong',
  'Maphrao', 'Mamuang', 'Som', 'Khwai', 'Ngu', 'Tao', 'Nok', 'Kop', 'Ling', 'Suea', 'Ma', 'Pet', 'Kai', 'Ruea', 'Phae', 'Saphan', 'Talat', 'Wat', 'Rong Si'];
const VILL_C = ['', '', '', ' Yai', ' Noi', ' Nuea', ' Tai', ' Nai', ' Nok', ' Kao', ' Mai'];

// ---- boats ----------------------------------------------------------------------------------------------------------------
const B_ADJ = ['Angry', 'Lucky', 'Flying', 'Screaming', 'Golden', 'Rusty', 'Sacred', 'Hungry', 'Polite', 'Reckless', 'Midnight', 'Electric', 'Smoking', 'Howling', 'Sideways', 'Unpaid', 'Borrowed',
  'Second-Hand', 'Uninsured', 'Overloaded', 'Unlicensed', 'Furious', 'Patient', 'Sleepy', 'Thirsty', 'Wet', 'Honest', 'Crooked', 'Royal', 'Humble', 'Mighty', 'Tiny', 'Enormous', 'Glorious',
  'Regrettable', 'Inevitable', 'Unstoppable', 'Unstartable', 'Leaky', 'Loud', 'Quiet', 'Spicy', 'Sweet', 'Sour', 'Bitter', 'Salty', 'Silver', 'Purple', 'Pink', 'Emerald', 'Crimson', 'Invisible',
  'Dancing', 'Laughing', 'Weeping', 'Singing', 'Drunken', 'Sober', 'Haunted', 'Blessed', 'Cursed', 'Forgiven', 'Repossessed', 'Refurbished', 'Experimental', 'Final', 'Temporary', 'Permanent'];
const B_BEAST = ['Catfish', 'Snakehead', 'Mosquito', 'Gecko', 'Buffalo', 'Cobra', 'Kingfisher', 'Egret', 'Prawn', 'Crab', 'Eel', 'Carp', 'Gourami', 'Stingray', 'Crocodile', 'Monitor Lizard', 'Elephant',
  'Tiger', 'Rooster', 'Duck', 'Goose', 'Heron', 'Otter', 'Frog', 'Toad', 'Firefly', 'Dragonfly', 'Hornet', 'Cicada', 'Mantis', 'Scorpion', 'Centipede', 'Bat', 'Owl', 'Mynah', 'Parrot', 'Pelican',
  'Tortoise', 'Mudskipper', 'Barb', 'Mahseer', 'Featherback', 'Pufferfish', 'Squid', 'Jellyfish', 'Naga', 'Garuda', 'Dragon', 'Ghost', 'Demon', 'Hermit', 'Bandit', 'Widow', 'Bachelor', 'Mother-in-Law'];
const B_FORCE = ['Thunder', 'Express', 'Lightning', 'Monsoon', 'Typhoon', 'Rocket', 'Comet', 'Bullet', 'Arrow', 'Cannon', 'Hammer', 'Storm', 'Flood', 'Tide', 'Current', 'Whirlpool', 'Meteor', 'Earthquake',
  'Special', 'Flyer', 'Clipper', 'Missile', 'Torpedo', 'Firecracker', 'Dynamite', 'Avalanche', 'Stampede', 'Ambush', 'Miracle', 'Disaster', 'Incident', 'Emergency', 'Rumour', 'Scandal', 'Surprise'];
const B_WATER = ['Chao Phraya', 'Bang Pakong', 'Mae Klong', 'Tha Chin', 'Pa Sak', 'Ping', 'Nan', 'Yom', 'Mekong', 'Mun', 'Chi', 'Tapi', 'Khlong Saen Saep', 'Khlong Toei', 'Rice Mill', 'Temple Pier', 'Floating Market', 'Night Market'];
const B_TRADE = ['Batteries', 'Noodles', 'Gearboxes', 'Ice', 'Fertiliser', 'Tyres', 'Roofing', 'Fish Sauce', 'Karaoke', 'Dentistry', 'Welding', 'Pumps', 'Hardware', 'Pharmacy', 'Funerals', 'Weddings', 'Loans',
  'Insurance', 'Gold Shop', 'Motorcycle Repair', 'Rice', 'Charcoal', 'Cement', 'Plastics', 'Photocopying', 'Driving School', 'Tuk-Tuk Hire', 'Laundry', 'Tailoring', 'Lottery Tickets', 'Fried Chicken', 'Grilled Squid',
  'Coconut Ice Cream', 'Massage', 'Barber', 'Radio Repair', 'Satellite Dishes', 'Air Conditioning', 'Septic Tanks', 'Mattresses'];
const B_NOUN = ['Revenge', 'Pride', 'Dowry', 'Debt', 'Inheritance', 'Mistake', 'Apology', 'Excuse', 'Alibi', 'Promise', 'Overdraft', 'Pension', 'Retirement Plan', 'Second Mortgage', 'Last Chance', 'Best Idea',
  'Worst Idea', 'Big Day', 'Secret', 'Problem', 'Solution', 'Hobby', 'Headache', 'Blessing', 'Warning', 'Bonus', 'Divorce', 'Honeymoon', 'Lunch Break', 'Overtime', 'Day Off', 'Other Boat', 'Good Boat', 'Midlife Crisis'];
const B_PHRASE = ['Mai Pen Rai', 'Sabai Sabai', 'Jai Yen Yen', 'Reo Reo', 'Sanuk Mak', 'Chok Dee', 'Su Su', 'Phet Mak', 'Aroi Mak', 'Pai Laeo', 'Ma Laeo', 'Mai Ao', 'Ao Ik', 'Phrung Ni', 'Diao Kon', 'Mai Nae',
  'Same Same', 'No Have', 'Cannot', 'Why Not', 'Maybe Tomorrow', 'Ask My Wife', 'Ask My Husband', 'Not My Fault', 'It Was Like That', 'Still Paying', 'Do Not Tell Mother', 'Hold My Noodles', 'Almost Legal', 'Technically A Boat'];
const B_KIN = ['Grandfather', 'Grandmother', 'Uncle', 'Auntie', 'Father', 'Mother', 'Great-Uncle', 'Great-Auntie', 'The Late Uncle', 'The Late Auntie', 'Cousin', 'Second Cousin', 'Brother-in-Law', 'Sister-in-Law', 'Father-in-Law', 'Mother-in-Law', 'Godfather', 'Godmother', 'The Old Headman', 'The Landlord', 'The Neighbour', 'The Previous Owner'];
const B_WORK = ['Shrimp Boat', 'Catfish Boat', 'Crab Boat', 'Net Boat', 'Ferry', 'Rice Barge', 'Sand Barge', 'Noodle Boat', 'Mail Boat', 'Squid Boat', 'Mussel Raft', 'Fish Trap', 'Duck Punt', 'Coconut Lighter', 'Charcoal Boat', 'Funeral Barge', 'Oyster Skiff', 'Eel Punt', 'Prawn Trap', 'Salt Barge', 'Ice Boat', 'Vegetable Boat', 'Coffin Boat', 'Hearse Boat', 'School Boat', 'Water Taxi', 'Dredger', 'Bait Boat'];

/** Added by petition. One boat to a river, like every name. */
export const B_PETITION = 'Diesel Skillets';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];

/** A seeded generator for one draw: every name is a pure function of (seed, what it is for, which try). */
const rngFor = (...parts) => new RNG(hash32('names', ...parts));

export function givenName(r, sex) { const f = sex === 'f', a = r.pick(f ? GIVEN_F : GIVEN_A.filter((x) => !['Malee', 'Nittaya', 'Orn', 'Pim', 'Sunee', 'Tippa', 'Ubon', 'Wilai', 'Yupa', 'Busa', 'Kanda', 'Lamai'].includes(x))), b = r.pick(f ? GIVEN_FB : GIVEN_B); return a.length > 5 && r.chance(0.35) ? a : a + b; }
export function familyName(r) {
  const n = r.chance(0.2) ? 3 : r.chance(0.5) ? 2 : 1, parts = []; while (parts.length < n) { const p = r.pick(FAM); if (!parts.includes(p)) parts.push(p); }
  return parts[0] + parts.slice(1).join('').toLowerCase() + r.pick(FAM_END);
}
export function hometown(r) { return r.chance(0.45) ? r.pick(TOWNS) : `${r.pick(VILL_A)} ${r.pick(VILL_B)}${r.pick(VILL_C)}, ${r.pick(TOWNS)}`; }
const titleFor = (r, age, sex) => r.pick(TITLES[age < 26 ? 'young' : age < 42 ? 'mid' : age < 60 ? 'old' : 'elder'].filter((t) => !t.includes(':') || t.endsWith(':' + sex))).split(':')[0];
/** What the river calls somebody: a family word and the nickname ("Uncle Turbo"), or an epithet in quotes ('"Mad" Gasket'). */
export function riverName(r, nick, age, sex) { return r.chance(0.3) ? `"${r.pick(EPITHETS)}" ${nick}` : `${titleFor(r, age, sex)} ${nick}`; }

/**
 * One person. `used` is a Set the caller keeps (and saves): the formal name and the river name are each handed out once only.
 * Returns { sex, given, family, nick, shown, full, home }.
 */
export function person(seed, key, age, used) {
  for (let t = 0; t < 400; t++) {
    const r = rngFor(seed, 'person', key, t), sex = r.chance(0.38) ? 'f' : 'm', given = givenName(r, sex), family = familyName(r), nick = r.pick(NICKS), home = hometown(r);
    let shown = riverName(r, nick, age, sex); const full = `${given} ${family}`;
    if (t >= 40) shown += ROMAN[Math.min(10, 1 + Math.floor(t / 40))] || ` the ${t}th`; /* the pool is spent: the river starts numbering them */
    if (used && (used.has('p:' + full) || used.has('s:' + shown))) continue;
    if (used) { used.add('p:' + full); used.add('s:' + shown); }
    return { sex, given, family, nick, shown, full, home };
  }
  const n = hash32(seed, key) % 100000; return { sex: 'm', given: 'Somchai', family: 'Number' + n, nick: 'Spare', shown: 'Spare ' + n, full: 'Somchai Number' + n, home: TOWNS[0] };
}
/** A new river name for the same person at a new age: "Nong Gasket" becomes "Uncle Gasket". Epithets are for life. */
export function agedName(seed, key, nick, shown, age, used, sex) {
  if (shown.startsWith('"')) return shown;
  for (let t = 0; t < 60; t++) { const s = `${titleFor(rngFor(seed, 'aged', key, age, t), age, sex)} ${nick}`; if (s === shown) return shown; if (used && used.has('s:' + s)) continue; if (used) used.add('s:' + s); return s; }
  return shown;
}

/**
 * One boat name. kind: 'race' (anything), 'inherit' (a working boat somebody left them), 'shop' (a sponsor's boat).
 * `owner` is a river name, used by some patterns ("Auntie Daeng's Alibi").
 */
export function boatName(seed, key, used, kind = 'race', owner = '') {
  for (let t = 0; t < 400; t++) {
    const r = rngFor(seed, 'boat', key, kind, t); let n;
    if (kind === 'inherit') { const k = r.int(0, 9); n = k < 3 ? `${r.pick(B_KIN)}'s ${r.pick(B_WORK)}` : k < 5 ? `The ${r.pick(B_ADJ)} ${r.pick(B_WORK)}` : k < 7 ? `${r.pick(B_KIN)}'s ${r.pick(B_NOUN)}` : `${r.pick(B_KIN)}'s ${r.pick(B_ADJ)} ${r.pick(B_WORK)}`; }
    else if (kind === 'shop') n = `${r.chance(0.5) ? 'Lucky ' + r.int(2, 99) : r.pick(GIVEN_A) + r.pick(GIVEN_B)} ${r.pick(B_TRADE)}`;
    else {
      const k = r.int(0, 9);
      n = k <= 1 ? `${r.pick(B_ADJ)} ${r.pick(B_BEAST)}` : k === 2 ? `${r.pick(B_WATER)} ${r.pick(B_FORCE)}` : k === 3 ? `${r.pick(['Miss', 'Mister', 'Madame', 'Little', 'Big', 'Old', 'Young'])} ${r.pick(B_FORCE)}`
        : k === 4 ? r.pick(B_PHRASE) : k === 5 ? `${r.pick(['Pride', 'Terror', 'Shame', 'Hope', 'Menace', 'Jewel', 'Scourge', 'Darling', 'Embarrassment'])} of ${r.pick(TOWNS)}`
        : k === 6 && owner ? `${owner.replace(/"/g, '')}'s ${r.pick(B_NOUN)}` : k === 7 ? `The ${r.pick(B_BEAST)}'s ${r.pick(B_NOUN)}` : k === 8 ? `${r.pick(B_ADJ)} ${r.pick(B_FORCE)}` : `No ${r.pick(B_NOUN)}, No ${r.pick(B_NOUN)}`;
    }
    if (t === 0 && kind === 'race' && !(used && used.has('b:' + B_PETITION)) && rngFor(seed, 'by petition', key).chance(0.06)) n = B_PETITION; /* on a draw of its own, so that nobody else's name moves */
    if (t >= 60) n += ROMAN[Math.min(10, 1 + Math.floor(t / 60))];
    if (used && used.has('b:' + n)) continue; if (used) used.add('b:' + n);
    return n;
  }
  return 'Boat ' + (hash32(seed, key) % 100000);
}
/** A crew that hires drivers: a shop with a boat. */
export function shopName(seed, key, used) {
  for (let t = 0; t < 200; t++) {
    const r = rngFor(seed, 'shop', key, t), n = `${r.chance(0.45) ? 'Lucky ' + r.int(2, 99) : r.chance(0.5) ? cap(r.pick(GIVEN_A) + r.pick(GIVEN_B)) : r.pick(TOWNS)} ${r.pick(B_TRADE)}`;
    if (used && used.has('t:' + n)) continue; if (used) used.add('t:' + n); return n;
  }
  return 'Shop ' + (hash32(seed, key) % 100000);
}

/** How many different names each generator can make, counted from the lists (not measured). */
export function sizes() {
  const given = GIVEN_A.length * GIVEN_B.length, family = FAM.length * FAM_END.length + FAM.length * (FAM.length - 1) * FAM_END.length;
  const titles = Math.round(new Set(Object.values(TITLES).flat()).size * 0.7), /* about: some titles are for men or for women only */ river = NICKS.length * (titles + EPITHETS.length);
  const race = B_ADJ.length * B_BEAST.length + B_WATER.length * B_FORCE.length + 7 * B_FORCE.length + B_PHRASE.length + 9 * TOWNS.length + B_BEAST.length * B_NOUN.length + B_ADJ.length * B_FORCE.length + B_NOUN.length * B_NOUN.length;
  const inherit = B_KIN.length * B_WORK.length + B_ADJ.length * B_WORK.length + B_KIN.length * B_NOUN.length + B_KIN.length * B_ADJ.length * B_WORK.length;
  return { given, family, formal: given * family, nicknames: NICKS.length, river, raceBoats: race, ownerBoats: river * B_NOUN.length, inheritedBoats: inherit, towns: TOWNS.length + VILL_A.length * VILL_B.length * 9 * TOWNS.length };
}
