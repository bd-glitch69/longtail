// Shared river atmosphere renderer for The Pier & Workshop service dock.
// Keeps the exact same weather, time-of-day, soft lantern reflection, moonlit boat highlights,
// and organic randomized rain so it feels like one continuous boat on one river.
import { todWeights } from '../src/render.js';

const STARS_CACHE = new Map();
function starsFor(W, maxY) {
  const key = `${W}:${maxY}`;
  if (STARS_CACHE.has(key)) return STARS_CACHE.get(key);
  const out = [];
  let h = 54321;
  const n = Math.round(W * 0.16);
  for (let i = 0; i < n; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    const x = h % W;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    const y = h % Math.max(20, maxY);
    const k = (h >>> 8) % 9;
    out.push([x, y, k]);
  }
  STARS_CACHE.set(key, out);
  return out;
}

/** Stateful randomized raindrop + water-ripple pool (zero uniform grid patterns). */
export function createRainPool(W, H, waterY, maxDrops = 220) {
  const drops = [];
  const ripples = [];
  const resetDrop = (d, randomY) => {
    d.x = Math.random() * (W + 80) - 40;
    d.y = randomY ? Math.random() * H : -10 - Math.random() * 40;
    d.len = 4 + Math.random() * 10;          // varied streak length
    d.vy = 230 + Math.random() * 210;        // varied fall speed (parallax depth)
    d.vx = -(45 + d.vy * (0.14 + Math.random() * 0.08)); // gentle wind slant + jitter
    d.alpha = 0.14 + Math.random() * 0.36;   // layered opacity (far vs near)
    d.splashY = waterY + 4 + Math.random() * Math.max(12, H - waterY - 8);
    d.near = d.vy > 340;
    return d;
  };
  for (let i = 0; i < maxDrops; i++) drops.push(resetDrop({}, true));
  return { drops, ripples, resetDrop, W, H, waterY };
}

