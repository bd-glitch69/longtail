// The art bench v2: pieces, finishes, hoses, lettering, contact AO, and wear.
// Plain pixels in an array, so it runs identically in browsers and Node.
// Looks only — never touches how a boat performs in the race.

/** Exact 8-step key ramps (dark -> light). JS Math.round (half-up) defines the exact RGBs. */
export const STEPS = [18, 46, 78, 112, 148, 184, 220, 250];
export const RAMPS = [
  (v) => [v, v, v],                                                          // 0 grey:   main body
  (v) => [Math.round(v * 0.3), Math.round(v * 0.5), v],                      // 1 blue:   bolts, fittings, wheels
  (v) => [v, Math.round(v * 0.8), Math.round(v * 0.1)],                      // 2 yellow: trim, hot sides, caps
  (v) => [v, Math.round(v * 0.2), Math.round(v * 0.25)],                     // 3 red:    lettering plates, badges
];
export const KEYS = new Map();
RAMPS.forEach((r, c) => STEPS.forEach((v, s) => {
  const [a, b, d] = r(v);
  KEYS.set((a << 16) | (b << 8) | d, [c, s]);
}));
export const keyOf = (r, g, b) => KEYS.get((r << 16) | (g << 8) | b) || null;

export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const noise = (x, y, k = 0) => {
  let h = Math.imul(x * 374761393 + y * 668265263 + k * 1442695041, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const blot = (x, y, k, z) => {
  const X = Math.floor(x / z), Y = Math.floor(y / z), f = x / z - X, g = y / z - Y;
  const s = (t) => t * t * (3 - 2 * t);
  const a = noise(X, Y, k), b = noise(X + 1, Y, k), c = noise(X, Y + 1, k), d = noise(X + 1, Y + 1, k);
  return a + (b - a) * s(f) + (c - a) * s(g) + (a - b - c + d) * s(f) * s(g);
};
const at = (list, t) => {
  t = Math.max(0, Math.min(0.9999, t)) * (list.length - 1);
  const i = Math.floor(t);
  return mix(list[i], list[i + 1], t - i);
};

// ---- finishes.
// (s: step 0..7, u: 0..1 along length/pipe, x/y: world pixel coords, c: base hex colour, v: optional 0..1 vertical coord on flat pieces)
const MIRROR = ['#0c1018', '#33261c', '#8b6f4c', '#1b2130', '#5877a4', '#a6c8ea', '#eaf5ff', '#ffffff'].map(hex);
const FLAT_CHROME = ['#10141c', '#3d2c1e', '#8e7350', '#181e2c', '#4a6285', '#9ec2e8', '#e8f4ff', '#ffffff'].map(hex);
const HEAT = ['#d9d3c6', '#d8b46a', '#a8674a', '#7a4a86', '#3f5fb0', '#6fa6cf', '#b9bfc4'].map(hex);
const STEEL = ['#1a1e26', '#474e5a', '#7c8591', '#6b7480', '#a4adb8', '#c6ced6', '#e6ebef', '#ffffff'].map(hex);
const BRASS = ['#241505', '#6b430f', '#a87420', '#8a5a16', '#d0a03a', '#ecc862', '#fff0ae', '#ffffff'].map(hex);
const COPPER = ['#240c05', '#6a2a14', '#a8522c', '#8a3f22', '#d07a4a', '#eea070', '#ffd2b0', '#fff4ea'].map(hex);
const RAINBOW = ['#ff4fa0', '#ff9a3c', '#ffe45a', '#5fe08a', '#35c8ff', '#6d6bff', '#d058ff', '#ff4fa0'].map(hex);
const shade = (c, s, deep = 0.82, top = 0.75) =>
  s < 4 ? mix(mix(c, [16, 14, 34], deep), c, s / 4) : mix(c, [255, 250, 238], ((s - 4) / 3) * top);

export const FINISH = {
  paint: { name: 'Gloss paint', colour: true, f: (s, u, x, y, c) => shade(c, s) },
  matte: { name: 'Matte paint', colour: true, f: (s, u, x, y, c) => shade(c, 1.6 + s * 0.42, 0.7, 0.3) },
  anodised: {
    name: 'Anodised', colour: true,
    f: (s, u, x, y, c) => (s >= 6 ? mix(c, [255, 255, 255], s === 7 ? 0.9 : 0.45) : shade(c, Math.max(0, s * 1.05 - 0.6), 0.9)),
  },
  chrome: {
    name: 'Chrome',
    f: (s, u, x, y, c, v) => {
      // On curved tubes / pipes (v === undefined), pure step mirror works beautifully.
      if (v === undefined || s <= 1 || s >= 6) return MIRROR[s];
      // On flat piece faces (v in 0..1), synthesize a crisp sky -> dark horizon -> warm ground reflection!
      const hPos = 0.50 + Math.sin(x * 0.06) * 0.04;
      let ref;
      if (v < hPos - 0.07) ref = mix(FLAT_CHROME[6], FLAT_CHROME[5], Math.max(0, v / Math.max(0.05, hPos - 0.07)));
      else if (v < hPos + 0.04) ref = FLAT_CHROME[3]; // razor dark horizon band!
      else if (v < hPos + 0.22) ref = mix(FLAT_CHROME[2], FLAT_CHROME[1], (v - hPos - 0.04) / 0.18);
      else ref = mix(FLAT_CHROME[1], FLAT_CHROME[2], Math.min(1, (v - hPos - 0.22) / 0.4));
      return mix(ref, MIRROR[s], 0.28);
    },
  },
  tinted: {
    name: 'Coloured chrome', colour: true,
    f: (s, u, x, y, c, v) => {
      if (v !== undefined && s >= 3 && s <= 5) {
        const hPos = 0.50 + Math.sin(x * 0.05) * 0.03;
        const band = v < hPos - 0.06 ? 0.92 : v < hPos + 0.05 ? 0.18 : 0.55;
        return mix([10, 8, 24], v < hPos - 0.18 ? mix(c, [255, 255, 255], 0.35) : c, band);
      }
      const l = [0.05, 0.2, 0.62, 0.16, 0.6, 0.95, 1, 1][s];
      return s >= 6 ? mix(c, [255, 255, 255], s === 7 ? 0.95 : 0.6) : mix([10, 8, 24], s === 5 ? mix(c, [255, 255, 255], 0.22) : c, l);
    },
  },
  steel: { name: 'Polished steel', f: (s) => at(STEEL, s / 7) },
  cast: { name: 'Bare castings', f: (s, u, x, y) => shade([128, 126, 122], Math.max(0, s * 0.82 + (noise(x, y) - 0.5) * 1.1), 0.8, 0.45) },
  brass: { name: 'Brass', f: (s) => at(BRASS, s / 7) },
  burnt: { name: 'Burnt titanium', f: (s, u) => shade(at(HEAT, 1 - Math.max(0, Math.min(1, u)) * 0.95), s, 0.85, 0.7) },
  rainbow: {
    name: 'Rainbow titanium',
    f: (s, u) => {
      const c = at(RAINBOW, (u * 1.4) % 1);
      return s === 3 ? mix(c, [24, 18, 60], 0.62) : s >= 6 ? mix(c, [255, 255, 255], s === 7 ? 0.92 : 0.55) : shade(c, s, 0.9);
    },
  },
  rust: {
    name: 'Rust',
    f: (s, u, x, y) => {
      const k = blot(x, y, 5, 5);
      return shade(k > 0.55 ? [168, 84, 38] : k > 0.35 ? [122, 62, 36] : [92, 60, 48], Math.max(0, s * 0.8 + (noise(x, y, 2) - 0.5) * 1.6), 0.8, 0.3);
    },
  },
  copper: { name: 'Copper', f: (s) => at(COPPER, s / 7) },
  titan: { name: 'Raw titanium', f: (s, u, x, y) => shade([146, 138, 130], Math.max(0, s * 0.95 + (noise(x, y) - 0.5) * 0.35), 0.82, 0.7) },
  mild: { name: 'Bare steel', f: (s, u, x, y) => shade([112, 116, 124], Math.max(0, s * 0.92 + (noise(x, y) - 0.5) * 0.55), 0.82, 0.55) },
  galv: { name: 'Galvanised', f: (s, u, x, y) => shade(blot(x, y, 9, 4) > 0.5 ? [158, 166, 172] : [128, 137, 146], Math.max(0, s * 0.9 + (blot(x, y, 4, 3) - 0.5) * 1.2), 0.75, 0.45) },
  black: { name: 'Heat-proof black', f: (s, u, x, y) => shade([44, 44, 50], Math.max(0, s * 0.9 + (noise(x, y) - 0.5) * 0.5), 0.8, 0.35) },
};

/** A finish as written: 'chrome', or 'paint#ff2e93'. */
export function finish(w) {
  const m = /^([a-z]+)(#[0-9a-fA-F]{6})?$/.exec(String(w || '')) || [];
  const F = FINISH[Object.prototype.hasOwnProperty.call(FINISH, m[1]) ? m[1] : 'steel'];
  const c = hex(m[2] || '#8a94a0');
  return (s, u = 0, x = 0, y = 0, v = undefined) => F.f(Math.round(Math.max(0, Math.min(7, s))), u, x, y, c, v);
}

// ---- the sheet
export class Sheet {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint8ClampedArray(w * h * 4);
    this.tag = new Uint8Array(w * h); // 1=body, 2=pipe, 3=hose, 4=exhaust, 5=radiator fins, 8=text/sticker/repair, 9=fitting, 10=the turbo wheel, which turns (compressor.js), 11=a hand-made exhaust, which has its own rust (pipes.js), 12=a flywheel's rim, 13=a belt, +128=where a belt can flap (drives.js)
  }
  put(x, y, c, tag = 1) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = 255;
    this.tag[i >> 2] = tag;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return [0, 0, 0, 0];
    const i = (y * this.w + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]];
  }
  /** Subtle contact-AO shadow strip where two stacked pieces bolt together. */
  seam(x0, x1, y, strength = 0.28) {
    const yy = y | 0;
    if (yy < 0 || yy >= this.h) return;
    for (let x = Math.max(0, x0 | 0); x < Math.min(this.w, x1 | 0); x++) {
      const i = (yy * this.w + x) * 4;
      if (!this.d[i + 3]) continue;
      this.d[i] = this.d[i] * (1 - strength);
      this.d[i + 1] = this.d[i + 1] * (1 - strength);
      this.d[i + 2] = this.d[i + 2] * (1 - strength);
    }
  }
  /** Draw a piece (supports repeating cuts, squash, flip, dark, horizontal u + vertical v!). */
  piece(p, x0, y0, dress, { wide = p.w, flip = false, dark = 0, tag = 1, squash = 1 } = {}) {
    if (!p) return;
    const F = [dress.main, dress.fit, dress.trim, dress.mark].map((k) => finish(k || dress.main));
    const [l, r] = p.cuts || [p.w, p.w], mid = r - l, end = p.w - r, h = Math.max(1, Math.round(p.h * squash));
    const wm = Math.max(1, wide - 1), hm = Math.max(1, h - 1);
    for (let y = 0; y < h; y++) {
      const v = y / hm;
      const sy = Math.min(p.h - 1, Math.floor(y / squash));
      for (let x = 0; x < wide; x++) {
        const q = flip ? wide - 1 - x : x;
        const sx = q < l ? q : q >= wide - end ? p.w - (wide - q) : mid > 0 ? l + ((q - l) % mid) : Math.max(0, l - 1);
        const i = (sy * p.w + sx) * 4;
        if (p.d[i + 3] < 128) continue;
        const k = keyOf(p.d[i], p.d[i + 1], p.d[i + 2]);
        const u = x / wm; // horizontal u fixes rainbow/burnt titanium stripes on flat blocks!
        let c = k ? F[k[0]](k[1] - dark, u, x0 + x, y0 + y, v) : [p.d[i], p.d[i + 1], p.d[i + 2]];
        if (!k && dark) c = mix(c, [10, 10, 24], 0.18 * dark);
        this.put(x0 + x, y0 + y, c, k && k[0] ? 9 : tag);
      }
    }
  }
  /** Draw a piece rotated around its center (used for radial aircraft cylinders!). */
  pieceRot(p, cx, cy, angle, dress, { tag = 1 } = {}) {
    if (!p) return;
    const F = [dress.main, dress.fit, dress.trim, dress.mark].map((k) => finish(k || dress.main));
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const hw = p.w / 2, hh = p.h / 2, rad = Math.ceil(Math.hypot(hw, hh)) + 1;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const lx = dx * ca + dy * sa + hw;
        const ly = -dx * sa + dy * ca + hh;
        const sx = Math.floor(lx), sy = Math.floor(ly);
        if (sx < 0 || sy < 0 || sx >= p.w || sy >= p.h) continue;
        const i = (sy * p.w + sx) * 4;
        if (p.d[i + 3] < 128) continue;
        const k = keyOf(p.d[i], p.d[i + 1], p.d[i + 2]);
        const c = k ? F[k[0]](k[1], sx / Math.max(1, p.w - 1), cx + dx, cy + dy) : [p.d[i], p.d[i + 1], p.d[i + 2]];
        this.put(Math.round(cx + dx), Math.round(cy + dy), c, k && k[0] ? 9 : tag);
      }
    }
  }
  /** Fast typed-array tube renderer (zero Map allocations!). */
  tube(pts, r, skin, { tag = 2, line = [12, 11, 22], flat = false } = {}) {
    if (!pts || pts.length < 2) return;
    // The rasterizer stamps discs at samples. Fill long straight spans too.
    if (pts.some(([x,y],i) => i && Math.hypot(x-pts[i-1][0], y-pts[i-1][1]) > 1)) {
      const dense = [pts[0]];
      for (let i=1; i<pts.length; i++) {
        const [x,y]=pts[i-1], dx=pts[i][0]-x, dy=pts[i][1]-y;
        const n=Math.ceil(Math.hypot(dx,dy));
        for(let j=1;j<=n;j++) dense.push([x+dx*j/n,y+dy*j/n]);
      }
      pts=dense;
    }
    const P = []; let len = 0;
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    const R = r + 1.2;
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i][0], py = pts[i][1];
      if (i) len += Math.hypot(px - pts[i - 1][0], py - pts[i - 1][1]);
      P.push([px, py, len]);
      if (px - R < bx0) bx0 = px - R;
      if (py - R < by0) by0 = py - R;
      if (px + R > bx1) bx1 = px + R;
      if (py + R > by1) by1 = py + R;
    }
    if (!(len > 0)) return;
    const x0 = Math.max(0, Math.floor(bx0)), y0 = Math.max(0, Math.floor(by0));
    const x1 = Math.min(this.w - 1, Math.ceil(bx1)), y1 = Math.min(this.h - 1, Math.ceil(by1));
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw <= 0 || bh <= 0) return;

    const N = bw * bh;
    const bestQ = new Float32Array(N); bestQ.fill(1e9);
    const bestOff = new Float32Array(N);
    const bestNx = new Float32Array(N);
    const bestNy = new Float32Array(N);
    const bestS = new Float32Array(N);
    const hit = new Uint8Array(N); // 0=none, 1=valid, 2=flat-clipped

    for (let i = 0; i < P.length; i++) {
      const px = P[i][0], py = P[i][1], s = P[i][2];
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      const sy0 = Math.max(y0, Math.floor(py - R)), sy1 = Math.min(y1, Math.ceil(py + R));
      const sx0 = Math.max(x0, Math.floor(px - R)), sx1 = Math.min(x1, Math.ceil(px + R));
      const isEnd = flat && (i === 0 || i === P.length - 1);
      for (let y = sy0; y <= sy1; y++) {
        const dy = y + 0.5 - py;
        const rowOff = (y - y0) * bw;
        for (let x = sx0; x <= sx1; x++) {
          const dx = x + 0.5 - px;
          const q = Math.hypot(dx, dy);
          if (q > R) continue;
          const idx = rowOff + (x - x0);
          if (q < bestQ[idx]) {
            bestQ[idx] = q;
            if (isEnd && Math.abs(dx * ny - dy * nx) > 0.75) {
              hit[idx] = 2;
            } else {
              hit[idx] = 1;
              bestOff[idx] = dx * nx + dy * ny;
              bestNx[idx] = nx;
              bestNy[idx] = ny;
              bestS[idx] = s;
            }
          }
        }
      }
    }

    const rDen = Math.max(0.6, r);
    for (let ly = 0; ly < bh; ly++) {
      const y = y0 + ly, rowOff = ly * bw;
      for (let lx = 0; lx < bw; lx++) {
        const idx = rowOff + lx;
        if (hit[idx] !== 1) continue;
        const x = x0 + lx;
        if (bestQ[idx] > r) {
          if (line) this.put(x, y, line, tag);
          continue;
        }
        const o = Math.max(-1, Math.min(1, bestOff[idx] / rDen));
        const z = Math.sqrt(Math.max(0, 1 - o * o));
        const light = -0.42 * bestNx[idx] * o - 0.76 * bestNy[idx] * o + 0.5 * z;
        this.put(x, y, skin(Math.round(1 + (light + 0.45) * 4.6), bestS[idx] / len, bestS[idx], o), tag);
      }
    }
  }
}

