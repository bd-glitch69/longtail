// LONG/TAIL scenery: warm Thai sunset riverbank, pre-rendered into tiling
// strips once (lazily), then blitted with parallax every frame.
// Plain ES module, no imports.

const PX = 8; // screen px per metre at factor 1
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const FLAGS = ['#ff3fa4', '#2fe0e6', '#ffe23a', '#ff8a1f'];
const SHIRTS = ['#ff3fa4', '#2fe0e6', '#ffe23a', '#ff8a1f', '#ffffff', '#e8342a', '#4a6aff', '#7ae04a', '#b06aff', '#ffb0d0'];
const SKINS = ['#e0a070', '#c88858', '#8a5a3a'];
const ROOFS = [
  ['#c25a2c', '#96401f'], ['#c9d0d4', '#8f9aa2'], ['#a8492a', '#7a3018'],
  ['#d8dde0', '#a3adb3'], ['#3a9a9a', '#2a7272'], ['#b5532a', '#8f3d20'],
];
const SIGN_BG = ['#ff3fa4', '#2fe0e6', '#ffe23a', '#fff2d8', '#ff8a1f', '#e8342a'];

const HILL_H = 70, TREE_H = 46, BANK_H = 72, GROUND = 6, REFL_H = 12, FG_H = 16;
const HILL_TW = 512, TREE_TW = 512, BANK_TW = 1024, CLOUD_TW = 512, RIP_TW = 512, FG_TW = 720;

let L = null;   // scenery layer cache
let FG = null;  // foreground cache

function int(v) { return Math.floor(v); }

