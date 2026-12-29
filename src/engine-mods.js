// MODULAR ENGINES: what an engine is made of, and what changing any of it does. Data and arithmetic only: no DOM, no sound, no simulation. Its imports, the hand-made exhaust and the table of fuels and cycles, are the same sort of thing.
//
// Every engine in the catalogue has a recipe (how many cylinders, laid out how, what size). A modification changes the recipe or swaps a piece. What comes out is
// the same six numbers the race has always read: power, mass, redline, torque peak, inertia, block strength. The race itself knows nothing about modules.
//
// HOW IT IS WORKED OUT. Everything is a ratio against the engine as it left the shop, so an engine with nothing changed is exactly the engine in the catalogue.
//   torque    grows with cylinder count and swept volume, times what each piece does to it
//   revs      a longer stroke revs lower, and the pieces move it
//   power     is not set by any piece: it is read off the race's own torque curve once the torque, its peak and the redline are known
//   strength  what the block can carry, divided by what it is now asked to carry. More torque from the same block is a weaker engine
// The directions are the real ones. The sizes, and the size of every effect, are invented for this game: this is not an engine simulator and has not been checked against one.

import { cycleDeg, isDiesel } from './cycle.js';
import { cost as pipeCost, describe, effect, hot, isMade, plan, read, sound, tidy, weight, write } from './pipework.js';

/** cylinders, layout, bore mm, stroke mm, how it fires. kind: 4 four-stroke petrol, D diesel, 2 two-stroke, T two-stroke diesel, R rotary (src/cycle.js says what each letter burns and how often) (the "bore" is the rotor's width; there is no stroke). Sizes are invented to suit each engine. */
/** race: built for nothing but power at the top, with the ports, pipes and carburettors to match (src/gasplan.js). spin: it has a gear of its own between the crank and the shaft, and the crank turns so many times as fast as the
 *  shaft. Everywhere in the race an engine's revs are the shaft's; its sound, its test bench and its rev counter go by the crank (spinOf). */
const R = (n, lay, bore, stroke, kind = '4', crank = 'even', more) => ({ n, lay, bore, stroke, kind, crank, ...more }); // blower: it has one built in, and cannot run without it
export const RECIPES = {
  pump: R(1, 'inline', 95, 105, 'D'), tiller: R(1, 'inline', 68, 56, '2'), scooter: R(1, 'inline', 57, 58), twin: R(2, 'vee', 90, 80, '4', 'odd'), kei: R(3, 'inline', 68, 60), tractor: R(3, 'inline', 100, 110, 'D'),
  two6: R(3, 'inline', 72, 62, '2', 'even', { race: true }), taxi: R(4, 'inline', 86, 86), pickup: R(4, 'inline', 92, 94, 'D'), four: R(4, 'inline', 81, 77), rally: R(4, 'inline', 86, 86), moto: R(4, 'inline', 76, 55), boxer: R(4, 'flat', 92, 75),
  rotary: R(2, 'rotor', 80, 0, 'R'), truck: R(6, 'inline', 108, 125, 'D'), six: R(6, 'inline', 86, 85), v6: R(6, 'vee', 89, 80), flat6: R(6, 'flat', 97, 81), bus: R(8, 'vee', 115, 130, 'D', 'cross'), v8: R(8, 'vee', 108, 108, '4', 'cross'),
  banshee: R(6, 'inline', 108, 127, 'T', 'even', { blower: true }), v10: R(10, 'vee', 128, 140, 'D'), f1: R(10, 'vee', 95, 42, '4', 'even', { race: true, spin: 18 / 11 }), v12: R(12, 'vee', 92, 95),
};
export const MAX_FIRING = 24; // as many cylinders as the sound can fire at once, over every engine on the shaft
const COUNTS = { 4: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16], D: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16], T: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16], 2: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12], R: [1, 2, 3, 4, 6, 8] };
const range = (a, b, s) => { const o = []; for (let i = a; i <= b; i += s) o.push(i); return o; };
export const BORES = range(-16, 32, 4), STROKES = range(-24, 32, 4);

/** One piece. tq torque, pt where the torque peaks, rl redline, m mass, kg weight added, J inertia, cap what the block can carry, lag and spool the turbo's.  All multiply but kg.
 *  p: [baht, share of the engine's price]. kinds: which engines it fits (all, if left out; what fits a diesel fits a two-stroke diesel, unless not: says otherwise). v: what it does to the sound, by multiplying (x) or adding (a) in src/audio-profiles.js. */
