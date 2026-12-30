// Screen 1: THE PIER — A living river place (Pass B1 + C1):
//   - Discreet SCENE PREVIEW drawer with "PREVIEW · RETURN TO TODAY" banner
//   - Matching-light boat thumbnail on Racing card
//   - FISH HERE (rod click takes identical path), clickable River Gazette clipping, clickable boat name -> Logbook
//   - Consequence confirmation ONLY when skipping a live Championship meeting or Lantern Cup final
//   - Hide UI restores on tap or Escape; irregular passing boats (25-75 s); prefers-reduced-motion; visibility clamp
import * as C from '../src/career.js';
import * as CH from '../src/champ.js';
import { buildBoat, DEG } from '../src/sim.js';
import { drawBoatLocal, halfUnder, todName, W, H, WATER_Y } from '../src/render.js';
import { Mooring, afloat, picture } from '../src/afloat.js';
import { waterById, envOf } from '../fishing/src/world.js';
import { createRainPool, drawGrey, drawOrganicRain, drawSoftLantern, applyTodGrade } from './atmosphere.js';
import * as T from '../src/shops.js';
import * as F from '../src/factory.js';
import { unread } from './shops.js';
import { worksDue, worksLine } from './works.js';
import { baht, esc, fmtDate, calendarDays, todaysWater, WX } from './state.js';
import { clockOn, hm } from './clock.js';
import { felt, sharp } from './sharp.js';
import { drawPierRadio, onPierRadio, openRadio } from './radio.js';

let rafId = null, lastT = 0, puffs = [], passer = null, nextPassAt = 28, selDayIdx = 0;
let scenePreviewOpen = false, showFullWeek = false;
let rainPool = createRainPool(W, H, WATER_Y, 220);
let windowLightOn = true, nextWinToggle = 19;

const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nextIrregularPass = () => 25 + Math.random() * 50; // C1: quiet stretches between passing boats

let passCareer = null; // the career whose river the passing boats are from (set when the pier is drawn)
function makePasser() {
  const rival = C.rivalAt(passCareer, Math.floor(Math.random() * C.RIVALS.length));
  const sp = JSON.parse(JSON.stringify(rival.spec));
  return { x: -45, speed: 30 + Math.random() * 20, b: buildBoat(sp, 1), name: rival.name };
}

export function triggerPassingBoat() {
  passer = makePasser();
  nextPassAt = nextIrregularPass();
}

export function stopPierLoop() {
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) lastT = performance.now(); // never dump queued time when tab returns
});