function rngMake(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(a, b) {
  let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w | 0);
  c.height = Math.max(1, h | 0);
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

// Vertical banded gradient with short ordered-dither transitions.
function ditherBands(g, x, y, w, h, cols) {
  if (h < 1) return;
  const [pc, pg] = mk(4, h);
  const n = cols.length - 1;
  for (let r = 0; r < h; r++) {
    const f = h > 1 ? r / (h - 1) : 0;
    const i = Math.min(n - 1, int(f * n));
    const fr = (f * n - i - 0.25) / 0.5;
    for (let c = 0; c < 4; c++) {
      const th = (BAYER[(r & 3) * 4 + c] + 0.5) / 16;
      pg.fillStyle = fr > th ? cols[i + 1] : cols[i];
      pg.fillRect(c, r, 1, 1);
    }
  }
  g.save();
  g.translate(x, y);
  g.fillStyle = g.createPattern(pc, 'repeat');
  g.fillRect(0, 0, w, h);
  g.restore();
}

function disc(g, cx, cy, r, col, dither) {
  g.fillStyle = col;
  for (let dy = -r; dy <= r; dy++) {
    const hw = int(Math.sqrt(r * r - dy * dy));
    if (!dither) { g.fillRect(cx - hw, cy + dy, hw * 2 + 1, 1); continue; }
    for (let dx = -hw; dx <= hw; dx++) if (((dx + dy) & 1) === 0) g.fillRect(cx + dx, cy + dy, 1, 1);
  }
}

// ---------------------------------------------------------------- sky
function buildSky(W, wy, sunX, sunY) {
  const [c, g] = mk(W, wy);
  const cols = ['#24104e', '#3d1466', '#6a1a78', '#a02278', '#d6306a', '#f2534a', '#fb7f34', '#ffab30', '#ffd23e', '#ffe98a'];
  const gh = Math.max(8, wy - 14);
  g.fillStyle = cols[cols.length - 1];
  g.fillRect(0, 0, W, wy);
  ditherBands(g, 0, 0, W, gh, cols);
  // sun
  const r = 20;
  disc(g, sunX, sunY, r + 7, '#ffd95a', true);
  disc(g, sunX, sunY, r + 2, '#ffe070', false);
  disc(g, sunX, sunY, r, '#fff5b8', false);
  g.fillStyle = '#ffc04a';
  const slits = [5, 9, 12, 15, 17];
  for (let i = 0; i < slits.length; i++) {
    const dy = slits[i];
    const hw = int(Math.sqrt(r * r - dy * dy));
    g.fillRect(sunX - hw, sunY + dy, hw * 2 + 1, 1);
  }
  return c;
}

function buildClouds(wy) {
  const [c, g] = mk(CLOUD_TW, wy);
  const rng = rngMake(7711);
  const cc = ['#5a1f78', '#8f2a7e', '#cf456c', '#ff8c4a'];
  const prof = [0.45, 0.8, 1, 0.7];
  const rect = (x, y, w, h) => { g.fillRect(x, y, w, h); g.fillRect(x - CLOUD_TW, y, w, h); g.fillRect(x + CLOUD_TW, y, w, h); };
  for (let i = 0; i < 6; i++) {
    const cx = int(i * (CLOUD_TW / 6) + rng() * 50);
    const cy = int(6 + rng() * Math.max(4, wy - 70));
    const w = 30 + int(rng() * 50);
    for (let k = 0; k < 4; k++) {
      const ww = int(w * prof[k]);
      g.fillStyle = cc[k];
      rect(cx - (ww >> 1) + int((rng() - 0.5) * 10), cy + k * 2, ww, 2);
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = int(rng() * CLOUD_TW), y = int(wy - 66 + rng() * 22), w = 30 + int(rng() * 60);
    g.fillStyle = '#ff6f56'; rect(x, y, w, 1);
    g.fillStyle = '#ffd596'; rect(x + 4, y + 1, w - 10, 1);
  }
  return c;
}

// ---------------------------------------------------------------- hills
function buildHills() {
  const [c, g] = mk(HILL_TW, HILL_H);
  const rng = rngMake(1203);
  const body = ['#8457a6', '#59418f'], rim = ['#c47aa6', '#8f5ea6'];
  for (let layer = 0; layer < 2; layer++) {
    const ks = [];
    const n = layer ? 8 : 6;
    for (let i = 0; i < n; i++) {
      ks.push(rng() * HILL_TW, 9 + rng() * (layer ? 20 : 30), (layer ? 22 : 34) + rng() * (layer ? 22 : 30), 2 + rng() * 2.5);
    }
    const ph = rng() * 6;
    for (let x = 0; x < HILL_TW; x++) {
      let v = (layer ? 12 : 18) + 4 * Math.sin((x / HILL_TW) * Math.PI * 2 * 3 + ph);
      for (let k = 0; k < ks.length; k += 4) {
        let d = Math.abs(x - ks[k]);
        if (d > HILL_TW / 2) d = HILL_TW - d;
        if (d < ks[k + 1]) v = Math.max(v, ks[k + 2] * (1 - Math.pow(d / ks[k + 1], ks[k + 3])));
      }
      v = Math.min(HILL_H, int(v) + (hash2(x >> 1, layer + 3) & 1));
      g.fillStyle = body[layer];
      g.fillRect(x, HILL_H - v, 1, v);
      g.fillStyle = rim[layer];
      g.fillRect(x, HILL_H - v, 1, 1);
      if ((hash2(x, 91 + layer) % 7) === 0) g.fillRect(x, HILL_H - v + 2 + (hash2(x, 5) % 6), 1, 1);
    }
  }
  return c;
}

// ---------------------------------------------------------------- palms
function palm(g, x, base, hh, lean, rng, sil, fl) {
  let tx = x;
  for (let i = 0; i < hh; i++) {
    const u = i / hh;
    tx = x + Math.round(lean * u * u);
    g.fillStyle = sil || ((i % 3) === 0 ? '#9a6a3c' : '#5e3c22');
    g.fillRect(tx, base - i - 1, sil ? 1 : 2, 1);
  }
  const cx = tx + (sil ? 0 : 1), cy = base - hh;
  const n = sil ? 6 : 8;
  for (let k = 0; k < n; k++) {
    const a = -Math.PI * (0.02 + (k / (n - 1)) * 0.96) + (rng() - 0.5) * 0.3;
    const len = fl + int(rng() * (fl * 0.6));
    const ca = Math.cos(a), sa = Math.sin(a);
    g.fillStyle = sil || ((k & 1) ? '#3a8a2c' : '#1d5a28');
    for (let s = 0; s <= len; s++) {
      const fx = Math.round(cx + ca * s), fy = Math.round(cy + sa * s * 0.7 + s * s * (0.5 / fl));
      g.fillRect(fx, fy, sil ? 1 : 2, 1);
    }
  }
  if (!sil) {
    g.fillStyle = '#3a2214'; g.fillRect(cx - 1, cy + 1, 2, 2);
    g.fillStyle = '#ffb84a'; g.fillRect(cx - 2, cy - 1, 2, 1);
  }
}

// ---------------------------------------------------------------- treeline
function buildTrees() {
  const [c, g] = mk(TREE_TW, TREE_H);
  const rng = rngMake(4242);
  const hs = new Float32Array(TREE_TW);
  const k = (Math.PI * 2) / TREE_TW;
  for (let x = 0; x < TREE_TW; x++) hs[x] = 19 + 4 * Math.sin(x * k * 2 + 1) + 3 * Math.sin(x * k * 7 + 2) + 2 * Math.sin(x * k * 19);
  for (let i = 0; i < 60; i++) {
    const cx = int(rng() * TREE_TW), r = 4 + int(rng() * 6), b = 14 + rng() * 10;
    for (let dx = -r; dx <= r; dx++) {
      const x = (cx + dx + TREE_TW) % TREE_TW;
      hs[x] = Math.max(hs[x], b + Math.sqrt(r * r - dx * dx));
    }
  }
  const sil = '#17283a';
  for (let x = 0; x < TREE_TW; x++) {
    const v = Math.min(TREE_H, int(hs[x]));
    g.fillStyle = sil; g.fillRect(x, TREE_H - v, 1, v);
    g.fillStyle = '#3a4a4e'; g.fillRect(x, TREE_H - v, 1, 1);
    if ((hash2(x, 17) % 5) === 0) { g.fillStyle = '#213a40'; g.fillRect(x, TREE_H - v + 2 + (hash2(x, 9) % 8), 2, 1); }
  }
  for (let i = 0; i < 9; i++) {
    const x = 12 + int(rng() * (TREE_TW - 24));
    palm(g, x, TREE_H - int(hs[x]) + 3, 9 + int(rng() * 6), (rng() - 0.5) * 6, rng, sil, 4);
  }
  return c;
}

// ---------------------------------------------------------------- bank
function roofCols(rng, w) {
  const cols = new Array(w);
  let m = int(rng() * ROOFS.length), left = 0;
  for (let i = 0; i < w; i++) {
    if (left-- <= 0) { m = int(rng() * ROOFS.length); left = 3 + int(rng() * 6); }
    cols[i] = ROOFS[m][i & 1];
  }
  return cols;
}

function signBoard(g, rng, x, y, w, h) {
  const bg = SIGN_BG[int(rng() * SIGN_BG.length)];
  g.fillStyle = '#3a1a2a'; g.fillRect(x, y, w, h);
  g.fillStyle = bg; g.fillRect(x + 1, y + 1, w - 2, h - 2);
  const dark = bg === '#e8342a' || bg === '#ff3fa4';
  g.fillStyle = dark ? '#fff6d0' : '#3a1050';
  for (let row = y + 2; row < y + h - 2; row += 3) {
    for (let gx = x + 5; gx < x + w - 2;) {
      const gw = 1 + int(rng() * 2);
      g.fillRect(gx, row + int(rng() * 2), gw, 1 + int(rng() * 2));
      gx += gw + 1 + int(rng() * 2);
    }
  }
  g.fillStyle = dark ? '#ffe23a' : '#e8342a';
  g.fillRect(x + 2, y + 2, 2, 2);
}

function person(g, x, fy, shirt, skin, up) {
  g.fillStyle = '#2a1c2a'; g.fillRect(x, fy - 2, 2, 2);
  g.fillStyle = shirt; g.fillRect(x, fy - 5 - up, 2, 3 + up);
  g.fillStyle = skin; g.fillRect(x, fy - 7 - up, 2, 2);
  if (up) { g.fillRect(x - 1, fy - 8 - up, 1, 3); g.fillRect(x + 2, fy - 8 - up, 1, 3); }
  g.fillStyle = '#1a1014'; g.fillRect(x, fy - 8 - up, 2, 1);
}

/** What the bank tile has standing on it, written down as it is painted, for the ears (src/riverecho.js): [kind, left, right, foot, top], in the bank's own pixels, foot and top above the ground. The bank goes past at
 *  0.6 of eight pixels to a metre and is painted to that same size (a man on it is 8 pixels tall), so 4.8 of its pixels are a metre, and pixel MID is straight across the river from metre 0. */
export const BANK = { things: [], width: BANK_TW, perM: PX * 0.6, mid: 240, ground: GROUND };
const stands = (kind, a, b, foot, top) => { BANK.things.push([kind, a, b, foot, top]); };
const LIT = []; // lit windows and open workshop fronts on the bank tile, for the night pass
function buildBank() {
  LIT.length = 0; BANK.things.length = 0;
  const TW = BANK_TW, BH = BANK_H, gy = BH - GROUND;
  const [c, g] = mk(TW, BH);
  const rng = rngMake(90210);

  // palms behind everything
  for (let i = 0; i < 16; i++) {
    palm(g, 16 + int(rng() * (TW - 32)), gy, 24 + int(rng() * 16), (rng() - 0.5) * 16, rng, null, 8);
  }

  const boats = [];
  const centres = [];
  let temples = 0;

  function house(x, w) {
    const stH = 5 + int(rng() * 3), bodyH = 10 + int(rng() * 5), top = gy - stH - bodyH; stands('house', x, x + w, stH, stH + bodyH);
    g.fillStyle = '#2c1c16';
    for (let sx = x + 1; sx < x + w - 1; sx += 5) g.fillRect(sx, gy - stH, 1, stH);
    g.fillRect(x + w - 2, gy - stH, 1, stH);
    g.fillStyle = ['#9a6236', '#7d5a3a', '#3d8f8a', '#c9a26a', '#b84a3a', '#d87a9a'][int(rng() * 6)];
    g.fillRect(x, top, w, bodyH);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    for (let r = top + 2; r < top + bodyH; r += 3) g.fillRect(x, r, w, 1);
    g.fillRect(x + w - 4, top, 4, bodyH);
    g.fillStyle = '#3a2418'; g.fillRect(x - 1, gy - stH - 1, w + 2, 1);
    for (let wx = x + 3; wx < x + w - 6; wx += 8) {
      const lit = rng() < 0.6;
      g.fillStyle = lit ? '#ffd76a' : '#2a1a26'; g.fillRect(wx, top + 3, 4, 4);
      if (lit) { g.fillStyle = '#ff9a3a'; g.fillRect(wx, top + 6, 4, 1); LIT.push([wx, top + 3, 4, 4]); }
      g.fillStyle = '#3a2418'; g.fillRect(wx + 2, top + 3, 1, 4);
    }
    // ladder
    g.fillStyle = '#4a3020';
    g.fillRect(x + 2, gy - stH, 1, stH); g.fillRect(x + 4, gy - stH, 1, stH);
    // gabled corrugated roof
    const rh = 5 + int(rng() * 3), rx = x - 2, rw = w + 4, cols = roofCols(rng, rw);
    for (let i = 0; i < rw; i++) {
      const inset = Math.max(0, rh - 1 - i, rh - 1 - (rw - 1 - i));
      g.fillStyle = cols[i];
      g.fillRect(rx + i, top - rh + inset, 1, rh - inset);
    }
    g.fillStyle = 'rgba(255,232,170,0.7)';
    if (rw - 2 * (rh - 1) > 0) g.fillRect(rx + rh - 1, top - rh, rw - 2 * (rh - 1), 1);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, top, w, 1);
    centres.push(x + w / 2);
  }

  function workshop(x, w) {
    const h = 12 + int(rng() * 4), top = gy - h; stands('shed', x, x + w, 0, h);
    g.fillStyle = '#241622'; g.fillRect(x, top, w, h);
    g.fillStyle = '#3a2430'; g.fillRect(x + 2, top + 2, w - 4, 3);
    g.fillStyle = '#ffb84a'; g.fillRect(x + int(w * 0.3), top + 3, 2, 2);
    g.fillStyle = '#ffe9a0'; g.fillRect(x + int(w * 0.3), top + 3, 1, 1); LIT.push([x + 2, top + 5, w - 4, h - 6, 1]);
    // boat on trestles inside
    const bw = int(w * 0.5), bx = x + int(w * 0.35);
    g.fillStyle = '#a8642c'; g.fillRect(bx, gy - 6, bw, 2);
    g.fillStyle = FLAGS[int(rng() * 4)]; g.fillRect(bx, gy - 6, bw, 1);
    g.fillStyle = '#5a3a22'; g.fillRect(bx + 2, gy - 4, 1, 4); g.fillRect(bx + bw - 3, gy - 4, 1, 4);
    g.fillStyle = '#8a9298'; g.fillRect(bx - 5, gy - 4, 4, 3);
    g.fillStyle = '#5a3a22';
    g.fillRect(x, top, 1, h); g.fillRect(x + w - 1, top, 1, h); g.fillRect(x + (w >> 1), top, 1, 5);
    // single-pitch corrugated roof
    const slope = (rng() < 0.5 ? 1 : -1) * 0.1, cols = roofCols(rng, w + 6);
    for (let i = 0; i < w + 6; i++) {
      const yy = top - 3 - int((slope > 0 ? i : w + 5 - i) * Math.abs(slope));
      g.fillStyle = cols[i]; g.fillRect(x - 3 + i, yy, 1, 3);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x - 3 + i, yy + 3, 1, 1);
    }
    // oil drums
    const nd = 2 + int(rng() * 2);
    for (let i = 0; i < nd; i++) {
      const dx = x + w - 5 - i * 4;
      g.fillStyle = ['#2fb8d8', '#e23e3e', '#ffd23a', '#3a6adf'][int(rng() * 4)];
      g.fillRect(dx, gy - 4, 3, 4);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(dx, gy - 3, 3, 1);
    }
    if (rng() < 0.7) signBoard(g, rng, x + 3 + int(rng() * 6), top - 12, 14 + int(rng() * 8), 7);
    centres.push(x + w / 2);
  }

  function temple(x) {
    const w = 26, h = 10, top = gy - h; stands('temple', x, x + w, 0, h + 8); stands('chedi', x + w + 4, x + w + 18, 0, 19);
    g.fillStyle = '#f4e4c4'; g.fillRect(x, top, w, h);
    g.fillStyle = '#d8b88a';
    for (let px = x + 2; px < x + w; px += 5) g.fillRect(px, top, 1, h);
    g.fillStyle = '#7a1f1f'; g.fillRect(x + (w >> 1) - 2, top + 3, 4, 7);
    g.fillStyle = '#ffcf3a'; g.fillRect(x + (w >> 1) - 2, top + 3, 4, 1); g.fillRect(x - 1, gy - 1, w + 2, 1);
    for (let k = 0; k < 3; k++) {
      const tw = w + 8 - k * 8, cx = x + (w >> 1), by = top - k * 5, rows = 6;
      for (let r = 0; r < rows; r++) {
        const half = Math.max(1, int((tw / 2) * (1 - r / rows)));
        g.fillStyle = r === 0 ? '#ffcf3a' : (r === 2 ? '#2f8a4a' : '#e0492a');
        g.fillRect(cx - half, by - r - 1, half * 2, 1);
        g.fillStyle = '#ffcf3a';
        g.fillRect(cx - half, by - r - 1, 1, 1); g.fillRect(cx + half - 1, by - r - 1, 1, 1);
      }
      g.fillStyle = '#ffcf3a';
      g.fillRect(cx - (tw >> 1) - 1, by - 3, 1, 2); g.fillRect(cx + (tw >> 1), by - 3, 1, 2);
    }
    g.fillStyle = '#ffe98a'; g.fillRect(x + (w >> 1), top - 22, 1, 5);
    // chedi
    const cx = x + w + 11;
    let y = gy;
    g.fillStyle = '#f4e4c4'; g.fillRect(cx - 7, y - 2, 15, 2);
    g.fillStyle = '#e0c898'; g.fillRect(cx - 6, y - 4, 13, 2);
    y -= 4;
    const ws = [11, 11, 9, 9, 9, 7, 7, 7, 5, 5, 5, 3, 3, 3, 3];
    for (let i = 0; i < ws.length; i++) {
      y--;
      const hw = ws[i] >> 1;
      g.fillStyle = '#ffc93a'; g.fillRect(cx - hw, y, ws[i], 1);
      g.fillStyle = '#d8882a'; g.fillRect(cx + 1, y, hw, 1);
      g.fillStyle = '#fff2a0'; g.fillRect(cx - hw, y, 1, 1);
    }
    g.fillStyle = '#ffc93a'; g.fillRect(cx, y - 10, 1, 10); g.fillRect(cx - 1, y - 3, 3, 1); g.fillRect(cx - 1, y - 6, 3, 1);
    centres.push(x + 20);
    temples++;
  }

  // walk along the bank placing things
  let x = 8;
  while (x < TW - 70) {
    const r = rng();
    if (temples < 2 && ((r >= 0.38 && r < 0.45) || (temples === 0 && x > 420))) { temple(x + 4); x += 60; }
    else if (r < 0.24) { const w = 22 + int(rng() * 14); house(x + 2, w); x += w + 8 + int(rng() * 10); }
    else if (r < 0.38) { const w = 34 + int(rng() * 16); workshop(x + 3, w); x += w + 10; }
    else if (r < 0.6) {
      const n = 1 + int(rng() * 3);
      stands('palms', x, x + 8 + n * 7, 0, 34); for (let i = 0; i < n; i++) palm(g, x + 4 + i * 7, gy, 26 + int(rng() * 16), (rng() - 0.5) * 20, rng, null, 9);
      x += 12 + n * 6;
    } else if (r < 0.72) {
      const w = 18 + int(rng() * 10), h = 8 + int(rng() * 3), ph = 8 + int(rng() * 8);
      g.fillStyle = '#3a2418'; g.fillRect(x + 3, gy - ph, 1, ph); g.fillRect(x + w - 2, gy - ph, 1, ph);
      signBoard(g, rng, x + 1, gy - ph - h, w, h); stands('sign', x + 1, x + 1 + w, ph, ph + h);
      x += w + 6;
    } else if (r < 0.88) { const w = 34 + int(rng() * 10); boats.push(x, w, rng() < 0.5 ? 1 : -1, int(rng() * 4)); x += w + 8; }
    else x += 10 + int(rng() * 20);
  }

  // bunting runs
  for (let i = 0; i < 11; i++) {
    const x0 = 6 + int(rng() * (TW - 110)), len = 40 + int(rng() * 50), x1 = x0 + len;
    const h0 = 20 + int(rng() * 12), h1 = 20 + int(rng() * 12);
    g.fillStyle = '#3a2a2a'; g.fillRect(x0, gy - h0, 1, h0); g.fillRect(x1, gy - h1, 1, h1);
    const strings = rng() < 0.4 ? 2 : 1;
    for (let s = 0; s < strings; s++) {
      const sag = 1 + rng() * 1.5 + s * 1.5, ci = int(rng() * 4);
      for (let j = 0; j <= len; j++) {
        const u = j / len;
        const yy = Math.round(gy - h0 + s * 5 + (h0 - h1) * u + sag * 4 * u * (1 - u));
        g.fillStyle = '#3a2230'; g.fillRect(x0 + j, yy, 1, 1);
        if (j % 4 === 1) {
          g.fillStyle = FLAGS[(ci + (j >> 2)) % 4];
          g.fillRect(x0 + j - 1, yy + 1, 3, 2); g.fillRect(x0 + j, yy + 3, 1, 1);
        }
      }
    }
  }

  // ground
  g.fillStyle = '#8a5a34'; g.fillRect(0, gy, TW, GROUND);
  g.fillStyle = '#d0904c'; g.fillRect(0, gy, TW, 1);
  g.fillStyle = '#6b4228'; g.fillRect(0, gy + 3, TW, 2);
  g.fillStyle = '#2a1c1c'; g.fillRect(0, BH - 1, TW, 1);
  for (let i = 0; i < 150; i++) {
    const tx = int(rng() * TW);
    g.fillStyle = rng() < 0.5 ? '#3f7a2a' : '#2a5a26';
    g.fillRect(tx, gy - 1 + int(rng() * 2), 2 + int(rng() * 3), 1);
    if (rng() < 0.3) { g.fillStyle = '#5a3820'; g.fillRect(int(rng() * TW), gy + 2 + int(rng() * 3), 2, 1); }
  }

  // parked longtail boats
  for (let i = 0; i < boats.length; i += 4) {
    const bx = boats[i], w = boats[i + 1], dir = boats[i + 2], ci = boats[i + 3], by = BH - 2; stands('boat', bx + 4, bx + w - 4, -4, -1);
    g.fillStyle = '#7a4420'; g.fillRect(bx + 4, by - 3, w - 8, 3);
    g.fillStyle = FLAGS[ci]; g.fillRect(bx + 4, by - 3, w - 8, 1);
    g.fillStyle = '#4a2814'; g.fillRect(bx + 5, by - 1, w - 10, 1);
    const bowX = dir > 0 ? bx + w - 5 : bx + 3, sternX = dir > 0 ? bx + 4 : bx + w - 8;
    for (let k = 0; k < 8; k++) {
      g.fillStyle = k > 5 ? FLAGS[(ci + 1) % 4] : '#8a4e24';
      g.fillRect(bowX + dir * k, by - 3 - int((k * k) / 6), 2, 2);
    }
    const tipX = bowX + dir * 7, tipY = by - 3 - 8;
    g.fillStyle = '#ff3fa4'; g.fillRect(tipX, tipY + 2, 1, 3);
    g.fillStyle = '#ffe23a'; g.fillRect(tipX + dir, tipY + 3, 1, 3);
    g.fillStyle = '#7ae04a'; g.fillRect(tipX - dir, tipY + 3, 1, 2);
    g.fillStyle = '#6a7278'; g.fillRect(sternX, by - 6, 4, 3);
    g.fillStyle = '#2a2a30'; g.fillRect(sternX + 1, by - 7, 2, 1);
    g.fillStyle = '#b8c0c4';
    for (let k = 0; k < 12; k++) g.fillRect(sternX + (dir > 0 ? 0 : 3) - dir * k, by - 6 - int(k / 3), 1, 1);
    if (rng() < 0.5) {
      const cx = bx + (w >> 1) - 6;
      g.fillStyle = '#3a2418'; g.fillRect(cx, by - 8, 1, 5); g.fillRect(cx + 11, by - 8, 1, 5);
      g.fillStyle = FLAGS[(ci + 2) % 4]; g.fillRect(cx - 1, by - 9, 14, 1);
      g.fillStyle = '#fff2d8'; g.fillRect(cx, by - 10, 12, 1);
    }
  }

  // reflection strip (taken before the crowd, silhouettes only)
  const [rc, rg] = mk(TW, REFL_H);
  rg.save(); rg.scale(1, -1); rg.drawImage(c, 0, -BH); rg.restore();
  rg.globalCompositeOperation = 'source-in';
  rg.fillStyle = '#0a2a24'; rg.fillRect(0, 0, TW, REFL_H);
  rg.globalCompositeOperation = 'source-over';
  rg.clearRect(0, 5, TW, 1); rg.clearRect(0, 8, TW, 1); rg.clearRect(0, 10, TW, 2);

  // the same bank with nobody on it (the workshop's stretch of river)
  const [quiet, qg] = mk(TW, BH); qg.drawImage(c, 0, 0);

  // crowd
  if (centres.length === 0) centres.push(TW / 2);
  const anim = [];
  for (let i = 0; i < 250; i++) {
    let px = rng() < 0.75 ? centres[int(rng() * centres.length)] + (rng() - 0.5) * 70 : rng() * TW;
    px = Math.max(2, Math.min(TW - 6, int(px)));
    const fy = gy + 2 + (rng() < 0.5 ? 0 : 2);
    const shirt = SHIRTS[int(rng() * SHIRTS.length)], skin = SKINS[int(rng() * SKINS.length)];
    const a = rng();
    if (a < 0.4) { anim.push({ x: px, y: fy, c: shirt, s: skin, ph: rng() * 6.28, sp: 5 + rng() * 6 }); continue; }
    person(g, px, fy, shirt, skin, 0);
    if (a > 0.86) {
      g.fillStyle = '#2a1c2a'; g.fillRect(px + 2, fy - 11, 1, 6);
      g.fillStyle = FLAGS[int(rng() * 4)];
      g.fillRect(px - 1, fy - 11, 7, 1); g.fillRect(px, fy - 12, 5, 1); g.fillRect(px + 1, fy - 13, 3, 1);
      g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(px + 1, fy - 12, 1, 1);
    }
  }
  return { bank: c, quiet, refl: rc, anim };
}

