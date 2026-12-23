// RECORD IDLE: a window that leaves the engine on the bench running for five minutes and hands you the tape, to keep or to fall asleep to. The sound is made in src/idletape.js, in a thread of its own.
import { FIVE, PLACES, RATE, UNDER, wavHead } from '../src/idletape.js';
import { defaultMixer, loadAudioOverrides, resolveAcousticConfig } from '../src/audio-profiles.js';
import { withGas } from '../src/gasplan.js';
import { simulated } from './volume.js';
import { esc } from './state.js';
import { engineArm, engineOn, engineStop, engineTape, engineWindow } from './pocket.js';

const STOPS = [0, 15, 30, 45, 60, 90], K = 'longtail.idletape', S = { place: 'bay', load: 0, rpm: 0, wander: true, burble: true, play: false, hold: false, runs: false, vary: 0.5, calm: false, under: 'none', underLevel: 0.5, stop: 30, off: false }; let last = '';
try { const o = JSON.parse(localStorage.getItem(K) || '{}'); if (PLACES[o.place]) S.place = o.place; if (o.load >= 0 && o.load <= 1) S.load = +o.load; if (o.vary >= 0 && o.vary <= 1) S.vary = +o.vary; if (UNDER[o.under]) S.under = o.under; if (o.underLevel >= 0 && o.underLevel <= 1) S.underLevel = +o.underLevel; if (STOPS.includes(o.stop)) S.stop = o.stop; for (const k of ['wander', 'burble', 'calm', 'off', 'play', 'hold', 'runs']) if (typeof o[k] === 'boolean') S[k] = o[k]; } catch (e) { /* as it comes */ }
const keep = () => { try { localStorage.setItem(K, JSON.stringify(S)); } catch (e) { /* only for this visit */ } };

/** The player's own sound settings, as the game itself reads them. */
function mix(ov) { const L = defaultMixer().layers; for (const k in (ov && ov.layers) || {}) if (L[k]) { const o = ov.layers[k] || {}; if (Number.isFinite(+o.gain)) L[k].gain = +o.gain; if (o.mute !== undefined) L[k].mute = !!o.mute; if (o.solo !== undefined) L[k].solo = !!o.solo; } return L; }

/** Plays a tape round and round, and stops itself. The loop, the fade and the stop are all handed to the sound card's own clock at the start: nothing has to happen on time in the page, which a phone in a pocket
 *  will not promise. That clock stands still if the phone puts the sound to sleep, so whenever the page is looked at again the time that is left is worked out afresh from the real one.
 *  tail: the few seconds in which she is switched off, which take over from the loop at the very end. */
