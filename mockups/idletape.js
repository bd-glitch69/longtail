// RECORD IDLE: a window that leaves the engine on the bench running for five minutes and hands you the tape. The sound is made in src/idletape.js, in a thread of its own.
import { FIVE, PLACES, wavHead } from '../src/idletape.js';
import { defaultMixer, loadAudioOverrides, resolveAcousticConfig } from '../src/audio-profiles.js';
import { esc } from './state.js';
import { engineArm, engineOn, engineStop, engineTape, engineWindow } from './pocket.js';

const K = 'longtail.idletape', S = { place: 'bay', load: 0, rpm: 0, wander: true, burble: true, play: false, hold: false, runs: false, vary: 0.5 }; let last = '';
try { const o = JSON.parse(localStorage.getItem(K) || '{}'); if (PLACES[o.place]) S.place = o.place; if (o.load >= 0 && o.load <= 1) S.load = +o.load; if (o.vary >= 0 && o.vary <= 1) S.vary = +o.vary; for (const k of ['wander', 'burble', 'play', 'hold', 'runs']) if (typeof o[k] === 'boolean') S[k] = o[k]; } catch (e) { /* as it comes */ }
const keep = () => { try { localStorage.setItem(K, JSON.stringify(S)); } catch (e) { /* only for this visit */ } };

/** The player's own sound settings, as the game itself reads them. */
function mix(ov) { const L = defaultMixer().layers; for (const k in (ov && ov.layers) || {}) if (L[k]) { const o = ov.layers[k] || {}; if (Number.isFinite(+o.gain)) L[k].gain = +o.gain; if (o.mute !== undefined) L[k].mute = !!o.mute; if (o.solo !== undefined) L[k].solo = !!o.solo; } return L; }

