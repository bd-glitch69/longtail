// LONG/TAIL acoustic profiles, physical parameter mapping, mixer schema, and override persistence.
// Pure ES module (zero DOM dependencies except guarded localStorage helpers) so Node tests and AudioWorklet can share it.

import { driveOf } from './propload.js';
import { cleanMods, coolKind, exhaustOf, recipeOf, spinOf, voiced, whole } from './engine-mods.js';
export const AUDIO_STORAGE_KEY = 'longtail.audio.v1';

// ---------------------------------------------------------------- Layer definitions (10 causal stems)
export const LAYER_DEFS = [
  { id: 'exhaust', label: 'Exhaust',      full: '1D Exhaust Waveguide',      color: '#ff2e93', defaultGain: 1.05 },
  { id: 'rasp',    label: 'Rasp',         full: 'Exhaust Gas Turbulence',    color: '#ff7a1a', defaultGain: 0.52 },
  { id: 'intake',  label: 'Intake',       full: 'Helmholtz Intake Plenum',   color: '#ffe14a', defaultGain: 0.62 },
  { id: 'boost',   label: 'Induction',    full: 'Turbo / Blower / BOV',      color: '#19e3ff', defaultGain: 0.85 },
  { id: 'mech',    label: 'Mech',         full: 'Valvetrain / Injectors',    color: '#b6ff1a', defaultGain: 0.62 },
  { id: 'gear',    label: 'Gearbox',      full: 'Gear Mesh Whine',           color: '#8a5cff', defaultGain: 0.65 },
  { id: 'diag',    label: 'Faults',       full: 'Knock / Misfire / Grind',   color: '#ff3b3b', defaultGain: 1.0 },
  { id: 'prop',    label: 'Propeller',    full: 'Surface Chop / Cavitation', color: '#45e6a8', defaultGain: 0.72 },
  { id: 'hydro',   label: 'Hydro',        full: 'Shaft Drag / Hull Spray',   color: '#5fa8ff', defaultGain: 0.68 },
  { id: 'space',   label: 'Slapback',     full: 'Water Early Reflections',   color: '#d2c8ff', defaultGain: 0.24 },
];

export const LAYER_IDS = LAYER_DEFS.map((l) => l.id);

// ---------------------------------------------------------------- 23 unique engine acoustic profiles
// angles: firing event crank angles in degrees across cycleDeg (720 for 4T, 360 for 2T / Wankel)
// banks:  0 = manifold runner A, 1 = manifold runner B (unequal lengths create real subharmonic cancellation/rumble)
const BASE_ENG = {
  cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 0, 0, 0],
  combustion: 'petrol', strokes: 4, rotary: false, // what it burns ('petrol' or 'diesel') and how often (4 or 2 strokes): any pair of the two is an engine
  blowerGain: 0, blowerOrder: 11.7, scream: 0, screamFreq: 900, // a blower that is part of the engine (its lobes pass blowerOrder times a turn of the crank: six to a turn of the rotors, geared up 1.95 to 1, so it is never quite in tune with the firing), and what the exhaust does when it is worked hard
  runnerA: 0.38, runnerB: 0.38, pipeLen: 1.0,
  pipeDamp: 0.36, pipeRefl: 0.34, expansionChamber: 0.0,
  subWeight: 0.72,
  waveSteep: 0.42, megaphoneFreq: 520, megaphoneQ: 1.25, radHpf: 36,
  pulseWidth: 72, sharpness: 0.58, camLope: 0.30, portOverlap: 0.22,
  jitter: 0.07, crankRipple: 0.22, overrunPop: 0.35,
  harmonicSmooth: 0.45, bodyBright: 0.48,
  intakeFreq: 190, intakeQ: 2.9, intakeHonk: 0.55,
  ironKnock: 0.0, dieselClatter: 0.0, clatterFreq: 2050,
  valvetrainGain: 0.28, headHz: 1250, coolingFan: 0.0,
  exhaustGain: 1.08, raspGain: 0.45,
};

const defEng = (name, o) => Object.assign({}, BASE_ENG, o, { name });