const O = (name, note, fx, p, more) => Object.assign({ name, note, fx, p }, more);
export const SLOTS = [
  { k: 'cam', group: 'top', label: 'Cam', label2: 'Porting', opts: {
    tow: O('Towing', 'All its shove low down, and nothing to say at the top.', { tq: 1.06, pt: 0.78, rl: 0.92 }, [600, 0.03], { v: { x: { camLope: 0.5, portOverlap: 0.5, sharpness: 0.92 } } }),
    road: O('Fast road', 'A little lumpier, a little higher.', { pt: 1.07, rl: 1.03 }, [900, 0.05], { v: { x: { camLope: 1.25, portOverlap: 1.2 } } }),
    race: O('Race', 'Idles badly and does not mind who knows.', { tq: 0.98, pt: 1.16, rl: 1.09 }, [2000, 0.1], { v: { x: { camLope: 1.5, portOverlap: 1.45, overrunPop: 1.2 }, a: { camLope: 0.12, jitter: 0.02 } } }),
    lunatic: O('Lunatic', 'It will not idle, it will not pull, and then it does.', { tq: 0.95, pt: 1.28, rl: 1.16, cap: 0.95 }, [4000, 0.17], { v: { x: { portOverlap: 1.7, overrunPop: 1.5 }, a: { camLope: 0.45, portOverlap: 0.18, jitter: 0.06 } } }) } },
  { k: 'head', group: 'top', label: 'Cylinder head', kinds: '4D', opts: {
    side: O('Side-valve', 'Your grandfather\'s idea of breathing. Cannot be hurt.', { tq: 0.86, pt: 0.85, rl: 0.88, m: 0.97, cap: 1.12 }, [500, 0.02], { v: { x: { bodyBright: 0.72, valvetrainGain: 1.35, raspGain: 0.75, subWeight: 1.12 } }, not: 'T' }), // a two-stroke diesel's exhaust valves have to be over the piston
    port: O('Ported by hand', 'Three nights with a file.', { tq: 1.05, pt: 1.03 }, [1500, 0.07], { v: { x: { intakeHonk: 1.15, raspGain: 1.08 } } }),
    multi: O('Four valves each', 'More holes. Breathes high up.', { tq: 1.07, pt: 1.08, rl: 1.06, m: 1.03 }, [4000, 0.2], { v: { x: { bodyBright: 1.12, valvetrainGain: 1.2, raspGain: 1.12 } } }),
    hemi: O('Hemi', 'Big round chambers, big round bangs, a head like a paving slab.', { tq: 1.12, pt: 1.02, rl: 0.98, m: 1.07 }, [5000, 0.24], { v: { x: { sharpness: 1.18, subWeight: 1.18, exhCrackle: 1.2 } } }),
    desmo: O('Desmodromic', 'No springs: the valves are pulled shut. It rattles, and it revs.', { tq: 1.03, pt: 1.1, rl: 1.18, m: 1.02 }, [9000, 0.34], { v: { x: { valvetrainGain: 2.1, bodyBright: 1.08 }, a: { valvetrainGain: 0.12 } } }) } },
  { k: 'intake', group: 'top', label: 'Intake', opts: {
    one: O('One small carburettor', 'Off something smaller. Sips.', { tq: 0.9, pt: 0.85, kg: -3 }, [300, 0.01], { v: { x: { intakeHonk: 0.55, intakeFreq: 1.25 } }, names: { D: 'One small air pipe' } }),
    long: O('Long runners', 'Pulls from low down.', { tq: 1.05, pt: 0.88, kg: 4 }, [1200, 0.05], { v: { x: { intakeFreq: 0.68, intakeHonk: 1.2 } } }),
    stacks: O('Open trumpets', 'One each, pointing at the sky.', { tq: 1.04, pt: 1.06, kg: 3 }, [3000, 0.12], { v: { x: { intakeHonk: 1.7, intakeFreq: 1.2, intakeQ: 1.2 }, a: { intakeHonk: 0.2 } } }),
    slide: O('Guillotine slides', 'Nothing in the way at full throttle, and no manners below it.', { tq: 1.03, pt: 1.11, rl: 1.02, kg: 2 }, [6000, 0.2], { kinds: '42R', v: { x: { intakeHonk: 1.95, intakeFreq: 1.42, intakeQ: 1.35 }, a: { intakeHonk: 0.25, camLope: 0.08 } } }) } },
  { k: 'exh', group: 'top', label: 'Exhaust', opts: {
    muff: O('Lorry silencer', 'The neighbours sent it.', { tq: 0.93, pt: 0.94, kg: 11 }, [400, 0.01], { v: { x: { pipeLen: 1.35, bodyBright: 0.5, raspGain: 0.35, exhCrackle: 0.1, exhaustGain: 0.72, overrunPop: 0.25, megaphoneFreq: 0.6, waveSteep: 0.5 }, a: { pipeDamp: 0.16 } } }),
    none: O('No exhaust', 'Nothing. Just holes. A turbo keeps the pipes that feed it.', { tq: 0.92, pt: 1.06, kg: -9 }, [0, 0], { v: { x: { runnerA: 0.3, runnerB: 0.3, pipeLen: 0.35, pipeRefl: 0.25, exhCrackle: 1.9, raspGain: 1.5, exhaustGain: 1.15, bodyBright: 1.25, waveSteep: 1.3, overrunPop: 0.2, megaphoneFreq: 1.3 } } }),
    stub: O('Open stubs', 'A hand\'s width of pipe, then the river.', { tq: 0.98, pt: 1.04, kg: -6 }, [300, 0.01], { v: { x: { runnerA: 0.45, runnerB: 0.45, pipeLen: 0.42, pipeRefl: 0.6, exhCrackle: 1.7, raspGain: 1.35, exhaustGain: 1.1, bodyBright: 1.15, waveSteep: 1.2 } } }),
    tubes: O('Long tubes', 'Big torque, low note.', { tq: 1.05, pt: 0.93, kg: 5 }, [1500, 0.05], { v: { x: { runnerA: 1.4, runnerB: 1.4, pipeLen: 1.3, megaphoneFreq: 0.8, subWeight: 1.15 } } }),
    tuned: O('Equal-length race pipes', 'Every pipe the same length to the millimetre. One clean note.', { tq: 1.05, pt: 1.06, kg: 2 }, [5000, 0.16], { v: { x: { headerSpread: 0.1, pipeRefl: 1.2, bodyBright: 1.1, exhaustGain: 1.04 }, a: { harmonicSmooth: 0.14 }, sameRunner: true } }),
    mega: O('Megaphones', 'Loud on purpose. Works at the top.', { tq: 1.01, pt: 1.11, kg: 1 }, [2500, 0.08], { v: { x: { megaphoneQ: 1.65, megaphoneFreq: 1.15, raspGain: 1.3, exhaustGain: 1.12, waveSteep: 1.15, exhCrackle: 1.3 } } }),
    horn: O('Temple horns', 'Blessed. Heavy. In tune with something.', { tq: 0.99, kg: 16 }, [2200, 0.03], { v: { x: { megaphoneQ: 2.3, megaphoneFreq: 0.62, pipeRefl: 1.5, pipeLen: 1.5, raspGain: 0.8, exhaustGain: 1.05 }, a: { harmonicSmooth: 0.1 } } }),
    chamber: O('Expansion chambers', 'Fat pipes that push the charge back in. Two-strokes only, and only at one speed.', { tq: 1.1, pt: 1.09, rl: 1.03, kg: 3 }, [2500, 0.1], { kinds: '2', v: { x: { pipeRefl: 1.25, raspGain: 1.2 }, a: { expansionChamber: 0.15 } } }) } },
  { k: 'fuel', group: 'fire', label: 'Fuel', opts: {
    gas: O('Cooking gas', 'Clean, cool and mild. The bottle weighs something.', { tq: 0.94, cap: 1.12, kg: 12 }, [800, 0.02], { kinds: '4R', v: { x: { sharpness: 0.75, overrunPop: 0.5, bodyBright: 0.7, raspGain: 0.6, exhCrackle: 0.5, waveSteep: 0.75 } } }),
    moon: O('Moonshine', 'From behind the temple. Some batches are better.', { tq: 1.07, cap: 0.93 }, [500, 0.02], { kinds: '42R', v: { x: { sharpness: 1.08, overrunPop: 1.5, exhCrackle: 1.5, raspGain: 1.2, harmonicSmooth: 0.7 }, a: { jitter: 0.1, camLope: 0.12 } } }),
    meth: O('Methanol', 'Runs cold, burns invisible, twice the thirst.', { tq: 1.14, cap: 1.0, kg: 8 }, [3000, 0.1], { kinds: '42R', v: { x: { sharpness: 1.15, exhCrackle: 1.7, bodyBright: 1.3, raspGain: 1.3, waveSteep: 1.25, megaphoneFreq: 1.1 } } }),
    nitro: O('Nitro', 'Half as much again from every bang. The block hears about every one.', { tq: 1.5, pt: 0.96, cap: 0.86, kg: 10 }, [12000, 0.35], { kinds: '42R', v: { x: { sharpness: 1.45, waveSteep: 1.5, subWeight: 1.25, exhCrackle: 2, exhaustGain: 0.88, overrunPop: 1.8 }, a: { jitter: 0.05, ironKnock: 0.2 } } }),
    castor: O('Castor-oil mix', 'Smells of racing. Keeps a two-stroke alive.', { tq: 1.02, cap: 1.14 }, [400, 0.02], { kinds: '2', v: { x: { jitter: 0.8, sharpness: 0.96 } } }),
    fryer: O('Fish-fryer oil', 'Free, nearly. She smells delicious.', { tq: 0.94, cap: 1.06 }, [100, 0], { kinds: 'D', v: { x: { dieselClatter: 0.72, sharpness: 0.88 } } }),
    propane: O('Propane on the side', 'A bottle, a pipe, a tap.', { tq: 1.18, cap: 0.93, kg: 10 }, [4000, 0.1], { kinds: 'D', v: { x: { dieselClatter: 1.35, sharpness: 1.15 } } }),
    soot: O('Over-fuelled', 'More than she can burn. You will not see the boat behind.', { tq: 1.27, pt: 0.93, cap: 0.88 }, [2500, 0.06], { kinds: 'D', v: { x: { subWeight: 1.18, dieselClatter: 1.2, raspGain: 1.3 }, a: { ironKnock: 0.2 } } }) } },
  { k: 'spark', group: 'fire', label: 'Ignition', label3: 'Injection', opts: {
    early: O('Timing wound forward', 'Free power, borrowed from the block.', { tq: 1.05, cap: 0.86 }, [200, 0], { v: { x: { sharpness: 1.2 }, a: { ironKnock: 0.22 } } }),
    twin: O('Two plugs each', 'Burns it all.', { tq: 1.03, cap: 1.04 }, [1500, 0.06], { kinds: '42R', v: { x: { jitter: 0.5, camLope: 0.65, sharpness: 1.1, bodyBright: 1.18, pulseWidth: 0.84 } } }),
    mag: O('Racing magneto', 'No battery, no wiring, a spark you can see from the bank.', { tq: 1.02, rl: 1.04, kg: -4 }, [3000, 0.09], { kinds: '42R', v: { x: { jitter: 0.8 }, a: { valvetrainGain: 0.04 } } }),
    anti: O('Anti-lag', 'Lights the fuel in the pipe to keep the turbo turning. Machine-gun noises off the throttle.', { lag: 0.45, spool: 0.72, cap: 0.88 }, [6000, 0.12], { kinds: '4R', v: { x: { overrunPop: 2.6 }, a: { overrunPop: 0.55, exhCrackle: 0.35 } } }),
    rail: O('High-pressure pump', 'Finer spray, later smoke.', { tq: 1.07, pt: 1.05, rl: 1.05 }, [5000, 0.12], { kinds: 'D', v: { x: { clatterFreq: 1.25, dieselClatter: 0.85, sharpness: 1.1 } } }) } },
  { k: 'crank', group: 'bottom', label: 'Firing order', opts: {
    even: O('Even', 'Flat-plane: one bang after another, all the same distance apart. Spins freely.', {}, [2500, 0.14]),
    cross: O('Cross-plane', 'Heavy crank, uneven beat: the V8 burble.', { tq: 1.02, pt: 0.97, rl: 0.96, J: 1.12, cap: 1.05 }, [2500, 0.14]),
    odd: O('Odd-fire', 'A limp. Potato, potato.', { tq: 1.01, rl: 0.98, cap: 0.98 }, [2000, 0.12]),
    bang: O('Big bang', 'The cylinders go in close pairs, with a gap to breathe in.', { tq: 1.04, pt: 0.93, rl: 0.95, J: 1.1, cap: 0.91 }, [3500, 0.16]),
    all: O('All at once', 'One enormous bang a turn. The crank has opinions about it.', { tq: 1.07, pt: 0.85, rl: 0.86, J: 1.3, cap: 0.74 }, [3000, 0.14]) } },
  { k: 'pist', group: 'bottom', label: 'Pistons', label2: 'Pistons', label4: 'Rotors', opts: {
    low: O('Low compression', 'Dull on their own. Room for boost.', { tq: 0.92, cap: 1.32 }, [2000, 0.08], { v: { x: { sharpness: 0.75, waveSteep: 0.75, bodyBright: 0.78, pulseWidth: 1.18, raspGain: 0.8 } } }),
    slug: O('Cast slugs', 'Heavy, soft, nearly indestructible.', { tq: 0.97, rl: 0.88, J: 1.18, m: 1.05, cap: 1.24 }, [800, 0.03], { v: { a: { ironKnock: 0.18 }, x: { subWeight: 1.08 } } }),
    high: O('High compression', 'A harder squeeze and a harder edge.', { tq: 1.07, cap: 0.9 }, [2200, 0.09], { v: { x: { sharpness: 1.2, waveSteep: 1.25, bodyBright: 1.18, pulseWidth: 0.86, raspGain: 1.2 } } }),
    dome: O('Domed race pistons', 'As much squeeze as the fuel will take, and then some.', { tq: 1.13, pt: 1.03, cap: 0.76 }, [4000, 0.15], { v: { x: { sharpness: 1.35, waveSteep: 1.45, bodyBright: 1.28, pulseWidth: 0.78, raspGain: 1.35, exhCrackle: 1.4 } } }) } },
  { k: 'rods', group: 'bottom', label: 'Rods', kinds: '42D', opts: {
    iron: O('Tractor rods', 'Made for ploughing.', { rl: 0.92, J: 1.15, m: 1.03, cap: 1.26 }, [900, 0.03], { v: { a: { ironKnock: 0.12 } } }),
    hbeam: O('H-beam steel', 'What serious people fit.', { rl: 1.05, cap: 1.32 }, [5000, 0.15]),
    titan: O('Titanium', 'Weighs nothing, costs everything.', { rl: 1.15, J: 0.84, m: 0.98, cap: 1.14 }, [14000, 0.32], { v: { x: { crankRipple: 1.15 } } }),
    bamboo: O('Laminated bamboo', 'Light, springy and locally sourced. It worked once.', { rl: 1.2, J: 0.68, m: 0.95, cap: 0.42 }, [150, 0], { v: { a: { valvetrainGain: 0.1, jitter: 0.04 } } }) } },
  { k: 'fly', group: 'bottom', label: 'Flywheel', opts: {
    barn: O('Barn door', 'Twice the wheel. Slow to rise, and slow to run away when the prop comes out.', { J: 1.95, kg: 16 }, [900, 0.02], { v: { x: { crankRipple: 0.7, jitter: 0.75 } } }),
    none: O('No flywheel', 'Just the bolts. The lightened one goes further on top of this.', { J: 0.62, kg: -6 }, [500, 0.02], { v: { x: { crankRipple: 1.3 }, a: { jitter: 0.02 } } }) } },
  { k: 'mat', group: 'block', label: 'Block metal', opts: {
    ship: O('Ship\'s iron', 'Somebody will miss that anchor. Nothing breaks it, nothing lifts it.', { m: 1.38, cap: 1.65 }, [2500, 0.08], { v: { x: { subWeight: 1.12, bodyBright: 0.9 } } }),
    alloy: O('Aluminium', 'A fifth lighter and a little soft.', { m: 0.8, cap: 0.93 }, [5000, 0.22], { v: { x: { bodyBright: 1.06, valvetrainGain: 1.12 } } }),
    billet: O('Billet', 'Carved from one lump, at great length.', { m: 0.92, cap: 1.38 }, [16000, 0.5], { v: { x: { bodyBright: 1.1, valvetrainGain: 1.25, crankRipple: 0.8 } } }),
    mag: O('Magnesium', 'A third off. Do not let it catch fire.', { m: 0.67, cap: 0.76 }, [12000, 0.4], { v: { x: { bodyBright: 1.12, valvetrainGain: 1.3 } } }) } },
  // COOLING (read by heatOf below, and by the race only when it has heat: src/heat.js). h: what the piece does to the cooling. cool: 'w' fits water-cooled engines only.
  { k: 'rad', group: 'cool', label: 'Radiator', cool: 'w', opts: {
    big: O('Lorry radiator', 'Half as much core again, and the water to fill it.', { kg: 12 }, [2500, 0.03], { h: { rad: 1.5 } }),
    twin: O('Two radiators', 'One each side, plumbed by a man who likes plumbing. Twice the cooling, twice the water.', { kg: 24 }, [5000, 0.06], { h: { rad: 2.1 } }) } },
  { k: 'pump', group: 'cool', label: 'Water pump', cool: 'w', opts: {
    flow: O('High-flow pump', 'Shifts a third more water, and keeps shifting it at low revs.', { kg: 2 }, [1800, 0.02], { h: { pump: 1.3, fl: 0.55 } }),
    elec: O('Electric pump', 'Full flow whatever the engine is doing.', { kg: 3 }, [3500, 0.03], { h: { pump: 1.2, fl: 1 } }) } },
  { k: 'fan', group: 'cool', label: 'Fan', opts: {
    elec: O('Electric fan', 'Blows whether she is moving or not. Worth most on a slow boat and on the line.', { kg: 4 }, [1500, 0.01], { h: { fan: 8 }, v: { a: { coolingFan: 0.12 } } }),
    crank: O('Bus fan off the crank', 'Moves a gale, and takes a little to turn.', { tq: 0.985, kg: 9 }, [2500, 0.02], { h: { fan: 15 }, v: { a: { coolingFan: 0.3 } } }) } },
  { k: 'duct', group: 'cool', label: 'Ducting', opts: {
    tin: O('Tin shroud', 'Beaten from a roofing sheet. The air goes through, not round.', { kg: 3 }, [800, 0.01], { h: { ram: 1.25, fanx: 1.25 } }),
    scoop: O('Ram scoop', 'A mouth pointed at the wind. Wants speed, and does nothing at the pier.', { kg: 2 }, [2000, 0.02], { h: { ram: 1.6 } }) } },
  { k: 'oil', group: 'cool', label: 'Oil cooler', opts: {
    one: O('Oil cooler', 'A small radiator for the oil. An air-cooled engine gets the most from it.', { kg: 5 }, [2500, 0.03], { h: { oil: 1 } }),
    two: O('Twin coolers, deep sump', 'More oil, and two places for it to cool.', { kg: 11 }, [5000, 0.05], { h: { oil: 1.8 } }) } },
];
const SLOT = Object.fromEntries(SLOTS.map((s) => [s.k, s]));
export const GROUPS = [['block', 'THE BLOCK'], ['bottom', 'BOTTOM END'], ['top', 'BREATHING'], ['fire', 'FUEL AND FIRE'], ['cool', 'COOLING']];
export const LAYOUTS = {
  inline: { name: 'In line', fits: () => true, note: 'One row. Simple; long ones whip.' },
  vee: { name: 'V', fits: (n) => n >= 2, note: 'Two banks on a short, stiff crank.' },
  flat: { name: 'Flat', fits: (n) => n >= 2 && n % 2 === 0, note: 'Lying down, punching both ways.' },
  radial: { name: 'Radial', fits: (n) => n % 2 === 1 && n >= 3 && n <= 9, note: 'A star, off a crop duster. Light, and slow to rev. Odd numbers up to nine.' },
  w: { name: 'W', fits: (n) => n >= 8 && n % 4 === 0, note: 'Folded up small. Hot in the middle.' },
};
export const PAIRS = { 1: 'One engine', 2: 'Two, coupled', 3: 'Three, coupled' };
/** What a layout does to an engine of n cylinders. */
function layFx(lay, n) {
  if (lay === 'inline') { const w = Math.max(0, n - 6); return { m: 1, rl: 1 - 0.03 * w, cap: 1 - 0.035 * w, J: 1 }; }
  return { vee: { m: n > 3 ? 0.95 : 1, rl: 1, cap: 1.03, J: 0.97 }, flat: { m: 0.97, rl: 1.02, cap: 1.02, J: 0.98 }, radial: { m: 0.84, rl: 0.86, cap: 0.95, J: 0.9 }, w: { m: 0.88, rl: 0.94, cap: 0.95, J: 0.95 } }[lay] || { m: 1, rl: 1, cap: 1, J: 1 };
}

