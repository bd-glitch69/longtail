// AudioWorkletProcessor wrapping the shared pure-JS BoatAudioDSP core (two of them while one engine is changed for another: handover.js).
import { EngineSound } from './handover.js';

const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
const nowMs = () => (hasPerf ? performance.now() : 0);

class LongtailEngineProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const seed = (options && options.processorOptions && options.processorOptions.seed) || 0x51a7f3;
    this.dsp = new EngineSound(sampleRate, seed);
    this.metering = false; this.dsp.meterOn = false;
    this.asleep = false; // nobody can hear this voice (audio.js): it stands still and costs nothing
    this.framesSinceMeter = 0;
    this.meterEvery = Math.max(128, Math.round(sampleRate / 30)); // ~30 Hz meters
    this.port.onmessage = (e) => {
      const m = e.data;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'config') this.dsp.setConfig(m.cfg, m.soft);
      else if (m.type === 'telemetry') this.dsp.setTelemetry(m.tel);
      else if (m.type === 'mixer') this.dsp.setMixer(m.mix);
      else if (m.type === 'metering') { this.metering = !!m.on; this.dsp.meterOn = this.metering; }
      else if (m.type === 'reset') this.dsp.reset();
      else if (m.type === 'sleep') this.asleep = !!m.on;
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (this.asleep || !out || !out[0]) return true;
    const outL = out[0];
    const outR = out[1] || out[0];
    const n = outL.length;
    const t0 = (this.metering && hasPerf) ? nowMs() : 0;
    this.dsp.process(outL, outR, n);
    if (this.metering) {
      const dt = (t0 > 0) ? (nowMs() - t0) : -1;
      this.framesSinceMeter += n;
      if (this.framesSinceMeter >= this.meterEvery) {
        this.framesSinceMeter = 0;
        const meters = this.dsp.getMeters();
        this.port.postMessage({
          type: 'meters',
          peak: meters.peak,
          rms: meters.rms,
          pipeFundHz: meters.pipeFundHz,
          turboShaft: meters.turboShaft,
          dspMs: dt,
        });
      }
    }
    return true;
  }
}

registerProcessor('longtail-engine-processor', LongtailEngineProcessor);
