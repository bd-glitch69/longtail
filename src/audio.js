// LONG/TAIL causal-acoustic Web Audio engine.
// Uses AudioWorklet (src/audio-worklet.js) with seamless ScriptProcessor fallback running the exact same
// BoatAudioDSP core (src/audio-dsp.js) for non-secure LAN HTTP where AudioWorklet is unavailable.
// Public API keeps createAudio() -> { resume, setMuted, update, event, destroy, probe } plus
// startPreview / updatePreview / stopPreview / setOverrides / setMixer / setRiverIR / loadCustomIR /
// getAnalyser / onMeters / setMetering / getState for the Garage, Workshop, and Audio Test Bench.

import { EngineSound } from './handover.js';
import {
  AUDIO_STORAGE_KEY,
  LAYER_DEFS,
  resolveAcousticConfig,
  defaultMixer,
  loadAudioOverrides,
  PROP_RING, SHAFT_RING,
} from './audio-profiles.js';
import { effort, withGas } from './gasplan.js';
import { boatEcho, closedIn } from './riverecho.js';

const MASTER_VOL = 0.62;
const SPEED_OF_SOUND = 343;
const PHONE = typeof document !== 'undefined' && document.documentElement.classList.contains('phone'); // a phone gets the wall beside your own boat and no more

function num(v, lo, hi, def) {
  v = +v;
  if (!Number.isFinite(v)) return def;
  return v < lo ? lo : v > hi ? hi : v;
}