export const ENGINE_PROFILES = {
  pump: defEng('Farm pump single', {
    cyl: 1, cycleDeg: 720, angles: [0], banks: [0], combustion: 'diesel',
    runnerA: 0.45, runnerB: 0.45, pipeLen: 1.25,
    pipeDamp: 0.42, pipeRefl: 0.30, waveSteep: 0.50, subWeight: 1.25,
    megaphoneFreq: 245, megaphoneQ: 1.15, radHpf: 22,
    pulseWidth: 115, sharpness: 0.72, camLope: 0.28, portOverlap: 0.05,
    jitter: 0.14, crankRipple: 0.58, overrunPop: 0.06,
    harmonicSmooth: 0.18, bodyBright: 0.28,
    intakeFreq: 105, intakeQ: 3.2, intakeHonk: 0.50,
    ironKnock: 1.10, dieselClatter: 0.56, clatterFreq: 1900, valvetrainGain: 0.26,
    exhaustGain: 1.38, raspGain: 0.34,
  }),
  tiller: defEng('Two-stroke tiller', {
    cyl: 1, cycleDeg: 360, angles: [0], banks: [0], strokes: 2,
    runnerA: 0.30, runnerB: 0.30, pipeLen: 0.74,
    pipeDamp: 0.26, pipeRefl: 0.56, expansionChamber: 0.85, waveSteep: 0.58, subWeight: 0.58,
    megaphoneFreq: 760, megaphoneQ: 1.65, radHpf: 42,
    pulseWidth: 70, sharpness: 0.78, camLope: 0.55, portOverlap: 0.42,
    jitter: 0.15, crankRipple: 0.34, overrunPop: 0.20,
    harmonicSmooth: 0.22, bodyBright: 0.68,
    intakeFreq: 290, intakeQ: 3.1, intakeHonk: 0.60,
    dieselClatter: 0.0, valvetrainGain: 0.12,
    exhaustGain: 1.44, raspGain: 0.62,
  }),
  scooter: defEng('Scooter 150', {
    cyl: 1, cycleDeg: 720, angles: [0], banks: [0],
    runnerA: 0.24, runnerB: 0.24, pipeLen: 0.62,
    pipeDamp: 0.32, pipeRefl: 0.36, waveSteep: 0.44, subWeight: 0.50,
    megaphoneFreq: 860, megaphoneQ: 1.45, radHpf: 62,
    pulseWidth: 74, sharpness: 0.60, camLope: 0.22, portOverlap: 0.16,
    jitter: 0.08, crankRipple: 0.28, overrunPop: 0.28,
    harmonicSmooth: 0.28, bodyBright: 0.68,
    intakeFreq: 320, intakeQ: 3.0, intakeHonk: 0.55,
    valvetrainGain: 0.32, exhaustGain: 1.10, raspGain: 0.56,
  }),
  twin: defEng('V-twin generator', {
    cyl: 2, cycleDeg: 720, angles: [0, 270], banks: [0, 1],
    runnerA: 0.38, runnerB: 0.46, pipeLen: 1.00,
    pipeDamp: 0.34, pipeRefl: 0.34, waveSteep: 0.50, subWeight: 0.90,
    megaphoneFreq: 380, megaphoneQ: 1.25, radHpf: 34,
    pulseWidth: 88, sharpness: 0.64, camLope: 0.36, portOverlap: 0.18,
    jitter: 0.11, crankRipple: 0.38, overrunPop: 0.42,
    harmonicSmooth: 0.26, bodyBright: 0.42,
    intakeFreq: 150, intakeQ: 3.1, intakeHonk: 0.62,
    valvetrainGain: 0.28, exhaustGain: 1.18, raspGain: 0.46,
  }),
  kei: defEng('Kei-truck triple', {
    cyl: 3, cycleDeg: 720, angles: [0, 240, 480], banks: [0, 0, 0],
    runnerA: 0.30, runnerB: 0.30, pipeLen: 0.88,
    pipeDamp: 0.34, pipeRefl: 0.34, waveSteep: 0.40, subWeight: 0.64,
    megaphoneFreq: 660, megaphoneQ: 1.35, radHpf: 48,
    pulseWidth: 74, sharpness: 0.56, camLope: 0.25, portOverlap: 0.22,
    jitter: 0.08, crankRipple: 0.22, overrunPop: 0.36,
    harmonicSmooth: 0.46, bodyBright: 0.58,
    intakeFreq: 245, intakeQ: 3.2, intakeHonk: 0.64,
    valvetrainGain: 0.28, exhaustGain: 1.08, raspGain: 0.48,
  }),
  tractor: defEng('Tractor three diesel', {
    cyl: 3, cycleDeg: 720, angles: [0, 240, 480], banks: [0, 0, 0], combustion: 'diesel',
    runnerA: 0.54, runnerB: 0.54, pipeLen: 1.42,
    pipeDamp: 0.44, pipeRefl: 0.28, waveSteep: 0.48, subWeight: 1.22,
    megaphoneFreq: 225, megaphoneQ: 1.12, radHpf: 22,
    pulseWidth: 105, sharpness: 0.72, camLope: 0.24, portOverlap: 0.06,
    jitter: 0.10, crankRipple: 0.40, overrunPop: 0.04,
    harmonicSmooth: 0.26, bodyBright: 0.26,
    intakeFreq: 110, intakeQ: 3.0, intakeHonk: 0.44,
    ironKnock: 1.15, dieselClatter: 0.54, clatterFreq: 1850, valvetrainGain: 0.28,
    exhaustGain: 1.28, raspGain: 0.34,
  }),
  two6: defEng('Two-stroke triple', {
    cyl: 3, cycleDeg: 360, angles: [0, 120, 240], banks: [0, 0, 0], strokes: 2,
    runnerA: 0.28, runnerB: 0.28, pipeLen: 0.72,
    pipeDamp: 0.24, pipeRefl: 0.62, expansionChamber: 0.95, waveSteep: 0.56, subWeight: 0.54,
    megaphoneFreq: 880, megaphoneQ: 1.75, radHpf: 52,
    pulseWidth: 64, sharpness: 0.78, camLope: 0.60, portOverlap: 0.52,
    jitter: 0.11, crankRipple: 0.20, overrunPop: 0.28,
    harmonicSmooth: 0.42, bodyBright: 0.74,
    intakeFreq: 320, intakeQ: 3.4, intakeHonk: 0.70,
    valvetrainGain: 0.08, exhaustGain: 1.18, raspGain: 0.68,
  }),
  taxi: defEng('Taxi 2.0 gas four', {
    cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 0, 0, 0],
    runnerA: 0.42, runnerB: 0.42, pipeLen: 1.14,
    pipeDamp: 0.38, pipeRefl: 0.28, waveSteep: 0.32, subWeight: 0.74,
    megaphoneFreq: 460, megaphoneQ: 1.15, radHpf: 36,
    pulseWidth: 82, sharpness: 0.46, camLope: 0.15, portOverlap: 0.18,
    jitter: 0.05, crankRipple: 0.14, overrunPop: 0.24,
    harmonicSmooth: 0.56, bodyBright: 0.42,
    intakeFreq: 175, intakeQ: 2.7, intakeHonk: 0.50,
    valvetrainGain: 0.22, exhaustGain: 1.06, raspGain: 0.38,
  }),
  pickup: defEng('Pickup 2.5 diesel', {
    cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 0, 0, 0], combustion: 'diesel',
    runnerA: 0.48, runnerB: 0.48, pipeLen: 1.28,
    pipeDamp: 0.42, pipeRefl: 0.28, waveSteep: 0.46, subWeight: 1.12,
    megaphoneFreq: 270, megaphoneQ: 1.18, radHpf: 26,
    pulseWidth: 92, sharpness: 0.68, camLope: 0.18, portOverlap: 0.08,
    jitter: 0.07, crankRipple: 0.24, overrunPop: 0.05,
    harmonicSmooth: 0.40, bodyBright: 0.30,
    intakeFreq: 140, intakeQ: 2.9, intakeHonk: 0.44,
    ironKnock: 0.98, dieselClatter: 0.50, clatterFreq: 2050, valvetrainGain: 0.26,
    exhaustGain: 1.24, raspGain: 0.38,
  }),
  four: defEng('Twin-carb 1.6 four', {
    cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 0, 0, 0],
    runnerA: 0.36, runnerB: 0.36, pipeLen: 0.96,
    pipeDamp: 0.32, pipeRefl: 0.36, waveSteep: 0.44, subWeight: 0.68,
    megaphoneFreq: 590, megaphoneQ: 1.38, radHpf: 44,
    pulseWidth: 70, sharpness: 0.62, camLope: 0.45, portOverlap: 0.38,
    jitter: 0.07, crankRipple: 0.18, overrunPop: 0.56,
    harmonicSmooth: 0.48, bodyBright: 0.58,
    intakeFreq: 245, intakeQ: 3.7, intakeHonk: 0.92,
    valvetrainGain: 0.32, exhaustGain: 1.12, raspGain: 0.54,
  }),
  rally: defEng('Rally 2.0 sixteen-valve', {
    cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 0, 0, 0],
    runnerA: 0.36, runnerB: 0.36, pipeLen: 0.92,
    pipeDamp: 0.30, pipeRefl: 0.38, waveSteep: 0.48, subWeight: 0.72,
    megaphoneFreq: 640, megaphoneQ: 1.42, radHpf: 46,
    pulseWidth: 68, sharpness: 0.64, camLope: 0.40, portOverlap: 0.36,
    jitter: 0.06, crankRipple: 0.16, overrunPop: 0.85,
    harmonicSmooth: 0.52, bodyBright: 0.62,
    intakeFreq: 265, intakeQ: 3.5, intakeHonk: 0.74,
    valvetrainGain: 0.34, exhaustGain: 1.14, raspGain: 0.56,
  }),
  moto: defEng('Superbike 1000', {
    cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 0, 0, 0],
    runnerA: 0.26, runnerB: 0.26, pipeLen: 0.66,
    pipeDamp: 0.28, pipeRefl: 0.40, waveSteep: 0.44, subWeight: 0.46,
    megaphoneFreq: 960, megaphoneQ: 1.55, radHpf: 58,
    pulseWidth: 62, sharpness: 0.68, camLope: 0.38, portOverlap: 0.44,
    jitter: 0.04, crankRipple: 0.10, overrunPop: 0.65,
    harmonicSmooth: 0.70, bodyBright: 0.78,
    intakeFreq: 380, intakeQ: 3.5, intakeHonk: 0.86,
    valvetrainGain: 0.52, exhaustGain: 1.08, raspGain: 0.60,
  }),
  boxer: defEng('Flat-four boxer', {
    cyl: 4, cycleDeg: 720, angles: [0, 180, 360, 540], banks: [0, 1, 0, 1],
    // Unequal-length header runners create the authentic 1x crank-order boxer rumble.
    runnerA: 0.34, runnerB: 0.82, pipeLen: 1.06,
    pipeDamp: 0.34, pipeRefl: 0.34, waveSteep: 0.46, subWeight: 0.88,
    megaphoneFreq: 390, megaphoneQ: 1.30, radHpf: 34,
    pulseWidth: 78, sharpness: 0.58, camLope: 0.34, portOverlap: 0.28,
    jitter: 0.06, crankRipple: 0.20, overrunPop: 0.62,
    harmonicSmooth: 0.40, bodyBright: 0.46,
    intakeFreq: 195, intakeQ: 3.1, intakeHonk: 0.64,
    valvetrainGain: 0.26, exhaustGain: 1.16, raspGain: 0.48,
  }),
  rotary: defEng('Twin-rotor rotary', {
    cyl: 2, cycleDeg: 360, angles: [0, 180], banks: [0, 0], rotary: true,
    runnerA: 0.30, runnerB: 0.30, pipeLen: 0.80,
    pipeDamp: 0.25, pipeRefl: 0.42, waveSteep: 0.60, subWeight: 0.62,
    megaphoneFreq: 780, megaphoneQ: 1.60, radHpf: 52,
    pulseWidth: 60, sharpness: 0.86, camLope: 0.75, portOverlap: 0.90,
    jitter: 0.10, crankRipple: 0.16, overrunPop: 0.92,
    harmonicSmooth: 0.56, bodyBright: 0.76,
    intakeFreq: 310, intakeQ: 3.4, intakeHonk: 0.70,
    valvetrainGain: 0.04, exhaustGain: 1.22, raspGain: 0.68,
  }),
  truck: defEng('Truck six diesel', {
    cyl: 6, cycleDeg: 720, angles: [0, 120, 240, 360, 480, 600], banks: [0, 0, 0, 0, 0, 0], combustion: 'diesel',
    runnerA: 0.56, runnerB: 0.56, pipeLen: 1.52,
    pipeDamp: 0.44, pipeRefl: 0.28, waveSteep: 0.44, subWeight: 1.18,
    megaphoneFreq: 255, megaphoneQ: 1.20, radHpf: 24,
    pulseWidth: 86, sharpness: 0.68, camLope: 0.16, portOverlap: 0.08,
    jitter: 0.06, crankRipple: 0.18, overrunPop: 0.05,
    harmonicSmooth: 0.62, bodyBright: 0.32,
    intakeFreq: 122, intakeQ: 2.9, intakeHonk: 0.46,
    ironKnock: 0.92, dieselClatter: 0.48, clatterFreq: 2000, valvetrainGain: 0.24,
    exhaustGain: 1.24, raspGain: 0.38,
  }),
  six: defEng('Straight-six twin-cam', {
    cyl: 6, cycleDeg: 720, angles: [0, 120, 240, 360, 480, 600], banks: [0, 0, 0, 0, 0, 0],
    runnerA: 0.42, runnerB: 0.42, pipeLen: 1.12,
    pipeDamp: 0.31, pipeRefl: 0.38, waveSteep: 0.40, subWeight: 0.78,
    megaphoneFreq: 560, megaphoneQ: 1.48, radHpf: 40,
    pulseWidth: 72, sharpness: 0.54, camLope: 0.32, portOverlap: 0.30,
    jitter: 0.04, crankRipple: 0.09, overrunPop: 0.52,
    harmonicSmooth: 0.86, bodyBright: 0.58,
    intakeFreq: 235, intakeQ: 3.5, intakeHonk: 0.76,
    valvetrainGain: 0.26, exhaustGain: 1.12, raspGain: 0.48,
  }),
  v6: defEng('Minivan V6', {
    cyl: 6, cycleDeg: 720, angles: [0, 120, 240, 360, 480, 600], banks: [0, 1, 0, 1, 0, 1],
    runnerA: 0.38, runnerB: 0.50, pipeLen: 1.10,
    pipeDamp: 0.38, pipeRefl: 0.28, waveSteep: 0.32, subWeight: 0.72,
    megaphoneFreq: 480, megaphoneQ: 1.22, radHpf: 36,
    pulseWidth: 76, sharpness: 0.46, camLope: 0.16, portOverlap: 0.18,
    jitter: 0.04, crankRipple: 0.11, overrunPop: 0.24,
    harmonicSmooth: 0.68, bodyBright: 0.44,
    intakeFreq: 195, intakeQ: 2.9, intakeHonk: 0.54,
    valvetrainGain: 0.20, exhaustGain: 1.06, raspGain: 0.36,
  }),
  flat6: defEng('Air-cooled flat six', {
    cyl: 6, cycleDeg: 720, angles: [0, 120, 240, 360, 480, 600], banks: [0, 1, 0, 1, 0, 1],
    runnerA: 0.34, runnerB: 0.36, pipeLen: 0.90,
    pipeDamp: 0.29, pipeRefl: 0.38, waveSteep: 0.42, subWeight: 0.76,
    megaphoneFreq: 680, megaphoneQ: 1.52, radHpf: 44,
    pulseWidth: 68, sharpness: 0.60, camLope: 0.38, portOverlap: 0.34,
    jitter: 0.05, crankRipple: 0.12, overrunPop: 0.68,
    harmonicSmooth: 0.74, bodyBright: 0.66,
    intakeFreq: 275, intakeQ: 3.5, intakeHonk: 0.78,
    valvetrainGain: 0.46, coolingFan: 0.62,
    exhaustGain: 1.12, raspGain: 0.52,
  }),
  bus: defEng('Bus eight diesel', {
    cyl: 8, cycleDeg: 720, angles: [0, 90, 180, 270, 360, 450, 540, 630], banks: [0, 0, 1, 0, 1, 1, 0, 1], combustion: 'diesel',
    runnerA: 0.58, runnerB: 0.66, pipeLen: 1.60,
    pipeDamp: 0.46, pipeRefl: 0.26, waveSteep: 0.46, subWeight: 1.24,
    megaphoneFreq: 230, megaphoneQ: 1.18, radHpf: 22,
    pulseWidth: 82, sharpness: 0.66, camLope: 0.22, portOverlap: 0.08,
    jitter: 0.06, crankRipple: 0.18, overrunPop: 0.04,
    harmonicSmooth: 0.50, bodyBright: 0.28,
    intakeFreq: 112, intakeQ: 2.9, intakeHonk: 0.46,
    ironKnock: 0.90, dieselClatter: 0.46, clatterFreq: 1920, valvetrainGain: 0.24,
    exhaustGain: 1.26, raspGain: 0.36,
  }),
  banshee: defEng('Banshee two-stroke diesel six', {
    cyl: 6, cycleDeg: 360, angles: [0, 60, 120, 180, 240, 300], banks: [0, 0, 0, 0, 0, 0], combustion: 'diesel', strokes: 2,
    runnerA: 0.34, runnerB: 0.34, pipeLen: 1.10,
    pipeDamp: 0.28, pipeRefl: 0.44, waveSteep: 0.72, subWeight: 1.30,
    megaphoneFreq: 520, megaphoneQ: 1.70, radHpf: 30,
    pulseWidth: 64, sharpness: 0.86, camLope: 0.34, portOverlap: 0.10,
    jitter: 0.20, crankRipple: 0.24, overrunPop: 0.04,
    harmonicSmooth: 0.40, bodyBright: 0.78,
    intakeFreq: 170, intakeQ: 2.6, intakeHonk: 0.40,
    ironKnock: 0.70, dieselClatter: 1.05, clatterFreq: 2350, valvetrainGain: 0.38,
    blowerGain: 1.05, blowerOrder: 11.7, scream: 1.0, screamFreq: 980, exhCrackle: 1.5,
    exhaustGain: 1.10, raspGain: 0.50,
  }),
  v8: defEng('Big-block V8', {
    cyl: 8, cycleDeg: 720, angles: [0, 90, 180, 270, 360, 450, 540, 630], banks: [0, 0, 1, 0, 1, 1, 0, 1],
    runnerA: 0.42, runnerB: 0.64, pipeLen: 1.24,
    pipeDamp: 0.32, pipeRefl: 0.38, waveSteep: 0.56, subWeight: 1.12,
    megaphoneFreq: 375, megaphoneQ: 1.32, radHpf: 28,
    pulseWidth: 80, sharpness: 0.68, camLope: 0.65, portOverlap: 0.46,
    jitter: 0.08, crankRipple: 0.22, overrunPop: 0.74,
    harmonicSmooth: 0.42, bodyBright: 0.48,
    intakeFreq: 165, intakeQ: 3.3, intakeHonk: 0.80,
    valvetrainGain: 0.26, exhaustGain: 1.22, raspGain: 0.50,
  }),
  v10: defEng('Lorry V10 diesel', {
    cyl: 10, cycleDeg: 720, angles: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648], banks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], combustion: 'diesel',
    runnerA: 0.60, runnerB: 0.68, pipeLen: 1.70,
    pipeDamp: 0.46, pipeRefl: 0.26, waveSteep: 0.44, subWeight: 1.20,
    megaphoneFreq: 245, megaphoneQ: 1.20, radHpf: 24,
    pulseWidth: 76, sharpness: 0.66, camLope: 0.16, portOverlap: 0.08,
    jitter: 0.05, crankRipple: 0.14, overrunPop: 0.05,
    harmonicSmooth: 0.66, bodyBright: 0.30,
    intakeFreq: 118, intakeQ: 2.9, intakeHonk: 0.46,
    ironKnock: 0.86, dieselClatter: 0.42, clatterFreq: 2050, valvetrainGain: 0.22,
    exhaustGain: 1.22, raspGain: 0.36,
  }),
  f1: defEng('Three-litre race V10', {
    cyl: 10, cycleDeg: 720, angles: [0, 72, 144, 216, 288, 360, 432, 504, 576, 648], banks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    runnerA: 0.26, runnerB: 0.28, pipeLen: 0.68,
    pipeDamp: 0.24, pipeRefl: 0.42, waveSteep: 0.50, subWeight: 0.52,
    megaphoneFreq: 1080, megaphoneQ: 1.65, radHpf: 66,
    pulseWidth: 62, sharpness: 0.72, camLope: 0.42, portOverlap: 0.48,
    jitter: 0.03, crankRipple: 0.06, overrunPop: 0.70,
    harmonicSmooth: 0.88, bodyBright: 0.84,
    intakeFreq: 420, intakeQ: 3.7, intakeHonk: 0.88,
    valvetrainGain: 0.40, exhaustGain: 1.12, raspGain: 0.62,
  }),
  v12: defEng('Marine V12', {
    cyl: 12, cycleDeg: 720, angles: [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660], banks: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    runnerA: 0.44, runnerB: 0.44, pipeLen: 1.20,
    pipeDamp: 0.28, pipeRefl: 0.40, waveSteep: 0.38, subWeight: 0.82,
    megaphoneFreq: 620, megaphoneQ: 1.50, radHpf: 38,
    pulseWidth: 56, sharpness: 0.56, camLope: 0.18, portOverlap: 0.28,
    jitter: 0.02, crankRipple: 0.04, overrunPop: 0.48,
    harmonicSmooth: 0.96, bodyBright: 0.62,
    intakeFreq: 255, intakeQ: 3.4, intakeHonk: 0.82,
    valvetrainGain: 0.26, exhaustGain: 1.14, raspGain: 0.46,
  }),
};