/** A grey sky: the colour goes out of the picture and the light comes down. k 0 to 1. */
export function drawGrey(ctx, W, H, k) {
  ctx.save(); ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#808890'; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.6 * k; ctx.fillStyle = '#8a94aa'; ctx.fillRect(0, 0, W, H); ctx.restore();
}
export function drawOrganicRain(ctx, pool, dt, intensity, t) {
  if (intensity <= 0.01) return;
  const k = Math.max(0, Math.min(1, intensity));
  const { drops, ripples, resetDrop, W, H, waterY } = pool;

  // Soft overcast squall tint & far-bank rain mist
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = `rgba(16, 24, 42, ${(0.24 * k).toFixed(3)})`;
  ctx.fillRect(0, 0, W, H);
  const mist = ctx.createLinearGradient(0, waterY - 22, 0, waterY + 14);
  mist.addColorStop(0, 'rgba(170,192,220,0)');
  mist.addColorStop(0.55, `rgba(170,192,220,${(0.11 * k).toFixed(3)})`);
  mist.addColorStop(1, 'rgba(170,192,220,0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, waterY - 22, W, 36);

  // Randomized slanted streaks (depth-varied speed, length, opacity)
  const active = Math.round(drops.length * k);
  ctx.lineCap = 'round';
  for (let i = 0; i < active; i++) {
    const d = drops[i];
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    if (d.y >= d.splashY) {
      if (ripples.length < 48 && Math.random() < (d.near ? 0.42 : 0.16)) {
        ripples.push({ x: d.x, y: d.splashY, age: 0, max: 0.35 + Math.random() * 0.28, rx: 2.5 + Math.random() * 3.5 });
      }
      resetDrop(d, false);
    } else if (d.x < -50 || d.y > H + 18) {
      resetDrop(d, false);
    }
    const dx = d.vx * (d.len / d.vy);
    ctx.strokeStyle = d.near
      ? `rgba(218, 232, 255, ${(d.alpha * (0.65 + 0.35 * k)).toFixed(3)})`
      : `rgba(178, 200, 232, ${(d.alpha * 0.72 * k).toFixed(3)})`;
    ctx.lineWidth = d.near ? 1.15 : 0.75;
    ctx.beginPath();
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x + dx, d.y + d.len);
    ctx.stroke();
  }

  // Tiny water-surface splash ripples (elliptical shimmer)
  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    rp.age += dt;
    if (rp.age >= rp.max) { ripples.splice(i, 1); continue; }
    const u = rp.age / rp.max;
    const rad = rp.rx * (0.3 + u * 1.1);
    ctx.strokeStyle = `rgba(215, 232, 255, ${((1 - u) * 0.42 * k).toFixed(3)})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(rp.x, rp.y, rad, Math.max(0.8, rad * 0.28), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Soft radial-gradient lantern bloom + shimmering vertical reflection column on the river. */
export function drawSoftLantern(ctx, x, y, waterY, maxY, t, nightAmt, radius = 42, reflect = true) {
  const fl = 0.86 + 0.10 * Math.sin(t * 5.3 + x * 0.1) + 0.04 * Math.sin(t * 13.7);
  const strength = Math.max(0.28, nightAmt * 0.95) * fl;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft wide warm ambient halo (no hard concentric circles)
  const g = ctx.createRadialGradient(x, y, 1, x, y, radius * (0.85 + 0.25 * nightAmt));
  g.addColorStop(0, `rgba(255, 238, 178, ${(0.55 * strength).toFixed(3)})`);
  g.addColorStop(0.18, `rgba(255, 190, 95, ${(0.32 * strength).toFixed(3)})`);
  g.addColorStop(0.50, `rgba(255, 138, 52, ${(0.12 * strength).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255, 110, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius * (0.85 + 0.25 * nightAmt), 0, Math.PI * 2);
  ctx.fill();

  // Warm lantern filament core
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff5cf';
  ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 3, 3);

  // Shimmering water reflection column underneath
  if (reflect && nightAmt > 0.08 && waterY < maxY) {
    ctx.globalCompositeOperation = 'lighter';
    const refH = Math.min(maxY - waterY, 72);
    for (let dy = 0; dy < refH; dy += 2) {
      const f = 1 - dy / refH;
      const sway = Math.sin(t * (2.6 + dy * 0.04) + dy * 0.28) * (1.2 + (1 - f) * 3.8);
      const halfW = 1.5 + Math.pow(1 - f, 0.7) * 7.5 + (Math.sin(t * 7 + dy) > 0.4 ? 1.5 : 0);
      const a = f * f * 0.34 * strength;
      if (a < 0.015) continue;
      ctx.fillStyle = `rgba(255, ${Math.round(165 + 65 * f)}, ${Math.round(72 + 55 * f)}, ${a.toFixed(3)})`;
      ctx.fillRect(Math.round(x + sway - halfW), Math.round(waterY + dy), Math.round(halfW * 2), 1);
    }
  }
  ctx.restore();
}

