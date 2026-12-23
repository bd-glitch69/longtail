// Records an idling engine away from the page (idletape.js). One order, one tape.
import { tape } from './idletape.js';
self.onmessage = (e) => { try { const t = tape(e.data, (p) => self.postMessage({ p })); self.postMessage({ done: { frames: t.frames, join: t.join, rate: t.rate, pcm: t.pcm } }, [t.pcm.buffer]); } catch (er) { self.postMessage({ bad: String(er && er.message || er) }); } };
