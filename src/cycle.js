// WHAT AN ENGINE BURNS, AND HOW OFTEN. Two separate questions, kept separate everywhere: the fuel (petrol, lit by a spark; or diesel, lit by the squeeze) and the cycle (a bang every second turn of the
// crank, or every turn). A recipe (src/engine-mods.js) answers both with one letter. A rotor is its own thing: petrol, and a bang for every turn of the shaft.
export const CYCLE = {
  4: { fuel: 'petrol', strokes: 4, word: 'four-stroke petrol' }, D: { fuel: 'diesel', strokes: 4, word: 'four-stroke diesel' },
  2: { fuel: 'petrol', strokes: 2, word: 'two-stroke petrol' }, T: { fuel: 'diesel', strokes: 2, word: 'two-stroke diesel' },
  R: { fuel: 'petrol', strokes: 4, rotor: true, word: 'rotary' },
};
export const isDiesel = (kind) => !!CYCLE[kind] && CYCLE[kind].fuel === 'diesel';
/** How far the crank goes round before every cylinder has fired once. */
export const cycleDeg = (kind) => (CYCLE[kind] && (CYCLE[kind].strokes === 2 || CYCLE[kind].rotor) ? 360 : 720);
/** The same two answers as the sound keeps them ({ combustion, strokes, rotary }), in a word or two for a list. */
export const fireWords = (p) => [p.strokes === 2 ? '2T' : '', p.combustion === 'diesel' ? 'diesel' : '', p.rotary ? 'rotary' : ''].filter(Boolean).join(' ');