/** Draw Time-of-Day sky/night grading WITHOUT burying boats in pitch darkness. */
export function applyTodGrade(ctx, opts) {
  const { W, H, waterY, tod, t, scenery, camX = 0, moonX = 286, moonY = 74, moonR = 15, reflectMoon = true } = opts;
  const w = todWeights(tod);
  ctx.save();
  if (w.day > 0.01) {
    const sg = ctx.createLinearGradient(0, 0, 0, waterY);
    sg.addColorStop(0, 'rgba(42,124,235,1)');
    sg.addColorStop(0.55, 'rgba(92,172,240,0.9)');
    sg.addColorStop(1, 'rgba(155,205,235,0)');
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = w.day;
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, waterY);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.08 * w.day;
    ctx.fillStyle = '#cfe8ff';
    ctx.fillRect(0, 0, W, H);
  }
  if (w.dawn > 0.01) {
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = 0.5 * w.dawn;
    ctx.fillStyle = '#e88ab0';
    ctx.fillRect(0, 0, W, Math.max(0, waterY - 26));
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.86 * w.dawn;
    ctx.fillStyle = '#9aa6dc';
    ctx.fillRect(0, 0, W, H);
  }
  if (w.night > 0.01) {
    // Rich twilight-indigo (softer than crushed dark blue so hulls stay legible)
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = w.night * 0.86;
    ctx.fillStyle = '#3e4c8c';
    ctx.fillRect(0, 0, W, H);

    // Subtle cool moonlight wash across the upper water plane
    ctx.globalCompositeOperation = 'lighter';
    const mw = ctx.createLinearGradient(0, waterY - 10, 0, H);
    mw.addColorStop(0, `rgba(145, 175, 235, ${(0.10 * w.night).toFixed(3)})`);
    mw.addColorStop(0.45, `rgba(110, 145, 210, ${(0.06 * w.night).toFixed(3)})`);
    mw.addColorStop(1, 'rgba(90, 120, 180, 0)');
    ctx.fillStyle = mw;
    ctx.fillRect(0, waterY - 10, W, H - waterY + 10);

    // Stars
    for (const [x, y, k] of starsFor(W, Math.max(30, waterY - 40))) {
      const tw = 0.45 + 0.4 * Math.sin(t * (1 + k * 0.25) + x);
      ctx.globalAlpha = w.night * tw;
      ctx.fillStyle = k === 0 ? '#ffe0a8' : '#e2ebff';
      ctx.fillRect(x, y, k < 2 ? 2 : 1, 1);
    }

    // Soft moon halo + crisp pixel disc + gentle moon shimmer on water
    const mg = ctx.createRadialGradient(moonX, moonY, moonR * 0.6, moonX, moonY, moonR * 3.1);
    mg.addColorStop(0, `rgba(215, 228, 255, ${(0.30 * w.night).toFixed(3)})`);
    mg.addColorStop(0.45, `rgba(155, 182, 240, ${(0.10 * w.night).toFixed(3)})`);
    mg.addColorStop(1, 'rgba(130, 160, 230, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(moonX, moonY, moonR * 3.1, 0, Math.PI * 2); ctx.fill();

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = w.night;
    ctx.fillStyle = '#edf2ff';
    ctx.beginPath(); ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cbd5ee';
    ctx.fillRect(moonX - 7, moonY - 4, 4, 3);
    ctx.fillRect(moonX + 3, moonY + 2, 6, 4);

    if (reflectMoon) {
      ctx.globalCompositeOperation = 'lighter';
      for (let y = waterY + 2, i = 0; y < H - 14; y += 3, i++) {
        const d = (y - waterY) / Math.max(1, H - waterY);
        const half = 4 + ((i * 7 + ((t * 3) | 0)) % 10) + d * 14;
        if ((i + ((t * 4) | 0)) % 4 === 0) continue;
        ctx.fillStyle = `rgba(198, 214, 255, ${(w.night * (0.20 - d * 0.14)).toFixed(3)})`;
        ctx.fillRect(Math.round(moonX - half + Math.sin(t * 1.9 + i) * 3), y, Math.round(half * 2), 1);
      }
    }

    if (scenery && scenery.drawNightLights) {
      scenery.drawNightLights(ctx, W, camX, t, waterY, w.night);
    }
  }
  ctx.restore();
  return w.night;
}

const TREE_WATER_Y = 118;
const TREE_PAL = [
  // [offGlass, outerLit, midLit, hotCore, glowRGB]
  ['#2e3342', '#d8d4c8', '#fff4cc', '#ffffff', '255,244,210'], // 0: stage (warm white)
  ['#3d250d', '#d97108', '#ffbb28', '#fff3c4', '255,176,31'],  // 1: amber 1
  ['#3d250d', '#d97108', '#ffbb28', '#fff3c4', '255,176,31'],  // 2: amber 2
  ['#3d250d', '#d97108', '#ffbb28', '#fff3c4', '255,176,31'],  // 3: amber 3
  ['#10351e', '#10b848', '#42ff7c', '#e6ffec', '53,255,107'],  // 4: green GO
  ['#3d1016', '#c81c28', '#ff3b3b', '#ffd6d6', '255,46,46'],   // 5: red FOUL
];

