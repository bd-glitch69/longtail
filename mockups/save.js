// LONG/TAIL: one save. `longtail.save.v2` holds the racing career, the fishing, and the boats built in free-build, under one day and one wallet.
// The three keys the game used before (`longtail.career.v1`, `longtail-fishing`, `longtail.boats.v1`) are still written, as copies, because the old
// career screen, the garage and the standalone fishing page read them. Each copy's fingerprint is kept in the save: a copy that no longer matches
// was changed by one of those pages after the save was written, so it is the newer one and is taken in.
// No DOM here and no localStorage by name: the store is passed in, so tools/savecheck.mjs can run all of it in Node.
export const KEY = 'longtail.save.v2', REV_KEY = KEY + '.rev', VERSION = 2;
export const PARTS = { career: 'longtail.career.v1', fishing: 'longtail-fishing', boats: 'longtail.boats.v1' };
const NAMES = Object.keys(PARTS);

/** A short fingerprint of a string (FNV-1a and the length). Not for security: only to tell whether a copy was changed. */
export function fp(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16) + ':' + s.length; }
const get = (st, k) => { try { return st.getItem(k); } catch (e) { return null; } };
const put = (st, k, v) => { try { st.setItem(k, v); return true; } catch (e) { return false; } };
const parse = (raw) => { try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; } };
const keysOf = (st) => { const out = []; try { for (let i = 0; i < st.length; i++) out.push(st.key(i)); } catch (e) { /* a store that cannot be listed */ } return out; };
export const revOf = (st) => +get(st, REV_KEY) || 0;

/** Copy a raw value aside as longtail.backup.<key>.<stamp>, unless that exact text is already kept. Returns the backup's key, or null. */
export function backup(st, key, raw, stamp) {
  if (!raw || raw.length < 3) return null; const pre = 'longtail.backup.' + key + '.';
  for (const k of keysOf(st)) if (k && k.startsWith(pre) && get(st, k) === raw) return null;
  const bk = pre + stamp; return put(st, bk, raw) ? bk : null;
}
/** Keep only the newest `keep` backups of each key, so they cannot fill the store. */
export function prune(st, keep = 2) {
  for (const key of [...Object.values(PARTS), KEY]) { const pre = 'longtail.backup.' + key + '.', mine = keysOf(st).filter((k) => k && k.startsWith(pre)).sort();
    for (const k of mine.slice(0, Math.max(0, mine.length - keep))) { try { st.removeItem(k); } catch (e) { /* leave it */ } } }
}

/**
 * Read the save. valid: { career(obj), fishing(obj), boats(obj) }, each returning the usable part or null.
 * Returns { career, fishing, boats, rev, from: 'v2' | 'v1' | 'new', adopted: [parts taken from an old key], backups: [keys written], unread: [keys put aside] }.
 * Nothing the game already had is written over here: only backups and "-unread" copies are written.
 */
export function load(st, valid, stamp) {
  const out = { career: null, fishing: null, boats: null, rev: revOf(st), from: 'new', adopted: [], backups: [], unread: [] };
  const raw2 = get(st, KEY); let v2 = parse(raw2); if (v2 && !(v2.v === VERSION && typeof v2 === 'object')) v2 = null;
  if (!v2 && raw2 && raw2.length > 2) { if (put(st, KEY + '-unread', raw2)) out.unread.push(KEY); }
  const mirror = (v2 && v2.mirror) || {};
  for (const part of NAMES) {
    const old = PARTS[part], rawOld = get(st, old), fromOld = valid[part](parse(rawOld)), fromV2 = v2 ? valid[part](v2[part]) : null;
    const changed = !!rawOld && fp(rawOld) !== mirror[part];
    if (v2 && fromV2 && !(changed && fromOld)) out[part] = fromV2;                 // the save's own part: its copy is untouched, or the copy cannot be read
    else if (fromOld) { out[part] = fromOld; if (v2) out.adopted.push(part); else { const b = backup(st, old, rawOld, stamp); if (b) out.backups.push(b); } }
    else if (fromV2) out[part] = fromV2;
    if (!fromOld && rawOld && rawOld.length > 2 && part !== 'boats') { if (put(st, old + '-unread', rawOld)) out.unread.push(old); }
  }
  out.from = v2 ? 'v2' : (out.career || out.fishing) ? 'v1' : 'new';
  return out;
}

/** Build the save's text and its copies. parts: { career, fishing, boats }. Returns { text, copies: { key: text }, rev }. */
export function pack(parts, rev, at) {
  const copies = {}, mirror = {};
  for (const part of NAMES) { if (parts[part] == null) continue; const s = JSON.stringify(parts[part]); copies[PARTS[part]] = s; mirror[part] = fp(s); }
  const c = parts.career || {}, text = `{"v":${VERSION},"rev":${rev},"at":${JSON.stringify(at)},"day":${JSON.stringify(c.day ?? null)},"money":${JSON.stringify(c.money ?? null)},"mirror":${JSON.stringify(mirror)}`
    + NAMES.filter((p) => parts[p] != null).map((p) => `,"${p}":${copies[PARTS[p]]}`).join('') + '}';
  return { text, copies, rev };
}
/**
 * Write the save and its copies. Returns { ok, rev } or { ok: false, stale: true } when another tab has written since `seenRev`
 * (the caller must stop, not write over it), or { ok: false, full: true } when the store would not take it.
 */
export function write(st, parts, seenRev, at) {
  const now = revOf(st); if (now > seenRev) return { ok: false, stale: true, rev: now };
  const rev = seenRev + 1, p = pack(parts, rev, at);
  if (!put(st, KEY, p.text)) { prune(st, 0); if (!put(st, KEY, p.text)) { for (const k in p.copies) put(st, k, p.copies[k]); return { ok: false, full: true, rev: seenRev }; } } /* out of room: the backups go first; failing that the old keys still carry the game */
  for (const k in p.copies) put(st, k, p.copies[k]); put(st, REV_KEY, String(rev));
  return { ok: true, rev };
}

/** Read a save file someone chose. Returns { ok, parts } or { ok: false, why }. Accepts a v2 file, or a bare racing career (v1) on its own. */
export function readFile(text, valid) {
  const j = parse(text); if (!j || typeof j !== 'object') return { ok: false, why: 'That file is not a LONG/TAIL save: it could not be read.' };
  if (j.v === VERSION) { const career = valid.career(j.career); if (!career) return { ok: false, why: 'That save has no racing career that this version can read.' };
    return { ok: true, parts: { career, fishing: valid.fishing(j.fishing), boats: valid.boats(j.boats) || [] } }; }
  if (j.v > VERSION) return { ok: false, why: 'That save was made by a newer version of the game.' };
  const career = valid.career(j); if (career) return { ok: true, parts: { career, fishing: null, boats: null } };
  return { ok: false, why: 'That file is not a LONG/TAIL save.' };
}

// ---------------------------------------------------------------- one calendar
/** Put the fishing on the career's day. It lives with the rest of the link between the two games (fishing/src/link.js). */
export { rebaseFish } from '../fishing/src/link.js';
