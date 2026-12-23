// THE RADIO IN YOUR POCKET. A phone that is locked stops the game and its mixing desk, but it lets a plain song play on. So when the page goes out of sight the station moves to an ordinary
// player, at the same place in the same song, with the phone's own buttons; when you come back it is on the pier again. Only the phone version has this file: make.mjs puts it in.
const K = 'longtail.pocket'; let el = null, open = false, stopped = false, i = 0, held = null, L = null; const urls = [];
export const pocketOn = () => { try { const v = localStorage.getItem(K); return v === null ? matchMedia('(pointer: coarse)').matches : v === '1'; } catch (e) { return false; } };
export const pocketSet = (on) => { try { localStorage.setItem(K, on ? '1' : '0'); } catch (e) { /* only for this visit */ } if (!on) back(); };
const HUSH = (() => { const n = 800, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), s = (at, t) => { for (let k = 0; k < t.length; k++) b[at + k] = t.charCodeAt(k); }; s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); })();
/** Phones only let a player start by itself later if a finger has started it once. */
function ready() { if (el || !pocketOn() || !L.on()) return; el = new Audio(HUSH); el.preload = 'auto'; el.play().then(() => { if (!open) el.pause(); }).catch(() => { el = null; }); if (!el) return; el.addEventListener('ended', () => { if (open) song(i + 1, 0); }); (async () => { for (let k = 0; k < L.songs.length; k++) if (!urls[k]) try { urls[k] = URL.createObjectURL(await L.get(L.songs[k].f)); } catch (e) { /* skipped when its turn comes */ } })(); }
function song(k, at) {
  const n = L.songs.length; k %= n; for (let q = 0; q < n && !urls[k]; q++) { k = (k + 1) % n; at = 0; } if (!urls[k]) return; i = k; const s = L.songs[k]; el.src = urls[k]; el.volume = 1;
  if (at > 0) { const go = () => { try { el.currentTime = at; } catch (e) { /* from the top, then */ } }; if (el.readyState > 0) go(); else el.addEventListener('loadedmetadata', go, { once: true }); }
  el.play().catch((e) => console.warn('radio in the pocket:', e.name)); const m = navigator.mediaSession; if (!m) return;
  try { m.metadata = new MediaMetadata({ title: s.en || s.t, artist: 'LONG/TAIL radio', album: s.en ? s.t : '', artwork: [{ src: new URL('../icon-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }] }); } catch (e) { /* no picture */ }
  const on = (a, f) => { try { m.setActionHandler(a, f); } catch (e) { /* this phone has no such button */ } }; on('play', () => { stopped = false; el.play().catch(() => {}); }); on('pause', () => { stopped = true; el.pause(); }); on('nexttrack', () => song(i + 1, 0)); on('previoustrack', () => song(i + n - 1, 0));
}
const kind = (t) => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) { /* older phones */ } };
function away() { if (tape) { sound(); return; } if (open || !el || !L.on() || !pocketOn()) return; const o = L.air(), late = o.at >= o.s.sec - 0.5; open = true; stopped = false; kind('playback'); song(o.i + (late ? 1 : 0), late ? 0 : o.at); }
/** Back in the game: the station picks up where your pocket left it. */
function back() { if (tape && !shown) { eng.pause(); kind('auto'); } if (!open) return; open = false; const at = el.currentTime || 0; el.pause(); kind('auto'); if (navigator.mediaSession) navigator.mediaSession.metadata = null; L.tune(i, at); }
/** l: { songs, get(file) -> Blob, on(), air() -> { i, s, at }, tune(i, at) } */
export function pocket(l) { L = l; if (held) return; held = true; for (const e of ['pointerup', 'touchend', 'click']) addEventListener(e, ready, { capture: true, passive: true }); document.addEventListener('visibilitychange', () => (document.hidden ? away() : back())); addEventListener('pagehide', () => { if (open && el) el.pause(); }); }

// ---- an engine left running (RECORD IDLE makes the tape). You hear it with its window open, and with the phone locked. In the game itself it is still.
let eng = null, tape = '', shown = false, boat = '';
/** From the press: the player is started on silence now, because by the time the tape is made the press is forgotten. */
export function engineArm() { engineStop(); shown = true; eng = eng || new Audio(); eng.loop = true; eng.src = HUSH; eng.play().catch((e) => console.warn('engine in the pocket:', e.name)); }
function sound() { if (open) { open = false; el.pause(); } kind('playback'); eng.play().catch((e) => console.warn('engine in the pocket:', e.name)); const m = navigator.mediaSession; if (!m) return; try { m.metadata = new MediaMetadata({ title: boat, artist: 'LONG/TAIL, engine running', artwork: [{ src: new URL('../icon-512.png', import.meta.url).href, sizes: '512x512', type: 'image/png' }] }); for (const a of ['nexttrack', 'previoustrack']) m.setActionHandler(a, null); m.setActionHandler('play', () => eng.play().catch(() => {})); m.setActionHandler('pause', () => eng.pause()); } catch (e) { /* it plays all the same */ } }
export function engineTape(blob, name) { if (!eng) return; tape = URL.createObjectURL(blob); boat = name; eng.src = tape; eng.loop = true; if (shown || document.hidden) sound(); }
export function engineStop() { if (eng) eng.pause(); if (tape) { URL.revokeObjectURL(tape); tape = ''; if (navigator.mediaSession) navigator.mediaSession.metadata = null; kind('auto'); } }
export const engineOn = () => !!tape;
/** Its window has shut: it waits, quiet, for the phone to be locked. */
export function engineWindow(on) { shown = on; if (on || !eng) return; if (!tape || !document.hidden) eng.pause(); if (tape && !document.hidden) kind('auto'); }
export const pocketState = () => ({ engine: tape ? { t: eng.currentTime, dur: eng.duration, paused: eng.paused, loop: eng.loop, title: navigator.mediaSession?.metadata?.title } : null, open, stopped, song: L && L.songs[i].f, at: el && el.currentTime, paused: el && el.paused, ready: urls.filter(Boolean).length });