/** The slider gives its low end the most room, because down there ten revs is a different engine. */
const LOW = 60, revsAt = (x, red) => { const r = LOW * Math.pow(red / LOW, x / 1000), s = r < 1000 ? 10 : 50; return Math.min(red, Math.max(LOW, Math.round(r / s) * s)); }, placeOf = (r, red) => Math.round(1000 * Math.log(r / LOW) / Math.log(red / LOW));
const varyWord = (v) => v < 0.05 ? 'none' : v < 0.35 ? 'a little' : v < 0.65 ? 'some' : v < 0.9 ? 'plenty' : 'restless';
export function openIdleTape(ctxApp, spec) {
  const red = Math.round(spec.redline || 6000), ov = loadAudioOverrides(), cfg = resolveAcousticConfig(spec, ov), layers = mix(ov), key = [spec.engineId, red].join(); if (key !== last) { last = key; S.rpm = 850; } S.rpm = Math.min(S.rpm, red);
  let worker = null, ac = null, src = null, busy = '', tape = null, url = '', shut = false;
  ctxApp.openModal(`<div class="row-between"><h2>RECORD IDLE</h2><button class="sm ghost" id="itClose">CLOSE</button></div>
    <div class="mut sec-txt">Five minutes of <b class="yel">${esc(spec.name || 'this boat')}</b> ticking over. The end runs into the start, so it plays for as long as you leave it.</div>
    <div class="it-rows">
      <label class="it-row"><span>Revs</span><input type="range" id="itRpm" min="0" max="1000" step="1" value="${placeOf(S.rpm, red)}"><b id="itRpmV"></b></label>
      <label class="it-row"><span>Load</span><input type="range" id="itLoad" min="0" max="100" step="5" value="${Math.round(S.load * 100)}"><b id="itLoadV"></b></label>
      <label class="it-row"><span>Variation</span><input type="range" id="itVary" min="0" max="100" step="5" value="${Math.round(S.vary * 100)}"><b id="itVaryV"></b></label>
      <div class="it-row it-where"><span>Listen from</span><div class="it-places">${Object.entries(PLACES).map(([k, p]) => `<button class="sm ghost" data-it="${k}">${esc(p.name)}</button>`).join('')}</div></div>
      <div class="mut sec-txt" id="itNote"></div>
      <label class="it-tick"><input type="checkbox" id="itWander" ${S.wander ? 'checked' : ''}> The revs wander a little</label>
      <label class="it-tick"><input type="checkbox" id="itBurble" ${S.burble ? 'checked' : ''}> ${cfg.combustion === 'diesel' ? 'She stumbles now and then' : 'The exhaust burbles now and then'}</label>
      <label class="it-tick"><input type="checkbox" id="itPlay" ${S.play ? 'checked' : ''}> Gentle revs and throttle blips, then back to idle</label>
      <label class="it-tick"><input type="checkbox" id="itHold" ${S.hold ? 'checked' : ''}> Wind her up, hold it there, then idle down</label>
      <label class="it-tick"><input type="checkbox" id="itRuns" ${S.runs ? 'checked' : ''}> Long runs: minutes at a time in one range, then back to idle</label>
    </div>
    <div class="it-bar" id="itBar"><i></i></div><div class="sec-txt" id="itSay"></div>
    <div class="it-acts"><button class="alt" id="itHear">LISTEN FIRST</button><button class="pk" id="itGo">RECORD FIVE MINUTES</button><button class="pk" id="itSave" hidden>SAVE THE WAV</button><button class="alt" id="itLock"></button></div>`, true);
  const $ = (id) => document.getElementById(id), box = $('itGo'), say = (t) => { const e = $('itSay'); if (e) e.textContent = t; }, bar = (p) => { const e = $('itBar'); if (e) { e.classList.toggle('on', p >= 0); e.firstElementChild.style.width = Math.round(Math.max(0, p) * 100) + '%'; } };
  const hush = () => { if (src) { try { src.stop(); } catch (e) { /* it had stopped */ } src = null; } }, stop = () => { if (worker) { worker.terminate(); worker = null; } busy = ''; };
  const buttons = () => { if (shut || !$('itGo')) return; $('itHear').textContent = busy === 'hear' ? 'ONE MOMENT…' : src ? 'STOP LISTENING' : 'LISTEN FIRST'; $('itHear').disabled = !!busy; $('itGo').textContent = busy === 'tape' ? 'STOP THE TAPE' : tape ? 'RECORD IT AGAIN' : 'RECORD FIVE MINUTES'; $('itGo').className = tape && !busy ? 'ghost' : 'pk'; $('itSave').hidden = !tape || !!busy; $('itLock').textContent = engineOn() ? 'STOP THE ENGINE' : busy === 'lock' ? 'ONE MOMENT…' : 'RUN IT WITH THE PHONE LOCKED'; $('itLock').disabled = !!busy; };
  const drop = () => { tape = null; if (url) { URL.revokeObjectURL(url); url = ''; } };
  const show = () => { $('itRpmV').textContent = S.rpm + ' rpm'; $('itLoadV').textContent = S.load ? Math.round(S.load * 100) + '%' : 'none'; $('itVaryV').textContent = varyWord(S.vary); $('itNote').textContent = PLACES[S.place].note; for (const b of document.querySelectorAll('[data-it]')) { const on = b.dataset.it === S.place; b.classList.toggle('ghost', !on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
  function make(seconds, why, done) {
    stop(); busy = why; buttons(); let w; try { w = worker = new Worker(new URL('../src/idletape-worker.js', import.meta.url), { type: 'module' }); } catch (e) { stop(); buttons(); say('This browser will not run the recorder.'); return; }
    w.onerror = () => { if (worker !== w) return; stop(); bar(-1); buttons(); say('The recorder stopped. Try it again.'); };
    w.onmessage = (m) => { if (worker !== w) return; const q = m.data; if (q.p !== undefined) { if (why !== 'hear') bar(q.p); return; } stop(); bar(-1); if (q.bad) { console.error('idletape', q.bad); say('The recorder stopped. Try it again.'); } else done(q.done); buttons(); };
    w.postMessage({ cfg, layers, rpm: S.rpm, load: S.load, spool: spec.spoolRpm || 3000, boosted: spec.boostBar > 0, torque: Math.min(900, (spec.engineKw || 60) * 9549 / Math.max(1000, spec.peakTorqueRpm || 4000)), place: S.place, wander: S.wander, burble: S.burble, play: S.play, hold: S.hold, runs: S.runs, rate: S.runs && why === 'lock' ? 32000 : undefined, vary: S.vary, seconds, seed: S.play || S.hold || S.runs ? 1 + Math.floor(Math.random() * 1e6) : 0x1d1e });
  }
  function hear() {
    hush(); try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { say('There is no sound here to listen with.'); return; }
    make(10, 'hear', (t) => { if (shut) return; const b = ac.createBuffer(2, t.frames, t.rate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < t.frames; i++) d[i] = t.pcm[2 * i + c] / 32767; } src = ac.createBufferSource(); src.buffer = b; src.loop = true; src.connect(ac.destination); src.start(); say('Ten seconds of it, going round.'); });
  }
  const changed = () => { keep(); show(); const playing = !!src || busy === 'hear'; if (engineOn() || busy === 'lock') { engineStop(); say('Changed. Start it again to hear it.'); } if (tape || busy) { drop(); stop(); bar(-1); say(''); } if (playing) hear(); buttons(); };
  $('itRpm').oninput = (e) => { S.rpm = revsAt(+e.target.value, red); show(); }; $('itVary').oninput = (e) => { S.vary = +e.target.value / 100; show(); }; $('itLoad').oninput = (e) => { S.load = +e.target.value / 100; show(); }; $('itRpm').onchange = $('itLoad').onchange = $('itVary').onchange = changed;
  $('itWander').onchange = (e) => { S.wander = e.target.checked; changed(); }; $('itHold').onchange = (e) => { S.hold = e.target.checked; if (S.hold) $('itRuns').checked = S.runs = false; changed(); }; $('itRuns').onchange = (e) => { S.runs = e.target.checked; if (S.runs) $('itHold').checked = S.hold = false; changed(); }; $('itPlay').onchange = (e) => { S.play = e.target.checked; changed(); }; $('itBurble').onchange = (e) => { S.burble = e.target.checked; changed(); };
  for (const b of document.querySelectorAll('[data-it]')) b.onclick = () => { S.place = b.dataset.it; changed(); };
  $('itHear').onclick = () => { if (src) { hush(); say(''); buttons(); } else hear(); };
  $('itLock').onclick = () => { if (engineOn()) { engineStop(); say(''); buttons(); return; } hush(); engineArm(); say('Starting it up…'); bar(0); make(S.runs ? 720 : S.play || S.hold ? FIVE : 120, 'lock', (t) => { engineTape(new Blob([wavHead(t.frames, t.rate), new Uint8Array(t.pcm.buffer, 0, t.frames * 4)], { type: 'audio/wav' }), spec.name || 'This boat'); say('Running. Lock the phone and it keeps going. Close this and it waits until you do.'); }); };
  $('itGo').onclick = () => { if (engineOn()) engineStop(); if (busy === 'tape') { stop(); bar(-1); say('Stopped. Nothing was kept.'); buttons(); return; } hush(); drop(); say('Recording. It goes faster than you could listen to it.'); bar(0);
    make(FIVE, 'tape', (t) => { tape = new Blob([wavHead(t.frames, t.rate), new Uint8Array(t.pcm.buffer, 0, t.frames * 4)], { type: 'audio/wav' }); const s = Math.round(t.frames / t.rate); say(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} on the tape, ${Math.round(tape.size / 1048576)} MB.`); }); };
  $('itSave').onclick = () => { if (!tape) return; if (!url) url = URL.createObjectURL(tape); const a = document.createElement('a'); a.href = url; a.download = `${String(spec.name || 'longtail').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'longtail'}-idle-${S.rpm}rpm-${S.place}.wav`; document.body.appendChild(a); a.click(); a.remove(); say('Saved. Set your player to repeat it.'); };
  const close = () => { if (shut) return; shut = true; clearInterval(watch); engineWindow(false); hush(); stop(); drop(); if (ac) ac.close().catch(() => {}); };
  $('itClose').onclick = () => { close(); ctxApp.closeModal(); };
  const watch = setInterval(() => { if (!box.isConnected || !document.getElementById('modalBackdrop').classList.contains('on')) close(); }, 500); // closed some other way, or another window put in its place
  engineWindow(true); show(); buttons();
}