// ---------------------------------------------------------------- Forced induction profiles (all 13)
export const TURBO_PROFILES = {
  none:     { name: 'No turbo',              kind: 'none',     whineLo: 0,    whineHi: 0,     whineGain: 0.0,  whineHarm: 0.0,  secondaryRatio: 1.0,  turbineDamp: 0.0,  wastegateGain: 0.0,  bovGain: 0.0,  flutterRatio: 0.0,  flutterHz: 0,    vntIdleWhistle: 0.0,  airflowGain: 0.0 },
  small:    { name: 'Scrapyard turbo',       kind: 'turbo',    whineLo: 2600, whineHi: 9800,  whineGain: 0.42, whineHarm: 0.30, secondaryRatio: 1.0,  turbineDamp: 0.18, wastegateGain: 0.28, bovGain: 0.45, flutterRatio: 0.55, flutterHz: 11.5, vntIdleWhistle: 0.0,  airflowGain: 0.38 },
  big:      { name: 'Lorry turbo',           kind: 'turbo',    whineLo: 1500, whineHi: 6800,  whineGain: 0.62, whineHarm: 0.38, secondaryRatio: 1.0,  turbineDamp: 0.32, wastegateGain: 0.52, bovGain: 0.62, flutterRatio: 0.78, flutterHz: 8.2,  vntIdleWhistle: 0.08, airflowGain: 0.65 },
  nitrous:  { name: 'Whipped-cream charger', kind: 'nitrous',  whineLo: 0,    whineHi: 0,     whineGain: 0.0,  whineHarm: 0.0,  secondaryRatio: 1.0,  turbineDamp: 0.0,  wastegateGain: 0.0,  bovGain: 0.32, flutterRatio: 0.0,  flutterHz: 0,    vntIdleWhistle: 0.0,  airflowGain: 0.72 },
  compound: { name: 'Compound twins',        kind: 'compound', whineLo: 1700, whineHi: 9400,  whineGain: 0.68, whineHarm: 0.42, secondaryRatio: 1.58, turbineDamp: 0.36, wastegateGain: 0.60, bovGain: 0.68, flutterRatio: 0.70, flutterHz: 9.8,  vntIdleWhistle: 0.10, airflowGain: 0.78 },
  charger:  { name: 'Roots supercharger',    kind: 'roots',    whineLo: 480,  whineHi: 3200,  whineGain: 0.60, whineHarm: 0.45, secondaryRatio: 2.0,  turbineDamp: 0.0,  wastegateGain: 0.0,  bovGain: 0.12, flutterRatio: 0.0,  flutterHz: 0,    vntIdleWhistle: 0.0,  airflowGain: 0.35 },
  twin:     { name: 'Twin-scroll turbo',     kind: 'turbo',    whineLo: 2200, whineHi: 8600,  whineGain: 0.52, whineHarm: 0.34, secondaryRatio: 1.0,  turbineDamp: 0.22, wastegateGain: 0.44, bovGain: 0.56, flutterRatio: 0.58, flutterHz: 11.0, vntIdleWhistle: 0.0,  airflowGain: 0.50 },
  leaf:     { name: 'Leaf-blower turbo',     kind: 'leaf',     whineLo: 1100, whineHi: 4200,  whineGain: 0.36, whineHarm: 0.25, secondaryRatio: 1.0,  turbineDamp: 0.05, wastegateGain: 0.0,  bovGain: 0.14, flutterRatio: 0.0,  flutterHz: 0,    vntIdleWhistle: 0.0,  airflowGain: 0.58 },
  marine:   { name: 'Tug-boat turbo',        kind: 'turbo',    whineLo: 1200, whineHi: 5200,  whineGain: 0.60, whineHarm: 0.36, secondaryRatio: 1.0,  turbineDamp: 0.34, wastegateGain: 0.48, bovGain: 0.58, flutterRatio: 0.85, flutterHz: 6.4,  vntIdleWhistle: 0.12, airflowGain: 0.72 },
  screw:    { name: 'Twin-screw blower',     kind: 'screw',    whineLo: 950,  whineHi: 5800,  whineGain: 0.68, whineHarm: 0.56, secondaryRatio: 1.5,  turbineDamp: 0.0,  wastegateGain: 0.0,  bovGain: 0.18, flutterRatio: 0.0,  flutterHz: 0,    vntIdleWhistle: 0.0,  airflowGain: 0.44 },
  vnt:      { name: 'Variable-vane turbo',   kind: 'vnt',      whineLo: 1900, whineHi: 8800,  whineGain: 0.56, whineHarm: 0.34, secondaryRatio: 1.0,  turbineDamp: 0.24, wastegateGain: 0.22, bovGain: 0.38, flutterRatio: 0.38, flutterHz: 12.2, vntIdleWhistle: 0.68, airflowGain: 0.46 },
  jet:      { name: 'The Jet Engine Core',   kind: 'jet',      whineLo: 1800, whineHi: 12200, whineGain: 0.88, whineHarm: 0.55, secondaryRatio: 1.92, turbineDamp: 0.40, wastegateGain: 0.72, bovGain: 0.82, flutterRatio: 0.62, flutterHz: 7.5,  vntIdleWhistle: 0.35, airflowGain: 0.96 },
  rice:     { name: 'The Rice Cooker',       kind: 'turbo',    whineLo: 1350, whineHi: 7600,  whineGain: 0.72, whineHarm: 0.46, secondaryRatio: 1.0,  turbineDamp: 0.30, wastegateGain: 0.66, bovGain: 0.74, flutterRatio: 0.92, flutterHz: 7.2,  vntIdleWhistle: 0.14, airflowGain: 0.82 },
};

