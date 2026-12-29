// THE RADIO ITSELF: a song goes in at one end and comes out of an old speaker. Every set is the same line of parts with its own figures (src/radiosets.js): what the speaker can reach, how the case rings, how the last valve clips, and the noise it makes by itself.
// It has a small sound system of its own, so that a radio on the pier does not keep the engines' one awake.
import { SETS } from './radiosets.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** How the output stage bends what it is given. lean makes one side give way before the other, which is what a single valve does. */
function curve(drive, lean) { const n = 1024, d = new Float32Array(n), z = Math.tanh(drive * lean); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; d[i] = (Math.tanh(drive * (x + lean)) - z) / Math.tanh(drive); } return d; }
function noise(ctx, sec, fill) { const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate); fill(b.getChannelData(0), ctx.sampleRate); return b; }
const HISS = (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; };
/** Far lightning and bad contacts: single knocks, some of them in handfuls. */
const CRACKLE = (d, sr) => { for (let k = 0, n = Math.round(d.length / sr * 2.2); k < n; k++) { let p = Math.floor(Math.random() * (d.length - sr * 0.2)); for (let j = 0, m = Math.random() < 0.3 ? 6 : 1; j < m; j++, p += Math.floor(sr * (0.004 + Math.random() * 0.03))) { const v = (Math.random() < 0.5 ? -1 : 1) * Math.pow(Math.random(), 2.2), len = sr * (0.0006 + Math.random() * 0.002); for (let i = 0; i < len * 5 && p + i < d.length; i++) d[p + i] += v * Math.exp(-i / len) * (i % 2 ? 0.6 : 1); } } };

/** One set, wired into ctx. Give the song to .in and take the sound from .out. */
export function wire(ctx, id) {
  const S = SETS[id], G = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; }, F = (type, f, q, db) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, ctx.sampleRate * 0.45); b.Q.value = q; if (db !== undefined) b.gain.value = db; return b; };
  const run = [], O = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; run.push(o); return o; }, loop = (b, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; run.push(s); return s; };
  const into = G(1), out = G(S.trim), shut = G(1), hi = F('lowpass', S.hi, 0.75), voice = G(1), parts = [into];
  const mono = ctx.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; parts.push(mono, F('highpass', S.lo, 0.8), F('highpass', S.lo * 0.8, 0.6)); for (const [f, db, q] of S.peaks) parts.push(F('peaking', f, q, db));
  const agc = ctx.createDynamicsCompressor(); agc.threshold.value = -34; agc.knee.value = 12; agc.ratio.value = 7; agc.attack.value = 0.003; agc.release.value = 0.4; parts.push(G(S.push || 1), agc, G(0.75)); // the set's own volume control: it lifts a quiet song and holds down a loud one
  const bend = ctx.createWaveShaper(); bend.curve = curve(S.drive, S.lean); bend.oversample = '2x'; parts.push(bend, hi, F('lowpass', S.hi * 1.15, 0.6)); if (S.lean) parts.push(F('highpass', 40, 0.6));
  if (S.wow) { const d = ctx.createDelay(0.05), a = O('sine', 0.7), b = O('sine', 6.3), ga = G(S.wow), gb = G(S.wow * 0.18); d.delayTime.value = 0.01; a.connect(ga); ga.connect(d.delayTime); b.connect(gb); gb.connect(d.delayTime); parts.push(d); }
  if (S.fade > 0.2) { const p = F('peaking', 1100, 1.2, -11), l = O('sine', 0.043), g = G(700); l.connect(g); g.connect(p.frequency); parts.push(p); } // a hole that wanders through the sound, as it does on the short waves
  parts.push(voice); for (let i = 1; i < parts.length; i++) parts[i - 1].connect(parts[i]); voice.connect(shut);
  if (S.fade) { for (const [f, k] of [[0.071, 0.6], [0.19, 0.4]]) { const o = O('sine', f), g = G(S.fade * k); o.connect(g); g.connect(voice.gain); } voice.gain.value = 1 - S.fade * 0.6; }
  const own = G(1), sky = G(S.crackle), hiss = G(S.hiss), air = F('bandpass', Math.min(2600, S.hi * 0.7), 0.5); loop(noise(ctx, 3, HISS)).connect(hiss); hiss.connect(air); air.connect(own); loop(noise(ctx, 11, CRACKLE)).connect(sky); const skyF = F('lowpass', S.hi, 0.7); sky.connect(skyF); skyF.connect(own);
  if (S.hum) for (const [f, k] of [[100, 1], [200, 0.45], [300, 0.2]]) { const o = O('sine', f), g = G(S.hum * k); o.connect(g); g.connect(own); }
  if (S.whistle) { const o = O('sine', 1480), g = G(S.whistle), l = O('sine', 0.031), d = G(260); l.connect(d); d.connect(o.frequency); o.connect(g); g.connect(own); }
  own.connect(shut); shut.connect(out);
  if (S.echo) for (const [t, k] of [[0.21, 1], [0.47, 0.5]]) { const d = ctx.createDelay(1), f = F('lowpass', 1900, 0.5), g = G(S.echo * k); d.delayTime.value = t; shut.connect(d); d.connect(f); f.connect(g); g.connect(out); }
  const begin = () => { const t = ctx.currentTime; run.forEach((o) => o.start(t, o.buffer ? Math.random() * o.buffer.duration : undefined)); };
  return { id, in: into, out, begin,
    /** Switched on: a knock, and then as long as it takes to warm. */
    warm() { const t = ctx.currentTime; for (const [p, v, a] of [[into.gain, 1, 0], [hi.frequency, Math.min(S.hi, ctx.sampleRate * 0.45), 500], [own.gain, 1, 0.12]]) { p.cancelScheduledValues(t); p.setValueAtTime(a, t); p.setValueAtTime(a, t + S.warm * 0.35); p.linearRampToValueAtTime(v, t + 0.08 + S.warm); } knock(ctx, shut, 0.12); },
    /** The hand on the dial: the song goes, what is between the stations comes. */
    dial(sec) { const t = ctx.currentTime, s = ctx.createBufferSource(), f = F('bandpass', 600, 1.4), g = G(0), o = ctx.createOscillator(), og = G(0); s.buffer = noise(ctx, sec + 0.2, HISS); into.gain.cancelScheduledValues(t); into.gain.setTargetAtTime(0, t, 0.05); into.gain.setTargetAtTime(1, t + sec, 0.12); f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2400, t + sec * 0.4); f.frequency.exponentialRampToValueAtTime(900, t + sec); g.gain.setTargetAtTime(0.3, t, 0.05); g.gain.setTargetAtTime(0, t + sec * 0.85, 0.08); o.frequency.setValueAtTime(2800, t); o.frequency.exponentialRampToValueAtTime(140, t + sec * 0.55); o.frequency.exponentialRampToValueAtTime(1900, t + sec); og.gain.setTargetAtTime(0.035, t, 0.05); og.gain.setTargetAtTime(0, t + sec * 0.8, 0.06); s.connect(f); f.connect(g); g.connect(shut); o.connect(og); og.connect(shut); s.start(t); s.stop(t + sec + 0.2); o.start(t); o.stop(t + sec + 0.2); s.onended = () => { g.disconnect(); og.disconnect(); }; },
    storm(k) { sky.gain.setTargetAtTime(S.crackle * k, ctx.currentTime, 0.5); },
    end() { const t = ctx.currentTime; shut.gain.setTargetAtTime(0, t, 0.02); run.forEach((o) => { try { o.stop(t + 0.4); } catch (e) { /* never begun */ } }); setTimeout(() => { try { into.disconnect(); out.disconnect(); } catch (e) { /* gone */ } }, 700); } };
}
function knock(ctx, to, v) { const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.06); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.09); o.connect(g); g.connect(to); o.start(t); o.stop(t + 0.1); }