function player(blob, frames, rate, ended, tail, off) {
  const AC = window.AudioContext || window.webkitAudioContext; let ac; try { ac = new AC({ sampleRate: rate, latencyHint: 'playback' }); } catch (e) { ac = new AC(); }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* only some phones have it */ }
  const vol = ac.createGain(); vol.connect(ac.destination); const going = ac.createGain(); going.connect(vol); let src = null, until = 0, fade = 0, over = false, last = null, lastAt = 0, lastFor = 0, began = 0;
  const stop = (say) => { if (over) return; over = true; document.removeEventListener('visibilitychange', look); try { if (src) { src.onended = null; src.stop(); src.disconnect(); src.buffer = null; } } catch (e) { /* it had stopped */ } src = null; try { if (last) { last.onended = null; last.stop(); } } catch (e) { /* nor had it begun */ } last = null; try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) { /* as above */ } ac.close().catch(() => {}); ended(say); };
  /** min: minutes from now, 0 for never. The fade is a third of it, ten minutes at most, and falls by the same number of decibels each minute, which is what sounds even. */
  function timer(min) { until = min ? Date.now() + min * 60000 : 0; fade = Math.min(600, min * 20); plan(); }
  /** Where the loop and the last of her lie best on each other, firing on firing, in the second after this moment: the same trick as the join in the tape. Gives how long to wait, and how alike they are. */
  function meet(at) {
    const A = [0, 1].map((c) => src.buffer.getChannelData(c)), T = [0, 1].map((c) => tail[c]), p = Math.floor((((at - began) * rate) % frames + frames) % frames), n = Math.round(0.5 * rate), m = Math.round(rate), get = (c, i) => A[c][(p + i) % frames];
    const like = (d, step) => { let ab = 0, aa = 1e-9, bb = 1e-9; for (let c = 0; c < 2; c++) for (let k = 0; k < n; k += step) { const u = get(c, d + k), v = T[c][k]; ab += u * v; aa += u * u; bb += v * v; } return ab / Math.sqrt(aa * bb); };
    const Q = 32, N = Math.floor(n / Q), M = Math.floor(m / Q), few = (f, k) => { const y = new Float32Array(k); for (let i = 0; i < k; i++) for (let j = 0; j < Q; j++) y[i] += f(i * Q + j); return y; }, x = few((i) => get(0, i) + get(1, i), N + M), y = few((i) => T[0][i] + T[1][i], N), found = [];
    for (let d = 0; d < M; d++) { let ab = 0, aa = 1e-9; for (let k = 0; k < N; k++) { ab += x[d + k] * y[k]; aa += x[d + k] * x[d + k]; } found.push([ab / Math.sqrt(aa), d * Q]); } found.sort((a, b) => b[0] - a[0]);
    let best = [-2, 0]; for (const [, d0] of found.slice(0, 3)) for (let d = Math.max(0, d0 - Q); d <= d0 + Q; d += 2) { const c = like(d, 5); if (c > best[0]) best = [c, d]; } return { wait: best[1] / rate, c: Math.max(0, Math.min(1, best[0])) };
  }
  /** She is switched off so that the last of it is over when the time is up; or now, if a sleeping phone has let that go by. */
  function goodnight(t, left) {
    const long = tail[0].length / rate, m = meet(t + Math.max(0.05, left - long - 0.5)), b = ac.createBuffer(2, tail[0].length, rate), X = 0.5; b.getChannelData(0).set(tail[0]); b.getChannelData(1).set(tail[1]); lastAt = t + Math.max(0.05, left - long - 0.5) + m.wait; lastFor = until;
    last = ac.createBufferSource(); last.buffer = b; const g = ac.createGain(); last.connect(g); g.connect(vol); g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, lastAt); going.gain.setValueAtTime(1, lastAt);
    for (let i = 1; i <= 16; i++) { const a = i / 16, z = 1 - a, k = 1 / Math.sqrt(a * a + z * z + 2 * a * z * m.c), at = lastAt + a * X; g.gain.linearRampToValueAtTime(a * k, at); going.gain.linearRampToValueAtTime(z * k, at); }
    last.onended = () => stop('done'); last.start(lastAt); src.onended = null; src.stop(lastAt + X + 0.1);
  }
  const leaving = () => !!last && ac.currentTime >= lastAt && lastFor === until;
  function plan() {
    if (over || !src || leaving()) return; if (last) { last.onended = null; try { last.stop(); } catch (e) { /* it had not begun */ } last = null; } going.gain.cancelScheduledValues(0); going.gain.setValueAtTime(1, ac.currentTime); src.onended = () => stop('done');
    const g = vol.gain, t = ac.currentTime, left = (until - Date.now()) / 1000, down = off && tail && until ? 1.1 : 2.5; g.cancelScheduledValues(t);
    if (!until) { g.setValueAtTime(1, t); return; } if (left <= 0.05) { stop('done'); return; }
    const at = (x) => Math.pow(10, -down * Math.min(1, Math.max(0, (fade - x) / (fade * 0.96)))), end = t + left, low = t + Math.max(0.01, left - fade * 0.04);   // 50 dB down, then the last of it straight to nothing
    g.setValueAtTime(at(left), t); if (left > fade) g.setValueAtTime(1, end - fade); if (left > fade * 0.04) g.exponentialRampToValueAtTime(at(0), low); if (down < 2) { goodnight(t, left); return; } /* 22 dB down is still to be heard */ g.linearRampToValueAtTime(0, end); src.stop(end + 0.1);
  }
  function look() { if (over || document.hidden) return; if (until && Date.now() >= until && !leaving()) { stop('done'); return; } if (ac.state !== 'running') ac.resume().then(plan, () => {}); else plan(); }
  /** The tape is read back a little at a time, so that it is in memory once and not twice. */
  async function start(min) {
    ac.resume(); const b = ac.createBuffer(2, frames, rate), l = b.getChannelData(0), r = b.getChannelData(1), N = 1 << 18;
    for (let o = 0; o < frames; o += N) { const n = Math.min(N, frames - o), p = new Int16Array(await blob.slice(112 + o * 4, 112 + (o + n) * 4).arrayBuffer()); if (over) return; for (let i = 0; i < n; i++) { l[o + i] = p[2 * i] / 32767; r[o + i] = p[2 * i + 1] / 32767; } }
    src = ac.createBufferSource(); src.buffer = b; src.loop = true; src.connect(going); src.onended = () => stop('done'); began = ac.currentTime + 0.02; src.start(began); document.addEventListener('visibilitychange', look); timer(min);
  }
  return { start, stop, timer, look, ending: (on) => { off = on; plan(); }, left: () => (until ? Math.max(0, until - Date.now()) : -1), fading: () => until > 0 && until - Date.now() < fade * 1000, volume: () => vol.gain.value, until: () => until };
}