// ---------------------------------------------------------------- Drivetrain, Shaft, Prop, Hull profiles
export const GEARBOX_PROFILES = {
  direct:  { name: 'Direct drive',            kind: 'none',  meshOrder: 0,  whineGain: 0.0,  whineFreqMul: 0.0 },
  tractor: { name: 'Tractor reduction box',   kind: 'spur',  meshOrder: 14, whineGain: 0.55, whineFreqMul: 1.0 },
  chain:   { name: 'Overdrive chain case',    kind: 'chain', meshOrder: 19, whineGain: 0.42, whineFreqMul: 1.15 },
  bike:    { name: 'Motorbike primary drive', kind: 'spur',  meshOrder: 24, whineGain: 0.48, whineFreqMul: 1.05 },
  step:    { name: 'Step-up belt drive',      kind: 'belt',  meshOrder: 12, whineGain: 0.34, whineFreqMul: 0.82 },
  quick:   { name: 'Quick-change box',        kind: 'race',  meshOrder: 18, whineGain: 0.62, whineFreqMul: 1.12 },
  mag:     { name: 'Magnesium race box',      kind: 'mag',   meshOrder: 22, whineGain: 0.72, whineFreqMul: 1.24 },
};

export const SHAFT_PROFILES = {
  tube:   { name: 'Bare steel tube',      waterRoar: 0.75, sliceBright: 0.42, whipFreqMul: 1.0 },
  pipe:   { name: 'Long water-pipe shaft',waterRoar: 0.92, sliceBright: 0.34, whipFreqMul: 0.88 },
  sleeve: { name: 'Greased sleeve',       waterRoar: 0.58, sliceBright: 0.50, whipFreqMul: 1.04 },
  faired: { name: 'Faired housing',       waterRoar: 0.38, sliceBright: 0.74, whipFreqMul: 1.12 },
  bamboo: { name: 'Bamboo pole',          waterRoar: 1.00, sliceBright: 0.28, whipFreqMul: 0.72 },
  carbon: { name: 'Carbon aerofoil',      waterRoar: 0.28, sliceBright: 0.86, whipFreqMul: 1.32 },
  knife:  { name: 'Knife-edge titanium',  waterRoar: 0.22, sliceBright: 0.96, whipFreqMul: 1.44 },
};

export const PROP_PROFILES = {
  brass:    { name: 'Hand-beaten brass two-blade', blades: 2, cavBright: 0.42, chopWeight: 0.92, metalRing: 0.68 },
  alloy:    { name: 'Cast alloy three-blade',      blades: 3, cavBright: 0.52, chopWeight: 0.78, metalRing: 0.42 },
  tug:      { name: 'Tug-boat bronze',             blades: 3, cavBright: 0.32, chopWeight: 1.05, metalRing: 0.58 },
  weedless: { name: 'Weedless two-blade',          blades: 2, cavBright: 0.48, chopWeight: 0.82, metalRing: 0.38 },
  paddle:   { name: 'Five-blade paddle',           blades: 5, cavBright: 0.38, chopWeight: 0.95, metalRing: 0.32 },
  cleaver:  { name: 'Stainless cleaver',           blades: 3, cavBright: 0.82, chopWeight: 0.70, metalRing: 0.80 },
  mini:     { name: 'Needle sprint prop',          blades: 2, cavBright: 0.90, chopWeight: 0.52, metalRing: 0.74 },
  chopper:  { name: 'Surface chopper',             blades: 4, cavBright: 0.86, chopWeight: 0.88, metalRing: 0.82 },
  billet:   { name: 'Billet racing cleaver',       blades: 3, cavBright: 0.96, chopWeight: 0.74, metalRing: 0.90 },
};

export const HULL_MAT_PROFILES = {
  teak:   { name: 'teak planking',       bodyFreq: 180, bodyQ: 2.0, bodyGain: 0.62, splashBright: 0.45, creakChar: 'wood' },
  ply:    { name: 'plywood',             bodyFreq: 215, bodyQ: 2.2, bodyGain: 0.68, splashBright: 0.52, creakChar: 'wood' },
  log:    { name: 'a hollowed log',      bodyFreq: 135, bodyQ: 1.7, bodyGain: 0.75, splashBright: 0.34, creakChar: 'wood' },
  bamboo: { name: 'lashed bamboo',       bodyFreq: 260, bodyQ: 2.8, bodyGain: 0.55, splashBright: 0.48, creakChar: 'wood' },
  alu:    { name: 'riveted aluminium',   bodyFreq: 420, bodyQ: 4.5, bodyGain: 0.78, splashBright: 0.82, creakChar: 'metal' },
  glass:  { name: 'fibreglass',          bodyFreq: 290, bodyQ: 3.0, bodyGain: 0.58, splashBright: 0.68, creakChar: 'comp' },
  balsa:  { name: 'balsa sandwich',      bodyFreq: 340, bodyQ: 2.4, bodyGain: 0.50, splashBright: 0.60, creakChar: 'wood' },
  carbon: { name: 'carbon fibre',        bodyFreq: 510, bodyQ: 5.2, bodyGain: 0.74, splashBright: 0.90, creakChar: 'comp' },
};

// ---------------------------------------------------------------- What each part is made of, as things that ring
// These are game approximations chosen by ear-and-spectrum, not measured parts: a few resonances each, with how long they ring and how loud.
// hz: the lowest one at the reference size. ratios/gains: the others against it. tau: seconds to fall to a third.
export const HULL_RING = {
  teak:   { hz: 178, ratios: [1, 1.74, 2.92, 4.60], gains: [1.0, 0.72, 0.40, 0.18], tau: 0.016, ring: 0.80, buzz: 0.05, buzzHz: 1300 },
  ply:    { hz: 214, ratios: [1, 1.58, 2.45, 3.90], gains: [1.0, 0.85, 0.55, 0.26], tau: 0.012, ring: 0.95, buzz: 0.16, buzzHz: 1700 },
  log:    { hz: 118, ratios: [1, 2.10, 3.40, 5.20], gains: [1.2, 0.50, 0.20, 0.07], tau: 0.022, ring: 0.85, buzz: 0.00, buzzHz: 900 },
  bamboo: { hz: 262, ratios: [1, 2.76, 5.40, 7.10], gains: [1.0, 0.80, 0.48, 0.22], tau: 0.010, ring: 0.85, buzz: 0.36, buzzHz: 2100 },
  alu:    { hz: 395, ratios: [1, 1.93, 3.15, 5.30], gains: [0.9, 0.95, 0.75, 0.50], tau: 0.034, ring: 0.95, buzz: 0.42, buzzHz: 3100 },
  glass:  { hz: 285, ratios: [1, 1.66, 2.70, 4.20], gains: [1.0, 0.65, 0.36, 0.16], tau: 0.011, ring: 0.80, buzz: 0.06, buzzHz: 1900 },
  balsa:  { hz: 330, ratios: [1, 1.50, 2.30, 3.30], gains: [1.0, 0.45, 0.18, 0.06], tau: 0.005, ring: 0.70, buzz: 0.03, buzzHz: 1500 },
  carbon: { hz: 505, ratios: [1, 1.82, 3.05, 4.90], gains: [0.9, 0.90, 0.62, 0.34], tau: 0.009, ring: 1.00, buzz: 0.10, buzzHz: 2700 },
};
export const SHAFT_RING = {
  tube:   { hz: 610,  ratios: [1, 1.62, 2.71], gains: [0.9, 0.7, 0.45], tau: 0.040, ring: 0.60, lash: 1.00 },
  pipe:   { hz: 395,  ratios: [1, 1.55, 2.48], gains: [1.0, 0.8, 0.40], tau: 0.060, ring: 0.80, lash: 1.25 },
  sleeve: { hz: 520,  ratios: [1, 1.60, 2.60], gains: [1.0, 0.4, 0.12], tau: 0.008, ring: 0.35, lash: 0.45 },
  faired: { hz: 700,  ratios: [1, 1.70, 2.90], gains: [0.9, 0.5, 0.20], tau: 0.012, ring: 0.36, lash: 0.60 },
  bamboo: { hz: 290,  ratios: [1, 2.76, 5.40], gains: [1.2, 0.6, 0.22], tau: 0.009, ring: 1.05, lash: 1.35 },
  carbon: { hz: 980,  ratios: [1, 1.85, 3.10], gains: [0.9, 0.7, 0.40], tau: 0.007, ring: 0.55, lash: 0.60 },
  knife:  { hz: 1380, ratios: [1, 1.58, 2.24], gains: [0.8, 0.8, 0.60], tau: 0.045, ring: 0.42, lash: 0.80 },
};
// uneven: how far the blades differ from each other (hand-beaten against machined), which is what puts the beat of one whole turn into the sound
export const PROP_RING = {
  brass:    { hz: 1120, tau: 0.050, ring: 0.60, slap: 150, uneven: 0.20 },
  alloy:    { hz: 860,  tau: 0.010, ring: 0.50, slap: 165, uneven: 0.08 },
  tug:      { hz: 505,  tau: 0.036, ring: 0.62, slap: 105, uneven: 0.10 },
  weedless: { hz: 980,  tau: 0.018, ring: 0.45, slap: 140, uneven: 0.12 },
  paddle:   { hz: 620,  tau: 0.014, ring: 0.48, slap: 128, uneven: 0.09 },
  cleaver:  { hz: 1880, tau: 0.040, ring: 0.62, slap: 190, uneven: 0.05 },
  mini:     { hz: 3050, tau: 0.032, ring: 0.52, slap: 250, uneven: 0.05 },
  chopper:  { hz: 1560, tau: 0.032, ring: 0.68, slap: 175, uneven: 0.06 },
  billet:   { hz: 2280, tau: 0.060, ring: 0.66, slap: 205, uneven: 0.02 },
};
// h: strength of the tooth note and its overtones. runIn/runOut: once-a-turn wobble of the two gears. rattle: loose teeth at idle. caseHz: the box itself
export const GEAR_VOICE = {
  none:   { h: [0, 0, 0],          runIn: 0,    runOut: 0,    rattle: 0,    chatter: 0,    lash: 0.35, caseHz: 900,  caseTau: 0.006, level: 0 },
  tractor:{ h: [0.80, 0.42, 0.22], runIn: 0.16, runOut: 0.34, rattle: 1.00, chatter: 0.10, lash: 1.50, caseHz: 640,  caseTau: 0.012, level: 1.9 },
  chain:  { h: [0.34, 0.30, 0.20], runIn: 0.22, runOut: 0.18, rattle: 0.62, chatter: 1.00, lash: 1.20, caseHz: 1150, caseTau: 0.008, level: 2.0 },
  bike:   { h: [0.82, 0.24, 0.10], runIn: 0.10, runOut: 0.14, rattle: 0.42, chatter: 0.05, lash: 0.80, caseHz: 1650, caseTau: 0.009, level: 1.7 },
  step:   { h: [0.26, 0.12, 0.03], runIn: 0.12, runOut: 0.12, rattle: 0.00, chatter: 0.62, lash: 0.10, caseHz: 420,  caseTau: 0.010, level: 1.8 },
  quick:  { h: [0.72, 0.50, 0.32], runIn: 0.14, runOut: 0.20, rattle: 0.75, chatter: 0.06, lash: 1.10, caseHz: 1320, caseTau: 0.010, level: 1.7 },
  mag:    { h: [0.70, 0.56, 0.40], runIn: 0.08, runOut: 0.12, rattle: 0.90, chatter: 0.08, lash: 1.00, caseHz: 2550, caseTau: 0.016, level: 1.7 },
};
const SHAKE = { 1: 1.5, 2: 1.25, 3: 1.05, 4: 0.92, 5: 0.85, 6: 0.72, 8: 0.70, 10: 0.62, 12: 0.52 }; // how much of an engine's firing reaches the boat under it
/** The same engine always has the same small differences between its cylinders, whichever boat it is in. */
export function partSeed(id) { let h = 0x811c9dc5; const s = String(id); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0) || 1; }

