// LONG/TAIL interactive Audio Engineer's Test Bench.
import { createAudio } from './audio.js';
import {
  LAYER_DEFS,
  ENGINE_PROFILES,
  TURBO_PROFILES,
  GEARBOX_PROFILES,
  SHAFT_PROFILES,
  PROP_PROFILES,
  HULL_MAT_PROFILES,
  SYNTH_PARAM_SCHEMA,
  resolveAcousticConfig,
  defaultMixer,
  loadAudioOverrides,
  saveAudioOverrides,
  clearAudioOverrides,
} from './audio-profiles.js';
import { PARAMS, HINTS, PRESETS } from './presets.js';
import { HULLS, ENGINES, TURBOS, GEARBOXES, SHAFTS, PROPS, EXTRAS, barn } from './career.js';
import { fireWords } from './cycle.js';
import { buildBoat, torqueNA, holds, propLoad } from './sim.js';
import { DRIVE } from './dyno.js';
DRIVE.soon = true; // this page races nobody: see src/dyno.js

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const linToDb = (x) => (x <= 0.0005 ? '-inf' : (20 * Math.log10(x)).toFixed(1));
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------- State
const audio = createAudio();
let overrides = loadAudioOverrides();
let mixer = defaultMixer();
if (overrides.layers) {
  for (const l of LAYER_DEFS) {
    if (overrides.layers[l.id]) mixer.layers[l.id] = Object.assign({}, mixer.layers[l.id], overrides.layers[l.id]);
  }
}

const state = {
  running: false,
  mode: 'dyno',      // 'dyno' | 'manual'
  wot: false,
  macro: null,
  macroT: 0,
  spec: null,
  boat: null,
  rpm: 900,
  thr: 0.08,
  manualRpm: 1200,
  boost: 0,
  imm: 0.85,
  speed: 22,
  slow: 1.0,
  dmg: 0,
  overboostStress: 0,
  missingBlade: false,
  brokenShaft: false,
  holedHull: false,
  lastLoad: 0.15,
  lastTorque: 0,
  lastCut: false,
  lastOverboost: 0,
  slotA: null,
  slotB: null,
  abIsB: false,
  quizActive: false,
  quizAnswer: '',
  activeTab: 'Garage Tuning',
  lastMeter: null,
};

function makeSpecFromPartIds(ids) {
  const h = HULLS[ids.hullId] || HULLS.racer;
  const e = ENGINES[ids.engineId] || ENGINES.four;
  const tb = TURBOS[ids.turboId] || TURBOS.none;
  const gb = GEARBOXES[ids.gearboxId] || GEARBOXES.direct;
  const sh = SHAFTS[ids.shaftId] || SHAFTS.faired;
  const pr = PROPS[ids.propId] || PROPS.cleaver;
  const ex = ids.extras || {};
  return {
    name: `${e.name} test rig`,
    hullId: ids.hullId, engineId: ids.engineId, turboId: ids.turboId,
    gearboxId: ids.gearboxId, shaftId: ids.shaftId, propId: ids.propId,
    hullMat: h.mat, hullLength: h.hullLength,
    hullMass: Math.round(h.hullMass * (ex.strip ? 0.85 : 1)), beam: h.beam,
    engineKw: e.engineKw,
    engineMass: Math.round(e.engineMass * (ex.dryice ? 0.91 : 1)) + (tb.boostBar > 0 ? 12 : 0) + gb.mass,
    redline: e.redline, peakTorqueRpm: e.peakTorqueRpm,
    inertia: +(e.inertia * (ex.flywheel ? 0.6 : 1) + pr.inertia).toFixed(4),
    limiter: e.gov || !!ex.limiter,
    strength: +(e.strength + (ex.forged ? 0.8 : 0) + (ex.studs ? 0.4 : 0)).toFixed(2),
    boostBar: +(tb.boostBar * (ex.intercooler ? 1.12 : 1)).toFixed(2),
    turboLag: +(tb.turboLag * (ex.intercooler ? 0.75 : 1)).toFixed(3),
    spoolRpm: Math.round(tb.spool * e.redline),
    diesel: !!e.diesel,
    enginePos: 0.24,
    shaftLength: clamp(3.0, sh.lenMin, sh.lenMax),
    shaftAngle: 8,
    shaftCd: sh.shaftCd,
    propDiameter: clamp(0.24, pr.dMin, pr.dMax),
    propPitch: clamp(0.28, 0.08, pr.pMax),
    propBlades: pr.blades,
    gearRatio: gb.gMin === gb.gMax ? 1 : (gb.gMax > 1.3 ? 1.4 : gb.gMin < 0.8 ? 0.75 : 1),
    driverMass: 65, skill: 0.8, reckless: 0.5,
    extras: Object.assign({}, ex),
  };
}

function setStatus(msg, isWarn) {
  const el = $('statusLine');
  el.textContent = msg;
  el.style.color = isWarn ? '#ff7a1a' : '#45e6a8';
  clearTimeout(setStatus._t);
  setStatus._t = setTimeout(() => { el.textContent = ''; }, 4000);
}