/** The sound of one radio somewhere near you. It is made on the first press, which is when a browser allows it. */
export function createRadio() {
  let ctx = null, el = null, src = null, set = null, vol = null, dull = null, pan = null, want = '', heard = false, quietAt = 0;
  const sp = (p, v, tc) => { if (p && Number.isFinite(v)) p.setTargetAtTime(v, ctx.currentTime, tc); };
  function build() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false; ctx = new AC(); el = new Audio(); el.preload = 'auto';
    const w = new Uint8Array(844).fill(128), v = new DataView(w.buffer); [[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]].forEach(([o, x]) => v.setUint32(o, x)); [[4, 836], [16, 16], [24, 8000], [28, 8000], [40, 800]].forEach(([o, x]) => v.setUint32(o, x, true)); [[20, 1], [22, 1], [32, 1], [34, 8]].forEach(([o, x]) => v.setUint16(o, x, true)); el.src = URL.createObjectURL(new Blob([w], { type: 'audio/wav' })); // a breath of silence, so that a phone lets this player play again later without a press
    src = ctx.createMediaElementSource(el); vol = ctx.createGain(); vol.gain.value = 0; dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 6000; dull.Q.value = 0.5; pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); dull.connect(vol); vol.connect(pan); pan.connect(ctx.destination); return true;
  }
  return {
    get awake() { return !!ctx && ctx.state === 'running'; }, get set() { return set && set.id; }, get el() { return el; }, get ctx() { return ctx; }, get level() { return vol; }, get out() { return pan; },
    /** From a press or a key. */
    wake() { try { if (!ctx && !build()) return; if (ctx.state !== 'running') ctx.resume().catch(() => {}); if (!heard) { const p = el.play(); if (p) p.then(() => { heard = true; }).catch(() => {}); } } catch (e) { /* the game goes on without it */ } },
    /** Which set the song is coming out of. cold: it has just been switched on. */
    use(id, cold) { if (!ctx || (set && set.id === id && !cold)) return; const old = set; if (old && old.id === id) { set.warm(); return; } set = wire(ctx, id); src.disconnect(); src.connect(set.in); set.out.connect(dull); set.begin(); if (cold) set.warm(); if (old) old.end(); },
    /** Where it is from here. */
    place(level, top, side, tc = 0.25) { if (!ctx) return; quietAt = level > 0.001 ? 0 : quietAt || ctx.currentTime; sp(vol.gain, level, tc); sp(dull.frequency, clamp(top, 300, 16000), tc); if (pan.pan) sp(pan.pan, clamp(side, -1, 1), tc); },
    dial(sec) { if (set) set.dial(sec); }, storm(k) { if (set) set.storm(k); },
    /** Play this from here. url: where the song is. at: seconds in. */
    play(url, at) { if (!el || !heard) return; const go = () => { if (want !== url) return; if (Math.abs(el.currentTime - at()) > 1.5) try { el.currentTime = at(); } catch (e) { /* it is not that far in yet */ } const p = el.play(); if (p) p.catch(() => {}); }; if (want !== url) { want = url; el.src = url; el.onloadedmetadata = go; } else if (el.readyState > 0) go(); },
    /** Nobody is listening: let the player and the sound system sleep. */
    rest() { if (!ctx) return; if (el && heard && !el.paused) el.pause(); if (ctx.state === 'running') ctx.suspend().catch(() => {}); },
    /** Has the browser let the player make a sound yet? It wants a press first. */
    get heard() { return heard; },
    get quietFor() { return quietAt && ctx ? ctx.currentTime - quietAt : 0; },
  };
}