export const recipeOf = (id) => (Object.prototype.hasOwnProperty.call(RECIPES, id) ? RECIPES[id] : null);
export const fits = (o, kind) => !(o.not && o.not.includes(kind)) && (!o.kinds || o.kinds.includes(kind) || (kind === 'T' && o.kinds.includes('D')));
export const slotFits = (s, kind) => fits(s, kind);
export const optName = (o, kind) => (o.names && (o.names[kind] || (isDiesel(kind) && o.names.D))) || o.name;
export const slotLabel = (s, kind) => (kind === 'R' && (s.label4 || s.label2)) || (kind === '2' && s.label2) || (isDiesel(kind) && s.label3) || s.label;
const layoutFor = (r, n) => (LAYOUTS[r.lay] && LAYOUTS[r.lay].fits(n) ? r.lay : n >= 7 && n % 2 === 0 ? 'vee' : 'inline');
/** What can be chosen in a slot, given everything else: the list a screen shows and the list a save is held to. */
export function choices(id, k, mods) {
  const r = recipeOf(id), m = mods || {}, n = m.n || (r && r.n), pair = m.pair || 1; if (!r) return [];
  if (k === 'n') return COUNTS[r.kind].filter((x) => x * pair <= MAX_FIRING);
  if (k === 'pair') return [1, 2, 3].filter((x) => x * n <= MAX_FIRING);
  if (k === 'lay') return r.kind === 'R' ? [] : Object.keys(LAYOUTS).filter((l) => LAYOUTS[l].fits(n));
  if (k === 'bore') return BORES; if (k === 'stroke') return r.kind === 'R' ? [] : STROKES;
  const s = SLOT[k]; if (!s || !slotFits(s, r.kind)) return []; if (k === 'crank' && n < 2) return []; if (s.cool && s.cool !== (coolKind(id, m) ? 'a' : 'w')) return [];
  return Object.keys(s.opts).filter((o) => fits(s.opts[o], r.kind) && !(o === 'chamber' && r.race)); // the triple comes with its expansion chambers
}
/** A hand-made exhaust, as if it were a piece in the shop: { name, note, fx, v }. Everything else in the slot is in the list above. */
const madeOpt = (v, w, boosted) => { const d = read(v, w), e = effect(d, w, boosted); return { name: describe(d), note: 'Made by hand, by you.', fx: { tq: e.tq, pt: e.pt, kgs: e.kgs, lag: e.lag, spool: e.spool }, v: sound(d, w) }; };
const optAt = (k, v, w, boosted) => (k === 'exh' && isMade(v) ? madeOpt(v, w, boosted) : SLOT[k].opts[v]);
/** How far the exhaust and the intake together move the place where the engine pulls hardest, as the shop reckons it: a multiplier. For src/dyno.js, which works that out from the pipes themselves and must not have it twice. */
export function pipesMove(id, mods, boosted) { const m = cleanMods(id, mods); if (!m) return 1; const w = whole(id, m); return ['exh', 'intake'].reduce((x, k) => x * ((m[k] !== undefined && optAt(k, m[k], w, boosted).fx.pt) || 1), 1); }
/** The exhaust on this engine as a design to work on: the hand-made one she has, or the one from the shop drawn out. */
export function exhaustOf(id, mods) { const w = whole(id, mods), v = w.exh; return { d: (isMade(v) && read(v, w)) || plan(v, w), w, made: isMade(v) }; }
export { effect as exhaustEffect, isMade, plan as exhaustPlan, weight as exhaustWeight, write as writeExhaust };
export const KEYS = ['n', 'lay', 'bore', 'stroke', 'pair', ...SLOTS.map((s) => s.k)];
/** What an engine has in a slot when nothing has been done to it. '' is the piece it came with, which has no name of its own. */
export function stockAt(id, k, mods) { const r = recipeOf(id); return k === 'n' ? r.n : k === 'lay' ? layoutFor(r, (mods && mods.n) || r.n) : k === 'pair' ? 1 : k === 'bore' || k === 'stroke' ? 0 : k === 'crank' ? r.crank : ''; }
/** Any object at all, made into a list of changes this engine can really have: only what differs from stock, or null when nothing does. Everything that arrives from a save, a link or another player goes through here. */
export function cleanMods(id, m) {
  const r = recipeOf(id); if (!r || !m || typeof m !== 'object') return null; const out = {};
  for (const k of KEYS) { let v = m[k]; if (v === undefined || v === null || v === '') continue; if (['n', 'pair', 'bore', 'stroke'].includes(k)) v = +v; else if (typeof v !== 'string') continue; if (k === 'exh' && isMade(v)) { const t = tidy(v, whole(id, out)); if (t) out[k] = t; continue; } if (choices(id, k, out).includes(v) && v !== stockAt(id, k, out)) out[k] = v; }
  return Object.keys(out).length ? out : null;
}
export const at = (id, m, k) => (m && m[k] !== undefined ? m[k] : stockAt(id, k, m));
/** The engine as it now is: cylinders in each engine, how many engines, layout, sizes in mm, swept volume in cc. */
export const spinOf = (id) => { const r = recipeOf(id); return (r && r.spin) || 1; };
export function whole(id, mods) {
  const r = recipeOf(id), m = cleanMods(id, mods) || {}, bore = r.bore * (1 + (m.bore || 0) / 100), stroke = r.stroke * (1 + (m.stroke || 0) / 100), n = m.n || r.n, pair = m.pair || 1;
  const each = r.kind === 'R' ? 654 * bore / 80 : Math.PI / 4 * bore * bore * stroke / 1000;
  return { n, pair, total: n * pair, lay: r.kind === 'R' ? 'rotor' : at(id, m, 'lay'), crank: at(id, m, 'crank'), bore, stroke, each, cc: each * n * pair, kind: r.kind, blower: !!r.blower, race: !!r.race, fuel: m.fuel || '', exh: m.exh || '', intake: m.intake || '', mat: m.mat || '' };
}