function loadInitialSpec() {
  try {
    const saved = JSON.parse(localStorage.getItem('longtail.bench.spec') || 'null');
    if (saved && typeof saved.redline === 'number') {
      state.spec = saved;
      if (!state.spec.engineId) state.spec.engineId = resolveAcousticConfig(state.spec).engineId;
      if (!state.spec.turboId) state.spec.turboId = resolveAcousticConfig(state.spec).turboId;
      if (!state.spec.gearboxId) state.spec.gearboxId = resolveAcousticConfig(state.spec).gearboxId;
      if (!state.spec.shaftId) state.spec.shaftId = resolveAcousticConfig(state.spec).shaftId;
      if (!state.spec.propId) state.spec.propId = resolveAcousticConfig(state.spec).propId;
      if (!state.spec.hullId) state.spec.hullId = 'racer';
      state.spec.extras = state.spec.extras || {};
      state.boat = buildBoat(state.spec, 0);
      return;
    }
  } catch (e) { /* ignore */ }
  state.spec = makeSpecFromPartIds({ hullId: 'racer', engineId: 'four', turboId: 'none', gearboxId: 'direct', shaftId: 'faired', propId: 'cleaver', extras: { limiter: true } });
  state.boat = buildBoat(state.spec, 0);
}

function rebuildBoat() {
  state.boat = buildBoat(state.spec, 0);
  if (state.running) audio.updatePreview(null, state.spec);
  renderInspector();
}

// ---------------------------------------------------------------- Rig Selectors
function buildRigUI() {
  const selDef = [
    ['engineId', 'Engine (24)', Object.entries({ ...ENGINES, ...barn('engine') }).map(([k, v]) => [k, `${v.name} · ${v.engineKw}kW`])],
    ['turboId', 'Induction (13)', Object.entries(TURBOS).map(([k, v]) => [k, `${v.name}${v.boostBar ? ` +${v.boostBar}b` : ''}`])],
    ['gearboxId', 'Gearbox (7)', Object.entries(GEARBOXES).map(([k, v]) => [k, v.name])],
    ['shaftId', 'Shaft (7)', Object.entries(SHAFTS).map(([k, v]) => [k, `${v.name} (Cd ${v.shaftCd})`])],
    ['propId', 'Propeller (9)', Object.entries(PROPS).map(([k, v]) => [k, `${v.name} (${v.blades}b)`])],
    ['hullId', 'Hull Material (18)', Object.entries(HULLS).map(([k, v]) => [k, `${v.name} (${v.mat})`])],
  ];
  $('rigSelectors').innerHTML = selDef.map(([id, label, opts]) =>
    `<div class="field"><label for="sel_${id}">${label}</label><select id="sel_${id}">${opts.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>`
  ).join('');

  for (const [id] of selDef) {
    $('sel_' + id).onchange = () => {
      const ids = {
        engineId: $('sel_engineId').value,
        turboId: $('sel_turboId').value,
        gearboxId: $('sel_gearboxId').value,
        shaftId: $('sel_shaftId').value,
        propId: $('sel_propId').value,
        hullId: $('sel_hullId').value,
        extras: Object.assign({}, state.spec.extras || {}),
      };
      state.spec = makeSpecFromPartIds(ids);
      state.rpm = Math.min(state.spec.redline, Math.max(700, state.rpm));
      state.boost = 0;
      rebuildBoat();
      syncRigUI();
    };
  }

  $('extrasRow').innerHTML = '<span style="color:var(--mut);font-size:10px;text-transform:uppercase;margin-right:4px">Extras:</span>'
    + Object.entries(EXTRAS).map(([k, x]) => `<label title="${x.note}"><input type="checkbox" data-ex="${k}"> ${x.name}</label>`).join('');
  $('extrasRow').onchange = (e) => {
    const k = e.target.dataset.ex;
    if (!k) return;
    state.spec.extras = state.spec.extras || {};
    state.spec.extras[k] = e.target.checked;
    if (k === 'limiter') state.spec.limiter = e.target.checked;
    state.spec = makeSpecFromPartIds({
      engineId: state.spec.engineId || 'four', turboId: state.spec.turboId || 'none',
      gearboxId: state.spec.gearboxId || 'direct', shaftId: state.spec.shaftId || 'faired',
      propId: state.spec.propId || 'cleaver', hullId: state.spec.hullId || 'racer',
      extras: state.spec.extras,
    });
    rebuildBoat();
    syncFaultUI();
  };
}

function syncRigUI() {
  const cfg = resolveAcousticConfig(state.spec, overrides);
  for (const id of ['engineId', 'turboId', 'gearboxId', 'shaftId', 'propId', 'hullId']) {
    const el = $('sel_' + id);
    if (!el) continue;
    const val = id === 'hullId' ? (state.spec.hullId || 'racer') : cfg[id];
    if (val && el.querySelector(`option[value="${val}"]`)) el.value = val;
  }
  const ex = state.spec.extras || {};
  $('extrasRow').querySelectorAll('input[data-ex]').forEach((cb) => { cb.checked = !!ex[cb.dataset.ex]; });
}