// ---------------------------------------------------------------- What is inside the engine besides the bang (class Insides in src/audio-dsp.js)
// What turns the camshaft and the pumps: how much it runs with a noise of its own, how many teeth or links pass in a turn of the crank, and how loose it is. Estimates, like everything below; only which engine has which is meant to be right
const TIMING = { gears: { noise: 2.9, order: 26, lash: 1.0 }, chain: { noise: 0.85, order: 21, lash: 0.05 }, belt: { noise: 0.45, order: 20, lash: 0 }, fine: { noise: 1.0, order: 33, lash: 0.05 } /* gears cut by people who care */ };
const TIMED_BY = { pump: 'gears', twin: 'fine', tractor: 'gears', pickup: 'gears', truck: 'gears', bus: 'gears', banshee: 'gears', v10: 'gears', f1: 'fine', v12: 'fine', kei: 'belt', rally: 'belt', boxer: 'belt', v6: 'belt' }; // the rest have a chain
// The fan the engine turns itself: on a belt with the water pump, or bolted to the flywheel of a small air-cooled engine (ratio 1). [how much, turns for each turn of the crank, blades]. An engine that is not here has an electric one, or none; one with coolingFan has that instead
const OWN_FAN = { taxi: [0.7, 1.13, 5], four: [0.75, 1.17, 4], pickup: [1.0, 1.21, 7], tractor: [0.9, 1.09, 4], truck: [1.1, 1.07, 6], bus: [1.1, 0.93, 6], v10: [1.1, 0.91, 8], banshee: [1.0, 1.31, 6], v8: [0.9, 1.07, 5], six: [0.75, 1.11, 7], tiller: [0.7, 1, 12], scooter: [0.6, 1, 14], twin: [0.85, 1, 11] };
const NO_GEN = ['pump', 'tiller', 'scooter', 'twin', 'two6', 'f1']; // a magneto on the flywheel, or a cranking handle
/** e: the engine's own entry in ENGINE_PROFILES, as it came or as rebuilt. id, mods: whose recipe it is, and what has been changed. */
export function insidesOf(e, id, mods, boosted) {
  if (!e) return { pistonSlap: 0, injPump: 0, timeNoise: 0, timeOrder: 21, timeLash: 0, fanGain: 0, fanRatio: 1, fanBlades: 5, genGain: 0, genRatio: 2.27, airHiss: 0, finRing: 0 };
  const r = recipeOf(id), m = (r && cleanMods(id, mods)) || {}, w = r && whole(id, m), oil = e.combustion === 'diesel', two = e.strokes === 2, rot = !!e.rotary, air = r ? coolKind(id, m) : 0, bore = rot || !w ? 88 : w.bore;
  const t = rot ? { noise: 0.7, order: 11.33, lash: 0.05 } /* the fixed gear each rotor rolls round, and the seals sweeping the walls */ : two && !oil ? { noise: 0.7, order: 5.9, lash: 0 } /* needle rollers going round the crankpin */ : TIMING[TIMED_BY[id] || (oil ? 'gears' : 'chain')];
  const fan = (!m.fan && !(e.coolingFan > 0.02) && !(air === 1) && OWN_FAN[id]) || [0, 1, 5];
  return {
    pistonSlap: rot ? 0.35 : clamp(Math.pow(bore / 88, 1.2) * (oil ? 1.5 : two ? 0.36 : 0.38) * (air ? 1.25 : 1) * ({ slug: 1.3, dome: 1.35 }[m.pist] || 1), 0, 2.5, 1), // a big one has further to go, and so has one in a bore that must be left loose because only air cools it
    injPump: oil ? (m.spark === 'rail' ? 0.6 : 1) : 0, // one stroke for each cylinder. The high-pressure one feeds a rail, and is smoother
    timeNoise: t.noise, timeOrder: t.order, timeLash: t.lash, fanGain: fan[0], fanRatio: fan[1], fanBlades: fan[2],
    genGain: NO_GEN.includes(id) ? 0 : 0.5 * (air || m.pump === 'elec' ? 0.6 : 1), genRatio: oil ? 1.87 : 2.27, // the generator, and the water pump if the engine turns one
    airHiss: (oil ? 0.05 : two ? 0.45 : rot ? 0.75 : 0.7) * (boosted ? 0.6 : 1) * ({ one: 1.2, stacks: 1.35, slide: 1.35 }[m.intake] || 1), // a diesel has no throttle to squeeze past
    finRing: air ? ({ two6: 1, tiller: 0.8, scooter: 0.7, twin: 0.7, flat6: 0.45 }[id] || 0.7) : 0,
  };
}