/** Cosmetic upgraded drag-racing Christmas tree for the 480x270 race canvas. Never mutates race state. */
export function drawPrettyTree(ctx, race, t, tod, glowState, dt = 0.016) {
  const W = 480, H = 270; // the race's own grid, however finely the canvas is drawn
  const L = race.lights;
  const night = todWeights(tod ?? 17.6).night;
  const decay = Math.exp(-Math.max(0, dt) * 9); // ~140 ms filament afterglow

  const tw = 38, th = 66;
  const x = Math.round(W * 0.49) - (tw >> 1);
  const y = 6;
  const midX = x + (tw >> 1);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  // Twin angled steel suspension struts + bolted top mounting yoke (from y=0)
  ctx.fillStyle = '#090c14';
  ctx.fillRect(midX - 13, 0, 3, y + 1);
  ctx.fillRect(midX + 10, 0, 3, y + 1);
  ctx.fillStyle = '#36415c';
  ctx.fillRect(midX - 12, 0, 1, y);
  ctx.fillRect(midX + 11, 0, 1, y);
  // Angled bracing pixels
  ctx.fillStyle = '#1e2536';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(midX - 11 + i, i + 1, 2, 1);
    ctx.fillRect(midX + 9 - i, i + 1, 2, 1);
  }
  // Bolted top yoke bar
  ctx.fillStyle = '#1c2233';
  ctx.fillRect(x + 3, y - 2, tw - 6, 3);
  ctx.fillStyle = '#475473';
  ctx.fillRect(x + 4, y - 2, tw - 8, 1);
  ctx.fillStyle = '#8b99ba';
  ctx.fillRect(x + 5, y - 1, 1, 1);
  ctx.fillRect(x + tw - 6, y - 1, 1, 1);

  // Subtle drop shadow behind housing
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(x + 2, y + 2, tw, th);

  // Short tapered steel finial beneath (stays well above WATER_Y = 118)
  ctx.fillStyle = '#0a0d16';
  ctx.fillRect(midX - 3, y + th, 6, 3);
  ctx.fillStyle = '#2c354d';
  ctx.fillRect(midX - 2, y + th, 4, 3);
  ctx.fillStyle = '#1c2233';
  ctx.fillRect(midX - 1, y + th + 3, 2, 3);
  ctx.fillStyle = '#475473';
  ctx.fillRect(midX - 1, y + th, 1, 5);

  // Main riveted gunmetal-blue chassis
  ctx.fillStyle = '#111522';
  ctx.fillRect(x, y, tw, th);

  // Crisp 1px top/left metal bevel & bottom/right shadow
  ctx.fillStyle = '#313b54';
  ctx.fillRect(x, y, tw - 1, 1);
  ctx.fillRect(x, y, 1, th - 1);
  ctx.fillStyle = '#06080e';
  ctx.fillRect(x, y + th - 1, tw, 1);
  ctx.fillRect(x + tw - 1, y, 1, th);

  // Center vertical divider seam & corner rivets
  ctx.fillStyle = '#0a0d16';
  ctx.fillRect(midX - 1, y + 5, 2, th - 7);
  ctx.fillStyle = '#232a3d';
  ctx.fillRect(midX, y + 5, 1, th - 7);
  ctx.fillStyle = '#4a5675';
  for (const [rx, ry] of [[x + 2, y + 4], [x + tw - 3, y + 4], [x + 2, y + th - 3], [x + tw - 3, y + th - 3]]) {
    ctx.fillRect(rx, ry, 1, 1);
  }

  // Thin yellow/pink Thai river-racing top crest stripe
  ctx.fillStyle = '#ffe14a';
  ctx.fillRect(x + 2, y + 1, (tw - 4) >> 1, 2);
  ctx.fillStyle = '#ff2e93';
  ctx.fillRect(x + 2 + ((tw - 4) >> 1), y + 1, (tw - 4) >> 1, 2);

  // Color-coded lane header bars (left = far lane / cyan, right = near lane / pink)
  const colXs = [x + 10, x + tw - 10];
  ctx.fillStyle = '#19e3ff';
  ctx.fillRect(colXs[0] - 5, y + 4, 11, 2);
  ctx.fillStyle = '#ff2e93';
  ctx.fillRect(colXs[1] - 5, y + 4, 11, 2);

  // Row center Y positions relative to y=6
  const rowYs = [y + 10, y + 19, y + 29, y + 39, y + 49, y + 59];
  const blooms = [];
  let maxWaterGlow = null;

  for (let side = 0; side < 2; side++) {
    const cx = colXs[side];
    const k = 1 - side; // left column = far lane (k=1), right column = near lane (k=0)
    const litFlags = [
      !!L.stage,
      L.amber === 1 && !L.green,
      L.amber === 2 && !L.green,
      L.amber === 3 && !L.green,
      !!L.green && !L.red[k],
      !!L.red[k],
    ];

    for (let row = 0; row < 6; row++) {
      const cy = rowYs[row];
      const slot = side * 6 + row;
      const target = litFlags[row] ? 1 : 0;
      const prev = glowState ? glowState[slot] : 0;
      const gVal = target ? 1 : (prev * decay < 0.02 ? 0 : prev * decay);
      if (glowState) glowState[slot] = gVal;

      const [offGlass, outerLit, midLit, hotCore, rgb] = TREE_PAL[row];
      const isStage = row === 0;

      if (isStage) {
        // Twin compact pre-stage / stage indicator dots
        for (const dx of [-3, 3]) {
          // Hood overhang
          ctx.fillStyle = '#07090f';
          ctx.fillRect(cx + dx - 1, cy - 2, 3, 1);
          // Socket & bulb
          ctx.fillStyle = offGlass;
          ctx.fillRect(cx + dx - 1, cy - 1, 3, 3);
          if (gVal > 0.02) {
            ctx.globalAlpha = Math.min(1, gVal);
            ctx.fillStyle = midLit;
            ctx.fillRect(cx + dx - 1, cy - 1, 3, 3);
            ctx.fillStyle = hotCore;
            ctx.fillRect(cx + dx, cy, 1, 1);
            ctx.globalAlpha = 1;
            blooms.push([cx + dx, cy, gVal, rgb, 9]);
          } else {
            ctx.fillStyle = '#5a637a';
            ctx.fillRect(cx + dx - 1, cy - 1, 1, 1);
          }
        }
      } else {
        // Recessed socket + arched sun-hood
        ctx.fillStyle = '#07090f';
        ctx.fillRect(cx - 4, cy - 4, 9, 8);
        ctx.fillRect(cx - 3, cy - 5, 7, 1);
        ctx.fillStyle = '#262e42';
        ctx.fillRect(cx - 3, cy - 5, 7, 1); // hood lip highlight
        ctx.fillStyle = '#05060b';
        ctx.fillRect(cx - 4, cy - 4, 9, 1); // overhang shadow

        // Tinted unlit glass lens + 1px specular catchlight
        ctx.fillStyle = offGlass;
        ctx.fillRect(cx - 3, cy - 2, 7, 5);
        ctx.fillRect(cx - 2, cy - 3, 5, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(cx - 2, cy - 2, 1, 1);

        // Multi-layer lit bulb core + filament afterglow
        if (gVal > 0.02) {
          ctx.globalAlpha = Math.min(1, gVal);
          ctx.fillStyle = outerLit;
          ctx.fillRect(cx - 3, cy - 2, 7, 5);
          ctx.fillRect(cx - 2, cy - 3, 5, 7);
          ctx.fillStyle = midLit;
          ctx.fillRect(cx - 2, cy - 1, 5, 3);
          ctx.fillRect(cx - 1, cy - 2, 3, 5);
          ctx.fillStyle = hotCore;
          ctx.fillRect(cx - 1, cy - 1, 2, 2);
          ctx.globalAlpha = 1;

          blooms.push([cx, cy, gVal, rgb, row >= 4 ? 17 : 14]);
          if (row >= 4 && (!maxWaterGlow || row === 5 || gVal > maxWaterGlow.g)) {
            maxWaterGlow = { cx, g: gVal, rgb };
          }
        }
      }
    }
  }

  // Soft additive radial blooms (stronger at dusk/night)
  if (blooms.length) {
    const nightBoost = 0.52 + 0.58 * night;
    ctx.globalCompositeOperation = 'lighter';
    for (const [bx, by, gVal, rgb, rad] of blooms) {
      const a = Math.min(1, gVal * nightBoost);
      const r = rad * (0.85 + 0.30 * night);
      const gr = ctx.createRadialGradient(bx, by, 1, bx, by, r);
      gr.addColorStop(0, `rgba(${rgb},${(0.46 * a).toFixed(3)})`);
      gr.addColorStop(0.35, `rgba(${rgb},${(0.18 * a).toFixed(3)})`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle color-matched shimmer cast onto the water when Green or Red is lit at dusk/night
    if (maxWaterGlow && night > 0.12) {
      const { cx, g, rgb } = maxWaterGlow;
      const wg = Math.min(1, g) * Math.min(1, night * 1.15);
      for (let ry = TREE_WATER_Y + 3, i = 0; ry < Math.min(H - 18, TREE_WATER_Y + 46); ry += 4, i++) {
        const d = (ry - TREE_WATER_Y) / 46;
        const half = 4 + ((i * 5 + ((t * 4) | 0)) % 7) + d * 8;
        ctx.fillStyle = `rgba(${rgb},${(wg * (0.14 - d * 0.10)).toFixed(3)})`;
        ctx.fillRect(Math.round(cx - half + Math.sin(t * 2.4 + i) * 2), ry, Math.round(half * 2), 1);
      }
    }
  }

  ctx.restore();
}
