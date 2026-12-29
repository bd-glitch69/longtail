// The same engine-sound core as the AudioWorklet, run in an ordinary Worker.
// Used where the page is not a secure context (a phone on the house network over plain http), where a browser gives no AudioWorklet.
// Without this the whole synthesis ran on the page's own thread, three voices of it, and the race stuttered.
// The page asks for blocks a little ahead of what it is playing and copies them out; this thread does the arithmetic.
import { EngineSound } from './handover.js';
let dsp = null, block = 1024;
onmessage = (e) => {
  const m = e.data; if (!m || typeof m !== 'object') return;
  if (m.type === 'init') { dsp = new EngineSound(m.sampleRate, m.seed); block = m.block || 1024; postMessage({ type: 'ready' }); }
  else if (!dsp) return;
  else if (m.type === 'config') dsp.setConfig(m.cfg, m.soft);
  else if (m.type === 'telemetry') dsp.setTelemetry(m.tel);
  else if (m.type === 'mixer') dsp.setMixer(m.mix);
  else if (m.type === 'reset') dsp.reset();
  else if (m.type === 'render') { dsp.meterOn = !!m.meters; const l = new Float32Array(block), r = new Float32Array(block); dsp.process(l, r, block); postMessage({ type: 'audio', l, r, meters: m.meters ? dsp.getMeters() : null }, [l.buffer, r.buffer]); }
};