// ---------------------------------------------------------------- Parameter inspector schema
export const SYNTH_PARAM_SCHEMA = [
  // Combustion
  { key: 'pulseWidth',       group: 'Combustion', label: 'Pulse width',           min: 18,   max: 130,   step: 1,     unit: 'deg' },
  { key: 'sharpness',        group: 'Combustion', label: 'Combustion dP/dt',      min: 0.1,  max: 1.2,   step: 0.02,  unit: '' },
  { key: 'camLope',          group: 'Combustion', label: 'Cam lope / idle chop',  min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'portOverlap',      group: 'Combustion', label: 'Port overlap',          min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'jitter',           group: 'Combustion', label: 'Cycle-to-cycle jitter', min: 0,    max: 0.4,   step: 0.01,  unit: '' },
  { key: 'crankRipple',      group: 'Combustion', label: 'Crank inertia ripple',  min: 0,    max: 0.9,   step: 0.02,  unit: '' },
  { key: 'idleHunt',         group: 'Combustion', label: 'Idle hunts by itself',  min: 0,    max: 2.5,   step: 0.05,  unit: '' },
  { key: 'overrunPop',       group: 'Combustion', label: 'Overrun / limiter pops',min: 0,    max: 1.4,   step: 0.02,  unit: '' },
  // Exhaust Waveguide
  { key: 'runnerA',          group: 'Waveguide',  label: 'Runner A length',       min: 0.12, max: 1.4,   step: 0.01,  unit: 'm' },
  { key: 'runnerB',          group: 'Waveguide',  label: 'Runner B length',       min: 0.12, max: 1.4,   step: 0.01,  unit: 'm' },
  { key: 'pipeLen',          group: 'Waveguide',  label: 'Tailpipe length',       min: 0.30, max: 2.6,   step: 0.02,  unit: 'm' },
  { key: 'pipeDamp',         group: 'Waveguide',  label: 'Pipe wall damping',     min: 0.05, max: 0.65,  step: 0.01,  unit: '' },
  { key: 'pipeRefl',         group: 'Waveguide',  label: 'Reflection coeff',      min: 0.05, max: 0.82,  step: 0.01,  unit: '' },
  { key: 'subWeight',        group: 'Waveguide',  label: 'Low-mid chest body',    min: 0.0,  max: 1.6,   step: 0.02,  unit: '' },
  { key: 'expansionChamber', group: 'Waveguide',  label: 'Expansion chamber',     min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'waveSteep',        group: 'Waveguide',  label: 'Wave steepening',       min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'megaphoneFreq',    group: 'Waveguide',  label: 'Megaphone formant',     min: 180,  max: 2400,  step: 10,    unit: 'Hz' },
  { key: 'megaphoneQ',       group: 'Waveguide',  label: 'Megaphone Q',           min: 0.6,  max: 5.0,   step: 0.05,  unit: '' },
  { key: 'radHpf',           group: 'Waveguide',  label: 'Open-end rad HPF',      min: 20,   max: 220,   step: 2,     unit: 'Hz' },
  { key: 'exhCrackle',       group: 'Waveguide',  label: 'Open-pipe crackle',     min: 0,    max: 2.0,   step: 0.02,  unit: '' },
  { key: 'headerSpread',     group: 'Waveguide',  label: 'Header length spread',  min: 0,    max: 0.6,   step: 0.01,  unit: '' },
  // Intake
  { key: 'intakeFreq',       group: 'Intake',     label: 'Helmholtz freq',        min: 60,   max: 900,   step: 5,     unit: 'Hz' },
  { key: 'intakeQ',          group: 'Intake',     label: 'Plenum Q',              min: 0.8,  max: 8.0,   step: 0.1,   unit: '' },
  { key: 'intakeHonk',       group: 'Intake',     label: 'Intake honk gain',      min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  // Forced Induction
  { key: 'whineHi',          group: 'Induction',  label: 'Whine peak freq',       min: 1000, max: 15000, step: 50,    unit: 'Hz' },
  { key: 'whineGain',        group: 'Induction',  label: 'Whine level',           min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'whineHarm',        group: 'Induction',  label: 'Whine 2nd harmonic',    min: 0,    max: 1.0,   step: 0.02,  unit: '' },
  { key: 'turbineDamp',      group: 'Induction',  label: 'Turbine exhaust damp',  min: 0,    max: 0.7,   step: 0.02,  unit: '' },
  { key: 'wastegateGain',    group: 'Induction',  label: 'Wastegate scream',      min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'bovGain',          group: 'Induction',  label: 'BOV level',             min: 0,    max: 1.4,   step: 0.02,  unit: '' },
  { key: 'flutterRatio',     group: 'Induction',  label: 'Surge flutter amount',  min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'flutterHz',        group: 'Induction',  label: 'Surge flutter rate',    min: 3,    max: 20,    step: 0.2,   unit: 'Hz' },
  { key: 'vntIdleWhistle',   group: 'Induction',  label: 'VNT idle whistle',      min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'blowerGain',       group: 'Induction',  label: 'Built-in blower whine', min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'scream',           group: 'Waveguide',  label: 'Scream under load',     min: 0,    max: 2.0,   step: 0.02,  unit: '' },
  { key: 'screamFreq',       group: 'Waveguide',  label: 'Scream pitch',          min: 300,  max: 3000,  step: 20,    unit: 'Hz' },
  // Mechanical & Gear
  { key: 'ironKnock',        group: 'Mechanical', label: 'Cast-iron block knock', min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'dieselClatter',    group: 'Mechanical', label: 'Diesel injector tick',  min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'clatterFreq',      group: 'Mechanical', label: 'Injector clatter freq', min: 1400, max: 4500,  step: 25,    unit: 'Hz' },
  { key: 'headHz',           group: 'Mechanical', label: 'Cylinder head ring',    min: 700,  max: 2400,  step: 25,    unit: 'Hz' },
  { key: 'valvetrainGain',   group: 'Mechanical', label: 'Valve gear',            min: 0,    max: 1.4,   step: 0.02,  unit: '' },
  { key: 'pistonSlap',       group: 'Mechanical', label: 'Piston slap',           min: 0,    max: 2.5,   step: 0.02,  unit: '' },
  { key: 'timeLash',         group: 'Mechanical', label: 'Loose timing gears',    min: 0,    max: 2.5,   step: 0.02,  unit: '' },
  { key: 'airHiss',          group: 'Intake',     label: 'Air past the throttle', min: 0,    max: 2.0,   step: 0.02,  unit: '' },
  { key: 'coolingFan',       group: 'Mechanical', label: 'Cooling fan whir',      min: 0,    max: 1.2,   step: 0.02,  unit: '' },
  { key: 'gearMeshOrder',    group: 'Mechanical', label: 'Gear mesh order',       min: 0,    max: 36,    step: 1,     unit: 'x' },
  { key: 'gearWhineGain',    group: 'Mechanical', label: 'Gear whine level',      min: 0,    max: 1.4,   step: 0.02,  unit: '' },
  { key: 'gearRattle',       group: 'Mechanical', label: 'Gear rattle at idle',   min: 0,    max: 2.0,   step: 0.02,  unit: '' },
  { key: 'driveLash',        group: 'Mechanical', label: 'Drive take-up clunk',   min: 0,    max: 2.5,   step: 0.02,  unit: '' },
  // Hydro & Hull
  { key: 'propChopWeight',   group: 'Hydro',      label: 'Prop chop weight',      min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'propCavBright',    group: 'Hydro',      label: 'Cavitation brightness', min: 0.1,  max: 1.2,   step: 0.02,  unit: '' },
  { key: 'shaftRoar',        group: 'Hydro',      label: 'Shaft water roar',      min: 0,    max: 1.4,   step: 0.02,  unit: '' },
  { key: 'hullBodyFreq',     group: 'Hydro',      label: 'Hull modal freq',       min: 80,   max: 800,   step: 5,     unit: 'Hz' },
  { key: 'hullBodyQ',        group: 'Hydro',      label: 'Hull modal Q',          min: 0.8,  max: 8.0,   step: 0.1,   unit: '' },
  { key: 'hullBodyGain',     group: 'Hydro',      label: 'Hull modal gain',       min: 0,    max: 1.4,   step: 0.02,  unit: '' },
  { key: 'hullRing',         group: 'Hydro',      label: 'Hull rings with engine',min: 0,    max: 2.5,   step: 0.02,  unit: '' },
  { key: 'hullBuzz',         group: 'Hydro',      label: 'Loose hull buzz',       min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'shaftRing',        group: 'Hydro',      label: 'Shaft ring',            min: 0,    max: 2.5,   step: 0.02,  unit: '' },
  { key: 'propRing',         group: 'Hydro',      label: 'Blade ring',            min: 0,    max: 2.0,   step: 0.02,  unit: '' },
  { key: 'bladeUneven',      group: 'Hydro',      label: 'Blades unlike each other', min: 0, max: 0.8,   step: 0.01,  unit: '' },
  // Master / Tone
  { key: 'exhaustGain',      group: 'Master',     label: 'Exhaust raw drive',     min: 0.2,  max: 1.8,   step: 0.02,  unit: '' },
  { key: 'raspGain',         group: 'Master',     label: 'Rasp turbulence mix',   min: 0,    max: 1.5,   step: 0.02,  unit: '' },
  { key: 'bodyBright',       group: 'Master',     label: 'Combustion brightness', min: 0.1,  max: 1.2,   step: 0.02,  unit: '' },
];

/** How many exhausts there are to hear: two if the engine has two sides and they are not joined. A turbo has one way in, so behind one there is one. The same drawing the garage picture is made from. */
function pipesOf(id, mods, turbine) {
  if (turbine || !recipeOf(id)) return 1; const { d, w } = exhaustOf(id, mods);
  return w.pair > 1 || ((w.lay === 'vee' || w.lay === 'flat' || w.lay === 'w') && d.join !== 'f') ? 2 : 1; // two engines on one shaft have one each
}

// ---------------------------------------------------------------- Helpers
function clamp(v, lo, hi, def) {
  v = +v;
  if (!Number.isFinite(v)) return def;
  return v < lo ? lo : v > hi ? hi : v;
}

/** Deterministic fallback inference for raw specs without explicit engineId (e.g. old challenge links). */
export function inferEngineId(spec) {
  if (spec && spec.engineId && ENGINE_PROFILES[spec.engineId]) return spec.engineId;
  const diesel = !!(spec && spec.diesel);
  const red = clamp(spec && spec.redline, 1500, 14000, 6000);
  const kw = clamp(spec && spec.engineKw, 5, 1000, 100);
  const mass = clamp(spec && spec.engineMass, 20, 600, 130);
  if (diesel) {
    if (mass >= 400 || kw >= 280) return 'v10';
    if (mass >= 350 || kw >= 200) return 'bus';
    if (mass >= 240 || kw >= 120) return 'truck';
    if (red <= 2700) return 'tractor';
    if (red <= 3200 || kw <= 32) return 'pump';
    return 'pickup';
  }
  if (kw >= 450 && red >= 9500) return 'f1';
  if (kw >= 400 && mass >= 300) return 'v12';
  if (kw >= 260 && mass >= 190) return 'v8';
  if (red >= 9800 && mass <= 90) return 'moto';
  if (red >= 8800 && mass <= 80 && kw >= 80) return 'two6';
  if (red >= 8500 && mass <= 115 && kw >= 140) return 'rotary';
  if (red <= 5800 && kw <= 18 && mass <= 48) return 'tiller';
  if (kw <= 14 && mass <= 40) return 'scooter';
  if (kw <= 42 && mass <= 80) return red >= 6200 ? 'kei' : 'twin';
  if (kw >= 210 && mass <= 185) return 'flat6';
  if (kw >= 165 && mass >= 175) return 'six';
  if (kw >= 145 && mass >= 150) return 'v6';
  if (red >= 8200 && kw >= 135) return 'rally';
  if (red >= 7200) return 'four';
  if (mass <= 120 && kw >= 90) return 'boxer';
  return 'taxi';
}

export function inferTurboId(spec) {
  if (spec && spec.turboId && TURBO_PROFILES[spec.turboId]) return spec.turboId;
  const bar = clamp(spec && spec.boostBar, 0, 5, 0);
  if (bar <= 0.01) return 'none';
  const lag = clamp(spec && spec.turboLag, 0.05, 4, 0.8);
  if (bar >= 3.0) return 'jet';
  if (bar >= 2.3) return lag <= 0.75 ? 'compound' : 'rice';
  if (bar >= 1.8) return 'marine';
  if (lag <= 0.14) return bar >= 1.0 ? 'screw' : bar <= 0.48 ? 'nitrous' : 'charger';
  if (lag <= 0.28) return bar <= 0.4 ? 'leaf' : 'vnt';
  if (lag <= 0.42) return bar >= 1.0 ? 'twin' : 'small';
  return 'big';
}

export function inferGearboxId(spec) {
  if (spec && spec.gearboxId && GEARBOX_PROFILES[spec.gearboxId]) return spec.gearboxId;
  const gr = clamp(spec && spec.gearRatio, 0.4, 3.5, 1);
  if (Math.abs(gr - 1) < 0.02) return 'direct';
  if (gr > 1.6) return 'tractor';
  if (gr > 1.0) return 'bike';
  if (gr < 0.7) return 'step';
  return 'chain';
}

export function inferShaftId(spec) {
  if (spec && spec.shaftId && SHAFT_PROFILES[spec.shaftId]) return spec.shaftId;
  const cd = clamp(spec && spec.shaftCd, 0.1, 1.2, 0.6);
  if (cd <= 0.18) return 'knife';
  if (cd <= 0.22) return 'carbon';
  if (cd <= 0.30) return 'faired';
  if (cd <= 0.50) return 'sleeve';
  if (cd >= 0.72) return 'bamboo';
  if (cd >= 0.64) return 'pipe';
  return 'tube';
}

export function inferPropId(spec) {
  if (spec && spec.propId && PROP_PROFILES[spec.propId]) return spec.propId;
  const blades = spec && spec.propBlades;
  const d = clamp(spec && spec.propDiameter, 0.1, 0.6, 0.25);
  const p = clamp(spec && spec.propPitch, 0.05, 1.0, 0.25);
  if (blades === 5) return 'paddle';
  if (blades === 4) return 'chopper';
  if (d <= 0.19) return 'mini';
  if (p >= 0.65) return 'billet';
  if (p >= 0.45) return 'cleaver';
  if (d >= 0.32) return 'tug';
  if (blades === 2) return 'brass';
  return 'alloy';
}

/**
 * Resolve every physical and tuning-slider parameter into a flat, clamped DSP config object.
 * Changing ANY engine, part, extra, or sound-relevant tuning slider produces a causal acoustic shift.
 */
/** Engines taken to have carburettors, and how badly they stumble when the throttle is snapped open: 0 not at all. The rest are taken to be injected. */
const WET = { tiller: 0.8, scooter: 0.6, twin: 0.7, kei: 0.6, two6: 0.6, four: 0.5, flat6: 0.4, rotary: 0.4, v8: 0.6, v12: 0.4, taxi: 0.1 };

export function resolveAcousticConfig(spec, overrides) {
  const s = spec || {};
  const engineId = inferEngineId(s);
  const turboId = inferTurboId(s);
  const gearboxId = inferGearboxId(s);
  const shaftId = inferShaftId(s);
  const propId = inferPropId(s);
  const hullMat = (s.hullMat && HULL_MAT_PROFILES[s.hullMat]) ? s.hullMat : 'teak';
  const extras = (s.extras && typeof s.extras === 'object') ? s.extras : {};

  const e = s.mods && recipeOf(engineId) ? voiced(ENGINE_PROFILES[engineId], engineId, s.mods) : ENGINE_PROFILES[engineId]; // an engine that has been rebuilt has its own voice (src/engine-mods.js)
  const tb = TURBO_PROFILES[turboId];
  const gb = GEARBOX_PROFILES[gearboxId];
  const sh = SHAFT_PROFILES[shaftId];
  const pr = PROP_PROFILES[propId];
  const hm = HULL_MAT_PROFILES[hullMat];

  // Continuous boat & engine tuning sliders
  const kw = clamp(s.engineKw, 5, 1000, 100);
  const engMass = clamp(s.engineMass, 20, 600, 130);
  const spin = spinOf(engineId); // the crank's revs for each of the shaft's: everything here is the crank's
  const redline = clamp(s.redline, 1500, 14000, 6000) * spin;
  const peakTorqueRpm = clamp(s.peakTorqueRpm * spin, 800, redline * 0.98, redline * 0.68);
  const inertia = clamp(s.inertia, 0.02, 2.0, 0.2);
  const strength = clamp(s.strength, 0.8, 5.0, 1.8);
  const boostBar = clamp(s.boostBar, 0, 5, 0);
  const turboLag = clamp(s.turboLag, 0.05, 4.0, 0.8);
  const spoolRpm = clamp(s.spoolRpm * spin, 500, redline * 1.1, redline * 0.45);
  const gearRatio = clamp(s.gearRatio, 0.4, 3.5, 1.0) * spin;
  const propDiameter = clamp(s.propDiameter, 0.10, 0.60, 0.26);
  const propPitch = clamp(s.propPitch, 0.06, 1.0, 0.26);
  const shaftLength = clamp(s.shaftLength, 1.2, 7.0, 3.0);
  const shaftCd = clamp(s.shaftCd, 0.12, 1.1, 0.6);
  const hullLength = clamp(s.hullLength, 4.0, 18.0, 9.0);
  const hullMass = clamp(s.hullMass, 30, 800, 120);
  const beam = clamp(s.beam, 0.5, 2.5, 1.0);
  const blades = Math.round(clamp(s.propBlades || pr.blades, 2, 6, pr.blades));
  const limiter = !!s.limiter;

  // Derived causal acoustic scales from sliders & extras
  // 1) Engine mass & displacement scale -> bigger, heavier block = lower modal resonance, longer pipe, darker tone
  const massScale = clamp(Math.pow(engMass / 140, 0.30), 0.72, 1.45, 1.0);
  const kwScale = clamp(Math.pow(kw / 110, 0.16), 0.76, 1.38, 1.0);
  // 2) Cam peakiness from peakTorqueRpm / redline ratio
  const peakRatio = clamp(peakTorqueRpm / redline, 0.35, 0.96, 0.68);
  const camPeakiness = clamp((peakRatio - 0.48) / 0.40, 0, 1.3, 0.5);
  // 3) Flywheel lightness -> inverse inertia increases torsional crank ripple and rev snappiness
  const flyLight = clamp(0.18 / Math.max(0.03, inertia), 0.25, 2.1, 1.0);
  // 4) Shaft length slightly influences open-tail header feel (subtle acoustic cue when tuning shaft)
  const shaftLenScale = clamp(0.92 + (shaftLength - 3.0) * 0.04, 0.84, 1.12, 1.0);
  // 5) Hull length/mass/beam shift modal resonance
  const hullScale = clamp(Math.pow((hullMass * hullLength) / (120 * 9.0), 0.22), 0.70, 1.45, 1.0);
  // 6) Extras physical cues
  const hasForged = !!extras.forged;
  const hasIntercooler = !!extras.intercooler;
  const hasStuds = !!extras.studs;
  const hasFlywheel = !!extras.flywheel;

  const hasStrip = !!extras.strip, hasIce = !!extras.dryice;
  const hr = HULL_RING[hullMat], sr = SHAFT_RING[shaftId], prr = PROP_RING[propId], gv = GEAR_VOICE[gearboxId === 'direct' ? 'none' : gearboxId] || GEAR_VOICE.none;
  const wearHull = clamp(Math.max(+s.hullWear || 0, +s.skinWear || 0), 0, 1, 0), wearShaft = clamp(s.shaftWear, 0, 1, 0), wearProp = clamp(s.propWear, 0, 1, 0);
  const lightHull = clamp(Math.pow(130 / hullMass, 0.30), 0.72, 1.45, 1.0);

  const isTurboActive = boostBar > 0.02;
  const effectiveTurbo = isTurboActive && tb.kind === 'none' ? TURBO_PROFILES.small : tb;

  const combustion = e.combustion === 'diesel' || s.diesel ? 'diesel' : 'petrol', oil = e.combustion === 'diesel'; // the boat may have been told it burns diesel whatever its engine is; the cycle stays the engine's own

  const cfg = {
    engineId, turboId, gearboxId, shaftId, propId, hullMat,
    engineName: e.name,
    cyl: e.cyl,
    cycleDeg: e.cycleDeg,
    angles: e.angles.slice(),
    banks: e.banks.slice(),
    pipes: e.banks.includes(1) ? pipesOf(engineId, s.mods, isTurboActive && !['roots', 'screw', 'nitrous', 'leaf'].includes(effectiveTurbo.kind)) : 1,
    combustion, strokes: e.strokes,
    rotary: e.rotary,
    turboKind: isTurboActive ? effectiveTurbo.kind : 'none',
    gearboxKind: gb.kind,

    // Real simulation spec numbers used by DSP
    redline, peakTorqueRpm, spin, inertia, strength,
    boostBar, turboLag, spoolRpm,
    gearRatio, propDiameter, propPitch, blades,
    shaftLength, shaftCd, hullLength, hullMass, beam,
    limiter,
    propDrive: driveOf(s, gearRatio, propDiameter, propPitch, blades, shaftLength, redline, peakTorqueRpm, kw), // the bar and what is on the end of it, as the simulated engine feels them

    // Combustion
    pulseWidth: clamp(e.pulseWidth * (1.0 - camPeakiness * 0.12), 20, 130, e.pulseWidth),
    sharpness: clamp(e.sharpness * (hasForged ? 1.08 : 1.0) * (hasIce ? 1.10 : 1.0) * (0.88 + 0.22 * camPeakiness), 0.1, 1.2, e.sharpness),
    camLope: clamp(e.camLope * (0.55 + 0.85 * camPeakiness) * (hasFlywheel ? 1.18 : 1.0), 0, 1.2, e.camLope),
    portOverlap: clamp(e.portOverlap * (0.7 + 0.55 * camPeakiness), 0, 1.2, e.portOverlap),
    jitter: clamp(e.jitter * (0.8 + 0.35 * camPeakiness), 0, 0.4, e.jitter),
    crankRipple: clamp(e.crankRipple * flyLight, 0, 0.9, e.crankRipple),
    // Holding its own speed at idle. idleTau: how long friction would take to stop it, from the flywheel and a guess at the friction. idleAir: how late the correction comes. idleGain: how hard. idleStick: play in a diesel governor's rods
    idleTau: clamp(inertia * 90 / (3 + 0.12 * kw * (oil ? 1.4 : 1)), 0.45, 3, 0.8), idleAir: oil ? 0.18 + 0.14 / e.cyl : 0.14 + 0.38 * clamp(e.camLope * (0.55 + 0.85 * camPeakiness), 0, 1.2, 0.3), idleGain: oil ? 6 : 1.7, idleStick: oil ? 0.003 + 0.024 / e.cyl : 0.002, idleHunt: 1,
    overrunPop: clamp(e.overrunPop * (0.7 + 0.5 * camPeakiness) * (oil ? 0.25 : 1.0), 0, 1.4, e.overrunPop),
    // Between the throttle and the valves (src/audio-dsp.js: Breathing): how much room there is, against the size of the engine, and how much of its fuel has to wet the walls first. Guesses, engine by engine
    manifold: oil ? 0 : e.strokes === 2 ? 1.2 : clamp(1.7 - camPeakiness, 0.5, 1.8, 1.2), wetFuel: oil ? 0 : WET[engineId] || 0.15,
    harmonicSmooth: e.harmonicSmooth,
    bodyBright: clamp(e.bodyBright * (0.85 + 0.24 * (1 / massScale) + 0.12 * (kwScale - 1)), 0.1, 1.2, e.bodyBright),

    // Exhaust Waveguide (scaled by engineMass, engineKw, shaftLength)
    runnerA: clamp(e.runnerA * massScale * (0.94 + 0.12 * (1 - camPeakiness)), 0.12, 1.4, e.runnerA),
    runnerB: clamp(e.runnerB * massScale * (0.94 + 0.12 * (1 - camPeakiness)), 0.12, 1.4, e.runnerB),
    pipeLen: clamp(e.pipeLen * massScale * shaftLenScale, 0.30, 2.6, e.pipeLen),
    pipeDamp: clamp(e.pipeDamp * (isTurboActive ? (1 + effectiveTurbo.turbineDamp * 0.35) : 1), 0.05, 0.65, e.pipeDamp),
    pipeRefl: clamp(e.pipeRefl * (0.94 + 0.08 * camPeakiness), 0.05, 0.82, e.pipeRefl),
    subWeight: clamp((e.subWeight !== undefined ? e.subWeight : 0.72) * (0.85 + 0.18 * massScale + 0.12 * (kwScale - 1)), 0, 1.6, 0.72),
    expansionChamber: e.expansionChamber,
    waveSteep: clamp(e.waveSteep * (0.85 + 0.25 * kwScale), 0, 1.2, e.waveSteep),
    megaphoneFreq: clamp(e.megaphoneFreq / massScale * (0.92 + 0.15 * camPeakiness), 180, 2400, e.megaphoneFreq),
    megaphoneQ: e.megaphoneQ,
    radHpf: clamp(e.radHpf / massScale, 20, 220, e.radHpf),

    // Intake
    intakeFreq: clamp(e.intakeFreq / massScale * (0.9 + 0.2 * camPeakiness), 60, 900, e.intakeFreq),
    intakeQ: e.intakeQ,
    intakeHonk: clamp(e.intakeHonk * (0.78 + 0.38 * kwScale) * (isTurboActive ? 0.72 : 1.0), 0, 1.5, e.intakeHonk),

    // Forced induction (scaled by boostBar slider & intercooler)
    whineLo: effectiveTurbo.whineLo,
    whineHi: isTurboActive ? clamp(effectiveTurbo.whineHi * (0.78 + 0.18 * boostBar) * (hasIntercooler ? 1.07 : 1.0), 1000, 15000, effectiveTurbo.whineHi) : 0,
    whineGain: isTurboActive ? clamp(effectiveTurbo.whineGain * (0.55 + 0.35 * Math.min(2.5, boostBar)), 0, 1.5, 0) : 0,
    whineHarm: effectiveTurbo.whineHarm,
    secondaryRatio: effectiveTurbo.secondaryRatio,
    turbineDamp: isTurboActive ? effectiveTurbo.turbineDamp : 0,
    wastegateGain: isTurboActive ? clamp(effectiveTurbo.wastegateGain * (0.6 + 0.25 * boostBar), 0, 1.2, 0) : 0,
    bovGain: isTurboActive ? clamp(effectiveTurbo.bovGain * (hasIntercooler ? 1.15 : 1.0), 0, 1.4, 0) : 0,
    flutterRatio: isTurboActive ? effectiveTurbo.flutterRatio : 0,
    flutterHz: effectiveTurbo.flutterHz,
    vntIdleWhistle: isTurboActive ? effectiveTurbo.vntIdleWhistle : 0,
    airflowGain: isTurboActive ? effectiveTurbo.airflowGain : 0,
    blowerGain: e.blowerGain, blowerOrder: e.blowerOrder, scream: e.scream, screamFreq: clamp(e.screamFreq / Math.sqrt(massScale), 300, 3000, 900),

    // Mechanical & Gear
    ironKnock: clamp(e.ironKnock !== undefined ? e.ironKnock : (oil ? 0.9 : 0), 0, 1.5, 0),
    dieselClatter: e.dieselClatter,
    clatterFreq: clamp(e.clatterFreq / Math.sqrt(massScale), 1400, 4500, e.clatterFreq),
    headHz: clamp((e.headHz || 1250) / Math.pow(massScale, 0.35), 700, 2400, 1250),
    valvetrainGain: clamp(e.valvetrainGain * (hasForged ? 1.20 : 1.0) * (hasStuds ? 1.05 : 1.0), 0, 1.4, e.valvetrainGain),
    forgedSlap: hasForged ? 0.45 : 0.0,
    ...insidesOf(e, engineId, s.mods, isTurboActive), blockHz: clamp(850 / massScale, 500, 1300, 850), // pistons, pumps, gears, belts and the air going in
    coolingFan: e.coolingFan,
    gearMeshOrder: gb.meshOrder,
    gearWhineGain: gb.whineGain * (Math.abs(gearRatio / spin - 1) > 0.01 ? 1.0 : gb.kind === 'none' ? 0.0 : 0.45),
    gearWhineMul: gb.whineFreqMul,

    // Hydro & Hull
    propChopWeight: clamp(pr.chopWeight * Math.pow(propDiameter / 0.26, 0.45), 0, 1.5, pr.chopWeight),
    propCavBright: clamp(pr.cavBright * (0.85 + 0.35 * (propPitch / Math.max(0.1, propDiameter))), 0.1, 1.2, pr.cavBright),
    propMetalRing: pr.metalRing,
    shaftRoar: clamp(sh.waterRoar * clamp(shaftCd / 0.6, 0.25, 1.5, 1.0), 0, 1.4, sh.waterRoar),
    shaftSliceBright: sh.sliceBright,
    hullBodyFreq: clamp(hm.bodyFreq / hullScale, 80, 800, hm.bodyFreq),
    hullBodyQ: hm.bodyQ,
    hullBodyGain: clamp(hm.bodyGain * clamp(beam / 1.05, 0.65, 1.45, 1.0), 0, 1.4, hm.bodyGain),
    hullSplashBright: hm.splashBright,

    // What the parts are made of, and what shape they are in
    unit: partSeed(engineId), propUnit: partSeed(propId),
    headerSpread: clamp((1 - e.harmonicSmooth) * 0.34 * (e.headerSpread === undefined ? 1 : e.headerSpread), 0, 0.6, 0.15),
    exhCrackle: clamp((e.exhCrackle === undefined ? 1 : e.exhCrackle) * (oil ? 0.45 : 1.0) * (0.55 + 0.6 * e.bodyBright) * (0.9 + 0.2 * kwScale) * (isTurboActive ? 1 - effectiveTurbo.turbineDamp * 1.1 : 1), 0, 2, 0.8),
    hullRing: clamp(hr.ring * (SHAKE[e.cyl] || (e.cyl > 12 ? 0.48 : e.cyl === 9 ? 0.66 : e.cyl === 7 ? 0.71 : 0.8)) * (oil ? 1.12 : 1) * lightHull * clamp(Math.pow(engMass / 130, 0.45), 0.5, 1.35, 1) * (hasStrip ? 1.45 : 1), 0, 2.5, 0.8),
    hullRingHz: hr.hz / hullScale * (hasStrip ? 1.06 : 1), hullRatios: hr.ratios, hullGains: hr.gains, hullTau: hr.tau * (hasStrip ? 1.35 : 1),
    hullBuzz: clamp(hr.buzz + 0.55 * wearHull + (hasStrip ? 0.14 : 0), 0, 1.5, 0), hullBuzzHz: hr.buzzHz,
    shaftRing: sr.ring, shaftRingHz: sr.hz * Math.pow(3 / shaftLength, 0.8), shaftRatios: sr.ratios, shaftGains: sr.gains, shaftTau: sr.tau > 0.03 ? sr.tau * 0.2 : sr.tau, /* the table is a shaft hung in the air. In the boat the metal ones turn in grease, held by their bearings, and ring a fifth as long: left as they were, every boat had a note like water in a metal bowl (the author, 25 Dec) */
    shaftWhirlHz: 60 * sh.whipFreqMul * Math.pow(3 / shaftLength, 1.15), wearShaft,
    propRing: prr.ring, propRingHz: prr.hz * Math.pow(0.26 / propDiameter, 0.9), propRingTau: prr.tau, propSlapHz: prr.slap * Math.pow(0.26 / propDiameter, 0.6),
    bladeUneven: clamp(prr.uneven + 0.45 * wearProp, 0, 0.8, 0.1), wearProp,
    gearH: gv.h, gearRunIn: gv.runIn, gearRunOut: gv.runOut, gearChatter: gv.chatter, gearLevel: gv.level, gearCaseHz: gv.caseHz, gearCaseTau: gv.caseTau,
    gearRattle: clamp(gv.rattle * (hasFlywheel ? 1.45 : 1) * (0.75 + 0.6 * e.crankRipple), 0, 2, 0),
    driveLash: clamp((gv.lash * 0.6 + sr.lash * 0.4) * (1 + 0.7 * wearShaft), 0, 2.5, 0.8),
    bovTail: hasIntercooler ? 0.30 : 0.19, chargeCool: hasIntercooler ? 1 : 0, iceHiss: hasIce ? 1 : 0,

    sweptEach: recipeOf(engineId) ? whole(engineId, s.mods).each / 1000 : 0, // litres in one cylinder: what a starter has to turn over

    // Master / Balance
    exhaustGain: clamp(e.exhaustGain * (0.86 + 0.20 * kwScale), 0.2, 1.8, e.exhaustGain),
    raspGain: clamp(e.raspGain * (0.85 + 0.25 * camPeakiness), 0, 1.5, e.raspGain),
    camPeakiness,
    massScale,
    kwScale,
    flyLight,
  };

  // Apply user overrides: global -> per-engine
  if (overrides && typeof overrides === 'object') {
    const apply = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      for (const p of SYNTH_PARAM_SCHEMA) {
        if (Object.prototype.hasOwnProperty.call(obj, p.key)) {
          cfg[p.key] = clamp(obj[p.key], p.min, p.max, cfg[p.key]);
        }
      }
    };
    apply(overrides.global);
    if (overrides.engine && overrides.engine[engineId]) apply(overrides.engine[engineId]);
  }
  return cfg;
}

export function defaultMixer() {
  const layers = {};
  for (const l of LAYER_DEFS) layers[l.id] = { gain: l.defaultGain, mute: false, solo: false };
  return { master: 1.0, layers };
}

export function loadAudioOverrides() {
  try {
    if (typeof localStorage === 'undefined') return { global: {}, engine: {}, layers: {} };
    const raw = JSON.parse(localStorage.getItem(AUDIO_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        global: (raw.global && typeof raw.global === 'object') ? raw.global : {},
        engine: (raw.engine && typeof raw.engine === 'object') ? raw.engine : {},
        layers: (raw.layers && typeof raw.layers === 'object') ? raw.layers : {},
        riverIR: typeof raw.riverIR === 'string' ? raw.riverIR : 'canal',
      };
    }
  } catch (e) { /* ignore */ }
  return { global: {}, engine: {}, layers: {}, riverIR: 'canal' };
}

export function saveAudioOverrides(o) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(o || {}));
    return true;
  } catch (e) { return false; }
}

export function clearAudioOverrides() {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(AUDIO_STORAGE_KEY);
  } catch (e) { /* ignore */ }
}
