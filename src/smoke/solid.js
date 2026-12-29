// From Gobsled (prototypes/gobsled), 25 December: the air, the curling and the painting are that game's own. What a boat lets out into it is in src/riversmoke.js.
// FIRE: what smoke cannot go through. gas.js shuts the air's little doors with it, dye.js draws the same shapes into its fine picture, so that none leaks through a thin plank.
// PICTURE ONLY: it reads the ride's bodies and never writes to them.
//
// Everything here is flat, seen from the side, but a cart is not. So a thing stops smoke only if it goes most of the way across the cart: a deck, a beam lying down, a box, a
// jar, a tank, an engine, a goblin, a roof beam. A post, a rail, a wheel, a rope and a hose are narrow, and smoke goes by beside them; the air is still dragged along by them.
const SMALL = 0.09; // metres: crumbs, splinters and bolts are left out

/** Does it stop smoke? */
export function stops(b) {
  if (b.hard !== undefined) return b.hard; if (b.gone || b.kind === 'fuel' || b.wheel || b.R < SMALL) return false; if (b.r) return true; if (!b.polys || !b.polys.length) return false; const k = b.part && b.part.k;
  if (b.kind === 'wagon' && k) { if (k === 'rod') return false; if (b.ux !== undefined) return Math.abs(b.ux * b.s + b.uy * b.c) < 0.75; } return true; // leaning as far as a post: it is one
}
/** Metres from a place to its outside, less than nothing inside it, and which way is out: near.x, near.y. */
export const near = { x: 0, y: 1 };
export function gap(b, x, y) {
  if (b.r) { const dx = x - b.x, dy = y - b.y, l = Math.sqrt(dx * dx + dy * dy) || 1e-6; near.x = dx / l; near.y = dy / l; return l - b.r; }
  let best = 1e9; for (const p of b.polys) { const W = p.wv, V = p.wn; if (!W || !V) continue; let d = -1e9, n = 0; for (let i = 0; i < W.length; i++) { const e = V[i][0] * (x - W[i][0]) + V[i][1] * (y - W[i][1]); if (e > d) { d = e; n = i; } } if (d < best) { best = d; near.x = V[n][0]; near.y = V[n][1]; } } return best;
}
/** Smoke let out inside a thing comes out at its nearest side. Gives [x, y], or null if there is no way out within a few tries. L: the things that stop it, near there. */
export function wayOut(L, x, y, T) {
  for (let t = 0; t < 6; t++) { let hit = false; for (const b of L) { const dx = x - b.x, dy = y - b.y; if (dx * dx + dy * dy > b.R * b.R) continue; const d = gap(b, x, y); if (d < 0.015) { x += near.x * (0.03 - d); y += near.y * (0.03 - d); hit = true; } } const f = T.at(x) + 0.02; if (y < f) { y = f; } if (!hit) return [x, y]; } return null;
}