// ---------------------------------------------------------------- Transport & Faults UI
function buildTransportUI() {
  const rows = [
    ['thr', 'Throttle', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`],
    ['manualRpm', 'Manual RPM', 400, 12000, 25, (v) => `${Math.round(v)} rpm`],
    ['imm', 'Prop immersion', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`],
    ['speed', 'Boat speed', 0, 55, 0.5, (v) => `${(v * 3.6).toFixed(0)} km/h`],
    ['slow', 'Slow-motion', 0.2, 1.5, 0.05, (v) => `${v.toFixed(2)}x`],
  ];
  $('transportRows').innerHTML = rows.map(([k, label, min, max, step, fmt]) =>
    `<div class="ctrl-row"><label for="tr_${k}">${label}</label><input id="tr_${k}" type="range" min="${min}" max="${max}" step="${step}" value="${state[k]}"><output id="tro_${k}">${fmt(state[k])}</output></div>`
  ).join('');
  for (const [k, , , , , fmt] of rows) {
    $('tr_' + k).oninput = (e) => {
      state[k] = +e.target.value;
      $('tro_' + k).textContent = fmt(state[k]);
      if (k === 'manualRpm') { state.mode = 'manual'; updateModeBtns(); }
    };
  }

  const faultDefs = [
    ['dmg', 'Engine wear / damage', 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`],
    ['overboostStress', 'Over-boost knock stress', 0, 1.5, 0.02, (v) => `${Math.round(v * 100)}%`],
  ];
  $('faultRows').innerHTML = faultDefs.map(([k, label, min, max, step, fmt]) =>
    `<div class="ctrl-row"><label for="fl_${k}">${label}</label><input id="fl_${k}" type="range" min="${min}" max="${max}" step="${step}" value="${state[k]}"><output id="flo_${k}">${fmt(state[k])}</output></div>`
  ).join('') + `
    <div class="extras-row" style="margin-top:6px;padding-top:6px">
      <label><input id="fl_limiter" type="checkbox"> Rev limiter fitted</label>
      <label><input id="fl_blade" type="checkbox"> Missing prop blade</label>
      <label><input id="fl_shaft" type="checkbox"> Broken drive shaft</label>
      <label><input id="fl_holed" type="checkbox"> Holed hull (gurgle)</label>
    </div>`;
  for (const [k, , , , , fmt] of faultDefs) {
    $('fl_' + k).oninput = (e) => { state[k] = +e.target.value; $('flo_' + k).textContent = fmt(state[k]); };
  }
  $('fl_limiter').onchange = (e) => { state.spec.limiter = e.target.checked; if (state.running) audio.updatePreview(null, state.spec); };
  $('fl_blade').onchange = (e) => { state.missingBlade = e.target.checked; };
  $('fl_shaft').onchange = (e) => { state.brokenShaft = e.target.checked; };
  $('fl_holed').onchange = (e) => { state.holedHull = e.target.checked; };

  syncFaultUI();
}

function syncFaultUI() {
  $('fl_limiter').checked = !!state.spec.limiter;
  $('fl_blade').checked = !!state.missingBlade;
  $('fl_shaft').checked = !!state.brokenShaft;
  $('fl_holed').checked = !!state.holedHull;
  $('fl_dmg').value = state.dmg; $('flo_dmg').textContent = `${Math.round(state.dmg * 100)}%`;
  $('fl_overboostStress').value = state.overboostStress; $('flo_overboostStress').textContent = `${Math.round(state.overboostStress * 100)}%`;
}

function updateModeBtns() {
  $('btnModeDyno').classList.toggle('on', state.mode === 'dyno');
  $('btnModeManual').classList.toggle('on', state.mode === 'manual');
}

// ---------------------------------------------------------------- 10-Channel Mixer
const meterEls = [];
function buildMixerUI() {
  $('mixerGrid').innerHTML = LAYER_DEFS.map((l, i) => `
    <div class="strip">
      <div class="strip-bar" style="background:${l.color}"></div>
      <div class="strip-name" style="color:${l.color}">${l.label}</div>
      <div class="strip-full">${l.full}</div>
      <div class="strip-ms">
        <button class="ms-btn mute" data-mi="${l.id}" title="Mute ${l.label}">M</button>
        <button class="ms-btn solo" data-si="${l.id}" title="Solo ${l.label}">S</button>
      </div>
      <div class="fader-wrap">
        <input class="fader-vert" type="range" min="0" max="2.5" step="0.01" data-gi="${l.id}" value="${mixer.layers[l.id].gain}">
        <div class="meter"><div class="meter-rms" id="mrms_${i}" style="background:${l.color}"></div><div class="meter-pk" id="mpk_${i}"></div></div>
      </div>
      <div class="strip-db" id="mdb_${l.id}">${linToDb(mixer.layers[l.id].gain)} dB</div>
    </div>
  `).join('');

  meterEls.length = 0;
  for (let i = 0; i < LAYER_DEFS.length; i++) {
    meterEls.push({ rms: $('mrms_' + i), pk: $('mpk_' + i) });
  }

  $('mixerGrid').addEventListener('click', (e) => {
    const m = e.target.dataset.mi;
    const s = e.target.dataset.si;
    if (m) { mixer.layers[m].mute = !mixer.layers[m].mute; syncMixerUI(); audio.setMixer(mixer); }
    if (s) { mixer.layers[s].solo = !mixer.layers[s].solo; syncMixerUI(); audio.setMixer(mixer); }
  });
  $('mixerGrid').addEventListener('input', (e) => {
    const g = e.target.dataset.gi;
    if (!g) return;
    mixer.layers[g].gain = +e.target.value;
    $('mdb_' + g).textContent = `${linToDb(mixer.layers[g].gain)} dB`;
    audio.setMixer(mixer);
  });

  $('masterGain').oninput = (e) => {
    mixer.master = +e.target.value;
    $('masterDb').textContent = `${linToDb(mixer.master)} dB`;
    audio.setMixer(mixer);
  };
  $('btnClearMS').onclick = () => {
    for (const l of LAYER_DEFS) { mixer.layers[l.id].mute = false; mixer.layers[l.id].solo = false; }
    syncMixerUI(); audio.setMixer(mixer);
  };
  $('irPreset').value = overrides.riverIR || 'canal';
  $('irPreset').onchange = () => {
    audio.setRiverIR($('irPreset').value);
    overrides.riverIR = $('irPreset').value;
    setStatus(`River IR: ${$('irPreset').value}`);
  };
  $('irFile').onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const ok = await audio.loadCustomIR(buf);
    if (ok) {
      $('irCustomOpt').disabled = false;
      $('irCustomOpt').textContent = `Custom: ${file.name.slice(0, 20)}`;
      $('irPreset').value = 'custom';
      setStatus(`Loaded custom IR: ${file.name}`);
    } else {
      setStatus('Failed to decode IR audio file', true);
    }
  };
  syncMixerUI();
}

function syncMixerUI() {
  for (const l of LAYER_DEFS) {
    const st = mixer.layers[l.id];
    const mb = document.querySelector(`[data-mi="${l.id}"]`);
    const sb = document.querySelector(`[data-si="${l.id}"]`);
    const gb = document.querySelector(`[data-gi="${l.id}"]`);
    if (mb) mb.classList.toggle('on', !!st.mute);
    if (sb) sb.classList.toggle('on', !!st.solo);
    if (gb) gb.value = st.gain;
    const db = $('mdb_' + l.id);
    if (db) db.textContent = `${linToDb(st.gain)} dB`;
  }
}

// ---------------------------------------------------------------- Parameter Inspector & Garage Tuning
const SOUND_PARAMS = PARAMS.filter(([k]) => !['skill', 'reckless', 'steady', 'care', 'driverMass', 'enginePos', 'shaftAngle'].includes(k));
const TABS = ['Garage Tuning', 'Combustion', 'Waveguide', 'Intake', 'Induction', 'Mechanical', 'Hydro', 'Master'];

function buildTabs() {
  $('inspectorTabs').innerHTML = TABS.map((t) => `<button class="tab-btn${t === state.activeTab ? ' on' : ''}" data-tab="${t}">${t}</button>`).join('');
  $('inspectorTabs').onclick = (e) => {
    const t = e.target.dataset.tab;
    if (!t) return;
    state.activeTab = t;
    $('inspectorTabs').querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    renderInspector();
  };
}

function renderInspector() {
  const grid = $('inspectorGrid');
  if (state.activeTab === 'Garage Tuning') {
    $('inspectorHint').textContent = 'Real physics sliders from LONG/TAIL garage — every change updates sound & dyno curve live';
    grid.innerHTML = SOUND_PARAMS.map(([k, label, min, max, step, unit]) => {
      const val = state.spec[k] !== undefined ? state.spec[k] : (k === 'shaftCd' ? 0.6 : k === 'gearRatio' ? 1 : min);
      return `<div class="ctrl-row" title="${HINTS[k] || ''}"><label>${label}</label><input type="range" data-sp="${k}" min="${min}" max="${max}" step="${step}" value="${val}"><output id="spo_${k}">${(+val).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}${unit ? ' ' + unit : ''}</output></div>`;
    }).join('');
    grid.oninput = (e) => {
      const k = e.target.dataset.sp;
      if (!k) return;
      state.spec[k] = +e.target.value;
      const def = SOUND_PARAMS.find((p) => p[0] === k);
      $('spo_' + k).textContent = `${state.spec[k].toFixed(def[4] < 0.1 ? 2 : def[4] < 1 ? 1 : 0)}${def[5] ? ' ' + def[5] : ''}`;
      state.boat = buildBoat(state.spec, 0);
      if (state.running) audio.updatePreview(null, state.spec);
    };
    return;
  }

  const cfg = resolveAcousticConfig(state.spec, overrides);
  const engId = cfg.engineId;
  $('inspectorHint').textContent = `Per-engine DSP override for "${cfg.engineName}" (${engId}) — click Save Overrides to sync into the game`;
  const list = SYNTH_PARAM_SCHEMA.filter((p) => p.group === state.activeTab);
  grid.innerHTML = list.map((p) => {
    const val = cfg[p.key] !== undefined ? cfg[p.key] : p.min;
    const dec = p.step < 0.05 ? 2 : p.step < 1 ? 1 : 0;
    return `<div class="ctrl-row"><label>${p.label}</label><input type="range" data-ov="${p.key}" min="${p.min}" max="${p.max}" step="${p.step}" value="${val}"><output id="ovo_${p.key}">${(+val).toFixed(dec)}${p.unit ? ' ' + p.unit : ''}</output></div>`;
  }).join('');
  grid.oninput = (e) => {
    const k = e.target.dataset.ov;
    if (!k) return;
    const p = SYNTH_PARAM_SCHEMA.find((x) => x.key === k);
    const v = +e.target.value;
    overrides.engine = overrides.engine || {};
    overrides.engine[engId] = overrides.engine[engId] || {};
    overrides.engine[engId][k] = v;
    const dec = p.step < 0.05 ? 2 : p.step < 1 ? 1 : 0;
    $('ovo_' + k).textContent = `${v.toFixed(dec)}${p.unit ? ' ' + p.unit : ''}`;
    audio.setOverrides(overrides);
    if (state.running) audio.updatePreview(null, state.spec);
  };
}

// ---------------------------------------------------------------- Audio Start / Macros / A/B / Blind Quiz
function togglePower() {
  if (state.running) {
    state.running = false;
    audio.setMetering(false);
    audio.stopPreview();
    $('btnPower').textContent = 'START AUDIO';
    $('btnPower').classList.remove('on');
    $('engineBadge').textContent = 'AUDIO OFF';
    $('engineBadge').className = 'badge';
    return;
  }
  audio.resume();
  audio.setOverrides(overrides);
  audio.setMixer(mixer);
  audio.setRiverIR($('irPreset').value);
  audio.setMetering(true);
  audio.startPreview(state.spec);
  state.running = true;
  $('btnPower').textContent = 'STOP AUDIO';
  $('btnPower').classList.add('on');
  updateEngineBadge();
}

function updateEngineBadge() {
  const st = audio.getState();
  if (!state.running) return;
  $('engineBadge').textContent = st.usingWorklet ? `WORKLET · ${st.sampleRate} Hz` : `FALLBACK · ${st.sampleRate} Hz`;
  $('engineBadge').className = st.usingWorklet ? 'badge on' : 'badge warn';
}

function startMacro(name) {
  if (!state.running) togglePower();
  if (name === 'stopmacro') { state.macro = null; state.wot = false; setStatus('Macro stopped'); return; }
  state.macro = name; state.macroT = 0;
  if (name === 'pull') { state.mode = 'dyno'; state.rpm = 900; state.boost = 0; state.imm = 0.88; $('tr_imm').value = 0.88; $('tro_imm').textContent = '88%'; }
  else if (name === 'limiter') { state.mode = 'dyno'; state.spec.limiter = true; state.rpm = state.spec.redline * 0.85; state.imm = 0.1; syncFaultUI(); }
  else if (name === 'knock') { state.mode = 'dyno'; state.overboostStress = 1.35; state.rpm = state.spec.peakTorqueRpm * 0.85; state.imm = 0.98; syncFaultUI(); }
  else if (name === 'misfire') { state.mode = 'manual'; state.dmg = 0.78; state.manualRpm = Math.max(950, state.spec.redline * 0.25); syncFaultUI(); }
  else if (name === 'vent') { state.mode = 'dyno'; state.rpm = state.spec.redline * 0.72; }
  updateModeBtns();
  setStatus(`Running macro: ${name}`);
}

function pickBlindQuiz() {
  const engIds = [...Object.keys(ENGINES), ...Object.keys(barn('engine'))];
  const modes = ['engine', 'engine', 'engine', 'turbo', 'fault'];
  const kind = modes[Math.floor(Math.random() * modes.length)];
  const eId = engIds[Math.floor(Math.random() * engIds.length)];
  let tbId = 'none';
  state.dmg = 0; state.overboostStress = 0; state.missingBlade = false;
  if (kind === 'turbo') {
    const tbs = ['charger', 'screw', 'vnt', 'big', 'rice', 'compound', 'jet'];
    tbId = tbs[Math.floor(Math.random() * tbs.length)];
    state.quizAnswer = `Turbo/Blower: ${TURBOS[tbId].name} on ${ENGINES[eId].name}`;
  } else if (kind === 'fault') {
    const f = Math.floor(Math.random() * 3);
    if (f === 0) { state.overboostStress = 1.35; state.quizAnswer = `Fault: Over-boost detonation knock (${ENGINES[eId].name})`; }
    else if (f === 1) { state.dmg = 0.78; state.quizAnswer = `Fault: Severe wear / rod knock / misfire (${ENGINES[eId].name})`; }
    else { state.missingBlade = true; state.imm = 0.9; state.quizAnswer = `Fault: Missing propeller blade (${ENGINES[eId].name})`; }
  } else {
    state.quizAnswer = `Engine: ${ENGINES[eId].name} (${ENGINE_PROFILES[eId].cyl}-cyl${fireWords(ENGINE_PROFILES[eId]) ? ' ' + fireWords(ENGINE_PROFILES[eId]) : ''})`;
  }
  state.spec = makeSpecFromPartIds({ engineId: eId, turboId: tbId, gearboxId: 'direct', shaftId: 'faired', propId: 'cleaver', hullId: 'racer', extras: { limiter: true } });
  rebuildBoat();
  syncRigUI(); syncFaultUI();
  state.quizActive = true;
  $('quizBox').classList.add('on');
  $('quizPrompt').textContent = 'Listen closely (eyes closed!) — click Reveal when ready.';
  $('rigSelectors').style.filter = 'blur(8px)';
  $('rigSelectors').style.pointerEvents = 'none';
  if (!state.running) togglePower();
  startMacro(kind === 'fault' && state.overboostStress > 1 ? 'knock' : kind === 'fault' && state.dmg > 0.5 ? 'misfire' : 'blips');
}

function exitQuiz() {
  state.quizActive = false;
  $('quizBox').classList.remove('on');
  $('rigSelectors').style.filter = '';
  $('rigSelectors').style.pointerEvents = '';
}

function bindTopButtons() {
  $('btnPower').onclick = togglePower;
  $('btnBack').onclick = () => { window.location.href = 'index.html'; };
  $('btnLoadGame').onclick = () => { loadInitialSpec(); syncRigUI(); syncFaultUI(); rebuildBoat(); setStatus('Loaded current boat from game'); };
  $('btnStoreA').onclick = () => { state.slotA = { spec: clone(state.spec), mixer: clone(mixer), overrides: clone(overrides) }; $('btnAB').disabled = !state.slotB; setStatus('Stored Snapshot A'); };
  $('btnStoreB').onclick = () => { state.slotB = { spec: clone(state.spec), mixer: clone(mixer), overrides: clone(overrides) }; $('btnAB').disabled = !state.slotA; setStatus('Stored Snapshot B'); };
  $('btnAB').onclick = () => {
    if (!state.slotA || !state.slotB) return;
    state.abIsB = !state.abIsB;
    const snap = state.abIsB ? state.slotB : state.slotA;
    state.spec = clone(snap.spec); mixer = clone(snap.mixer); overrides = clone(snap.overrides);
    audio.setOverrides(overrides); audio.setMixer(mixer); rebuildBoat(); syncRigUI(); syncMixerUI(); syncFaultUI();
    $('btnAB').textContent = state.abIsB ? 'A / [B]' : '[A] / B';
    setStatus(`Switched to Snapshot ${state.abIsB ? 'B' : 'A'}`);
  };
  $('btnQuiz').onclick = pickBlindQuiz;
  $('btnQuizReveal').onclick = () => { $('quizPrompt').textContent = state.quizAnswer; $('rigSelectors').style.filter = ''; $('rigSelectors').style.pointerEvents = ''; };
  $('btnQuizNext').onclick = pickBlindQuiz;
  $('btnQuizExit').onclick = exitQuiz;
  $('btnSaveOv').onclick = () => {
    overrides.layers = {};
    for (const l of LAYER_DEFS) overrides.layers[l.id] = clone(mixer.layers[l.id]);
    overrides.riverIR = $('irPreset').value;
    saveAudioOverrides(overrides);
    setStatus('Saved overrides to game (live-synced via localStorage)');
  };
  $('btnExport').onclick = () => {
    const payload = JSON.stringify({ overrides, mixer, spec: state.spec }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    a.download = `longtail-audio-${resolveAcousticConfig(state.spec).engineId}.json`;
    a.click();
    setStatus('Exported JSON preset');
  };
  $('btnImport').onclick = () => $('fileImport').click();
  $('fileImport').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.overrides) overrides = data.overrides;
      if (data.mixer) mixer = data.mixer;
      if (data.spec) state.spec = data.spec;
      audio.setOverrides(overrides); audio.setMixer(mixer); rebuildBoat(); syncRigUI(); syncMixerUI(); syncFaultUI();
      setStatus(`Imported ${f.name}`);
    } catch (err) { setStatus('Invalid JSON file', true); }
  };
  $('btnResetEng').onclick = () => {
    const id = resolveAcousticConfig(state.spec).engineId;
    if (overrides.engine && overrides.engine[id]) delete overrides.engine[id];
    audio.setOverrides(overrides); renderInspector(); setStatus(`Reset DSP overrides for ${id}`);
  };
  $('btnResetAll').onclick = () => {
    clearAudioOverrides();
    overrides = { global: {}, engine: {}, layers: {}, riverIR: 'canal' };
    mixer = defaultMixer();
    audio.setOverrides(overrides); audio.setMixer(mixer); audio.setRiverIR('canal');
    $('irPreset').value = 'canal'; syncMixerUI(); renderInspector();
    setStatus('Cleared all audio overrides');
  };

  $('btnModeDyno').onclick = () => { state.mode = 'dyno'; updateModeBtns(); };
  $('btnModeManual').onclick = () => { state.mode = 'manual'; updateModeBtns(); };

  const wotBtn = $('btnWOT');
  wotBtn.onpointerdown = (e) => { e.preventDefault(); if (!state.running) togglePower(); state.macro = null; state.wot = true; };
  const wotUp = () => { state.wot = false; };
  wotBtn.onpointerup = wotUp; wotBtn.onpointerleave = wotUp; wotBtn.onpointercancel = wotUp;

  addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'INPUT') {
      e.preventDefault();
      if (!state.running) togglePower();
      state.macro = null; state.wot = true;
    }
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space') state.wot = false; });

  document.querySelectorAll('[data-macro]').forEach((b) => { b.onclick = () => startMacro(b.dataset.macro); });
  $('eventBtns').addEventListener('click', (e) => {
    const ev = e.target.dataset.ev;
    if (!ev) return;
    if (!state.running) togglePower();
    audio.event(ev, { intensity: 0.9, hullMat: state.spec.hullMat || 'teak', shaftId: state.spec.shaftId, propId: state.spec.propId });
    setStatus(`Triggered event: ${ev}`);
  });
}

// ---------------------------------------------------------------- Physics Dyno Simulation Loop (40 Hz -> 240 Hz substeps)
const PL = { thrust: 0, Q: 0, J: 0 };
function stepBenchPhysics() {
  const s = state.spec;
  const b = state.boat || (state.boat = buildBoat(s, 0));
  const dt = 1 / 240;
  const sub = 6;
  let thrCmd = state.wot ? 1.0 : state.thr;
  let loaded = false;

  for (let i = 0; i < sub; i++) {
    if (state.macro) {
      state.macroT += dt;
      const mt = state.macroT;
      if (state.macro === 'blips') {
        const ph = mt % 4.2;
        thrCmd = ph < 1.1 ? 0.06 : ph < 1.65 ? 0.95 : ph < 2.5 ? 0.0 : ph < 2.85 ? 0.72 : 0.06;
        loaded = false;
      } else if (state.macro === 'pull') {
        thrCmd = mt < 0.6 ? 0.06 : mt < 4.8 ? 1.0 : 0.0;
        loaded = mt >= 0.6 && mt < 4.8;
        state.speed = loaded ? Math.min(40, (mt - 0.6) * 8.5) : Math.max(0, state.speed - 4 * dt);
        if (mt > 6.5) state.macroT = 0;
      } else if (state.macro === 'vent') {
        thrCmd = 0.95; loaded = true;
        state.imm = 0.5 + 0.45 * Math.sin(mt * 5.2);
      } else if (state.macro === 'limiter') {
        thrCmd = 1.0; loaded = false;
      } else if (state.macro === 'knock') {
        thrCmd = 1.0; loaded = true; state.imm = 0.98;
      } else if (state.macro === 'misfire') {
        thrCmd = 0.16 + 0.08 * Math.sin(mt * 1.4);
      }
    }

    state.thr += (thrCmd - state.thr) * 0.14;
    const cut = !!(s.limiter && state.rpm > s.redline);
    const thr = cut ? 0 : state.thr;
    const fric = b.Tpk * (0.05 + 0.09 * state.rpm / s.redline);
    if (s.boostBar > 0) {
      const flow = state.rpm * (0.35 + 0.65 * thr);
      const tg = clamp((flow - 0.55 * s.spoolRpm) / (0.55 * s.spoolRpm), 0, 1) * (0.15 + 0.85 * thr) * s.boostBar;
      const tau = tg > state.boost ? Math.max(0.05, s.turboLag) : 0.2 * s.turboLag + 0.05;
      state.boost += (tg - state.boost) * dt / tau;
    } else state.boost = 0;

    const tNA = torqueNA(b, state.rpm);
    const tGross = tNA * (1 + 0.85 * state.boost) * thr;
    let Te = tGross - fric;
    if (state.rpm < 850) Te += Math.min(b.Tpk * 0.6, (850 - state.rpm) * 0.4);

    if (state.mode === 'dyno') {
      const immFactor = state.imm * Math.sqrt(state.imm);
      const qProp = (loaded && !state.brokenShaft) ? propLoad(s, state.rpm, state.speed * 0.55, PL).Q * immFactor * 0.60 : 0;
      state.rpm = clamp(state.rpm + (Te - qProp) / Math.max(0.03, s.inertia) * dt * 60 / (Math.PI * 2), 550, s.redline * 1.18);
      state.lastLoad = clamp(qProp / Math.max(1, tNA * (1 + 0.85 * state.boost)), 0, 1.5);
    } else {
      state.rpm = state.manualRpm;
      state.lastLoad = clamp(0.15 + 0.85 * state.thr, 0, 1.2);
    }
    state.lastTorque = Te;
    state.lastCut = cut;
    state.lastOverboost = Math.max(state.overboostStress, tGross / Math.max(1, holds(b)));
  }

  // Push telemetry to audio engine
  if (state.running) {
    const cfg = resolveAcousticConfig(s, overrides);
    audio.updatePreview({
      rpm: state.rpm,
      throttle: state.thr,
      boost: s.boostBar > 0 ? state.boost / s.boostBar : 0,
      load: state.lastLoad,
      torque: state.lastTorque,
      speed: state.speed,
      immersion: state.imm,
      wetLen: state.speed > 2 ? s.hullLength * 0.35 : s.hullLength * 0.5,
      shaftDrag: state.speed * state.speed * (s.shaftCd || 0.6) * 1.6,
      dmg: state.dmg,
      overboost: state.lastOverboost,
      slow: state.slow,
      cut: state.lastCut,
      launched: true,
      blown: false,
      stalled: false,
      crashed: false,
      holed: state.holedHull,
      drive: state.brokenShaft ? 0 : 1,
      bladesLeft: state.missingBlade ? Math.max(1, cfg.blades - 1) : cfg.blades,
      blades: cfg.blades,
    }, s);
  }
}

// ---------------------------------------------------------------- Meters & HiDPI Analyzers
audio.onMeters((m) => {
  state.lastMeter = m;
  for (let i = 0; i < meterEls.length; i++) {
    const pk = Math.min(1, Math.pow(m.peak[i] || 0, 0.55));
    const rms = Math.min(1, Math.pow(m.rms[i] || 0, 0.55));
    meterEls[i].rms.style.height = `${(rms * 100).toFixed(1)}%`;
    meterEls[i].pk.style.bottom = `${Math.min(98, pk * 100).toFixed(1)}%`;
  }
  if (typeof m.dspMs === 'number' && m.dspMs >= 0) {
    const us = m.dspMs * 1000;
    $('dspBadge').textContent = `${us.toFixed(0)} µs/blk`;
    $('dspBadge').className = us < 800 ? 'badge on' : 'badge warn';
  } else {
    $('dspBadge').textContent = 'RT OK (128f)';
    $('dspBadge').className = 'badge on';
  }
  updateEngineBadge();
});

const scopeBuf = new Float32Array(2048);
const fftBuf = new Float32Array(2048);

function sizeCanvas(cv) {
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const w = Math.max(240, Math.round(cv.clientWidth || 400));
  const h = Math.max(120, Math.round(cv.clientHeight || 185));
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawVisuals() {
  requestAnimationFrame(drawVisuals);
  const an = audio.getAnalyser();
  const cfg = resolveAcousticConfig(state.spec, overrides);
  const crankHz = state.rpm / 60;
  const firingHz = crankHz * (cfg.cyl / (cfg.cycleDeg / 360));
  const propBpf = (crankHz / Math.max(0.4, state.spec.gearRatio || 1)) * Math.max(1, state.missingBlade ? cfg.blades - 1 : cfg.blades);
  const sr = (audio.getState().sampleRate || 48000);

  // Scope
  {
    const { ctx, w, h } = sizeCanvas($('cvScope'));
    ctx.fillStyle = '#070910'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1b2034'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h / 2 + 0.5); ctx.lineTo(w, h / 2 + 0.5); ctx.stroke();
    let peak = 0;
    if (an && state.running) {
      an.getFloatTimeDomainData(scopeBuf);
      ctx.strokeStyle = '#45e6a8'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      // Trigger on rising zero crossing for rock-steady waveform display
      let start = 0;
      for (let i = 1; i < 600; i++) { if (scopeBuf[i - 1] <= 0 && scopeBuf[i] > 0) { start = i; break; } }
      const n = Math.min(1024, scopeBuf.length - start);
      for (let i = 0; i < n; i++) {
        const v = scopeBuf[start + i];
        if (Math.abs(v) > peak) peak = Math.abs(v);
        const x = (i / (n - 1)) * w;
        const y = h / 2 - clamp(v, -1, 1) * (h * 0.44);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    $('peakReadout').textContent = `Peak: ${linToDb(peak)} dBFS`;
  }

  // Log-frequency FFT spectrum + causal harmonic order cursors
  {
    const { ctx, w, h } = sizeCanvas($('cvFFT'));
    ctx.fillStyle = '#070910'; ctx.fillRect(0, 0, w, h);
    const fLo = 20, fHi = 20000;
    const fToX = (f) => (Math.log10(clamp(f, fLo, fHi) / fLo) / Math.log10(fHi / fLo)) * w;

    // Grid
    ctx.font = '10px ui-monospace, monospace'; ctx.fillStyle = '#6c7490'; ctx.strokeStyle = '#181c2e'; ctx.lineWidth = 1;
    for (const f of [30, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
      const x = Math.round(fToX(f)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h - 14); ctx.stroke();
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), Math.min(w - 22, x + 2), h - 3);
    }

    // Harmonic order cursors
    const drawCursor = (f, col, label, alpha = 0.45) => {
      if (f < fLo || f > fHi) return;
      const x = fToX(f);
      ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x, h - 14); ctx.stroke();
      if (label) { ctx.globalAlpha = Math.min(1, alpha + 0.35); ctx.fillStyle = col; ctx.fillText(label, x + 2, 11); }
      ctx.restore();
    };
    for (const ord of [0.5, 1, 1.5, 2, 3, 4, 5, 6, 10]) {
      drawCursor(crankHz * ord, '#ffe14a', ord === 1 || ord === 2 || ord === 3 ? `${ord}×` : '', 0.22);
    }
    drawCursor(firingHz, '#ff2e93', `FIRE`, 0.78);
    if (!state.brokenShaft && state.imm > 0.05) drawCursor(propBpf, '#45e6a8', `BPF`, 0.65);
    if (cfg.turboKind !== 'none' && state.lastMeter) {
      const ts = state.lastMeter.turboShaft || 0;
      const tf = cfg.whineHi / 3.2 * Math.sqrt(0.015 + 0.985 * ts);
      drawCursor(tf, '#ff7a1a', 'TURBO', 0.7);
    }

    // Spectrum trace
    if (an && state.running) {
      an.getFloatFrequencyData(fftBuf);
      const bins = fftBuf.length;
      ctx.strokeStyle = '#19e3ff'; ctx.fillStyle = 'rgba(25,227,255,0.12)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (let i = 1; i < bins; i++) {
        const f = (i * sr) / (bins * 2);
        if (f < fLo || f > fHi) continue;
        const x = fToX(f);
        const db = clamp(fftBuf[i], -96, 0);
        const y = ((0 - db) / 96) * (h - 24) + 10;
        if (!started) { ctx.moveTo(x, h - 14); ctx.lineTo(x, y); started = true; }
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h - 14);
      ctx.stroke();
      ctx.fill();
    }
  }

  // Live numeric telemetry strip
  const ts = state.lastMeter ? (state.lastMeter.turboShaft || 0) : 0;
  const pipeHz = state.lastMeter ? (state.lastMeter.pipeFundHz || 0) : 0;
  $('telemStrip').innerHTML = [
    ['RPM', `${Math.round(state.rpm)} / ${state.spec.redline}`, state.rpm > state.spec.redline ? 'bad' : ''],
    ['Crank Hz', `${crankHz.toFixed(1)} Hz`, 'cyan'],
    ['Firing Hz', `${firingHz.toFixed(1)} Hz`, 'pink'],
    ['Prop BPF', `${propBpf.toFixed(1)} Hz`, ''],
    ['Boost', `${state.boost.toFixed(2)} / ${state.spec.boostBar} bar`, 'cyan'],
    ['Turbo Spool', `${Math.round(ts * 100)}%`, ''],
    ['Load', `${Math.round(state.lastLoad * 100)}%`, ''],
    ['Overboost', `${Math.round(state.lastOverboost * 100)}%`, state.lastOverboost > 0.9 ? 'bad' : ''],
    ['Pipe Fund.', `${pipeHz.toFixed(0)} Hz`, 'cyan'],
    ['Config', `${cfg.cyl}c · ${(fireWords(cfg) || '4T').replace(/^./, (q) => q.toUpperCase())}`, 'pink'],
  ].map(([k, v, cls]) => `<div class="tcell"><div class="k">${k}</div><div class="v ${cls}">${v}</div></div>`).join('');
}

// ---------------------------------------------------------------- Boot
loadInitialSpec();
buildRigUI();
syncRigUI();
buildTransportUI();
buildMixerUI();
buildTabs();
renderInspector();
bindTopButtons();
setInterval(stepBenchPhysics, 25);
requestAnimationFrame(drawVisuals);