// ---------------------------------------------------------------- water
function buildWater(W, wh) {
  const [c, g] = mk(W, wh);
  ditherBands(g, 0, 0, W, wh, ['#0d3a30', '#11493a', '#165640', '#1b5f42', '#22663f', '#2b6a3a', '#346a33', '#3c682e']);
  g.fillStyle = '#0a2c26'; g.fillRect(0, 0, W, 2);
  g.fillStyle = 'rgba(8,36,32,0.6)'; g.fillRect(0, 2, W, 2);
  return c;
}

function buildRipples(wh, seed) {
  const [c, g] = mk(RIP_TW, wh);
  const rng = rngMake(seed);
  const n = Math.max(20, int(wh * 0.95));
  for (let i = 0; i < n; i++) {
    const d = Math.pow(rng(), 1.2), y = int(d * (wh - 1)), x = int(rng() * RIP_TW);
    const len = 3 + int(d * 16 + rng() * 7);
    g.fillStyle = rng() < 0.3 ? '#0b332a' : (d < 0.3 ? '#2f7a5a' : (rng() < 0.2 ? '#6a9a4a' : '#4a8a4c'));
    g.fillRect(x, y, len, 1); g.fillRect(x - RIP_TW, y, len, 1);
  }
  return c;
}

// ---------------------------------------------------------------- foreground
function buildFg() {
  const [c, g] = mk(FG_TW, FG_H);
  const rng = rngMake(555);
  const kinds = [0, 1, 0, 2, 1, 0, 1, 0];
  for (let i = 0; i < kinds.length; i++) {
    const x = int(i * (FG_TW / kinds.length) + 10 + rng() * 40), kind = kinds[i];
    if (kind === 0) { // reeds
      const n = 5 + int(rng() * 5);
      for (let b = 0; b < n; b++) {
        const bx = x + int(rng() * 14), hh = 5 + int(rng() * 9), lean = (rng() - 0.5) * 6;
        g.fillStyle = rng() < 0.3 ? '#16352a' : '#0a1c1a';
        for (let k = 0; k < hh; k++) g.fillRect(bx + Math.round(lean * (k / hh) * (k / hh)), FG_H - 1 - k, 1, 1);
        if (rng() < 0.3) { g.fillStyle = '#3a2618'; g.fillRect(bx + Math.round(lean), FG_H - hh - 1, 1, 2); }
      }
      g.fillStyle = '#0a1c1a'; g.fillRect(x - 2, FG_H - 1, 18, 1);
    } else if (kind === 1) { // lotus leaves
      const n = 1 + int(rng() * 3);
      for (let b = 0; b < n; b++) {
        const lx = x + b * 11 + int(rng() * 3), ly = FG_H - 2 - int(rng() * 2);
        g.fillStyle = '#0d3324'; g.fillRect(lx, ly, 9, 2); g.fillRect(lx + 1, ly - 1, 7, 1);
        g.fillStyle = '#1f5a3a'; g.fillRect(lx + 2, ly - 1, 3, 1);
        if (rng() < 0.5) {
          g.fillStyle = '#0d3324'; g.fillRect(lx + 5, ly - 3, 1, 2);
          g.fillStyle = '#ff6fb0'; g.fillRect(lx + 4, ly - 5, 3, 2);
          g.fillStyle = '#ffd0e0'; g.fillRect(lx + 5, ly - 6, 1, 1);
        }
      }
    } else { // mooring post
      g.fillStyle = '#17100f'; g.fillRect(x, 3, 3, FG_H - 3);
      g.fillStyle = '#33221a'; g.fillRect(x, 3, 1, FG_H - 3); g.fillRect(x, 2, 3, 1);
      g.fillStyle = '#7a6238'; g.fillRect(x, 7, 3, 1); g.fillRect(x, 9, 3, 1);
      g.fillStyle = '#0a1c1a'; g.fillRect(x - 3, FG_H - 1, 9, 1);
    }
  }
  return c;
}

