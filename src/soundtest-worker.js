// How much of this device a race's engine sound takes: the dearest engine there is in the shop, the V12, simulated (one built in the workshop can be more than twice the work: effort in src/gasplan.js, and room in mockups/volume.js), and a rival's beside it, worked out as fast as it will go on a thread of its own, as in the game.
// Asked for by mockups/phone/soundtest.js; and by mockups/volume.js, with a 2, to have the rival's simulated as well. Answers { done } from 0 to 1 as it goes, and then { share }: seconds of work for each second of sound. Times only; no sound is made.
import { BoatAudioDSP } from './audio-dsp.js'; import { resolveAcousticConfig } from './audio-profiles.js'; import { withGas } from './gasplan.js'; import { ENGINES } from './career.js';
const SR = 48000, N = 1024, WARM = 700, LONG = 2600; // ms: a phone takes a moment to get up to speed, and that is not counted
onmessage = ({ data }) => {
  try {
    const make = (id, sim) => { const c = resolveAcousticConfig(Object.assign({ engineId: id }, ENGINES[id])), d = new BoatAudioDSP(SR, 7); d.meterOn = false; d.setConfig(sim ? withGas(c, null) : c); return d; };
    const boats = [make('v12', true), make('v12', data === 2)], l = new Float32Array(N), r = new Float32Array(N), took = [], t0 = performance.now(); let told = 0;
    for (;;) {
      const a = performance.now(); if (a - t0 > WARM + LONG) break; // eight blocks at a time, because some phones keep time to no better than a millisecond
      for (let i = 0; i < 8; i++) for (const d of boats) { d.setTelemetry({ rpm: 5200, throttle: 1, load: 0.8, launched: true, immersion: 0.7, speed: 25, wetLen: 3 }); d.process(l, r, N); }
      const b = performance.now(); if (a - t0 > WARM) took.push(b - a); if (b - told > 80) { told = b; postMessage({ done: Math.min(1, (b - t0) / (WARM + LONG)) }); }
    }
    if (!took.length) { postMessage({ share: 9 }); return; } // not one lot in the time: far too slow
    took.sort((x, y) => x - y); postMessage({ share: took[Math.floor(took.length * 0.75)] / (8 * N / SR * 1000) }); // one of its slower moments, not its best
  } catch (e) { postMessage({ failed: String(e && e.message || e) }); }
};