export function createAudio() {
  let ctx = null;
  let master = null;       // mute & master gain
  let bus = null;          // race boats + river ambience (paused lives here)
  let previewBus = null;   // garage/workshop/bench engine preview (ignores game pause)
  let fx = null;           // one-shots
  let engBus = null, rivBus = null; // the race's engines and its river, each on its way to bus: the two volume sliders
  let fxEng = null, fxRiv = null, to = null; // one-shots that belong to a boat, or to the water; to: where the next one goes
  let taster = null;       // a moment of the river while its slider is moved
  let engK = 1, rivK = 1;
  let wetBus = null;       // convolver send
  let wetGain = null;
  let convolver = null;
  let comp = null;
  let analyser = null;
  let white = null;
  let brown = null;
  let workletReady = false;
  let workletLoading = false;
  let usingWorklet = false;

  let muted = false;
  let paused = true; // until a race says otherwise: there is no river to hear in a workshop
  let slowNow = 1;
  let dead = false;
  let lastT = 0;
  let chirpTimer = null;

  let voices = [];         // [boat0, boat1]
  let previewVoice = null; // dedicated dyno / test bench voice
  let previewActive = false;
  let simulated = false, both = false, room = null;   // setSimulated
  let nap = false, waking = false, busy = 0, dozer = 0; // nobody can hear anything, so the whole sound is stopped: rest
  let key = null, ending = 0, waiting = 0; // the preview engine's key: null, no key and she is simply running; 0 off; 1 on. ending, waiting: timers
  let ambient = null;

  let overrides = loadAudioOverrides();
  let mixer = defaultMixer();
  if (overrides && overrides.layers && Object.keys(overrides.layers).length) {
    for (const l of LAYER_DEFS) {
      const ov = overrides.layers[l.id];
      if (ov && typeof ov === 'object') {
        if (Number.isFinite(+ov.gain)) mixer.layers[l.id].gain = +ov.gain;
        if (ov.mute !== undefined) mixer.layers[l.id].mute = !!ov.mute;
        if (ov.solo !== undefined) mixer.layers[l.id].solo = !!ov.solo;
      }
    }
  }
  let currentIR = overrides.riverIR || 'canal';
  let customIRBuffer = null;
  let meterCb = null;
  let meteringOn = false;
  let lastPreviewSpec = null, lastPreviewTel = {};

  // Live override sync from bench.html -> main game tab
  const onStorage = (e) => {
    if (e.key === AUDIO_STORAGE_KEY) {
      overrides = loadAudioOverrides();
      applyOverridesToVoices();
      if (overrides.riverIR && overrides.riverIR !== currentIR && !customIRBuffer) {
        setRiverIR(overrides.riverIR);
      }
    }
  };
  // A phone call, or the screen going dark, stops a page's sound, and nothing starts it again by itself
  const onBack = () => { if (ctx && !dead && !nap && ctx.state !== 'running' && ctx.state !== 'closed' && (typeof document === 'undefined' || !document.hidden)) resume(); };
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onBack);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onBack);
  }

  // ---------- helpers ----------
  function sp(param, v, tc) {
    if (!param || !Number.isFinite(v) || !ctx) return;
    try { param.setTargetAtTime(v, ctx.currentTime, tc || 0.04); } catch (e) { /* ignore */ }
  }

  function gain(v) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }

  function osc(type, freq) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    return o;
  }

  function filt(type, f, q) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = Math.max(20, Math.min(ctx.sampleRate * 0.45, f));
    b.Q.value = q == null ? 0.7 : q;
    return b;
  }

  function makeNoise(seconds, kind) {
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        d[i] = w;
      }
    }
    return buf;
  }

  function noiseSrc(buf, loop) {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = loop !== false;
    return s;
  }

  function makePanner() {
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      return { node: p, set(v) { sp(p.pan, v, 0.05); } };
    }
    const g = gain(1);
    return { node: g, set() {} };
  }

  // ---------- procedural River / Canal Impulse Responses ----------
  function makeRiverIR(preset) {
    const sr = ctx.sampleRate;
    const cfg = {
      dry:   { dur: 0.05, wet: 0.0,  decay: 8,   lpf: 8000, taps: [] },
      canal: { dur: 1.05, wet: 0.30, decay: 3.1, lpf: 3600, taps: [[0.021, 0.55], [0.058, 0.38], [0.095, 0.25], [0.165, 0.18], [0.24, 0.12]] },
      river: { dur: 1.85, wet: 0.26, decay: 2.1, lpf: 2400, taps: [[0.032, 0.42], [0.145, 0.34], [0.29, 0.26], [0.48, 0.18], [0.71, 0.11]] },
      pier:  { dur: 0.65, wet: 0.34, decay: 4.5, lpf: 4800, taps: [[0.014, 0.62], [0.033, 0.46], [0.062, 0.30], [0.11, 0.18]] },
    }[preset] || { dur: 1.05, wet: 0.30, decay: 3.1, lpf: 3600, taps: [[0.021, 0.55], [0.058, 0.38]] };

    const len = Math.max(64, Math.floor(sr * cfg.dur));
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      const alpha = Math.min(0.95, (2 * Math.PI * cfg.lpf) / sr);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-cfg.decay * t);
        const w = (Math.random() * 2 - 1) * env * 0.22;
        lp += (w - lp) * alpha;
        data[i] = lp;
      }
      // Early reflections from water surface, opposite bank, wooden stilts
      for (const [delayS, amp] of cfg.taps) {
        const idx = Math.floor((delayS + (ch === 1 ? 0.0045 : 0)) * sr);
        if (idx > 0 && idx < len - 16) {
          for (let k = 0; k < 12; k++) {
            data[idx + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k * 0.35);
          }
        }
      }
    }
    return { buf, wet: cfg.wet };
  }

  function applyIR() {
    if (!ctx || !convolver || !wetGain) return;
    if (customIRBuffer && currentIR === 'custom') {
      convolver.buffer = customIRBuffer;
      sp(wetGain.gain, 0.32, 0.08);
      return;
    }
    const { buf, wet } = makeRiverIR(currentIR);
    convolver.buffer = buf;
    sp(wetGain.gain, wet, 0.08);
  }

  // ---------- DSP voice wrapper (AudioWorklet or ScriptProcessor fallback) ----------
  function makeVoice(targetBus, seed, isPreview) {
    const v = {
      isPreview: !!isPreview,
      seed,
      dspNode: null,
      dspFallback: null,
      isWorklet: false,
      lastSpecSig: '',
      lastCfg: null,
      doppler: null,
      airLP: null,
      out: gain(isPreview ? 0 : 0),
      wetSend: gain(isPreview ? 0.22 : 0.34),
      pan: makePanner(),
      lastMeter: null,
    };

    if (ctx.createDelay) {
      v.doppler = ctx.createDelay(0.6);
      v.doppler.delayTime.value = isPreview ? 0.0 : 0.015;
    }
    v.airLP = filt('lowpass', 18000, 0.65);

    const chainStart = v.doppler || v.airLP;
    if (v.doppler) v.doppler.connect(v.airLP);
    v.airLP.connect(v.out);
    v.out.connect(v.pan.node);
    v.pan.node.connect(targetBus);
    if (wetBus) {
      v.out.connect(v.wetSend);
      v.wetSend.connect(wetBus);
    }

    attachNode(v, chainStart);
    return v;
  }

  function attachNode(v, chainStart) {
    if (v.worker) { try { v.worker.terminate(); } catch (e) { /* ignore */ } v.worker = null; }
    if (v.dspNode) {
      try { v.dspNode.disconnect(); } catch (e) { /* ignore */ }
      v.dspNode = null;
    }
    if (workletReady && typeof AudioWorkletNode !== 'undefined' && !(v.falls > 3)) {
      try {
        const node = new AudioWorkletNode(ctx, 'longtail-engine-processor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { seed: v.seed },
        });
        node.port.onmessage = (e) => {
          const m = e.data;
          if (m && m.type === 'meters') {
            v.lastMeter = m;
            if (v.isPreview && meterCb) meterCb(m);
          }
        };
        // A sound thread that has fallen over makes no more sound, ever: put another in its place. Three times, and then the other way of doing it
        node.onprocessorerror = () => { if (dead || v.dspNode !== node) return; v.falls = (v.falls || 0) + 1; console.warn('LONG/TAIL audio: the sound thread stopped; starting another'); attachNode(v, chainStart); if (v.lastTel) postTelemetry(v, v.lastTel); };
        node.connect(chainStart);
        v.dspNode = node;
        v.dspFallback = null;
        v.isWorklet = true;
        usingWorklet = true;
        if (v.lastCfg) node.port.postMessage({ type: 'config', cfg: v.lastCfg });
        node.port.postMessage({ type: 'mixer', mix: mixer });
        if (v.isPreview && meteringOn) node.port.postMessage({ type: 'metering', on: true });
        return;
      } catch (e) { /* fall through to ScriptProcessor */ }
    }

    // Where there is no AudioWorklet (plain http on the house network), the synthesis runs in a Worker and the page only copies blocks out.
    // A voice nobody can hear is not synthesised at all: the garage voice during a race, the two boats while the garage voice is up or the race is paused.
    const heard = () => (v.isPreview ? previewActive || !!ending : !previewActive && !paused);
    if (ctx.createScriptProcessor && typeof Worker !== 'undefined') {
      let w = null; try { w = new Worker(new URL('./audio-worker.js', import.meta.url), { type: 'module' }); } catch (e) { w = null; }
      if (w) {
        const BLOCK = 1024, AHEAD = 3, q = []; let cur = null, pos = 0, asked = 0, ok = false, broken = false;
        const send = (m) => { try { w.postMessage(m); } catch (e) { /* ignore */ } };
        w.onmessage = (e) => { const m = e.data; if (m.type === 'ready') ok = true; else if (m.type === 'audio') { asked = Math.max(0, asked - 1); if (q.length < 8) q.push(m); if (m.meters && v.isPreview && meteringOn && meterCb) { v.lastMeter = m.meters; meterCb(m.meters); } } };
        w.onerror = () => { broken = true; if (v.worker === w) { v.worker = null; attachMain(v, chainStart); } };                                 // a browser that will not run a module worker: synthesise on the page as before
        send({ type: 'init', sampleRate: ctx.sampleRate, seed: v.seed, block: BLOCK });
        const spNode = ctx.createScriptProcessor(1024, 0, 2);
        spNode.onaudioprocess = (ev) => {
          const outL = ev.outputBuffer.getChannelData(0), outR = ev.outputBuffer.getChannelData(1), n = outL.length; let i = 0;
          if (!heard()) { outL.fill(0); outR.fill(0); q.length = 0; cur = null; return; }
          while (i < n) { if (!cur) { cur = q.shift(); pos = 0; if (!cur) { outL.fill(0, i); outR.fill(0, i); break; } }
            const k = Math.min(n - i, cur.l.length - pos); outL.set(cur.l.subarray(pos, pos + k), i); outR.set(cur.r.subarray(pos, pos + k), i); i += k; pos += k; v.played = (v.played || 0) + k; if (pos >= cur.l.length) cur = null; }
          while (!broken && q.length + asked < AHEAD) { send({ type: 'render', meters: v.isPreview && meteringOn }); asked++; }
        };
        v.dspFallback = { setConfig: (cfg, soft) => send({ type: 'config', cfg, soft }), setTelemetry: (tel) => send({ type: 'telemetry', tel }), setMixer: (mix) => send({ type: 'mixer', mix }) };
        if (v.lastCfg) v.dspFallback.setConfig(v.lastCfg); v.dspFallback.setMixer(mixer);
        spNode.connect(chainStart); v.dspNode = spNode; v.worker = w; v.isWorklet = false; v.got = () => ok; return;
      }
    }
    attachMain(v, chainStart, heard);
  }
  /** The last resort: the synthesis on the page's own thread. Silent voices are skipped here too. */
  function attachMain(v, chainStart, heardFn) {
    const heard = heardFn || (() => (v.isPreview ? previewActive || !!ending : !previewActive && !paused));
    if (v.dspNode) { try { v.dspNode.disconnect(); } catch (e) { /* ignore */ } v.dspNode = null; }
    if (ctx.createScriptProcessor) {
      const dsp = new EngineSound(ctx.sampleRate, v.seed);
      const spNode = ctx.createScriptProcessor(1024, 0, 2);
      let meterTick = 0;
      spNode.onaudioprocess = (ev) => {
        const outL = ev.outputBuffer.getChannelData(0);
        const outR = ev.outputBuffer.getChannelData(1);
        if (!heard()) { outL.fill(0); outR.fill(0); return; }
        const t0 = (v.isPreview && meteringOn) ? performance.now() : 0;
        dsp.meterOn = v.isPreview && meteringOn; dsp.process(outL, outR, outL.length);
        if (v.isPreview && meteringOn && meterCb) {
          const dt = t0 ? (performance.now() - t0) : 0;
          meterTick += outL.length;
          if (meterTick >= ctx.sampleRate / 30) {
            meterTick = 0;
            const m = dsp.getMeters();
            m.dspMs = dt;
            v.lastMeter = m;
            meterCb(m);
          }
        }
      };
      if (v.lastCfg) dsp.setConfig(v.lastCfg);
      dsp.setMixer(mixer);
      spNode.connect(chainStart);
      v.dspNode = spNode;
      v.dspFallback = dsp;
      v.isWorklet = false;
    }
  }

  /** soft: she is being listened to, so the new engine is faded in over the old one (src/handover.js). */
  function postConfig(v, cfg, soft) {
    v.lastCfg = cfg;
    if (v.isWorklet && v.dspNode) {
      try { v.dspNode.port.postMessage({ type: 'config', cfg, soft }); } catch (e) { /* ignore */ }
    } else if (v.dspFallback) {
      v.dspFallback.setConfig(cfg, soft);
    }
  }

  function postTelemetry(v, tel) {
    v.lastTel = tel;
    if (v.isWorklet && v.dspNode) {
      try { v.dspNode.port.postMessage({ type: 'telemetry', tel }); } catch (e) { /* ignore */ }
    } else if (v.dspFallback) {
      v.dspFallback.setTelemetry(tel);
    }
  }

  function postMixer(v, mix) {
    if (v.isWorklet && v.dspNode) {
      try { v.dspNode.port.postMessage({ type: 'mixer', mix }); } catch (e) { /* ignore */ }
    } else if (v.dspFallback) {
      v.dspFallback.setMixer(mix);
    }
  }

  function postMetering(v, on) {
    if (v.isWorklet && v.dspNode) {
      try { v.dspNode.port.postMessage({ type: 'metering', on: !!on }); } catch (e) { /* ignore */ }
    }
  }

  function specSignature(spec) {
    if (!spec) return '';
    return [
      spec.engineId || '', spec.turboId || '', spec.gearboxId || '', spec.shaftId || '', spec.propId || '', spec.hullMat || '',
      spec.engineKw, spec.engineMass, spec.redline, spec.peakTorqueRpm, spec.inertia, spec.strength,
      spec.boostBar, spec.turboLag, spec.spoolRpm, spec.gearRatio, spec.propDiameter, spec.propPitch,
      spec.propBlades || '', spec.shaftLength, spec.shaftCd, spec.hullLength, spec.hullMass, spec.beam,
      spec.diesel ? 1 : 0, spec.limiter ? 1 : 0,
      Math.round((spec.hullWear || 0) * 20), Math.round((spec.skinWear || 0) * 20), Math.round((spec.shaftWear || 0) * 20), Math.round((spec.propWear || 0) * 20),
      spec.extras ? JSON.stringify(spec.extras) : '', spec.mods ? JSON.stringify(spec.mods) : '',
    ].join('|');
  }

  function ensureVoiceConfig(v, spec, force, hard) {
    if (!spec) return;
    const sig = specSignature(spec) + (v === voices[1] ? '|' + (voices[0].effort || 0) : ''); // how much is left for the rival depends on what you have
    if (!force && sig === v.lastSpecSig) return;
    v.lastSpecSig = sig;
    let cfg = resolveAcousticConfig(spec, overrides);
    if (simulated && (both || v === previewVoice || v === voices[0])) { try { const g = withGas(cfg, spec.mods), n = g.gas ? effort(g.gas) : 0, fits = !room || (v === voices[1] ? (voices[0].effort || 0) + n <= room.both : n <= room.own); v.effort = fits ? n : 0; if (fits) cfg = g; } catch (e) { console.warn('no simulated engine for this one', e); } } // your own boat, and the one beside it where the machine has time for both: it costs about twice as much to work out
    postConfig(v, cfg, v.isPreview && !hard && (previewActive || !!ending) && (PHONE ? 'gap' : true));
  }

  /** The engine worked out as gas going through pipes (src/gasengine.js), and not drawn from its firing. most: { own, both }, how much this device can manage, for your own engine and for the two in a race, in stock V12s
   *  (effort in src/gasplan.js); one that is more than that has the ordinary sound. Left out, there is no limit. */
  function setSimulated(on, rival, most) { const two = !!on && !!rival, r = most || null; if (simulated === !!on && both === two && (room && room.own) === (r && r.own) && (room && room.both) === (r && r.both)) return; simulated = !!on; both = two; room = r; applyOverridesToVoices(); }

  function applyOverridesToVoices() {
    for (const v of voices) {
      if (v.lastSpecObj) ensureVoiceConfig(v, v.lastSpecObj, true);
    }
    if (previewVoice && lastPreviewSpec) ensureVoiceConfig(previewVoice, lastPreviewSpec, true);
  }

  /** What the bank beside her sends back (src/riverecho.js), for a caller who says where on the river she is and where the ears are; without that there is only the one tail, as loud everywhere. */
  function echoes(v, b, ear, dist) {
    const known = !!b && Number.isFinite(ear) && Number.isFinite(b.x) && Number.isFinite(b.across) && currentIR !== 'dry';
    if (v.echo) { if (known) v.echo.at(b.x, b.across, ear, Math.min(0.45, dist / SPEED_OF_SOUND)); else v.echo.hush(); }
    const send = 0.34 * (known ? closedIn((b.x + ear) / 2) : 1); if (Math.abs(send - v.sent) > 0.004) { v.sent = send; sp(v.wetSend.gain, send, 0.25); }
  }

  function updateVoice(v, b, s, ear) {
    if (!b || typeof b !== 'object') {
      echoes(v, null);
      sp(v.out.gain, 0, 0.06);
      return;
    }
    const spec = b.spec || null;
    if (spec) {
      v.lastSpecObj = spec;
      ensureVoiceConfig(v, spec, false);
    }

    const vol = num(b.gain, 0, 1.5, 0);
    const pan = num(b.pan, -1, 1, 0);
    const dist = num(b.dist, 0, 200, 0);

    // Doppler delay (gentle clamping so fast camera cuts don't pitch-snap violently)
    if (v.doppler) {
      const targetDelay = Math.min(0.45, dist / SPEED_OF_SOUND);
      sp(v.doppler.delayTime, targetDelay, 0.14);
    }
    // Distance air-absorption lowpass (high frequencies roll off over water distance)
    const airFc = Math.max(2000, Math.min(19000, 18500 * Math.exp(-dist * 0.022)));
    sp(v.airLP.frequency, airFc, 0.08);
    v.pan.set(pan);
    sp(v.out.gain, vol * 0.92, 0.06);
    echoes(v, b, ear, dist);

    const st = b.st || null;
    postTelemetry(v, {
      rpm: num(b.rpm, 0, 15000, 800),
      throttle: num(b.throttle, 0, 1, 0),
      boost: num(b.boost, 0, 1.5, 0),
      load: num(b.load, 0, 2, 0),
      torque: num(b.torque, -2000, 12000, 0),
      speed: num(b.speed, 0, 100, 0),
      airK: num(b.airK, 260, 325, 300), // how warm the air is over the river
      immersion: num(b.immersion, 0, 1, 1),
      wetLen: num(b.wetLen, 0, 16, 3),
      shaftDrag: num(b.shaftDrag, 0, 20000, 0),
      dmg: num(b.dmg, 0, 1, 0),
      overboost: num(b.overboost, 0, 2.5, 0),
      harm: b.harm ? { rev: num(b.harm.rev, 0, 9, 0), boost: num(b.harm.boost, 0, 9, 0), run: num(b.harm.run, 0, 9, 0), heat: num(b.harm.heat, 0, 9, 0), old: num(b.harm.old, 0, 1, 0), strain: num(b.harm.strain, 0, 3, 0), hot: num(b.harm.hot, 0, 3, 0), steam: num(b.harm.steam, 0, 1, 0) } : undefined, missed: b.missed ? Array.from(b.missed) : undefined, out: b.out | 0, // what is using the engine up (src/audio-feed.js). A caller that does not know leaves it out
      waterAboard: num(b.waterAboard, 0, 1000, 0),
      slam: num(b.slam, 0, 1e6, 0),
      slow: s,
      width: Math.max(0.25, Math.min(1, 1 - (dist - 5) / 45)), // two pipes a metre apart are one sound from the far bank
      cut: !!b.cut,
      launched: b.launched !== undefined ? !!b.launched : true,
      blown: !!b.blown,
      stalled: !!b.stalled,
      crashed: !!b.crashed,
      holed: !!(st && st.holed),
      drive: st ? num(st.drive, 0, 1, 1) : 1,
      bladesLeft: st ? st.bladesLeft : (spec && spec.propBlades) || 3,
      blades: st ? st.blades : (spec && spec.propBlades) || 3,
    });
  }

  // ---------- river ambience ----------
  function makeAmbient() {
    const a = {};
    a.src = noiseSrc(brown);
    a.lp = filt('lowpass', 420, 0.5);
    a.g = gain(0.11);
    a.lfo = osc('sine', 0.17);
    a.lfoD = gain(0.05);
    a.lfo2 = osc('sine', 0.071);
    a.lfoD2 = gain(0.03);
    a.src.connect(a.lp); a.lp.connect(a.g); a.g.connect(rivBus);
    a.lfo.connect(a.lfoD); a.lfoD.connect(a.g.gain);
    a.lfo2.connect(a.lfoD2); a.lfoD2.connect(a.g.gain);
    const t = ctx.currentTime;
    a.src.start(t); a.lfo.start(t); a.lfo2.start(t);
    return a;
  }

  function chirp() {
    if (!ctx || ctx.state !== 'running' || paused || previewActive) return;
    const t0 = ctx.currentTime + 0.02;
    const n = 1 + Math.floor(Math.random() * 4);
    const base = 2600 + Math.random() * 3600;
    const insect = Math.random() < 0.42;
    const pg = makePanner();
    if (pg.node.pan) pg.node.pan.value = Math.random() * 1.6 - 0.8;
    pg.node.connect(rivBus);
    const vol = 0.010 + Math.random() * 0.014;
    let end = t0;
    for (let i = 0; i < (insect ? n * 5 : n); i++) {
      const step = insect ? 0.035 : 0.11 + Math.random() * 0.06;
      const t = t0 + i * step;
      const d = insect ? 0.02 : 0.05 + Math.random() * 0.04;
      const o = osc('sine', base);
      const g = gain(0);
      const f0 = base * slowNow * (insect ? 1.6 : 1);
      o.frequency.setValueAtTime(f0, t);
      if (!insect) o.frequency.exponentialRampToValueAtTime(Math.max(60, f0 * (0.75 + Math.random() * 0.7)), t + d);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0003, t + d);
      o.connect(g); g.connect(pg.node);
      o.start(t); o.stop(t + d + 0.03);
      end = t + d + 0.05;
    }
    setTimeout(() => { try { pg.node.disconnect(); } catch (e) { /* ignore */ } }, (end - ctx.currentTime + 0.3) * 1000);
  }

  function scheduleChirp() {
    if (dead) return;
    chirpTimer = setTimeout(() => {
      try { chirp(); } catch (e) { /* ignore */ }
      scheduleChirp();
    }, 1200 + Math.random() * 5200);
  }

  // ---------- one-shot event helpers ----------
  function tone(type, f0, f1, t, dur, vol, attack) {
    const o = osc(type, f0);
    const g = gain(0);
    const a = attack || 0.008;
    o.frequency.setValueAtTime(Math.max(10, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + Math.max(a, dur - 0.04));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(to || fx);
    o.start(t); o.stop(t + dur + 0.05);
    return g;
  }

  function burst(t, dur, vol, type, f0, f1, q, attack) {
    const s = noiseSrc(white, true);
    const fl = filt(type, f0, q == null ? 0.7 : q);
    const g = gain(0);
    fl.frequency.setValueAtTime(Math.max(20, f0), t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    s.connect(fl); fl.connect(g); g.connect(to || fx);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }

  function splash(t, k) {
    k = num(k, 0, 1, 0.5);
    if (k <= 0.01) return;
    const was = to; to = fxRiv;
    burst(t, 0.25 + 0.55 * k, 0.14 + 0.48 * k, 'lowpass', 2600 + 4600 * k, 180, 0.65, 0.004);
    tone('sine', 110 + 32 * k, 42, t, 0.17 + 0.1 * k, 0.16 + 0.34 * k, 0.003);
    burst(t + 0.04, 0.45 + 0.6 * k, 0.06 + 0.13 * k, 'bandpass', 3900, 1400, 0.85, 0.04);
    to = was;
  }

  function clank(t, vol, bright = 1.0) {
    const fs = [512, 823, 1289, 1891, 2740, 3620].map((f) => f * bright);
    for (let i = 0; i < fs.length; i++) {
      const o = osc(i % 2 ? 'square' : 'triangle', fs[i] * (0.96 + Math.random() * 0.08));
      const g = gain(0);
      const d = Math.max(0.08, 0.46 - i * 0.055);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol / (1 + i * 0.52), t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0004, t + d);
      o.connect(g); g.connect(to || fx);
      o.start(t); o.stop(t + d + 0.04);
    }
  }

  // ---------- graph construction ----------
  function build() {
    const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    try { ctx = new AC({ latencyHint: 0.06 }); } catch (e) { ctx = new AC(); }
    if (ctx.sampleRate > 50000) try { const slower = new AC({ latencyHint: 0.06, sampleRate: 48000 }), was = ctx; ctx = slower; was.close().catch(() => {}); } catch (e) { /* as it is, then */ } // a sound card set to 96 or 192 thousand would have two or four times the work done for it, and get less bass: the browser makes up the difference
    // sixty milliseconds in hand. The least a browser offers is ten, and on a busy computer the sound thread is kept waiting longer than that now and then, which is heard as a crackle
    white = makeNoise(2, 'white');
    brown = makeNoise(4, 'brown');

    comp = ctx.createDynamicsCompressor();
    try {
      comp.threshold.value = -12;
      comp.knee.value = 10;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.005;
      comp.release.value = 0.18;
    } catch (e) { /* ignore */ }

    analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.72;

    master = gain(muted ? 0 : MASTER_VOL);
    bus = gain(paused ? 0 : 1);
    engBus = gain(engK); rivBus = gain(rivK); fxEng = gain(engK); fxRiv = gain(rivK); taster = gain(0);
    previewBus = gain(engK);
    fx = gain(1);
    wetBus = gain(engK); // only the engines echo
    wetGain = gain(0.28);
    convolver = ctx.createConvolver();

    wetBus.connect(convolver);
    convolver.connect(wetGain);
    wetGain.connect(master);

    engBus.connect(bus); rivBus.connect(bus); fxEng.connect(fx); fxRiv.connect(fx); taster.connect(fxRiv);
    bus.connect(master);
    previewBus.connect(master);
    fx.connect(master);
    master.connect(comp);
    comp.connect(analyser);
    analyser.connect(ctx.destination);

    applyIR();

    voices = [makeVoice(engBus, 0x101a7, false), makeVoice(engBus, 0x9b4f3, false)];
    voices.forEach((v, i) => { v.sent = 0.34; if (!PHONE || !i) v.echo = boatEcho(ctx, v.out, engBus, !PHONE && !i); }); // your own boat has all of it, the other the wall alone
    previewVoice = makeVoice(previewBus, 0x42c0d, true);
    ambient = makeAmbient(); ambient.lp.connect(taster);
    lastT = ctx.currentTime;
    scheduleChirp();

    // Load AudioWorklet module asynchronously and hot-swap nodes seamlessly
    if (ctx.audioWorklet && !workletLoading) {
      workletLoading = true;
      ctx.audioWorklet.addModule(new URL('./audio-worklet.js', import.meta.url).href).then(() => {
        if (dead || !ctx) return;
        workletReady = true; const begin = waiting;
        for (const v of voices) {
          const dest = v.doppler || v.airLP;
          attachNode(v, dest);
        }
        if (previewVoice) {
          attachNode(previewVoice, previewVoice.doppler || previewVoice.airLP); if (key === 0) postTelemetry(previewVoice, OFF_NOW); if (begin) turnKey();
        }
      }).catch((err) => {
        // Fallback ScriptProcessorNode is already active and working identically!
        console.warn('LONG/TAIL audio: AudioWorklet unavailable, using ScriptProcessor fallback', err);
      });
    }
    return true;
  }

  // ---------- public API ----------
  function resume() {
    if (dead) return;
    try {
      if (!ctx) { if (!build()) return; }
      const slept = nap; if (nap) { nap = false; waking = true; } busy = ctx.currentTime;
      if ((slept || ctx.state !== 'running') && ctx.resume) { // one that is only just falling asleep may still say it is running
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) { /* audio is optional */ }
  }

  function setMuted(m) {
    muted = !!m;
    if (ctx && master) sp(master.gain, muted ? 0 : MASTER_VOL, 0.03);
  }

  /** How loud the engines and the river are, against how they were mixed (1). The start lights and the finish are neither. */
  function setLevels(engines, river) {
    engK = num(engines, 0, 4, 1); rivK = num(river, 0, 4, 1);
    if (!ctx || dead) return;
    for (const g of [engBus, previewBus, wetBus, fxEng]) sp(g.gain, engK, 0.04);
    for (const g of [rivBus, fxRiv]) sp(g.gain, rivK, 0.04);
  }
  /** Let the river be heard for a moment, wherever you are. */
  function taste(sec) {
    if (!ctx || !taster || dead) return;
    const t = ctx.currentTime, g = taster.gain; busy = t + sec;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.11, t, 0.08); g.setTargetAtTime(0, t + sec, 0.2);
  }

  function update(frame) {
    if (!ctx || !bus || dead) return;
    try {
      const now = ctx.currentTime;
      lastT = now;
      const f = frame || {};
      paused = !!f.paused; if (nap && !paused) resume();
      const s = num(f.slow, 0.1, 2, 1);
      slowNow = s;
      sp(bus.gain, (paused || previewActive) ? 0 : 1, 0.06);
      const boats = Array.isArray(f.boats) ? f.boats : [];
      for (let i = 0; i < voices.length; i++) voices[i].wanted = !!boats[i]; doze();
      for (let i = 0; i < voices.length; i++) updateVoice(voices[i], (paused || previewActive) ? null : boats[i], s, f.ear); /* a boat's voice also feeds the echo, which does not pass through the pause switch: shut the voice itself */
      if (ambient) {
        const maxEffort = boats.reduce((mx, b) => Math.max(mx, b ? (b.throttle || 0) : 0), 0);
        sp(ambient.src.playbackRate, Math.max(0.3, s), 0.1);
        sp(ambient.lp.frequency, 420 * (0.5 + 0.5 * s), 0.1);
        sp(ambient.g.gain, 0.11 * (1 - 0.55 * maxEffort), 0.15);
      }
    } catch (e) { /* never throw into game loop */ }
  }

  /** A voice nobody can hear is put to sleep once it has faded, and woken the moment it is wanted. The Worker's voices see to it themselves (heard, in attachNode). */
  function doze() {
    if (!ctx || dead || nap) return; const t = ctx.currentTime; if (ctx.state === 'running') waking = false; rest(t);
    for (const v of [previewVoice, ...voices]) {
      if (!v || !v.dspNode) continue; const heard = v.isPreview ? previewActive || !!ending : !previewActive && !paused && v.wanted; if (heard) v.last = t;
      const on = !heard && t - (v.last === undefined ? -9 : v.last) > 0.7; if (v.asleep === v.dspNode && !on) { v.asleep = null; try { v.dspNode.port.postMessage({ type: 'sleep', on: false }); } catch (e) { /* it has gone */ } } else if (on && v.asleep !== v.dspNode) { v.asleep = v.dspNode; try { v.dspNode.port.postMessage({ type: 'sleep', on: true }); } catch (e) { /* it has gone */ } }
    }
  }
  dozer = setInterval(doze, 300);
  /** In a menu, or with the engine off, there is nothing to hear, but the river, the echo and the rest were still being worked out: on a phone, out of its battery. After a while of that the sound is stopped altogether; anything that makes one starts it again. */
  const REST = 8; // seconds, so that every echo has long gone
  function rest(t) {
    if (previewActive || ending || waiting || !paused) { busy = t; return; } if (t - busy < REST || ctx.state !== 'running' || !ctx.suspend) return;
    nap = true; waking = false; const p = ctx.suspend(); if (p && p.catch) p.catch(() => { nap = false; });
  }

  const OFF_NOW = { run: 0, quick: true };
  /** Turn the key. Pressed again while she is still running down, she picks up from there. */
  function turnKey() { clearTimeout(waiting); waiting = 0; if (!ctx || !previewVoice || !previewActive || key === null) return; key = 1; postTelemetry(previewVoice, Object.assign({}, lastPreviewTel, { run: 1 })); }
  // Dedicated Garage / Workshop / Bench live preview voice. how: { crank: true } and she is started, with { quick: true } at the first touch; without it she is already running
  function startPreview(spec, how) {
    resume();
    if (!ctx || !previewVoice || dead) return;
    const rolling = !!ending; clearTimeout(ending); ending = 0; clearTimeout(waiting); waiting = 0; key = null; lastPreviewTel = { rpm: 880, throttle: 0.08, load: 0.05, launched: false, immersion: 0, speed: 0, wetLen: 0, quick: !!(how && how.quick) };
    previewActive = true; doze();
    sp(bus.gain, 0, 0.06);
    sp(previewVoice.out.gain, 0.92, 0.08);
    if (previewVoice.doppler) sp(previewVoice.doppler.delayTime, 0, 0.02);
    sp(previewVoice.airLP.frequency, 19500, 0.04);
    previewVoice.pan.set(0);
    if (spec) {
      lastPreviewSpec = spec;
      ensureVoiceConfig(previewVoice, spec, true, !rolling);
    }
    postMixer(previewVoice, mixer);
    postMetering(previewVoice, meteringOn);
    if (how && how.crank) { // the very first time, the sound thread is still being fetched: a moment, so that she is not started twice
      key = 0; if (!rolling) postTelemetry(previewVoice, OFF_NOW); if (workletLoading && !workletReady) waiting = setTimeout(turnKey, 250); else turnKey();
    }
  }

  function updatePreview(tel, spec) {
    if (!ctx || !previewVoice || !previewActive || dead) return;
    if (spec) {
      lastPreviewSpec = spec;
      ensureVoiceConfig(previewVoice, spec, false);
    }
    if (tel) { if (key !== null) { lastPreviewTel = tel; tel = Object.assign({}, tel, { run: key }); } postTelemetry(previewVoice, tel); }
  }

  /** how: { off: true } and she is switched off, and heard to stop. Without it the sound is only taken away, as when a race begins. */
  function stopPreview(how) {
    const was = previewActive; previewActive = false; clearTimeout(waiting); waiting = 0;
    if (!ctx || !previewVoice) return;
    if (how && how.off && was) { key = 0; postTelemetry(previewVoice, { run: 0 }); clearTimeout(ending); ending = setTimeout(() => { ending = 0; sp(previewVoice.out.gain, 0, 0.06); }, 3600); }
    else { clearTimeout(ending); ending = 0; key = null; sp(previewVoice.out.gain, 0, 0.06); }
    sp(bus.gain, paused ? 0 : 1, 0.08);
  }

  function setOverrides(ov) {
    overrides = ov || { global: {}, engine: {}, layers: {} };
    if (ov && ov.layers) {
      for (const l of LAYER_DEFS) {
        if (ov.layers[l.id]) {
          mixer.layers[l.id] = Object.assign({}, mixer.layers[l.id], ov.layers[l.id]);
        }
      }
    }
    applyOverridesToVoices();
    setMixer(mixer);
  }

  function setMixer(nextMix) {
    if (!nextMix) return;
    mixer = nextMix;
    for (const v of voices) postMixer(v, mixer);
    if (previewVoice) postMixer(previewVoice, mixer);
  }

  function setRiverIR(preset) {
    if (preset === 'custom' && customIRBuffer) {
      currentIR = 'custom';
      applyIR();
      return;
    }
    currentIR = preset || 'canal';
    applyIR();
  }

  async function loadCustomIR(arrayBuffer) {
    resume();
    if (!ctx) return false;
    try {
      customIRBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      currentIR = 'custom';
      applyIR();
      return true;
    } catch (e) {
      console.warn('IR decode failed', e);
      return false;
    }
  }

  function onMeters(cb) { meterCb = cb; }
  function setMetering(on) {
    meteringOn = !!on;
    if (previewVoice) postMetering(previewVoice, meteringOn);
  }
  function getAnalyser() { return analyser; }
  function getState() { return { played: [...voices, previewVoice].map((v) => (v && v.played) || 0), synth: usingWorklet ? 'worklet' : voices.some((v) => v.worker) ? 'worker' + (voices.every((v) => !v.got || v.got()) ? '' : ' (starting)') : 'page', ready: !!ctx, running: !!(ctx && (nap || ctx.state === 'running')), resting: nap, usingWorklet, previewActive, ir: currentIR, sampleRate: ctx ? ctx.sampleRate : 0 }; }

  // ---------- material-aware one-shot events ----------
  function event(name, data) {
    if (!ctx || !fx || dead) return; if (nap) resume(); if (ctx.state !== 'running' && !waking) return; /* waking up: it is heard as soon as that is done */
    try {
      busy = ctx.currentTime;
      const t = ctx.currentTime + 0.005;
      const obj = (data && typeof data === 'object') ? data : null;
      const k = obj ? obj.intensity : data;
      const mat = (obj && obj.hullMat) || 'teak';
      const isMetal = mat === 'alu';
      const isComp = mat === 'carbon' || mat === 'glass';
      to = /^(stage|amber|green|foul|finish)$/.test(name) ? fx : fxEng;
      switch (name) {
        case 'stage':
          tone('sine', 220, 220, t, 0.14, 0.15, 0.015);
          break;
        case 'amber':
          tone('square', 440, 440, t, 0.11, 0.08);
          tone('sine', 440, 440, t, 0.12, 0.18);
          break;
        case 'green':
          tone('square', 880, 880, t, 0.45, 0.08);
          tone('sine', 880, 880, t, 0.50, 0.22);
          tone('sine', 1320, 1320, t, 0.48, 0.07);
          break;
        case 'foul':
          tone('sawtooth', 92, 86, t, 0.62, 0.24);
          tone('square', 97, 91, t, 0.62, 0.14);
          tone('sawtooth', 184, 174, t, 0.62, 0.07);
          break;
        case 'splash':
          splash(t, k == null ? 0.5 : k);
          break;
        case 'stall': break; // the engine's own voice runs down by itself (Key in audio-dsp.js); a second, made-up cough on top of it was plainly wrong
        case 'blow':
          // Conrod punches the block: sharp metallic explosion + tumbling debris + oil/steam hiss
          burst(t, 0.08, 0.95, 'highpass', 1800, 600, 0.8, 0.001);
          burst(t, 0.95, 0.85, 'lowpass', 8800, 120, 0.5, 0.002);
          tone('sine', 175, 28, t, 0.55, 0.68, 0.002);
          clank(t + 0.015, 0.28, 1.15);
          clank(t + 0.14, 0.18, 0.88);
          clank(t + 0.31, 0.10, 1.32);
          tone('sawtooth', 390, 32, t + 0.04, 1.45, 0.16, 0.018);
          burst(t + 0.25, 2.1, 0.14, 'bandpass', 5200, 2200, 0.8, 0.25);
          break;
        case 'creak': {
          const v = num(k, 0, 1, 0.5);
          if (isMetal) {
            tone('triangle', 380 + 240 * v, 320 + 180 * v, t, 0.14, 0.06 + 0.10 * v, 0.01);
            burst(t, 0.06, 0.06 + 0.11 * v, 'bandpass', 1800 + 1200 * v, 1100, 8, 0.003);
          } else if (isComp) {
            burst(t, 0.045, 0.08 + 0.14 * v, 'highpass', 2400 + 1500 * v, 1800, 2.0, 0.001);
            burst(t + 0.03, 0.035, 0.05 + 0.09 * v, 'bandpass', 3200, 1900, 4.5, 0.001);
          } else {
            tone('sawtooth', 68 + 64 * v, 48 + 32 * v, t, 0.17, 0.06 + 0.10 * v, 0.018);
            burst(t, 0.09, 0.05 + 0.11 * v, 'bandpass', 680 + 920 * v, 380, 6.5, 0.004);
          }
          break;
        }
        case 'crack':
          if (isComp) {
            // Sharp delaminating snap
            burst(t, 0.05, 0.95, 'highpass', 3200, 1400, 0.7, 0.001);
            burst(t + 0.015, 0.24, 0.65, 'bandpass', 2200, 750, 2.2, 0.001);
            clank(t + 0.01, 0.12, 1.45);
          } else if (isMetal) {
            burst(t, 0.07, 0.85, 'highpass', 2200, 900, 1.1, 0.001);
            clank(t, 0.24, 0.95);
            tone('square', 220, 60, t, 0.28, 0.28, 0.002);
          } else {
            burst(t, 0.06, 0.90, 'highpass', 2500, 1200, 0.7, 0.001);
            burst(t + 0.02, 0.36, 0.62, 'bandpass', 880, 220, 1.5, 0.002);
            tone('square', 175, 42, t, 0.25, 0.34, 0.002);
            burst(t + 0.12, 0.3, 0.32, 'bandpass', 1600, 500, 2.5, 0.002);
          }
          break;
        case 'snap': {
          // The shaft lets go, in its own material: steel and titanium ring on, bamboo and carbon only crack
          const m = SHAFT_RING[(obj && obj.shaftId) || 'tube'] || SHAFT_RING.tube, rings = m.tau > 0.03;
          burst(t, 0.04, 0.85, 'highpass', rings ? 3200 : 1900, rings ? 2000 : 900, 0.7, 0.001);
          burst(t + 0.01, 0.16, 0.45, 'bandpass', m.hz * 2.2, m.hz, 1.6, 0.001);
          m.ratios.forEach((r, i) => tone('triangle', m.hz * r, m.hz * r * 0.97, t, rings ? 0.9 - i * 0.2 : 0.09, 0.20 * m.gains[i], 0.001));
          if (rings) { clank(t + 0.01, 0.22, m.hz / 560); clank(t + 0.13, 0.11, m.hz / 640); } else burst(t + 0.09, 0.12, 0.30, 'bandpass', m.hz * 3, m.hz * 1.2, 2.4, 0.002);
          break;
        }
        case 'ping': {
          // A blade goes: the note is that propeller's
          const m = PROP_RING[(obj && obj.propId) || 'cleaver'] || PROP_RING.cleaver, d = 0.14 + m.tau * 8;
          tone('sine', m.hz * 1.26, m.hz * 1.12, t, d, 0.22, 0.001);
          tone('triangle', m.hz * 2.37, m.hz * 2.1, t, d * 0.6, 0.12, 0.001);
          clank(t, 0.15, Math.max(0.5, Math.min(1.9, m.hz / 1400)));
          burst(t + 0.04, 0.42, 0.13, 'bandpass', 4400, 1450, 3, 0.008);
          break;
        }
        case 'finish':
          tone('sawtooth', 311, 311, t, 0.3, 0.13, 0.02);
          tone('sawtooth', 392, 392, t, 0.3, 0.09, 0.02);
          tone('sawtooth', 415, 415, t + 0.34, 0.75, 0.14, 0.02);
          tone('sawtooth', 523, 523, t + 0.34, 0.75, 0.10, 0.02);
          tone('sine', 208, 208, t + 0.34, 0.75, 0.14, 0.02);
          break;
        case 'crash':
          splash(t, 1);
          burst(t, 0.35, 0.62, 'bandpass', 1400, 280, 1.2, 0.002);
          burst(t + 0.07, 0.22, 0.42, 'bandpass', 2600, 680, 2.5, 0.002);
          burst(t + 0.16, 0.25, 0.30, 'bandpass', 900, 240, 2, 0.002);
          tone('square', 68, 32, t, 0.3, 0.32, 0.003);
          clank(t + 0.04, 0.12, 0.92);
          break;
        default:
          break;
      }
    } catch (e) { /* ignore */ }
  }

  function destroy() {
    dead = true;
    if (chirpTimer) clearTimeout(chirpTimer);
    clearInterval(dozer);
    if (typeof window !== 'undefined' && window.removeEventListener) {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onBack); document.removeEventListener('visibilitychange', onBack);
    }
    try { if (ctx && ctx.close) ctx.close(); } catch (e) { /* ignore */ }
    ctx = null;
  }

  return {
    resume, setMuted, setLevels, setSimulated, taste, update, event, destroy,
    startPreview, updatePreview, stopPreview,
    setOverrides, setMixer, setRiverIR, loadCustomIR,
    getAnalyser, onMeters, setMetering, getState,
    previewing: () => previewActive, probe: () => ({ ctx, comp, analyser, usingWorklet, currentIR }),
  };
}
