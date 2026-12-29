// Sound for the fishing, made in the browser from noise and a few oscillators: no files. Nothing here touches the simulation.
let ac = null, master = null, amb = null, eng = null, reelG = null, crick = null, rain = null, on = true, engK = 1, rivK = 1;
const noiseBuf = () => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = l * 0.98 + w * 0.02; d[i] = w * 0.5 + l * 6; } return b; };
function loop(buf, type, freq, q) { const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ac.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(master); src.start(); return { g, f }; }
/** Call from a press or a key: browsers will not start sound before one. */
export function wake() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
  master = ac.createGain(); master.gain.value = on ? 0.6 : 0; master.connect(ac.destination); const nb = noiseBuf();
  amb = loop(nb, 'lowpass', 420, 0.3); rain = loop(nb, 'highpass', 2600, 0.2); reelG = loop(nb, 'bandpass', 3200, 6); eng = loop(nb, 'bandpass', 150, 5);
  const o = ac.createOscillator(), og = ac.createGain(); o.type = 'square'; o.frequency.value = 4300; og.gain.value = 0; const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.type = 'square'; lfo.frequency.value = 13; lg.gain.value = 0; lfo.connect(lg); lg.connect(og.gain); o.connect(og); og.connect(master); o.start(); lfo.start(); crick = lg;
}
export function mute(v) { on = !v; if (master) master.gain.value = on ? 0.6 : 0; }
export const muted = () => !on;
/** How loud a passing boat is, and the river, the rain and the night, against how they were mixed (1). */
export function setLevels(engines, river) { engK = engines; rivK = river; }
const tone = (f0, f1, dur, vol, type = 'sine', when = 0) => { if (!ac) return; const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02); };
const hiss = (freq, dur, vol) => { if (!ac) return; const t = ac.currentTime, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); src.buffer = amb.buf || (amb.buf = noiseBuf()); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + dur + 0.05); };
/** One-off sounds, named for what happened. */
export function play(name, k = 1) {
  if (!ac) return;
  if (name === 'splash') hiss(k > 0.5 ? 900 : 1800, k > 0.5 ? 0.5 : 0.22, k > 0.5 ? 0.5 : 0.25);
  else if (name === 'plop') tone(520, 160, 0.12, 0.25);
  else if (name === 'cast') hiss(3000, 0.35, 0.18);
  else if (name === 'hooked') { tone(330, 660, 0.09, 0.25, 'square'); tone(660, 990, 0.12, 0.25, 'square', 0.09); }
  else if (name === 'lost') { tone(300, 90, 0.5, 0.3, 'sawtooth'); }
  else if (name === 'snap') { hiss(5000, 0.08, 0.6); tone(900, 200, 0.15, 0.2, 'square'); }
  else if (name === 'caught') [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 0.22, 'square', i * 0.11));
  else if (name === 'record') [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f * 1.01, 0.2, 0.22, 'square', i * 0.1));
  else if (name === 'coin') { tone(1320, 1320, 0.07, 0.2, 'square'); tone(1760, 1760, 0.18, 0.2, 'square', 0.07); }
  else if (name === 'click') tone(1400, 900, 0.03, 0.12, 'square');
  else if (name === 'no') tone(180, 140, 0.15, 0.2, 'square');
}
/** Called every frame with what is going on: how loud the water, how fast line is leaving the reel, a boat going by, night, rain. */
export function ambient(o) {
  if (!ac) return; const t = ac.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.08);
  set(amb.g.gain, rivK * (0.05 + 0.1 * o.flow + 0.05 * o.chop)); set(rain.g.gain, o.rain ? 0.12 * rivK : 0); set(reelG.g.gain, Math.min(0.5, o.slip * 0.5 + o.reel * 0.06)); reelG.f.frequency.setTargetAtTime(2400 + 2600 * Math.min(1, o.slip), t, 0.05);
  set(eng.g.gain, 0.6 * engK * o.boat); eng.f.frequency.setTargetAtTime(110 + 90 * o.boat, t, 0.2); set(crick.gain, 0.015 * rivK * o.night);
}