/** Where the exhaust comes out, and which way it is blowing: the river puts the flames and the smoke there. */
export const tip = (sh, x, y, tx, ty) => { (sh.tips ??= []).push([x, y, tx, ty]); };
/** Dark inside of an open exhaust pipe mouth. */
export function mouth(sh, pts, r) {
  const n = pts.length, [x, y] = pts[n - 1], [a, b] = pts[Math.max(0, n - 3)];
  const L = Math.hypot(x - a, y - b) || 1, tx = (x - a) / L, ty = (y - b) / L; tip(sh, x, y, tx, ty);
  for (let j = -r - 2; j <= r + 2; j++) for (let i = -r - 2; i <= r + 2; i++) {
    const X = Math.floor(x + i), Y = Math.floor(y + j), dx = X + 0.5 - x, dy = Y + 0.5 - y;
    const u = (dx * tx + dy * ty) / (r * 0.5), v = (-dx * ty + dy * tx) / r, q = u * u + v * v;
    if (q < 0.55) sh.put(X, Y, [22, 18, 26], 4);
    else if (q < 1.05) sh.put(X, Y, dy < 0 ? [236, 236, 240] : [110, 108, 122], 4);
  }
}

/** Smooth Catmull-Rom path through control points. */
export function curve(pts, step = 0.5) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, u = t * t, v = u * t;
      out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * v)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Catenary-style hanging hose between two port normals [x, y, dx, dy]. top: how high up the picture it may arch; a long one is pulled flatter. */