// ---- the numbers
/** The race's torque curve (src/sim.js: torqueNA) read here for one thing: the most power a curve of this shape makes for each newton metre at its peak. */
function perTorque(redline, pt) { let best = 0; for (let rpm = 500; rpm <= redline; rpm += 50) { const q = (rpm - pt) / (redline * 0.9), p = Math.max(0.15, 1 - 0.85 * q * q) * rpm; if (p > best) best = p; } return best * 2 * Math.PI / 60; }
export const torqueOf = (e) => e.engineKw * 1000 / perTorque(e.redline, e.peakTorqueRpm);
const PIECES = SLOTS.map((s) => s.k);
/** The catalogue engine e with these changes: its six numbers, and what the turbo feels (lag and spool, as multipliers). e itself when nothing is changed. boosted: there is a turbo on it, which only a hand-made exhaust minds. */
export function modded(e, id, mods, boosted) {
  const m = cleanMods(id, mods); if (!m) return e;
  const r = recipeOf(id), w = whole(id, m), n = w.n / r.n, b = w.bore / r.bore, s = r.stroke ? w.stroke / r.stroke : 1, sw = r.kind === 'R' ? b : b * b * s;
  const F = { tq: Math.pow(n, 0.97) * Math.pow(sw, 0.95), pt: Math.pow(s, -0.6) * Math.pow(b, -0.12), rl: Math.pow(s, -0.68) * Math.pow(b, -0.15), m: 1, kg: 0, kgs: 0, J: 1, cap: Math.pow(n, 0.85) * Math.pow(b, b > 1 ? 0.2 : 1.2) * Math.pow(s, s > 1 ? 0.3 : 1), lag: 1, spool: 1 };
  const put = (fx, sign = 1) => { for (const k in fx) if (k === 'kg' || k === 'kgs') F[k] += sign * fx[k]; else F[k] *= Math.pow(fx[k], sign); };
  if (r.kind !== 'R') { put(layFx(w.lay, w.n)); put(layFx(r.lay, r.n), -1); }
  for (const k of PIECES) if (m[k] !== undefined && k !== 'crank') put(optAt(k, m[k], w, boosted).fx);
  if (r.n < 2 ? w.n > 1 && w.crank !== 'even' : w.crank !== r.crank || w.n < 2) { if (w.n > 1) put(SLOT.crank.opts[w.crank].fx); if (r.n > 1) put(SLOT.crank.opts[r.crank].fx, -1); }
  const redline = Math.max(900, Math.min(18000, Math.round(e.redline * F.rl * (w.pair > 1 ? 0.98 : 1) / 50) * 50)), pt = Math.max(0.35 * redline, Math.min(0.93 * redline, Math.round(e.peakTorqueRpm * F.pt / 50) * 50));
  const T0 = torqueOf(e), T1 = T0 * F.tq * w.pair * (w.pair > 1 ? 0.97 : 1), kw = T1 * perTorque(redline, pt) / 1000, size = Math.sqrt(e.engineMass / 150);
  const one = e.engineMass * (0.4 + 0.6 * n * Math.pow(b, 1.2) * Math.pow(s, 0.5)) * F.m + F.kg * size + F.kgs, mass = Math.max(12, one * w.pair + 18 * size * (w.pair - 1));
  const cap = F.cap * w.pair * (w.pair > 1 ? 0.95 : 1), strength = Math.max(0.3, Math.min(9, e.strength * cap * T0 / T1)), J = e.inertia * (0.35 + 0.65 * n * s * s * Math.pow(b, 1.5)) * F.J * w.pair;
  return Object.assign({}, e, { engineKw: +kw.toFixed(kw < 100 ? 1 : 0), engineMass: Math.round(mass), redline, peakTorqueRpm: Math.round(pt / 50) * 50, inertia: +Math.max(0.012, J).toFixed(3), strength: +strength.toFixed(2),
    lagMul: F.lag, spoolMul: Math.max(0.3, Math.min(1.6, F.spool * Math.pow(n * sw * w.pair, -0.4) * e.redline / redline)) });
}