/** The slider gives its low end the most room, because down there ten revs is a different engine. */
const LOW = 60, revsAt = (x, red) => { const r = LOW * Math.pow(red / LOW, x / 1000), s = r < 1000 ? 10 : 50; return Math.min(red, Math.max(LOW, Math.round(r / s) * s)); }, placeOf = (r, red) => Math.round(1000 * Math.log(r / LOW) / Math.log(red / LOW));
const varyWord = (v) => v < 0.05 ? 'none' : v < 0.35 ? 'a little' : v < 0.65 ? 'some' : v < 0.9 ? 'plenty' : 'restless';
export function openIdleTape(ctxApp, spec) {
  const red = Math.round(spec.redline || 6000), ov = loadAudioOverrides(), drawn = resolveAcousticConfig(spec, ov), cfg = simulated() ? withGas(drawn, spec.mods) : drawn, layers = mix(ov), key = [spec.engineId, red].join(); if (key !== last) { last = key; S.rpm = 850; } S.rpm = Math.min(S.rpm, red);
  let worker = null, ac = null, src = null, busy = '', tape = null, tail = null, url = '', shut = false, deck = null, long = 0;
  ctxApp.openModal(`<div class="row-between"><h2>RECORD IDLE</h2><button class="sm ghost" id="itClose">CLOSE</button></div>
    <div class="mut sec-txt">Five minutes of <b class="yel">${esc(spec.name || 'this boat')}</b> ticking over. The end runs into the start, so it plays for as long as you leave it.</div>
    <div class="it-rows">
      <label class="it-row"><span>Revs</span><input type="range" id="itRpm" min="0" max="1000" step="1" value="${placeOf(S.rpm, red)}"><b id="itRpmV"></b></label>
      <label class="it-row"><span>Load</span><input type="range" id="itLoad" min="0" max="100" step="5" value="${Math.round(S.load * 100)}"><b id="itLoadV"></b></label>
      <label class="it-row"><span>Variation</span><input type="range" id="itVary" min="0" max="100" step="5" value="${Math.round(S.vary * 100)}"><b id="itVaryV"></b></label>
      <div class="it-row it-where"><span>Listen from</span><div class="it-places">${Object.entries(PLACES).map(([k, p]) => `<button class="sm ghost" data-it="${k}">${esc(p.name)}</button>`).join('')}</div></div>
      <div class="mut sec-txt" id="itNote"></div>
      <div class="it-row it-where"><span>Underneath</span><div class="it-places">${Object.entries(UNDER).map(([k, p]) => `<button class="sm ghost" data-itu="${k}">${esc(p.name)}</button>`).join('')}</div></div>
      <label class="it-row" id="itUnderRow"><span id="itUnderName"></span><input type="range" id="itUnder" min="0" max="100" step="5" value="${Math.round(S.underLevel * 100)}"><b id="itUnderV"></b></label>
      <div class="mut sec-txt" id="itUnderNote"></div>
      <label class="it-tick"><input type="checkbox" id="itWander" ${S.wander ? 'checked' : ''}> The revs wander a little</label>
      <label class="it-tick"><input type="checkbox" id="itCalm" ${S.calm ? 'checked' : ''}> No surprises: nothing sudden, one level throughout</label>
      <label class="it-tick" id="itBurbleRow"><input type="checkbox" id="itBurble" ${S.burble ? 'checked' : ''}> ${cfg.combustion === 'diesel' ? 'She stumbles now and then' : 'The exhaust burbles now and then'}</label>
      <label class="it-tick"><input type="checkbox" id="itRev" ${S.play ? 'checked' : ''}> Gentle revs and throttle blips, then back to idle</label>
      <label class="it-tick"><input type="checkbox" id="itHold" ${S.hold ? 'checked' : ''}> Wind her up, hold it there, then idle down</label>
      <label class="it-tick"><input type="checkbox" id="itRuns" ${S.runs ? 'checked' : ''}> Long runs: minutes at a time in one range, then back to idle</label>
    </div>
    <div class="it-deck" id="itDeck" hidden><button class="pk" id="itPlay">PLAY IT</button><label><span>Stop after</span><select id="itStop">${STOPS.map((m) => `<option value="${m}" ${m === S.stop ? 'selected' : ''}>${m ? m + ' min' : 'never'}</option>`).join('')}</select></label><label class="it-tick" id="itOffRow" style="grid-column:1/-1"><input type="checkbox" id="itOff" ${S.off ? 'checked' : ''}> End with her being switched off</label><div class="mut sec-txt">It fades out slowly before it stops. To hear her with the phone locked, use the button below instead.</div></div>
    <div class="it-bar" id="itBar"><i></i></div><div class="sec-txt" id="itSay"></div>
    <div class="it-acts"><button class="alt" id="itHear">LISTEN FIRST</button><button class="pk" id="itGo">RECORD FIVE MINUTES</button><button class="pk" id="itSave" hidden>SAVE THE WAV</button><button class="alt" id="itLock"></button></div>`, true);
  const $ = (id) => document.getElementById(id), box = $('itGo'), say = (t) => { const e = $('itSay'); if (e) e.textContent = t; }, bar = (p) => { const e = $('itBar'); if (e) { e.classList.toggle('on', p >= 0); e.firstElementChild.style.width = Math.round(Math.max(0, p) * 100) + '%'; } };
  const hush = () => { if (src) { try { src.stop(); } catch (e) { /* it had stopped */ } src = null; } }, stop = () => { if (worker) { worker.terminate(); worker = null; } busy = ''; };
  const buttons = () => { if (shut || !$('itGo')) return; $('itHear').textContent = busy === 'hear' ? 'ONE MOMENT…' : src ? 'STOP LISTENING' : 'LISTEN FIRST'; $('itHear').disabled = !!busy; $('itGo').textContent = busy === 'tape' ? 'STOP THE TAPE' : tape ? 'RECORD IT AGAIN' : 'RECORD FIVE MINUTES'; $('itGo').className = tape && !busy ? 'ghost' : 'pk'; $('itSave').hidden = $('itDeck').hidden = !tape || !!busy; $('itPlay').textContent = deck ? 'STOP PLAYING' : 'PLAY IT'; $('itLock').textContent = engineOn() ? 'STOP THE ENGINE' : busy === 'lock' ? 'ONE MOMENT…' : 'RUN IT WITH THE PHONE LOCKED'; $('itLock').disabled = !!busy; };
  const offer = () => { const no = S.calm || !S.stop; $('itOff').disabled = no; $('itOffRow').classList.toggle('off', no); }, lastly = () => S.off && !S.calm; // there has to be an end, and it would be a surprise
  const lift = () => { if (deck) deck.stop(''); };
  const drop = () => { lift(); tape = tail = null; if (url) { URL.revokeObjectURL(url); url = ''; } };
  const show = () => { offer(); $('itRpmV').textContent = S.rpm + ' rpm'; $('itLoadV').textContent = S.load ? Math.round(S.load * 100) + '%' : 'none'; $('itRev').disabled = S.calm; $('itRev').parentElement.classList.toggle('off', S.calm); $('itVaryV').textContent = varyWord(S.vary); $('itNote').textContent = PLACES[S.place].note;
    const u = UNDER[S.under], on = S.under !== 'none'; $('itUnderRow').hidden = $('itUnderNote').hidden = !on; $('itUnderName').textContent = on ? u.name : ''; $('itUnderV').textContent = Math.round(S.underLevel * 100) + '%'; $('itUnderNote').textContent = S.place === 'under' ? u.wet || '' : u.note; $('itBurble').disabled = S.calm; $('itBurbleRow').classList.toggle('off', S.calm);
    for (const b of document.querySelectorAll('[data-itu]')) { const yes = b.dataset.itu === S.under; b.classList.toggle('ghost', !yes); b.classList.toggle('on', yes); b.setAttribute('aria-pressed', yes); } for (const b of document.querySelectorAll('[data-it]')) { const on = b.dataset.it === S.place; b.classList.toggle('ghost', !on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } };
  function make(seconds, why, done) {
    stop(); busy = why; buttons(); let w; try { w = worker = new Worker(new URL('../src/idletape-worker.js', import.meta.url), { type: 'module' }); } catch (e) { stop(); buttons(); say('This browser will not run the recorder.'); return; }
    w.onerror = () => { if (worker !== w) return; stop(); bar(-1); buttons(); say('The recorder stopped. Try it again.'); };
    w.onmessage = (m) => { if (worker !== w) return; const q = m.data; if (q.p !== undefined) { if (why !== 'hear') bar(q.p); return; } stop(); bar(-1); if (q.bad) { console.error('idletape', q.bad); say('The recorder stopped. Try it again.'); } else done(q.done); buttons(); };
    w.postMessage({ cfg, layers, rpm: S.rpm, load: S.load, spool: spec.spoolRpm || 3000, boosted: spec.boostBar > 0, torque: Math.min(900, (spec.engineKw || 60) * 9549 / Math.max(1000, spec.peakTorqueRpm || 4000)), place: S.place, wander: S.wander, burble: S.burble, calm: S.calm, under: S.under, underLevel: S.underLevel, play: S.play, hold: S.hold, runs: S.runs, rate: S.runs && why === 'lock' ? 32000 : undefined, vary: S.vary, seconds, seed: S.play || S.hold || S.runs ? 1 + Math.floor(Math.random() * 1e6) : 0x1d1e, off: why === 'tape' });
  }
  function hear() {
    hush(); lift(); try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) { say('There is no sound here to listen with.'); return; }
    make(10, 'hear', (t) => { if (shut) return; const b = ac.createBuffer(2, t.frames, t.rate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < t.frames; i++) d[i] = t.pcm[2 * i + c] / 32767; } src = ac.createBufferSource(); src.buffer = b; src.loop = true; src.connect(ac.destination); src.start(); say('Ten seconds of it, going round.'); });
  }
  const changed = () => { keep(); show(); const playing = !!src || busy === 'hear'; if (engineOn() || busy === 'lock') { engineStop(); say('Changed. Start it again to hear it.'); } if (tape || busy) { drop(); stop(); bar(-1); say(''); } if (playing) hear(); buttons(); };
  $('itRpm').oninput = (e) => { S.rpm = revsAt(+e.target.value, red); show(); }; $('itVary').oninput = (e) => { S.vary = +e.target.value / 100; show(); }; $('itLoad').oninput = (e) => { S.load = +e.target.value / 100; show(); }; $('itRpm').onchange = $('itLoad').onchange = $('itUnder').onchange = $('itVary').onchange = changed; $('itUnder').oninput = (e) => { S.underLevel = +e.target.value / 100; show(); };
  $('itCalm').onchange = (e) => { S.calm = e.target.checked; changed(); }; for (const b of document.querySelectorAll('[data-itu]')) b.onclick = () => { S.under = b.dataset.itu; changed(); };
  $('itWander').onchange = (e) => { S.wander = e.target.checked; changed(); }; $('itHold').onchange = (e) => { S.hold = e.target.checked; if (S.hold) $('itRuns').checked = S.runs = false; changed(); }; $('itRuns').onchange = (e) => { S.runs = e.target.checked; if (S.runs) $('itHold').checked = S.hold = false; changed(); }; $('itRev').onchange = (e) => { S.play = e.target.checked; changed(); }; $('itBurble').onchange = (e) => { S.burble = e.target.checked; changed(); };
  for (const b of document.querySelectorAll('[data-it]')) b.onclick = () => { S.place = b.dataset.it; changed(); };
  $('itHear').onclick = () => { if (src) { hush(); say(''); buttons(); } else hear(); };
  $('itLock').onclick = () => { if (engineOn()) { engineStop(); say(''); buttons(); return; } hush(); drop(); engineArm(); say('Starting it up…'); bar(0); make(S.runs ? 720 : S.play || S.hold ? FIVE : 120, 'lock', (t) => { engineTape(new Blob([wavHead(t.frames, t.rate), t.pcm], { type: 'audio/wav' }), spec.name || 'This boat'); say('Running. Lock the phone and it keeps going. Close this and it waits until you do.'); }); };
  $('itGo').onclick = () => { if (engineOn() || busy === 'lock') engineStop(); if (busy === 'tape') { stop(); bar(-1); say('Stopped. Nothing was kept.'); buttons(); return; } hush(); drop(); say('Recording. It goes faster than you could listen to it.'); bar(0);
    make(FIVE, 'tape', (t) => { tape = new Blob([wavHead(t.frames, t.rate), t.pcm], { type: 'audio/wav' }); tail = t.tail ? [0, 1].map((c) => { const y = new Float32Array(t.tail.length / 2); for (let i = 0; i < y.length; i++) y[i] = t.tail[2 * i + c] / 32767; return y; }) : null; long = t.frames; const s = Math.round(t.frames / t.rate); say(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} on the tape, ${Math.round(tape.size / 1048576)} MB.`); }); };
  $('itSave').onclick = () => { if (!tape) return; if (!url) url = URL.createObjectURL(tape); const a = document.createElement('a'); a.href = url; a.download = `${String(spec.name || 'longtail').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'longtail'}-idle-${S.rpm}rpm-${S.place}.wav`; document.body.appendChild(a); a.click(); a.remove(); say('Saved. Set your player to repeat it.'); };
  // ---- the deck
  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), tell = () => { if (deck && deck.ready) say(deck.left() < 0 ? 'Playing, round and round, until you stop it.' : deck.fading() ? `Fading. Stops at ${clock(deck.until())}.` : `Playing. Stops at ${clock(deck.until())}, and fades before that.`); };
  $('itPlay').onclick = () => { if (engineOn()) engineStop();
    if (deck) { lift(); return; } hush(); let d; try { d = deck = player(tape, long, RATE, (why) => { if (deck === d) deck = null; if (!shut) { say(why === 'done' ? 'It played itself out.' : why || ''); buttons(); } }, tail, lastly()); } catch (e) { deck = null; say('There is no sound here to play it with.'); return; }
    say('Winding the tape on…'); buttons(); d.start(S.stop).then(() => { d.ready = true; tell(); }, (e) => { console.warn('idletape', e); d.stop('Not enough memory to play it here. Save the WAV and play that.'); });
  };
  $('itOff').onchange = (e) => { S.off = e.target.checked; keep(); if (deck && deck.ready) deck.ending(lastly()); };
  $('itStop').onchange = (e) => { S.stop = +e.target.value; keep(); offer(); if (deck && deck.ready) { deck.timer(S.stop); tell(); } };
  const close = () => { if (shut) return; shut = true; clearInterval(watch); engineWindow(false); hush(); stop(); drop(); if (ac) ac.close().catch(() => {}); };
  $('itClose').onclick = () => { close(); ctxApp.closeModal(); };
  const watch = setInterval(() => { if (!box.isConnected || !document.getElementById('modalBackdrop').classList.contains('on')) close(); else tell(); }, 500); // closed some other way, or another window put in its place
  engineWindow(true); show(); buttons();
}