export function hang(a, b, slack = 0.4, top = null) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = L * (0.3 + slack * 0.35) + 3;
  const p = [
    [a[0], a[1]],
    [a[0] + a[2] * k, a[1] + a[3] * k + slack * L * 0.35],
    [b[0] + b[2] * k, b[1] + b[3] * k + slack * L * 0.35],
    [b[0], b[1]],
  ];
  if (top !== null) { // the middle two points have at most three quarters of the say in how high the curve goes
    const lim = (top - 0.25 * Math.min(a[1], b[1])) / 0.75;
    p[1][1] = Math.max(p[1][1], Math.min(a[1], lim)); p[2][1] = Math.max(p[2][1], Math.min(b[1], lim));
  }
  const out = [], n = Math.max(8, Math.ceil(L * 3));
  for (let i = 0; i <= n; i++) {
    const t = i / n, q = 1 - t;
    out.push([0, 1].map((c) => q * q * q * p[0][c] + 3 * q * q * t * p[1][c] + 3 * q * t * t * p[2][c] + t * t * t * p[3][c]));
  }
  return out;
}

// ---- hoses
export const HOSE = {
  rubber: { name: 'Black rubber', f: () => (s) => shade([38, 38, 44], s * 0.85, 0.8, 0.4) },
  silicone: { name: 'Silicone', colour: true, f: (c) => (s) => (s >= 6 ? mix(c, [255, 255, 255], 0.6) : shade(c, s, 0.75)) },
  braided: {
    name: 'Braided steel', colour: true,
    f: (c) => (s, u, l, o) => {
      const k = (Math.floor(l / 1.5) + Math.floor((o + 1) * 1.5)) % 2;
      return k ? shade([176, 184, 196], s, 0.8, 0.8) : Math.floor(l / 1.5) % 4 === 0 ? shade(c, s, 0.7) : shade([112, 120, 134], s, 0.8, 0.6);
    },
  },
  copper: { name: 'Copper pipe', f: () => (s) => at(['#2a0f08', '#7a3418', '#b0572c', '#94441f', '#d8804a', '#f0a878', '#ffd9bc', '#ffffff'].map(hex), s / 7) },
  garden: { name: 'Garden hose', colour: true, f: (c) => (s, u, l, o) => (Math.abs(o) < 0.3 ? shade([232, 226, 160], s, 0.6) : shade(c, s, 0.7)) },
  lead: { name: 'Lead', colour: true, f: (c) => (s) => shade(c, s, 0.7, 0.5) },
};
export function hose(sh, a, b, o) {
  const H = HOSE[o.kind] || HOSE.rubber, r = o.r || 2.5, p = hang(a, b, o.slack, r + 4);
  sh.tube(p, r, H.f(hex(o.colour || '#2a62c8')), { tag: 3 });
  if (o.tape) {
    const i = Math.floor(p.length * 0.52);
    const n = Math.ceil(9 / (Math.hypot(p[Math.min(p.length - 1, i + 1)][0] - p[i][0], p[Math.min(p.length - 1, i + 1)][1] - p[i][1]) || 1));
    sh.tube(p.slice(i, i + n), r + 0.8, (s, u, l) => shade(Math.floor(l / 2.5) % 2 ? [172, 176, 182] : [146, 150, 158], s, 0.6), { tag: 3 });
  }
  if (!o.end) return;
  const F = finish(o.ends || 'steel');
  for (const q of [p, p.slice().reverse()]) {
    let l = 0, i = 1, i0 = 0;
    const want = o.end === 'clamp' ? 2.5 : 5, from = o.end === 'clamp' ? 3 : 0;
    for (; i < q.length && l < from + want; i++) {
      l += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
      if (l < from) i0 = i;
    }
    sh.tube(q.slice(i0, i), r + (o.end === 'clamp' ? 0.7 : 1.1), (s, u, x) => F(o.end === 'fitting' && Math.floor(x) === 2 ? s - 3 : s + 0.5, 0.5), { tag: 9, flat: true });
  }
}

