// The two volume sliders in the settings: the engines, and the river with its rain, insects and frogs. Remembered on this device, outside the save.
// Where a slider stands to begin with is how the game was mixed; up from there is louder than that, down is quieter, and nought is silence.
import * as SND from '../fishing/src/sound.js';
import * as C from '../src/career.js';

const K = 'longtail.volume', AS_MIXED = { engine: 0.85, river: 0.65 };
export const vols = { ...AS_MIXED };
try { const o = JSON.parse(localStorage.getItem(K) || '{}'); for (const k in vols) if (o[k] >= 0 && o[k] <= 1) vols[k] = +o[k]; } catch (e) { /* as mixed */ }
/** The engine sound's version. Change it whenever the engines cost more or less to work out than they did, and every phone checks itself once more (mockups/phone/soundtest.js). */
export const SOUND = 1;
const SIM = 'longtail.simengine', TEST = 'longtail.simtest', read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* only for this visit */ } };
let hand = read(SIM), test = null; try { test = JSON.parse(read(TEST)); } catch (e) { /* not tested */ }
/** Whether the player chose for themself; and what this phone's last check said: { v, ok, share }. */
export const byHand = () => hand === '1' || hand === '0', tested = () => test;
/** Whether your own engine is simulated, gas in pipes and all, or sounds as the game always has. What the player set; or else what the check found; or else yes. Remembered on this device, because a phone may not be up to it. */
export const simulated = () => (byHand() ? hand === '1' : test ? !!test.ok : true);
const tell = (app) => { const a = app.getAudio(); if (a) a.setSimulated(simulated()); };
export function setSimulated(on, app) { hand = on ? '1' : '0'; keep(SIM, hand); tell(app); }
export function verdict(ok, share, app) { test = { v: SOUND, ok: !!ok, share }; keep(TEST, JSON.stringify(test)); tell(app); }
const level = (k) => (vols[k] / AS_MIXED[k]) ** 2;
/** Tell everything that makes a sound. audio: the game's; it may not have loaded yet. */
export function applyVolumes(audio) { SND.setLevels(level('engine'), level('river')); if (audio) { audio.setLevels(level('engine'), level('river')); audio.setSimulated(simulated()); } }
export function setVolume(k, v, audio) { vols[k] = v; try { localStorage.setItem(K, JSON.stringify(vols)); } catch (e) { /* only for this visit */ } applyVolumes(audio); }

const IDLE = { rpm: 920, throttle: 0.08, boost: 0, load: 0.05, torque: 10, speed: 0, immersion: 0, wetLen: 0, shaftDrag: 0, dmg: 0, overboost: 0, cut: false, launched: false, blown: false, stalled: false, crashed: false, slow: 1 };
let timer = 0;
/** Nothing is running in the settings, so moving a slider lets you hear a little of what it moves: your own engine idling, or the river. It stops by itself, and at once when the slider is gone. */
export function tryVolume(k, app, slider) {
  const a = app.getAudio(); if (!a) return; a.resume(); if (k === 'river') { a.taste(1.6); return; }
  if (a.previewing() && !timer) return; const until = performance.now() + 1900; clearInterval(timer);
  if (!a.previewing()) { const sp = C.buildSpec(app.state.c); a.startPreview(sp); a.updatePreview(IDLE, sp); }
  timer = setInterval(() => { if (slider.isConnected && performance.now() < until) return; clearInterval(timer); timer = 0; a.stopPreview(); }, 60);
}
/** Make one slider work. show: called with where it stands. */
export function wireVolume(slider, k, app, show) { slider.oninput = () => { setVolume(k, +slider.value, app.getAudio()); if (show) show(vols[k]); tryVolume(k, app, slider); }; }