const river = new Mooring({ W, y0: WATER_Y, H, x: 258, y: 195, pz: 7, nx: 128, nz: 64, dx: 0.27, dz: 0.34 }); // kept between visits, so the water is already moving
function drawPierScene(ctx, state, env, t, dt) {
  const sc = env.scenery;
  ctx.imageSmoothingEnabled = false;
  const rm = reducedMotion();
  const camX = rm ? 0 : Math.sin(t * 0.08) * 0.35;
  if (sc) sc.drawScenery(ctx, W, H, camX, t, WATER_Y);
  else { ctx.fillStyle = '#d4582a'; ctx.fillRect(0, 0, W, WATER_Y); ctx.fillStyle = '#17513f'; ctx.fillRect(0, WATER_Y, W, H - WATER_Y); }

  // C1: Tiny distant far-bank window light that quietly toggles off/on
  if (!rm && (nextWinToggle -= dt) <= 0) { windowLightOn = !windowLightOn; nextWinToggle = 14 + Math.random() * 26; }
  if (windowLightOn) {
    ctx.fillStyle = '#ffd580'; ctx.fillRect(398, WATER_Y - 12, 3, 2);
  }

  // Subtle horizontal river ripple shimmer
  const chop = state.pierChop;
  for (let y = WATER_Y + 6; y < H - 4; y += 7) {
    const off = rm ? 0 : Math.round(Math.sin(t * (1.2 + chop * 0.5) + y * 0.4) * (2 + chop * 1.5));
    ctx.fillStyle = y % 14 === 0 ? 'rgba(255,220,165,0.09)' : 'rgba(0,0,0,0.12)';
    for (let x = ((y * 19 + off) % 42) - 20; x < W; x += 42) ctx.fillRect(x, y, 16 + (y % 9), 1);
  }

  // The river itself, with the boat tied up on it and whatever is going by on the far side. Her wake crosses the river, and rocks ours when it gets here.
  const boatSpec = C.buildSpec(state.c), ppm = 15.5, rpm = state.pierIdle ? 920 : 0, far = WATER_Y + 34;
  river.update(t, boatSpec, env.boatKey, ppm, chop, { still: rm, others: passer ? [{ x: passer.x, y: far, F: 900, len: 2.4, v: passer.speed / ppm, froth: 1 }] : [], churn: rpm ? 0.05 : 0 });
  river.water(ctx, 317);
  if (passer) {
    passer.x += passer.speed * dt; const py = far + (rm ? 0 : Math.sin(t * 6) * 0.4);
    halfUnder(ctx, passer.x - 60, passer.x + 60, () => far, () => { ctx.translate(passer.x, py + 0.7); ctx.scale(5.2, -5.2); ctx.rotate(0.05); drawBoatLocal(ctx, passer.b, 5.2, t, { th: 0.05, vy: 0, alpha: 0.14, lean: 0.2, rpm: 4800, speed: 24 }); });
    ctx.fillStyle = 'rgba(240,250,255,0.8)'; for (let i = 0; i < 7; i++) ctx.fillRect(Math.round(passer.x - 38 - i * 3 - Math.random() * 3), Math.round(far - 1 - Math.random() * (6 - i * 0.7)), 2, 1);
    if (passer.x > W + 70) passer = null;
  }
  const pose = { alpha: (state.c.tune.shaftAngle || 8.5) * DEG, rpm, speed: rm ? 1 : 4 + 3 * Math.sin(t * 0.7) }, shake = { sy: state.pierIdle && !rm ? Math.sin(t * 62) * 0.4 : 0 };

  // Timber pier pilings
  for (const px of [12, 48, 86, 122]) {
    ctx.fillStyle = '#3d2817'; ctx.fillRect(px, 162, 10, 68);
    ctx.fillStyle = '#5a3d24'; ctx.fillRect(px, 162, 3, 68);
    ctx.fillStyle = '#25170c'; ctx.fillRect(px + 8, 162, 2, 68);
    ctx.fillStyle = '#18382c'; ctx.fillRect(px, 210, 10, 8);
  }

  river.draw(ctx, t, pose, shake); const { x: bx, y: by } = river.at, boat = river.b;

  // Idle exhaust puffs
  if (state.pierIdle && !rm && Math.random() < dt * 10) {
    puffs.push({ x: bx - 30, y: by - 22, vx: -9 - Math.random() * 11, vy: -13 - Math.random() * 10, life: 1.15, max: 1.15 });
  }
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 4 * dt;
    if (p.life <= 0) { puffs.splice(i, 1); continue; }
    const a = (p.life / p.max) * 0.48, sz = 3 + (1 - p.life / p.max) * 6;
    ctx.fillStyle = `rgba(215,222,235,${a.toFixed(2)})`;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(sz), Math.round(sz));
  }

  // Mooring line
  const [tieX, tieY] = river.at.stern; /* tied at the stern, the end by the pier */
  ctx.strokeStyle = '#d4b483'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(126, 178); ctx.quadraticCurveTo((126 + tieX) / 2 + 4, Math.max(196, tieY + 8), tieX, tieY); ctx.stroke();

  // Pier deck & bollard
  ctx.fillStyle = '#5c3c22'; ctx.fillRect(0, 176, 138, 12);
  ctx.fillStyle = '#7c5533'; ctx.fillRect(0, 176, 138, 3);
  for (let px = 4; px < 136; px += 12) { ctx.fillStyle = '#3c2514'; ctx.fillRect(px, 176, 1, 12); }
  ctx.fillStyle = '#2d2015'; ctx.fillRect(120, 169, 9, 9);
  ctx.fillStyle = '#c8a97e'; ctx.fillRect(119, 173, 11, 2);

  // Lantern post (anchored to fixture!)
  ctx.fillStyle = '#3b2819'; ctx.fillRect(28, 108, 5, 70);
  ctx.fillStyle = '#5e3f26'; ctx.fillRect(28, 108, 2, 70);
  ctx.fillRect(28, 110, 24, 3);
  const lanX = 48, lanY = 121;
  ctx.fillStyle = '#222'; ctx.fillRect(lanX, 113, 1, 5);
  ctx.fillStyle = '#ffe18a'; ctx.fillRect(lanX - 2, 118, 5, 6);
  ctx.fillStyle = '#ff9a3c'; ctx.fillRect(lanX - 3, 118, 1, 6); ctx.fillRect(lanX + 3, 118, 1, 6);

  drawPierRadio(ctx, t, rm);

  // Leaning fishing rod
  ctx.strokeStyle = '#c7a45a'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(98, 178); ctx.lineTo(164, 136); ctx.stroke();
  ctx.strokeStyle = 'rgba(225,245,255,0.6)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(164, 136); ctx.lineTo(164, 212); ctx.stroke();
  const fy = Math.round(212 + (rm ? 0 : Math.sin(t * 2.6) * (1.5 + chop * 0.5)));
  ctx.fillStyle = '#ff2e93'; ctx.fillRect(163, fy - 2, 3, 3);
  ctx.fillStyle = '#fff'; ctx.fillRect(163, fy + 1, 3, 2);

  ctx.fillStyle = 'rgba(23,81,63,0.42)'; ctx.fillRect(0, 198, 136, 32); // the piles, where they go under
  if (sc && sc.drawForeground) sc.drawForeground(ctx, W, H, camX, t);

  const nightAmt = applyTodGrade(ctx, { W, H, waterY: WATER_Y, tod: state.pierTod, t, scenery: sc, camX, moonX: 317, moonY: 76, moonR: 19, reflectMoon: true });

  if (nightAmt > 0.08) {
    drawPierRadio(ctx, t, rm, true);
    ctx.save(); river.shine(ctx, 0.25 * nightAmt);
    ctx.globalAlpha = 0.56 * nightAmt;
    river.draw(ctx, t, pose, { ...shake, mirrorToo: false });
    ctx.globalCompositeOperation = 'lighter';
    const spill = ctx.createRadialGradient(lanX, lanY, 4, lanX + 42, lanY + 62, 135);
    spill.addColorStop(0, `rgba(255, 198, 108, ${(0.20 * nightAmt).toFixed(3)})`);
    spill.addColorStop(0.45, `rgba(255, 146, 58, ${(0.09 * nightAmt).toFixed(3)})`);
    spill.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = spill; ctx.beginPath(); ctx.arc(lanX + 42, lanY + 62, 135, 0, Math.PI * 2); ctx.fill();
    const px = bx + (boat.L / 2 + 0.5) * ppm, py = by - 14;
    const plg = ctx.createRadialGradient(px, py, 1, px, py, 18);
    plg.addColorStop(0, `rgba(255,235,175,${(0.42 * nightAmt).toFixed(3)})`);
    plg.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = plg; ctx.beginPath(); ctx.arc(px, py, 18, 0, Math.PI * 2); ctx.fill();
    if (state.pierIdle) {
      const hg = ctx.createRadialGradient(bx - 24, by - 16, 1, bx - 24, by - 16, 20);
      hg.addColorStop(0, `rgba(255,145,62,${(0.32 * nightAmt).toFixed(3)})`);
      hg.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(bx - 24, by - 16, 20, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawSoftLantern(ctx, lanX, lanY, 192, H, t, nightAmt, 44, true);

  // C1: Patchy varied rain density
  if (state.pierWx !== 'clear') drawGrey(ctx, W, H, state.pierWx === 'rain' ? 0.75 : 0.45);
  if (state.pierWx === 'rain') {
    const patch = 0.72 + 0.28 * Math.sin(t * 0.27);
    drawOrganicRain(ctx, rainPool, dt, Math.min(1, (0.55 + chop * 0.15) * patch), t);
  }
}

const paintMatchingMiniBoat = (cv, state) => cv && picture(cv, () => miniBoat(cv, state));
function miniBoat(cv, state) {
  const { x: ctx, w: MW, h: MH } = sharp(cv);
  ctx.imageSmoothingEnabled = false;
  const sky = ctx.createLinearGradient(0, 0, 0, MH * 0.62);
  sky.addColorStop(0, '#5a2252'); sky.addColorStop(1, '#e89348');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, MW, MH * 0.62);
  ctx.fillStyle = '#17513f'; ctx.fillRect(0, MH * 0.62, MW, MH * 0.38);
  const spec = C.buildSpec(state.c);
  const draw = () => afloat(ctx, spec, MW * 0.52, Math.round(MH * 0.66), 7.2, MH * 0.34, { noDriver: true });
  draw();
  const na = applyTodGrade(ctx, { W: MW, H: MH, waterY: Math.round(MH * 0.62), tod: state.pierTod, t: 0.2, moonX: MW - 18, moonY: 10, moonR: 4, reflectMoon: false });
  if (na > 0.08) { ctx.save(); ctx.globalAlpha = 0.6 * na; draw(); ctx.restore(); }
}

let lastDayAt = 0;
export function confirmAdvanceDay(actionName, fn0, ctxApp, stay = 'STAY AT PIER') {
  if (performance.now() - lastDayAt < 500) return; /* a double click is one day, not two */
  const fn = () => { lastDayAt = performance.now(); fn0(); };
  const { state, openModal, closeModal } = ctxApp;
  const c = state.c, h = CH.ensure(c);
  const skippingChamp = h.cur || h.due === c.day;
  const skippingCup = c.cup && c.cup.day === c.day;
  const f = state.fish, week = Math.floor((c.day - 1) / 7) + 1, skippingMatch = !!f && (c.day - 1) % 7 === 6 && !(f.matches && f.matches[0] && f.matches[0].week === week);
  const works = worksDue(c); if (!skippingChamp && !skippingCup && !skippingMatch && !works) { fn(); return; }
  const missed = [works, skippingChamp ? `Championship Meeting ${h.k + 1} (live today)` : '', skippingCup ? 'Lantern Cup Final (today only)' : '', skippingMatch ? 'the weekly fishing match (today only)' : ''].filter(Boolean);
  const what = missed.length > 1 ? 'today\'s events' : missed[0].replace(/^the /, '');
  openModal(`
    <h2>SKIP ${esc(what.replace(/ \(.*\)$/, '').toUpperCase())}?</h2>
    <div class="mut sec-txt">${esc(actionName)} advances the calendar to Day ${c.day + 1}. You will miss <b>${esc(missed.join(' and '))}</b>.${skippingChamp ? ' The meeting is held without you today; it does not cost you a second day.' : ''}</div>
    <div style="display:flex;justify-content:flex-end;gap:6px">
      <button class="ghost sm" id="advCancel">${stay}</button>
      <button class="pk sm" id="advGo">ADVANCE ANYWAY</button>
    </div>
  `);
  document.getElementById('advCancel').onclick = closeModal;
  document.getElementById('advGo').onclick = () => { closeModal(); fn(); };
}

export function renderPier(host, ctxApp) {
  const { state, scenery, go, toast, togglePierIdle, setZenPier, openGazette, openLogbook } = ctxApp;
  const c = state.c, ch = CH.ensure(c); passCareer = c;
  todaysWater(state);
  const f = fmtDate(c.day);
  const beaten = c.beaten.filter(Boolean).length;
  const nextIdx = c.beaten.findIndex((b) => !b);
  const nextRival = nextIdx >= 0 ? C.rivalAt(c, nextIdx) : C.rivalAt(c, C.RIVALS.length - 1);
  const stand = CH.standings(c);
  const myRank = stand.findIndex((r) => r.id === CH.YOU) + 1;
  const engWear = Math.round((c.engDmg[c.engine] || 0) * 100);
  const wInfo = waterById(state.fish.water);
  const fEnv = envOf(wInfo, state.fish.day, state.fish.seed);
  const lead = state.gazetteEvents && state.gazetteEvents[0];
  const days = calendarDays(state, 7);
  const sel = days[selDayIdx] || days[0];
  const netVal = Math.round(state.fish.keepnet.reduce((s, k) => {
    const sp = state.speciesById[k.sp];
    return s + (sp ? sp.priceKg * k.g / 1000 * (state.fish.day - k.day > 0 ? 0.6 : 1) : 60);
  }, 0));
  const trapReady = Object.entries(state.fish.traps).find(([, v]) => state.fish.day > v.day);

  const spec = C.buildSpec(c);
  const totalKw = Math.round(spec.engineKw * (1 + 0.85 * spec.boostBar));
  const totalMass = Math.round(spec.hullMass + spec.engineMass + spec.driverMass + (spec.ballast || 0));
  const boatKey = JSON.stringify([c.hull, c.engine, c.turbo, c.shaft, c.prop, c.livery, c.tune.shaftAngle]);
  const tod = state.pierTod;
  const wxLabel = WX[state.pierWx].toUpperCase() + ' · ' + (state.pierChop >= 2 ? 'ROUGH' : state.pierChop >= 1.3 ? 'CHOPPY' : state.pierChop < 0.7 ? 'GLASSY' : 'LIGHT CHOP');

  host.innerHTML = `
  <div class="pier-wrap">
    <div class="pier-stage">
      <canvas id="pierCanvas" width="${W}" height="${H}" title="Click the leaning rod to fish"></canvas>
      <div class="pier-hud-top">
        <div class="pier-sign">
          <button class="boat-link" id="pierLogBtn" title="Open boat logbook">${esc(c.name.toUpperCase())} ↗</button>
          <small>${f.full} · ${clockOn() && !state.previewOverride ? hm(tod) + ' · ' : ''}${todName(tod).toUpperCase()} · ${wxLabel}</small>
        </div>
        <div class="pier-amb">
          ${state.previewOverride ? `<button class="sm" id="pierResetPreview" style="background:var(--ora);color:#0a0c14">PREVIEW · RETURN TO TODAY</button>` : ''}
          <button class="ghost ${scenePreviewOpen ? 'on' : ''}" id="pierPreviewTog">SCENE PREVIEW</button>
          <button class="ghost" data-zen="1" title="Hide UI and sit on the river">HIDE UI</button>
          ${scenePreviewOpen ? `<div class="preview-drawer">
            <button class="ghost ${tod === 6.4 ? 'on' : ''}" data-tod="6.4">DAWN</button>
            <button class="ghost ${tod === 12 ? 'on' : ''}" data-tod="12">NOON</button>
            <button class="ghost ${tod === 17.6 ? 'on' : ''}" data-tod="17.6">SUNSET</button>
            <button class="ghost ${tod === 22.5 ? 'on' : ''}" data-tod="22.5">NIGHT</button>
            <button class="ghost ${state.pierWx === 'rain' ? 'on' : ''}" data-wx="toggle">${state.pierWx === 'rain' ? 'RAIN ON' : 'RAIN'}</button>
            <button class="ghost" data-pass="1">PASSING BOAT</button>
          </div>` : ''}
        </div>
      </div>
      <div class="pier-hud-bot">
        <button class="ghost pier-idle-btn ${state.pierIdle ? 'on' : ''}" data-idle="1">
          ${state.pierIdle ? '● ENGINE: IDLING (920 RPM)' : '○ ENGINE: OFF — START IDLE'}
        </button>
        <button class="pier-rod-btn" data-go="fishing">FISH HERE →</button>
      </div>
      <div class="zen-pill">
        <button class="ghost sm ${state.pierIdle ? 'on' : ''}" data-idle="1">${state.pierIdle ? '● IDLE' : '○ IDLE'}</button>
        <button class="ghost sm" data-zen="0">SHOW UI</button>
      </div>
    </div>

    <div class="pier-dock">
      <div class="pier-dock-in">
        ${state.showHint ? `<div class="hint-strip">
          <span>TIP: Start your engine to idle on the pier, press HIDE UI (Esc or tap restores) to sit on the river, or click the rod to fish.</span>
          <button class="ghost sm" data-dismiss-hint="1">DISMISS</button>
        </div>` : ''}

        <!-- 7-Day Unified Calendar Strip -->
        <div class="pier-cal">
          <div class="row-between" style="margin-bottom:4px;flex-wrap:wrap;gap:4px">
            <span class="mut sec-lbl">7-DAY RIVER CALENDAR · ${f.season} SEASON</span>
            <button class="ghost sm cal-tog-mob" id="pierCalTog">${showFullWeek ? 'COMPACT' : 'FULL WEEK'}</button>
            <span class="cy sec-lbl">${sel.i === 0 ? 'TODAY' : 'IN ' + sel.i + 'D'} (${sel.short}): chop ${sel.chop} · ${WX[sel.wx]}${sel.closed ? ' · CLOSED SEASON' : ''}</span>
          </div>
          <div class="cal-strip ${showFullWeek ? 'expanded' : ''}">
            ${days.map((d, i) => `
              <div class="cal-day ${i === 0 ? 'today' : ''} ${i === selDayIdx ? 'sel' : ''} ${i > 1 && d.evts.length === 0 ? 'cal-opt' : ''}" data-day-idx="${i}">
                <div class="cal-dnum"><span>${i === 0 ? 'TODAY' : d.short}</span><span class="mut">D${d.day}</span></div>
                <div class="cal-evts">${d.evts.map(([lbl, cls]) => `<span class="tag ${cls}">${lbl}</span>`).join('') || '<span class="mut" style="font-size:10px">open</span>'}</div>
                <div class="cal-wx">chop ${d.chop} · ${WX[d.wx]}</div>
              </div>`).join('')}
          </div>
        </div>

        ${(() => { const n = T.nextStep(c), u = unread(c), w = worksLine(c); return `<div class="panel cyb pier-shop" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:space-between"><div style="flex:1 1 260px;min-width:0;font-size:12px;line-height:1.45">${n ? `<div>${esc(n.text)}</div>` : ''}${w ? `<div class="mut">${esc(w)}</div>` : ''}</div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="sm ${u ? 'pk' : 'ghost'}" data-shoptab="${u ? 'letters' : n && n.shop ? '' : 'shops'}" data-shopid="${!u && n ? n.shop : ''}">${u ? `${u} LETTER${u === 1 ? '' : 'S'} →` : 'THE SHOPS →'}</button><button class="sm ghost" data-factory="1">FACTORY LEAGUE →</button></div></div>`; })()}
        <!-- Two Equal Activity Cards -->
        <div class="grid-2 pier-cards">
          <div class="panel hot pier-card">
            <h3>RACING <small>ladder ${beaten}/${C.RIVALS.length} · champ #${myRank}/16</small></h3>
            <div class="pier-card-top">
              <canvas id="pierMiniBoat" class="mini-boat" width="112" height="44"></canvas>
              <div style="min-width:0;flex:1">
                <div style="font-weight:700;color:#fff;font-size:13.5px">${esc(c.name)}</div>
                <div class="mut sec-txt">${C.ENGINES[c.engine].name}${c.turbo !== 'none' ? ' + ' + C.TURBOS[c.turbo].name : ''}</div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">
                  <span class="tag ${engWear > 40 ? 'bad' : engWear > 10 ? 'ora' : 'good'}">ENG ${100 - engWear}%</span>
                  <span class="tag cy">${totalKw} kW</span>
                  <span class="tag">${totalMass} kg</span>
                </div>
              </div>
            </div>
            <div class="kpi-line">
              <div class="kpi-box"><small>Next Rival</small><b>${esc(nextRival.name)}</b></div>
              <div class="kpi-box"><small>Champ Meeting</small><b>${ch.cur ? 'UNDER WAY' : 'DAY ' + ch.due}</b></div>
              <div class="kpi-box"><small>Lantern Cup</small><b>${c.day % 5 === 0 ? 'TODAY' : 'IN ' + (5 - c.day % 5) + 'D'}</b></div>
            </div>
            ${(() => { /* stuck: say what it would take, and what can still be done today */
              const fit = C.canRace(c), wage = C.DRIVERS[c.driver].wage, bill = c.hullBroken ? C.hullRepairCost(c) : 0, cantEnter = fit && nextIdx >= 0 && c.money < nextRival.entry + wage;
              if (fit && !cantEnter) return '';
              if (c.stored) return `<div class="sec-txt" style="border-left:3px solid var(--cyan);background:#080b12;padding:6px 8px;margin-bottom:6px">You drive for ${esc(F.pack(c.works.me.team).name)}. "${esc(c.name)}" is in storage until you leave them.</div>`;
              let re = -1; C.RIVALS.forEach((rv, i) => { if (c.beaten[i] && rv.entry + wage <= c.money && (re < 0 || C.purseFor(c, i) > C.purseFor(c, re))) re = i; });
              const first = !fit ? (bill ? `She cannot race: the hull is wrecked. Mending it is ${baht(bill)}${c.money < bill ? `, and you are <b class="ora">${baht(bill - c.money)} short</b>` : ', and you have it'}.` : 'She cannot race as she is: something is worn through. The workshop lists what, and what it costs.')
                : `${esc(nextRival.name)} wants ${baht(nextRival.entry + wage)} for the entry and the driver: you are <b class="ora">${baht(nextRival.entry + wage - c.money)} short</b>.`;
              const then = !fit ? 'The ferry pays 800 ฿ a day, and the river pays for fish.' : re >= 0 ? `A rematch with ${esc(C.rivalAt(c, re).name)} costs ${C.rivalAt(c, re).entry + wage ? baht(C.rivalAt(c, re).entry + wage) : 'nothing'} and pays ${baht(C.purseFor(c, re))} if you win.` : 'The ferry pays 800 ฿ a day, and the river pays for fish.';
              return `<div class="sec-txt" style="border-left:3px solid var(--ora);background:#080b12;padding:6px 8px;margin-bottom:6px">${first} ${then}</div>`; })()}
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${nextIdx >= 0 && !ch.cur && !c.stored ? `<button class="pk" data-ladder style="flex:1 1 100%" title="The next crew on the ladder. A race takes the day.">RACE ${esc(nextRival.name.toUpperCase())} · ${nextRival.entry ? baht(nextRival.entry) + ' ENTRY' : 'FREE'} · 1 DAY →</button>` : ''}
              <button class="${nextIdx >= 0 && !ch.cur ? 'alt' : 'pk'}" data-racehub style="flex:1">RACE &amp; BRACKET →</button>
              <button class="alt" data-go="workshop">WORKSHOP</button>
            </div>
          </div>

          <div class="panel cyb pier-card">
            <h3>FISHING <small>${Object.keys(state.fish.journal.species).length}/${state.species.length || 840} species · ${wInfo.name}</small></h3>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div>
                <div style="font-weight:700;color:#fff;font-size:13.5px">${esc(wInfo.name)}</div>
                <div class="mut sec-txt">${fEnv.weather} · ${fEnv.temp.toFixed(0)}°C · level +${fEnv.level.toFixed(1)} m · flow ${fEnv.current.toFixed(2)} m/s</div>
              </div>
              ${trapReady ? `<span class="tag yel">TRAP READY: ${waterById(trapReady[1].water).name}</span>` : ''}
            </div>
            <div class="kpi-line">
              <div class="kpi-box"><small>Keepnet</small><b>${state.fish.keepnet.length} (${baht(netVal)})</b></div>
              <div class="kpi-box"><small>Landed</small><b>${state.fish.stats.caught}</b></div>
              <div class="kpi-box"><small>Weekly Match</small><b>${(state.fish.day - 1) % 7 === 6 ? 'TODAY' : 'IN ' + (6 - ((state.fish.day - 1) % 7)) + 'D'}</b></div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button class="alt" data-go="fishing" style="flex:1">FISH HERE →</button>
              <button class="ghost" data-go="fishing:market">MARKET (${baht(netVal)})</button>
              <button class="ghost" data-go="fishing:waters">WATERS (16)</button>
            </div>
          </div>
        </div>

        <!-- Clickable River Gazette Clipping + Pass Time -->
        <div class="pier-foot">
          <button class="gaz gaz-btn" id="pierGazBtn" title="Read The River Gazette">
            <small>THE RIVER GAZETTE · TAP TO READ</small>
            ${esc(lead ? lead.lead : 'Quiet morning below the rice mill.')}
          </button>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="ghost" data-ferry="1">WORK FERRY (+800 ฿ · +1D)</button>
            <button class="ghost" data-sleep="1">${clockOn() && state.fish.hour < 6 ? 'SLEEP TILL SIX' : 'SLEEP (+1D)'}</button>
          </div>
        </div>
      </div>
    </div>
  </div>`;

  // Wire handlers
  host.querySelector('#pierLogBtn')?.addEventListener('click', () => openLogbook && openLogbook());
  host.querySelector('#pierGazBtn')?.addEventListener('click', () => openGazette && openGazette());
  host.querySelector('#pierPreviewTog')?.addEventListener('click', () => { scenePreviewOpen = !scenePreviewOpen; renderPier(host, ctxApp); });
  host.querySelector('#pierResetPreview')?.addEventListener('click', () => {
    state.pierTod = state.actualTod; state.pierChop = state.actualChop; state.pierWx = state.actualWx; state.previewOverride = false;
    renderPier(host, ctxApp); toast('Returned to today\'s actual river conditions.');
  });
  host.querySelector('#pierCalTog')?.addEventListener('click', () => { showFullWeek = !showFullWeek; renderPier(host, ctxApp); });
  host.querySelectorAll('[data-tod]').forEach(b => b.onclick = () => { state.pierTod = +b.dataset.tod; state.previewOverride = (state.pierTod !== state.actualTod || state.pierWx !== state.actualWx); renderPier(host, ctxApp); });
  host.querySelector('[data-wx]')?.addEventListener('click', () => { state.pierWx = state.pierWx === 'rain' ? 'clear' : 'rain'; state.previewOverride = (state.pierTod !== state.actualTod || state.pierWx !== state.actualWx); renderPier(host, ctxApp); });
  host.querySelector('[data-pass]')?.addEventListener('click', () => { triggerPassingBoat(); toast('A rival boat runs past on the far lane.'); });
  host.querySelectorAll('[data-idle]').forEach(b => b.onclick = () => { togglePierIdle(); renderPier(host, ctxApp); });
  host.querySelectorAll('[data-zen]').forEach(b => b.onclick = () => setZenPier(b.dataset.zen === '1'));
  host.querySelector('[data-dismiss-hint]')?.addEventListener('click', () => { state.showHint = false; renderPier(host, ctxApp); });
  host.querySelectorAll('[data-day-idx]').forEach(el => el.onclick = () => { selDayIdx = +el.dataset.dayIdx; renderPier(host, ctxApp); });
  host.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
    const [scr, sub] = b.dataset.go.split(':');
    go(scr, sub ? { drawer: sub } : undefined);
  });
  /* the race button goes to what can be raced today: the meeting if it is on, otherwise the ladder; it used to open on a championship six days off */
  host.querySelector('[data-shoptab]')?.addEventListener('click', (e) => { const b = e.currentTarget; go('shops', b.dataset.shopid ? { shop: b.dataset.shopid } : { tab: b.dataset.shoptab || 'shops' }); });
  host.querySelector('[data-factory]')?.addEventListener('click', () => go('race', { mainTab: 'works', works: 'now' }));
  host.querySelector('[data-ladder]')?.addEventListener('click', () => go('race', { mainTab: 'ladder' }));
  host.querySelector('[data-racehub]')?.addEventListener('click', () => go('race', { mainTab: ch.cur || ch.due === c.day ? 'champ' : nextIdx >= 0 ? 'ladder' : 'events' }));
  host.querySelector('[data-ferry]')?.addEventListener('click', () => confirmAdvanceDay('Working the ferry', () => { C.ferryDay(c); ctxApp.refreshHeader(); renderPier(host, ctxApp); toast('Worked the ferry for a day: +800 ฿.'); }, ctxApp));
  host.querySelector('[data-sleep]')?.addEventListener('click', () => clockOn() && state.fish.hour < 6 ? (state.fish.hour = 6, ctxApp.save(), renderPier(host, ctxApp), toast('Morning. You slept what was left of the night.')) : confirmAdvanceDay('Sleeping', () => { c.day++; c.log.push(`Day ${c.day}. Slept at the pier.`); ctxApp.refreshHeader(); renderPier(host, ctxApp); toast(`Morning: ${fmtDate(c.day).full}.`); }, ctxApp));

  paintMatchingMiniBoat(host.querySelector('#pierMiniBoat'), state);

  // Tap canvas: restores UI if hidden (without casting/advancing!), or fishes if clicking the rod
  const cv = host.querySelector('#pierCanvas');
  if (cv) {
    cv.style.cursor = 'pointer';
    cv.onclick = (ev) => {
      if (document.getElementById('app')?.classList.contains('zen-pier')) { setZenPier(false); return; }
      if (onPierRadio(ev, cv, W, H, 0.5, 0.55)) { openRadio(ctxApp); return; }
      const rect = cv.getBoundingClientRect();
      if ((ev.clientX - rect.left) / rect.width < 0.36) go('fishing');
      else triggerPassingBoat();
    };
  }

  stopPierLoop();
  const drawEnv = { scenery, boatKey, cachedBoat: null, cachedBoatKey: null };
  lastT = performance.now();
  const tick = (now) => {
    const c2 = document.getElementById('pierCanvas');
    if (!c2 || !c2.isConnected) { rafId = null; return; }
    const dt = Math.max(0, Math.min(0.1, (now - lastT) / 1000 || 0.016)); /* a late first frame carries a time from before the loop began */
    lastT = now;
    if (!passer && (nextPassAt -= dt) <= 0) { passer = makePasser(); nextPassAt = nextIrregularPass(); }
    felt(dt); drawPierScene(sharp(c2).x, state, drawEnv, now / 1000, dt);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}
