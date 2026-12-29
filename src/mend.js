// A NUMBER GONE BAD. Everything in an engine's sound is worked out from what it was a moment ago, so one value that is not a number stays so, and spreads. If it reaches the loudspeaker src/audio-dsp.js notices at
// once. But the simulated engine could lose its crank and simply fall silent, for good, with nothing to notice. So a few times a second every number it keeps is looked at, and a bad one is put back.

/** What is only told to it, and never worked out: drawings and settings. And the pipes by their other names: they are all in all. */
const SKIP = new Set(['cfg', 'p', 'v', 'k', 'prof', 'cool', 'still', 'heads', 'tails', 'runs', 'hot', 'outs', 'ends', 'kids']), LONG = 256, DEEP = 5;
/** Whether anything kept in o is not a number. Long rows are passed over: those are the sound itself, and a bad one is heard of at once. */
export function sick(o, deep = 0) {
  if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { const x = o[i]; if (typeof x === 'number' ? x !== x : x !== null && typeof x === 'object' && !ArrayBuffer.isView(x) && deep < DEEP && sick(x, deep + 1)) return true; } return false; }
  for (const k in o) {
    const x = o[k]; if (typeof x === 'number') { if (x !== x) return true; continue; } if (x === null || typeof x !== 'object' || SKIP.has(k)) continue;
    if (ArrayBuffer.isView(x)) { if (x.length <= LONG) for (let i = 0; i < x.length; i++) if (x[i] !== x[i]) return true; } else if (deep < DEEP && sick(x, deep + 1)) return true;
  }
  return false;
}
/** Every bad number in o, the long rows too, is made what it is in well: the same thing, newly built. */
export function mend(o, well, deep = 0) {
  for (const k in o) {
    const x = o[k], w = well[k]; if (typeof x === 'number') { if (x !== x && typeof w === 'number') o[k] = w; continue; } if (!x || !w || typeof x !== 'object' || typeof w !== 'object' || SKIP.has(k)) continue;
    if (ArrayBuffer.isView(x)) { for (let i = 0; i < x.length; i++) if (x[i] !== x[i]) x[i] = i < w.length ? w[i] : 0; } else if (deep < DEEP) mend(x, w, deep + 1);
  }
}
