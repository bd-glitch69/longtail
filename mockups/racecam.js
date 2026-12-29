// The race's camera: close in on the machinery while they wait for the lights, back to the racing view as they go, and there it stays, with both boats in it and the water between them, until somebody has crossed the line. It only decides what is looked at: the race does not know it is there.
import { W } from '../src/render.js';

/** Pixels of the picture's grid to a metre: the first look at the engines, waiting for the lights, over the line, and the most the racing view has ever used. */
const OPEN = 50, STAGE = 34, FINISH = 26, RACE = 12, WIDE = 4.5; // the widest: the river is worked out for a hundred metres (src/wake.js), and this shows just that
/** The same three as they may measure on the screen itself, in screen pixels to a metre. A phone never gets there; on a big screen this is what stops an engine from filling the wall. */
const MOST = [80, 62, 62];
/** The height in the picture that stays where it is when the whole picture is enlarged: just above the near boat's waterline. */
const GY = 205;
const ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * u * (u * (6 * u - 15) + 10); }, mix = (a, b, u) => a + (b - a) * u, mixE = (a, b, u) => a * Math.pow(b / a, u);

export class RaceCam {
  /** x: the metre of river in the middle; ppm: how large the boats are on the grid; z: how much the whole picture, bank and all, is enlarged on top of that. */
  constructor() { this.x = 4; this.ppm = 9.5; this.z = 1; this.E = 0; this.gone = 0; this.first = 0; this.photo = false; /* the finish shown again: close in before the line */ this.ear = 4; /* where it is heard from */ }
  set(E) { this.E = E; this.z = Math.min(2.2, Math.max(1, Math.pow(E / RACE, 0.55))); this.ppm = E / this.z; }

  /** One picture. dt: seconds of real time; slow: how fast the race is being shown; vis: how much of the grid's width the screen shows; only: 0 for both boats, 1 or 2 for one of them; scale: screen pixels to one of the grid's. */
  step(race, dt, { slow = 1, vis = W, scale = 1, only = 0, solo = false, paused = false } = {}) {
    const [open, stage, finish] = [OPEN, STAGE, FINISH].map((v, i) => Math.max(RACE, Math.min(v, MOST[i] / scale)));
    const B = race.boats, [a, b] = B, two = !solo && !only, me = B[only ? only - 1 : 0], sep = two ? Math.abs(a.x - b.x) : 0, dr = paused ? 0 : dt * slow, away = race.lights.green || a.launched || (b.launched && !solo);
    // the racing view
    let rx, rE; const front = two && b.x > a.x ? b : two ? a : me, late = front === a ? b : a, coming = two && !late.crashed && !late.blown && (late.finished || late.vx > 1);
    if (!two) { rx = me.x + 2; rE = RACE; } else { const most = vis / WIDE - 20; rE = Math.max(WIDE, Math.min(RACE, 390 / (sep + 18), vis / (sep + 14))); rx = sep < most ? (a.x + b.x) / 2 + 2 * Math.max(0, 1 - sep / 30) : mix(front.x - most / 2, late.x + most / 2, coming ? ease((this.first - 1.2) / 1.6) : 0); } // a lead too long for the picture: the leader at the front of it and the empty river behind; and once the leader is home, back along the river to the one still coming
    let x = rx, E = rE; const lead = (v) => v * slow / 5.5; // what the easing below would otherwise be behind by

    if (away) this.gone += dr; const held = 1 - ease((this.gone - 0.15) / 2.6);
    if (held > 0) { // first the engines, then both boats by the time the lights come down
      const back = ease((race.t - 0.5) / Math.max(0.6, race.tree.start - 0.4)), eng = (q) => q.x - q.cgx + q.xe + mix(2.1, 1.5, back), mid = two ? (eng(a) + eng(b)) / 2 : eng(me), far = two ? Math.abs(eng(a) - eng(b)) : 0, v = two ? (a.vx + b.vx) / 2 : me.vx, near = mixE(Math.min(open, vis / (far + 6.5)), Math.min(stage, vis / (far + 9)), back);
      x = mix(rx, mid + lead(v), held); E = mixE(rE, Math.max(rE, near), held);
    }
    if (race.distance < 5000 && held < 1) { // over the line, and not before it: a lead is worth seeing
      this.first = (two ? a.finished || b.finished : me.finished) ? this.first + dr : 0;
      const u = this.photo ? ease((60 - (race.distance - front.bowX)) / 45) : ease(this.first / 1.4), hi = Math.max(0, Math.max(me.y, two ? b.y : 0) - 1), down = two ? a.crashed || b.crashed : me.crashed;
      if (u > 0) { const near = Math.min(finish, down ? 17 : 99, vis / (two ? sep + 15 : 14)) / (1 + hi * 0.35); /* room above for a boat in the air */ E = mixE(E, Math.max(E, near), u); if (!two) x = mix(x, me.x - 0.5 + lead(me.vx), u); }
    }
    const k = 1 - Math.exp(-dt * 5.5); if (!this.E) { this.x = x; this.set(E); } else { this.x += (x - this.x) * k; this.set(this.E + (E - this.E) * k); }
    this.ear = two ? Math.max(this.x, front.x - 20) : this.x; // standing far back must not make the leader's engine small
  }
  /** Get the canvas ready: from here on the race is drawn on its own grid, and lands enlarged. */
  frame(ctx, res) { const z = this.z; ctx.setTransform(res * z, 0, 0, res * z, res * (W / 2) * (1 - z), res * GY * (1 - z)); }
  /** Where a place on the river is in the picture, on the plain grid. */
  at(x, laneY, y = 0) { return [W / 2 + (x - this.x) * this.ppm * this.z, GY + (laneY - y * this.ppm - GY) * this.z]; }
}
