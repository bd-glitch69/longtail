// THE RADIOS: what they are, what each does to a song, and how each one looks. Nothing here makes a sound (src/radio.js does) and nothing here is read by the race.
// The figures are for the kind of set, taken by ear and from what such sets had in them: they are not measurements of a real one.

/** lo, hi: the lowest and highest notes the speaker gives, in Hz. peaks: where the case and the cone ring [Hz, dB, how narrow]. drive: how hard the last valve or transistor is pushed. lean: how unevenly it clips.
 *  push: how much a set with no low notes is helped before that. hiss, hum, crackle: its own noise. warm: seconds before it sings. fade: how far the signal comes and goes. wow: how unsteady it runs. echo: the river sending it back. trim: levels the sets with each other. */
export const SETS = {
  valve: { name: 'Wooden valve set', year: 1954, say: 'Takes a while to warm up. Hums to itself.', lo: 105, hi: 4300, peaks: [[165, 5, 1.1], [820, 2, 0.9], [2300, -3, 0.8]], drive: 1.9, lean: 0.22, hiss: 0.012, hum: 0.009, crackle: 0.05, warm: 4.5, fade: 0.05, wow: 0, trim: 1.05 },
  pocket: { name: 'Pocket transistor', year: 1962, say: 'A speaker the size of a biscuit.', lo: 430, hi: 3500, peaks: [[1250, 7, 1.6], [2700, 4, 2.2]], push: 4, drive: 1.7, lean: 0.05, hiss: 0.024, hum: 0, crackle: 0.09, warm: 0.15, fade: 0.08, wow: 0, trim: 0.95 },
  wave: { name: 'Shortwave set', year: 1958, say: 'Somebody else is always on the same frequency.', lo: 210, hi: 3000, peaks: [[520, 3, 1], [1700, 4, 1.4]], drive: 2.1, lean: 0.12, hiss: 0.022, hum: 0.003, crackle: 0.14, warm: 2.2, fade: 0.36, wow: 0, whistle: 0.006, trim: 1.28 },
  taxi: { name: 'Taxi radio', year: 1971, say: 'Out of a Bluebird, wired to its battery.', lo: 170, hi: 5400, peaks: [[240, 4, 1.4], [1500, 3, 1.1], [3600, 2, 1.6]], drive: 2.3, lean: 0.08, hiss: 0.014, hum: 0, crackle: 0.07, warm: 0.3, fade: 0.06, wow: 0, trim: 0.82 },
  boom: { name: 'Boombox', year: 1985, say: 'The new one. One speaker has been wet.', lo: 78, hi: 8600, peaks: [[115, 6, 1.2], [420, -2, 0.8], [3300, 3, 1.1]], drive: 1.5, lean: 0.02, hiss: 0.011, hum: 0, crackle: 0.02, warm: 0.1, fade: 0.02, wow: 0.0009, trim: 1.13 },
  horn: { name: 'Horn on a pole', year: 1966, say: 'The village uses it for the news.', lo: 480, hi: 3900, peaks: [[950, 7, 1.8], [2150, 6, 2.4]], push: 4, drive: 1.7, lean: 0.1, hiss: 0.013, hum: 0.002, crackle: 0.04, warm: 0.1, fade: 0.05, wow: 0, echo: 0.3, trim: 0.9 },
};
export const CARRY = ['valve', 'pocket', 'wave', 'taxi', 'boom']; // the ones that can stand anywhere. The horn is up its pole

/** What the pictures need to know. here: there are radios in this copy of the game at all (the pages that have none leave it alone). */
export const tuned = { here: false, on: false, sets: { pier: 'valve', shed: 'boom', shop: 'taxi', bank: 'pocket', line: 'horn' } };