// ---- heat (src/heat.js is the race's side of it; this is what an engine brings to the line)
/** Engines that came without water: 2 has its own fan and cowl, 1 is bare fins in the wind. A radial is bare fins whatever it was made from. */
export const AIR = { tiller: 2, scooter: 2, twin: 2, flat6: 2, two6: 1 };
export const COOL_NAMES = ['Water-cooled', 'Air-cooled, bare fins', 'Air-cooled, fan and cowl'];
export const coolKind = (id, mods) => { const r = recipeOf(id); return !r ? 0 : r.kind !== 'R' && at(id, mods, 'lay') === 'radial' ? 1 : AIR[id] || 0; };
/** What the pieces that were already here do to heat. g: how hot it burns (the exhaust, flat out). u: how well the engine it came with sheds heat. Only the directions are real. */
const HEAT_FX = { 'cam:lunatic': { g: 1.03 }, 'head:side': { g: 1.08 }, 'head:multi': { g: 0.98 }, 'exh:muff': { g: 1.06 }, 'exh:stub': { g: 0.97 }, 'exh:none': { g: 0.96 }, 'fuel:gas': { g: 0.93 }, 'fuel:moon': { g: 1.03 }, 'fuel:meth': { g: 0.82 },
  'fuel:nitro': { g: 1.08 }, 'fuel:castor': { g: 0.97 }, 'fuel:fryer': { g: 1.04 }, 'fuel:propane': { g: 1.07 }, 'fuel:soot': { g: 1.15 }, 'spark:early': { g: 1.1 }, 'spark:twin': { g: 0.97 }, 'spark:anti': { g: 1.12 }, 'spark:rail': { g: 0.97 },
  'pist:low': { g: 0.98 }, 'pist:high': { g: 1.02 }, 'pist:dome': { g: 1.05 }, 'mat:ship': { u: 0.96 }, 'mat:alloy': { u: 1.06 }, 'mat:billet': { u: 1.04 }, 'mat:mag': { u: 1.08 } };