// ---------------------------------------------------------------- build / draw
function build(W, H, wy) {
  if (typeof document === 'undefined') return null;
  try {
    const wh = Math.max(1, H - wy);
    const sunX = int(W * 0.66), sunY = wy - 42;
    const b = buildBank();
    return {
      W, H, wy, sunX,
      sky: buildSky(W, wy, sunX, sunY),
      clouds: buildClouds(wy),
      hills: buildHills(),
      trees: buildTrees(),
      bank: b.bank, quiet: b.quiet, refl: b.refl, anim: b.anim,
      water: buildWater(W, wh),
      ripA: buildRipples(wh, 31337),
      ripB: buildRipples(wh, 80085),
    };
  } catch (e) {
    return null;
  }
}

function tile(ctx, img, off, y, W) {
  const tw = img.width;
  let x = -int(((off % tw) + tw) % tw);
  for (; x < W; x += tw) ctx.drawImage(img, x, y);
}

export function drawScenery(ctx, W, H, camX, t, waterY, quiet = false) { // quiet: nobody on the bank
  W = W | 0; H = H | 0;
  if (!ctx || W <= 0 || H <= 0) return;
  if (!isFinite(camX)) camX = 0;
  if (!isFinite(t)) t = 0;
  let wy = isFinite(waterY) ? Math.round(waterY) : int(H * 0.44);
  wy = Math.max(16, Math.min(H - 1, wy));
  if (!L || L.W !== W || L.H !== H || L.wy !== wy) L = build(W, H, wy);
  if (!L) {
    ctx.fillStyle = '#d6306a'; ctx.fillRect(0, 0, W, wy);
    ctx.fillStyle = '#1b5f42'; ctx.fillRect(0, wy, W, H - wy);
    return;
  }
  const cam = camX * PX;

  ctx.drawImage(L.sky, 0, 0);
  tile(ctx, L.clouds, cam * 0.02 + t * 1.5, 0, W);
  tile(ctx, L.hills, cam * 0.05, wy - HILL_H, W);
  tile(ctx, L.trees, cam * 0.15, wy - TREE_H, W);

  const bOff = int((((cam * 0.6) % BANK_TW) + BANK_TW) % BANK_TW);
  const bankY = wy - BANK_H;
  for (let x = -bOff; x < W; x += BANK_TW) ctx.drawImage(quiet ? L.quiet : L.bank, x, bankY);

  // cheering spectators
  const anim = quiet ? [] : L.anim;
  for (let i = 0; i < anim.length; i++) {
    const p = anim[i];
    let sx = p.x - bOff;
    if (sx < -4) sx += BANK_TW;
    if (sx >= W + 2) continue;
    person(ctx, sx, bankY + p.y, p.c, p.s, Math.sin(t * p.sp + p.ph) > 0.1 ? 1 : 0);
  }

  // river
  ctx.drawImage(L.water, 0, wy);
  ctx.globalAlpha = 0.85;
  for (let s = 0; s < 3; s++) {
    const dx = Math.round(Math.sin(t * 2.2 + s * 1.7));
    for (let x = -bOff; x < W; x += BANK_TW) ctx.drawImage(L.refl, 0, s * 4, BANK_TW, 4, x + dx, wy + s * 4, BANK_TW, 4);
  }

  // sun glitter column
  const gx = L.sunX, wh = H - wy, gEnd = wy + int(wh * 0.8);
  for (let y = wy + 1, i = 0; y < gEnd; y += 2, i++) {
    const d = (y - wy) / wh;
    const h = hash2(i, int(t * 5 + i * 0.61));
    if ((h & 7) < 2 + d * 4) continue;
    const half = int(3 + ((h >>> 3) % 7) + d * 10);
    const jit = ((h >>> 8) % 9) - 4;
    ctx.globalAlpha = 0.7 - d * 0.55;
    ctx.fillStyle = ((h >>> 12) & 1) ? '#ffd45a' : '#ff9d3c';
    ctx.fillRect(gx - half + jit, y, half * 2 - ((h >>> 14) % 4), 1);
    if ((h >>> 16) % 3 === 0) { ctx.fillStyle = '#fff3b0'; ctx.fillRect(gx - 2 + jit, y, 4, 1); }
  }

  // ripple streaks
  ctx.globalAlpha = 0.55;
  tile(ctx, L.ripA, cam * 0.8, wy, W);
  ctx.globalAlpha = 0.28 + 0.22 * Math.sin(t * 2.3);
  tile(ctx, L.ripB, cam * 0.8 + t * 4, wy, W);
  ctx.globalAlpha = 1;
}