const WIDE = { valve: 21, pocket: 9, wave: 21, taxi: 25, boom: 25 }, HIGH = { valve: 14, pocket: 12, wave: 12, taxi: 9, boom: 13 };
export const sizeOf = (id) => [WIDE[id] || 20, HIGH[id] || 12];
/** One set, standing on (x, y): x its left side, y what it stands on. lit: only its lights, for after dark has been painted over it. */
export function drawSet(c, id, x, y, { on = false, t = 0, lit = false } = {}) {
  const [w, h] = sizeOf(id), X = Math.round(x), Y = Math.round(y) - h, R = (a, b, u, v, col) => { c.fillStyle = col; c.fillRect(X + a, Y + b, u, v); }, D = (...a) => { if (!lit) R(...a); }, L = (a, b, u, v, col) => { if (on) R(a, b, u, v, col); else D(a, b, u, v, '#2b2622'); };
  if (id === 'valve') {
    D(1, 0, w - 2, h - 1, '#6b3a1c'); D(0, 1, w, h - 2, '#6b3a1c'); D(1, 0, w - 2, 1, '#a5622f'); D(0, 1, 1, h - 3, '#8a4d24'); D(w - 1, 2, 1, h - 4, '#3f2010'); D(2, h - 1, 3, 1, '#2a160b'); D(w - 5, h - 1, 3, 1, '#2a160b');
    D(2, 2, 10, 9, '#c9a56a'); for (let i = 0; i < 4; i++) D(2, 3 + i * 2, 10, 1, '#a07a45'); D(6, 2, 1, 9, '#6b3a1c'); // the cloth over the speaker
    L(13, 3, 6, 3, '#ffc24a'); L(13, 4, 6, 1, '#ffe9a8'); if (on) R(15, 3, 1, 3, '#d8431f'); D(13, 8, 2, 2, '#e8d9b0'); D(17, 8, 2, 2, '#e8d9b0');
  } else if (id === 'pocket') {
    D(0, 1, w, h - 1, '#7a2f22'); D(0, 1, w, 1, '#b2533c'); D(w - 1, 2, 1, h - 2, '#4c1b13'); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) D(2 + i * 2, 6 + j * 2, 1, 1, '#2b0f0a'); D(1, 3, 5, 2, '#e9dcc0'); L(3, 3, 1, 2, '#ff5a2a'); D(6, 3, 2, 2, '#d9b45a'); D(7, -7, 1, 8, '#c4ccd6'); D(7, -8, 1, 1, '#ffffff');
  } else if (id === 'wave') {
    D(0, 0, w, h, '#5b6650'); D(0, 0, w, 1, '#8a977a'); D(w - 1, 1, 1, h - 1, '#363e30'); D(0, h - 1, w, 1, '#363e30'); D(6, -2, 9, 1, '#2d3328'); D(6, -2, 1, 2, '#2d3328'); D(14, -2, 1, 2, '#2d3328');
    L(2, 2, 8, 8, '#f3e2a0'); D(2, 2, 1, 1, '#5b6650'); D(9, 2, 1, 1, '#5b6650'); D(2, 9, 1, 1, '#5b6650'); D(9, 9, 1, 1, '#5b6650'); const a = -0.6 + Math.sin(t * 0.13) * 0.5; if (on) for (let i = 0; i < 4; i++) R(Math.round(5.5 + Math.sin(a) * i), Math.round(6 - Math.cos(a) * i), 1, 1, '#a32a18');
    for (let i = 0; i < 4; i++) D(12, 2 + i * 2, 7, 1, '#2d3328'); D(12, 10, 1, 1, '#c9ced6'); D(15, 10, 1, 1, '#c9ced6'); D(18, 10, 1, 1, '#c33'); for (let i = 0; i < 13; i++) D(w - 2 + Math.round(i * 0.3), -i, 1, 1, '#c4ccd6');
  } else if (id === 'taxi') {
    D(0, 1, 9, 8, '#22252c'); D(0, 1, 9, 1, '#4a4f5a'); D(1, 3, 7, 5, '#0f1116'); D(3, 4, 3, 3, '#3a3f49'); D(4, 5, 1, 1, '#7a818d'); // the speaker, loose
    D(9, 6, 2, 1, '#c33'); D(10, 2, 9, 7, '#aeb6c0'); D(10, 2, 9, 1, '#e6ebf0'); D(18, 3, 1, 6, '#6d7580'); L(12, 3, 5, 2, '#8dffb0'); if (on) R(14, 3, 1, 2, '#e0352b'); for (let i = 0; i < 4; i++) D(11 + i * 2, 6, 1, 2, '#30343c'); D(10, 3, 1, 2, '#30343c');
    D(19, 7, 1, 1, '#111'); D(20, 4, 5, 5, '#16181d'); D(20, 4, 5, 1, '#e23b3b'); D(21, 3, 1, 1, '#c9ced6'); D(23, 3, 1, 1, '#c9ced6'); // and the battery
  } else if (id === 'boom') {
    D(4, 0, w - 8, 1, '#8b93a0'); D(4, 0, 1, 3, '#8b93a0'); D(w - 5, 0, 1, 3, '#8b93a0'); D(0, 3, w, h - 3, '#b9c0ca'); D(0, 3, w, 1, '#eef2f6'); D(0, h - 1, w, 1, '#6d7480'); D(1, 4, 7, 8, '#1a1c22'); D(w - 8, 4, 7, 8, '#1a1c22');
    const k = on ? (Math.sin(t * 11) > 0.2 ? 1 : 0) : 0; for (const q of [2, w - 7]) { D(q, 5, 5, 5, '#3a3e48'); D(q + 1, 6, 3, 3, k && !lit ? '#8b93a0' : '#5a606c'); D(q + 2, 7, 1, 1, '#d5dae2'); } // the cones move
    D(9, 7, 7, 4, '#22252c'); D(10, 8, 5, 2, '#d9d2bb'); D(11, 8, 1, 1, '#22252c'); D(13, 8, 1, 1, '#22252c'); D(9, 4, 7, 2, '#30343c'); for (let i = 0; i < 6; i++) if (on && i < 2 + (Math.sin(t * 9) + Math.sin(t * 5.3 + 1)) * 1.2 + 2) R(9 + i, 4, 1, 2, i > 4 ? '#ff4a3a' : '#5dff7a'); if (on) R(16, 5, 1, 1, '#ff4a3a'); D(w - 2, -6, 1, 9, '#c4ccd6');
  }
}
/** The loudspeaker at the start: two horns up a pole, on the far bank side of the line. x, y: the foot of the pole. */
export function drawHorn(c, x, y, high = 36) {
  const R = (a, b, u, v, col) => { c.fillStyle = col; c.fillRect(Math.round(x) + a, Math.round(y) + b, u, v); };
  R(0, -high, 2, high, '#3a2a20'); R(0, -high, 1, high, '#5f4735'); for (const [dy, s] of [[-high + 2, 1], [-high + 9, -1]]) { const f = (a, b, u, v, col) => R(s > 0 ? 1 + a : 1 - a - u, dy + b, u, v, col); f(1, 1, 3, 3, '#59606b'); f(4, 0, 2, 5, '#9aa3af'); f(6, -1, 2, 7, '#c3cbd5'); f(8, -2, 1, 9, '#e8edf2'); f(7, 1, 1, 3, '#3a3f49'); }
}
/** Small notes going up from a set that is playing. */
export function drawNotes(c, x, y, t, a = 0.7) {
  for (let i = 0; i < 2; i++) { const u = (t * 0.34 + i * 0.5) % 1, X = Math.round(x + Math.sin((u + i) * 5) * 3 + i * 4), Y = Math.round(y - u * 22); c.fillStyle = `rgba(255,236,190,${(a * Math.sin(u * Math.PI)).toFixed(2)})`; c.fillRect(X, Y, 2, 2); c.fillRect(X + 1, Y - 4, 1, 4); if (i) c.fillRect(X + 2, Y - 4, 1, 1); else { c.fillRect(X + 4, Y - 1, 2, 2); c.fillRect(X + 5, Y - 5, 1, 4); c.fillRect(X + 2, Y - 4, 3, 1); } }
}