export const heatFx = (k, v) => HEAT_FX[k + ':' + v] || null;
/** What an engine brings to a race that has heat (spec.heat). e: the engine in the catalogue, id: whose recipe, mods: what has been changed, ic: an intercooler is fitted.
 *  kw is the power its cooling was built for: the engine as it left the shop. More cylinders bring most of the jackets or fins they need; a bigger bore or a longer stroke
 *  brings half; boost, fuel and timing bring none, which is the point. An engine with no recipe is water-cooled and built for its own power. */
export function heatOf(e, id, mods, ic) {
  const r = recipeOf(id), m = (r && cleanMods(id, mods)) || {}, h = { rad: 1, pump: 1, fl: 0.35, oil: 0, fan: 0, ram: 1, fanx: 1 }; let kw = e.engineKw, g = 1;
  if (r) {
    const w = whole(id, m), n = w.total / r.n, b = w.bore / r.bore, s = r.stroke ? w.stroke / r.stroke : 1, lay = (l) => (l === 'w' ? 0.92 : l === 'radial' ? 1.1 : 1);
    kw *= Math.pow(n, 0.9) * Math.pow(r.kind === 'R' ? b : b * b * s, 0.5) * lay(w.lay) / lay(r.lay);
    for (const k of PIECES) { if (m[k] === undefined) continue; const x = HEAT_FX[k + ':' + m[k]], o = SLOT[k].opts[m[k]]; if (x) { g *= x.g || 1; kw *= x.u || 1; } if (o && o.h) Object.assign(h, o.h); }
    if (isMade(m.exh)) g *= hot(read(m.exh, w), w); // made by hand: worked out from its pipes
  }
  return { air: coolKind(id, m), fire: r ? r.kind : e.diesel ? 'D' : '4', kw: +kw.toFixed(1), g: +g.toFixed(3), rad: h.rad, pump: h.pump, fl: h.fl, oil: h.oil, fan: +(h.fan * h.fanx).toFixed(1), ram: h.ram, ic: ic ? 0.6 : 1 };
}