export function drawForeground(ctx, W, H, camX, t) {
  W = W | 0; H = H | 0;
  if (!ctx || W <= 0 || H <= 0 || typeof document === 'undefined') return;
  if (!isFinite(camX)) camX = 0;
  if (!FG) {
    try { FG = buildFg(); } catch (e) { return; }
  }
  tile(ctx, FG, camX * PX * 1.4, H - FG_H, W);
}

/** Night pass: the windows and workshop fronts that were lit in the bank art, drawn as light (additive),
 *  each with a short reflection on the water. Call after the scene has been darkened. */
export function drawNightLights(ctx, W, camX, t, waterY, alpha) {
  const cam = camX * PX, bOff = int((((cam * 0.6) % BANK_TW) + BANK_TW) % BANK_TW), bankY = waterY - BANK_H;
  for (let i = 0; i < LIT.length; i++) {
    const L = LIT[i];
    for (let x0 = -bOff; x0 < W; x0 += BANK_TW) {
      const x = x0 + L[0]; if (x < -L[2] - 4 || x > W + 4) continue;
      const y = bankY + L[1], fl = 0.85 + 0.15 * Math.sin(t * 3 + i * 1.7);
      if (L[4]) { ctx.globalAlpha = alpha * 0.45 * fl; ctx.fillStyle = '#ff9c3c'; ctx.fillRect(x, y, L[2], L[3]); ctx.globalAlpha = alpha * 0.12; ctx.fillRect(x - 2, y + L[3], L[2] + 4, 3); }
      else { ctx.globalAlpha = alpha * 0.9 * fl; ctx.fillStyle = '#ffd76a'; ctx.fillRect(x, y, L[2], L[3]); ctx.globalAlpha = alpha * 0.18; ctx.fillRect(x - 1, y - 1, L[2] + 2, L[3] + 2); }
      ctx.globalAlpha = alpha * (L[4] ? 0.16 : 0.22); ctx.fillStyle = L[4] ? '#ff9c3c' : '#ffd76a';
      ctx.fillRect(x + Math.round(Math.sin(t * 2.5 + i)), waterY + 2, L[2], 4); ctx.fillRect(x + Math.round(Math.sin(t * 2.1 + i * 2)), waterY + 8, L[2], 2);
    }
  }
  ctx.globalAlpha = 1;
}