// ---- lettering (3x5 pixel font — now includes '/' for LONG/TAIL!)
const FONT = {};
const GLYPHS = 'A:.#.#.#####.##.#|B:##.#.###.#.###.|C:.###..#..#...##|D:##.#.##.##.###.|E:####..##.#..###|F:####..##.#..#..|G:.###..#.##.#.##|H:#.##.#####.##.#|I:###.#..#..#.###|J:..#..#..##.#.#.|K:#.##.###.#.##.#|L:#..#..#..#..###|M:#.########.##.#|N:##.#.##.##.##.#|O:.#.#.##.##.#.#.|P:##.#.###.#..#..|Q:.#.#.##.###..##|R:##.#.###.#.##.#|S:.###...#...###.|T:###.#..#..#..#.|U:#.##.##.##.####|V:#.##.##.##.#.#.|W:#.##.########.#|X:#.##.#.#.#.##.#|Y:#.##.#.#..#..#.|Z:###..#.#.#..###|0:####.##.##.####|1:.#.##..#..#.###|2:##...#.#.#..###|3:##...#.#...###.|4:#.##.####..#..#|5:####..##...###.|6:.###..####.####|7:###..#.#..#..#.|8:####.#####.####|9:####.####..###.|!:.#..#..#.....#.|-:......###......|.:.............#.|\':.#..#.........|&:.#.#.#.#.#.#.##|/:..#..#.#.#..#..';
for (const q of GLYPHS.split('|')) FONT[q[0]] = q.slice(2).padEnd(15, '.');
export const cleanText = (t, n = 14) => String(t || '').toUpperCase().replace(/[^A-Z0-9 !.'&/-]/g, '').slice(0, n);
export const textWide = (t, z = 1, lean = 0) => Math.max(0, t.length * 4 * z - z) + Math.ceil(5 * z * lean);
export function letters(sh, t, x, y, ink, { z = 1, lean = 0, edge = null } = {}) {
  const F = typeof ink === 'function' ? ink : (() => { const c = hex(ink); return () => c; })();
  const dots = [];
  [...t].forEach((ch, i) => {
    const g = FONT[ch];
    if (!g) return;
    for (let k = 0; k < 15; k++) if (g[k] === '#') {
      for (let a = 0; a < z; a++) for (let b = 0; b < z; b++) {
        const yy = Math.floor(k / 3) * z + b;
        dots.push([x + i * 4 * z + (k % 3) * z + a + Math.round((5 * z - yy) * lean), y + yy, yy / (5 * z)]);
      }
    }
  });
  if (edge) {
    const e = hex(edge);
    for (const [a, b] of dots) for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) sh.put(a + p, b + q, e, 8);
  }
  for (const [a, b, v] of dots) sh.put(a, b, F(6 - Math.round(v * 3), a / sh.w, a, b), 8);
}

// ---- wear (early-exit + protects radiator fin core tag===5!)
export function wear(sh, o = {}, seed = 1) {
  if (!o || (!o.chips && !o.rust && !o.dust && !o.oil)) return;
  const { w, h } = sh, d = sh.d;
  const rough = (x, y, k, z) => blot(x, y, seed + k, z);
  const doC = !!o.chips, doR = !!o.rust, doD = !!o.dust, doO = !!o.oil;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x, i = j * 4, was = sh.tag[j] & 127, t = was === 12 ? 1 : was;
    if (!d[i + 3] || t === 8 || t === 10 || t === 11 || t === 13 || t === 3) continue;
    const c = [d[i], d[i + 1], d[i + 2]], lum = (c[0] + c[1] + c[2]) / 3;
    if (lum < 24) continue;
    let n = null;
    const isFin = t === 5;
    if (doC && t === 1 && rough(x, y, 1, 4) > 0.93 - o.chips * 0.32) {
      const edge = rough(x, y - 1, 1, 4) <= 0.93 - o.chips * 0.32;
      n = edge ? [214, 208, 196] : [104 + lum * 0.2, 98 + lum * 0.18, 92 + lum * 0.15];
    }
    if (doR && t !== 4) {
      const amt = isFin ? o.rust * 0.35 : o.rust;
      const r = rough(x, y, 2, 7) * 0.65 + rough(x, y, 3, 2.5) * 0.35, low = 0.12 * y / h;
      if (r + low > 1.02 - amt * 0.52) n = mix(n || c, noise(x, y, seed) > 0.5 ? [150, 72, 32] : [108, 52, 30], isFin ? 0.5 : 0.72);
    }
    if (doD) n = mix(n || c, [150, 128, 96], o.dust * (isFin ? 0.5 : 1) * (0.12 + 0.3 * rough(x, y, 4, 9)));
    if (doO && !isFin) {
      const col = Math.floor((x + (y >> 4) % 2) / 3);
      const from = Math.floor(h * (0.38 + 0.45 * noise(col, 1, seed)));
      const long = 8 + 34 * noise(col, 2, seed), q = (y - from) / long;
      const thin = q > 0.55 && x % 3 !== 1;
      if (noise(col, 3, seed) < o.oil * 0.42 && q > 0 && q < 1 && !thin) n = mix(n || c, [22, 16, 12], 0.66 - q * 0.3);
    }
    if (n) { d[i] = n[0]; d[i + 1] = n[1]; d[i + 2] = n[2]; }
  }
}