// ---- in words, and in baht
const LIT = (cc) => (cc >= 1000 ? (cc / 1000).toFixed(1) + ' L' : Math.round(cc) + ' cc');
export function shape(id, mods) {
  const w = whole(id, mods), one = w.kind === 'R' ? `${['', 'Single', 'Twin', 'Triple', 'Four'][w.n] || w.n}-rotor` : w.n === 1 ? 'Single' : w.lay === 'vee' ? `V${w.n}` : w.lay === 'w' ? `W${w.n}` : w.lay === 'flat' ? `Flat ${w.n}` : w.lay === 'radial' ? `Radial ${w.n}` : `Straight ${w.n}`;
  return `${w.pair > 1 ? (w.pair === 2 ? 'Two ' : 'Three ') + 'coupled ' : ''}${w.pair > 1 && !/^[VW]\d/.test(one) ? one.toLowerCase() : one}${w.pair > 1 ? 's' : ''}, ${LIT(w.cc)}`;
}
/** One change in words. */
export function changeWord(id, k, v, mods) {
  const r = recipeOf(id); if (k === 'n') return r.kind === 'R' ? `${v} rotor${v > 1 ? 's' : ''}` : `${v} cylinder${v > 1 ? 's' : ''}`; if (k === 'lay') return (LAYOUTS[v] || {}).name || v; if (k === 'pair') return PAIRS[v];
  if (k === 'bore') return `${r.kind === 'R' ? 'rotor width' : 'bore'} ${v > 0 ? '+' : ''}${v}%`; if (k === 'stroke') return `stroke ${v > 0 ? '+' : ''}${v}%`;
  if (k === 'exh' && isMade(v)) return `exhaust: ${madeOpt(v, whole(id, mods)).name}`; const s = SLOT[k], o = s.opts[v]; return `${slotLabel(s, r.kind).toLowerCase()}: ${optName(o, r.kind).toLowerCase()}`;
}
export function words(id, mods) { const m = cleanMods(id, mods); return m ? KEYS.filter((k) => m[k] !== undefined).map((k) => changeWord(id, k, m[k], m)) : []; }
const r100 = (x) => Math.max(100, Math.round(x / 100) * 100);
/** What one change costs on an engine of this price. Going back to the piece it came with is free: it is still on the shelf. */
export function costOf(id, k, v, price, mods, had, one) { return r1(baseCost(id, k, v, price, mods, had) * (one ? oneOff(k, v) : 1)); }
/** Some of it comes in a box and is bolted on. The rest has to be made, once, for you: a longer block, another layout, two engines on one shaft, a bigger hole, a block of something else, an exhaust from your
 *  own drawing. In a career you pay for that properly (one: true). The rival crews, who only ever buy what comes in a box, do not. */
const ONE_OFF = { n: 5, lay: 5, pair: 3, bore: 3, stroke: 3, crank: 2, mat: 3 }, r1 = (x) => Math.round(x);
export const oneOff = (k, v) => (k === 'exh' ? (isMade(v) ? 3 : 1) : ONE_OFF[k] || 1);
function baseCost(id, k, v, price, mods, had) {
  const r = recipeOf(id), P = Math.max(4000, price || 0); if (v === stockAt(id, k)) return 0;
  if (k === 'n') return r100(2500 + P * Math.min(3, 0.12 + 0.75 * Math.abs(v - r.n) / r.n)); if (k === 'lay') return r100(2000 + P * 0.18); if (k === 'pair') return r100((v - 1) * (6000 + P * 0.95));
  if (k === 'bore' || k === 'stroke') return r100(500 + P * 0.008 * Math.abs(v)); if (k === 'exh' && isMade(v)) { const w = whole(id, mods); return pipeCost(read(v, w), w, P, had) * w.pair; } const o = SLOT[k] && SLOT[k].opts[v]; return o ? r100(o.p[0] + P * o.p[1]) : 0;
}
/** What the changes that are not in `have` cost ({ 'cam:race': 1 }: pieces already paid for). A hand-made exhaust is paid for pipe by pipe: what is the same as in one you had made before costs nothing. */
export function billOf(id, mods, price, have = {}, one = false) { const m = cleanMods(id, mods) || {}; return Object.keys(m).filter((k) => !have[k + ':' + m[k]]).map((k) => ({ k, v: m[k], cost: costOf(id, k, m[k], price, m, Object.keys(have).filter((q) => q.startsWith('exh:')).map((q) => q.slice(4)).filter(isMade), one) })).filter((x) => x.cost > 0); }
/** Any engine you like, out of a hat. rnd() gives 0..1. */
export function wild(id, rnd) {
  const m = {}, pick = (a) => a[Math.floor(rnd() * a.length)];
  for (const k of KEYS) { if (rnd() > (k === 'pair' ? 0.12 : k === 'n' || k === 'lay' ? 0.55 : 0.6)) continue; const L = choices(id, k, m); if (L.length) m[k] = pick(L); }
  return cleanMods(id, m);
}

// ---- when each cylinder fires, and what the changes do to the sound (read by src/audio-profiles.js, and by the picture in the garage)
const uneven = (i) => { let x = 0; while (i) { x ^= i & 1; i >>= 1; } return x; }; // 0 1 1 0 1 0 0 1: the cross-plane V8's left and right
export function firing(id, mods) {
  const w = whole(id, mods), cyc = cycleDeg(w.kind), N = w.n, two = w.lay === 'vee' || w.lay === 'flat' || w.lay === 'w', ang = [], bank = [], step = cyc / N;
  for (let e = 0; e < w.pair; e++) for (let i = 0; i < N; i++) {
    let a = i * step, b = two ? i % 2 : 0;
    if (w.crank === 'cross') { if (two) b = uneven(i); else a = (i + 0.5 * uneven(i)) * step; } else if (w.crank === 'odd') a = (i - (i % 2) * 0.25) * step;
    else if (w.crank === 'bang') a = Math.floor(i / 2) * step * (N > 3 ? 1.25 : 1) + (i % 2) * Math.min(24, step * 0.3); else if (w.crank === 'all') a = i * Math.min(9, step * 0.3);
    ang.push(+((a + e * step * 0.42) % cyc).toFixed(2)); bank.push(w.pair > 1 ? e % 2 : b); // engines on one shaft are never quite in step
  }
  return { cyc, angles: ang, banks: bank };
}
/** The engine's voice with its changes in it: a copy of its entry in ENGINE_PROFILES. */
export function voiced(base, id, mods) {
  const m = cleanMods(id, mods); if (!m) return base; const r = recipeOf(id), w = whole(id, m), e = Object.assign({ subWeight: 0.72, exhCrackle: 1, headerSpread: 1 }, base), n = w.total / r.n, c = w.each / whole(id, null).each;
  if (m.n || m.lay || m.crank || m.pair) { const f = firing(id, m); e.cyl = w.total; e.cycleDeg = f.cyc; e.angles = f.angles; e.banks = f.banks; }
  const X = (k, x) => { e[k] = (e[k] || 0) * x; };
  X('runnerA', Math.pow(c, 0.2)); X('runnerB', Math.pow(c, 0.2)); X('pipeLen', Math.pow(c, 0.12)); X('pulseWidth', Math.pow(c, 0.12) * Math.pow(n, -0.18)); X('subWeight', Math.pow(c, 0.35) * Math.pow(n, -0.12));
  X('megaphoneFreq', Math.pow(c, -0.2)); X('intakeFreq', Math.pow(c, -0.24)); X('bodyBright', Math.pow(c, -0.15)); X('radHpf', Math.pow(c, -0.15)); X('ironKnock', Math.pow(c, 0.3)); X('crankRipple', Math.pow(n, -0.35)); X('exhaustGain', Math.pow(n, n > 1 ? 0.04 : 0.02) * Math.pow(c, 0.05) * ({ all: 0.72, bang: 0.9 }[w.crank] || 1));
  if (m.lay === 'radial') { X('coolingFan', 1); e.coolingFan = (e.coolingFan || 0) + 0.3; X('valvetrainGain', 1.3); } if (m.lay && (w.lay === 'vee' || w.lay === 'flat' || w.lay === 'w') && e.runnerA === e.runnerB) e.runnerB *= w.lay === 'flat' ? 1.45 : 1.3;
  e.harmonicSmooth = (e.harmonicSmooth + 0.12 * Math.log2(n)) * { even: 1.08, cross: 0.72, odd: 0.8, bang: 0.66, all: 0.6 }[w.crank] / { even: 1.08, cross: 0.72, odd: 0.8 }[r.crank]; if (w.pair > 1) e.harmonicSmooth *= 0.85;
  for (const k of PIECES) { const o = m[k] !== undefined && optAt(k, m[k], w), v = o && o.v; if (!v) continue; for (const q in v.x || {}) X(q, v.x[q]); for (const q in v.a || {}) e[q] = (e[q] || 0) + v.a[q]; if (v.sameRunner) e.runnerB = e.runnerA; }
  e.harmonicSmooth = Math.max(0.1, Math.min(0.97, e.harmonicSmooth)); e.expansionChamber = Math.min(1, e.expansionChamber || 0); return e;
}
