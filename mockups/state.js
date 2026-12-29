// In-memory mid-career sample state built strictly from REAL LONG/TAIL modules.
// ZERO localStorage reads or writes — completely isolated from player saves.
import * as C from '../src/career.js';
import * as CH from '../src/champ.js';
import { cleanLivery, PRESETS } from '../src/presets.js';
import { dateOf, MONTHS, envOf, waterById } from '../fishing/src/world.js';
import { newGame as newFishGame, migrate as migrateFish } from '../fishing/src/game.js';
import * as F from '../src/factory.js';
import * as SAVE from './save.js';
import { clockOn } from './clock.js';

export const baht = (n) => Math.round(n).toLocaleString() + ' ฿';
export const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function fmtDate(day) {
  const d = dateOf(day);
  return {
    d,
    short: `${d.dom} ${MONTHS[d.month - 1].slice(0, 3).toUpperCase()}`,
    full: `${d.dom} ${MONTHS[d.month - 1]}, Year ${d.year}`,
    season: d.doy > 130 && d.doy < 300 ? 'MONSOON' : 'DRY',
  };
}

/** Pure in-memory meeting close matching src/champ.js finishMeeting WITHOUT calling C.saveCareer(). */
function closeMeetingInMemory(c) {
  const ch = c.champ, m = ch.cur;
  if (!m || CH.nextRace(c)) return null;
  const by = (rc) => m.races.filter((r) => r.rd === rc);
  const W = (r) => (r.w === 0 ? r.a : r.b);
  const Lo = (r) => (r.w === 0 ? r.b : r.a);
  const P = {};
  const set = (id, p) => { if (!(id in P)) P[id] = p; };
  for (const r of by('F')) { set(W(r), 'W'); set(Lo(r), 'F'); }
  for (const r of by('SF')) set(Lo(r), 'SF');
  for (const r of by('QF')) set(Lo(r), 'QF');
  for (const r of by('PF')) { set(W(r), 'PW'); set(Lo(r), 'PF'); }
  for (const r of by('PS')) set(Lo(r), 'PSF');
  for (const r of by('PQ')) set(Lo(r), 'PQF');
  if (!m.enter) P[CH.YOU] = 'OUT';
  m.placed = P;
  let mine = { place: P[CH.YOU] || 'OUT', prize: 0, pts: 0 };
  for (const id of m.seeds) {
    const p = P[id] || 'OUT';
    const st = CH.statsOf(c, id);
    ch.pts[id] = (ch.pts[id] || 0) + CH.POINTS[p];
    (ch.places[id] = ch.places[id] || []).push(p);
    const t = id === CH.YOU ? c : CH.teamOf(ch, id);
    t.money += CH.PRIZE[p];
    st.earn += CH.PRIZE[p];
    if (p === 'W') st.mw++;
    if (p === 'W' || p === 'F') st.finals++;
    if (id === CH.YOU) mine = { place: p, prize: CH.PRIZE[p], pts: CH.POINTS[p] };
  }
  const win = m.seeds.find((id) => P[id] === 'W');
  const ru = m.seeds.find((id) => P[id] === 'F');
  const fin = m.races.find((r) => r.rd === 'F');
  ch.news.push(`S${ch.s} M${ch.k + 1} at ${m.info.place}: ${CH.nameOf(c, win)} beat ${CH.nameOf(c, ru)} in the final${fin && fin.why !== 'at the line' ? ' (' + fin.why + ')' : ''}.`);
  if (m.enter) {
    c.log.push(`Day ${c.day}. Championship meeting ${ch.k + 1} at ${m.info.place}: ${CH.PLACE_WORDS[mine.place]}. ${CH.POINTS[mine.place]} points, prize ${CH.PRIZE[mine.place].toLocaleString()} baht.`);
  }
  mine.delta = c.money - m.money0 + m.sp - m.fee;
  m.mine = mine;
  ch.done.push(m);
  ch.cur = null;
  ch.k++;
  ch.due += 7;
  c.day += 1;
  return mine;
}

export function createMockState() {
  const c = C.newCareer();
  c.day = 14;
  c.money = 18450;
  c.name = 'Baan Suan Special';
  c.beaten = [true, true, true, false, false, false, false, false];
  c.wins = 7;
  c.losses = 3;
  c.cups = 1;
  c.hull = 'racer';
  c.engine = 'taxi';
  c.turbo = 'small';
  c.shaft = 'sleeve';
  c.gearbox = 'quick';
  c.prop = 'cleaver';
  c.limiter = true;
  c.owned = {
    hull: ['sampan', 'racer'],
    engine: ['pump', 'twin', 'taxi'],
    turbo: ['none', 'small'],
    shaft: ['tube', 'sleeve'],
    gearbox: ['direct', 'quick'],
    prop: ['brass', 'alloy', 'cleaver'],
  };
  c.driver = 'ploy';
  c.xp = { lek: 4, ploy: 6 };
  c.engDmg = { taxi: 0.18, pump: 0.05 };
  c.wearHull = { racer: 0.14 };
  c.wearSkin = { racer: 0.08 };
  c.wearShaft = { sleeve: 0.22 };
  c.wearProp = { cleaver: 0.06 };
  c.tune = {
    enginePos: 0.23,
    shaftLength: 3.1,
    shaftAngle: 8.5,
    propDiameter: 0.24,
    propPitch: 0.34,
    gearRatio: 0.85,
  };
  c.livery = cleanLivery({
    hull: '#1b648f',
    stripe: '#ffe14a',
    trim: '#ff2e93',
    engine: '#3d4554',
    helmet: '#ffe14a',
    hairCol: '#1b141a',
    hairStyle: 'ponytail',
    hairLen: 0.9,
    hairWild: 0.6,
    noHelmet: false,
    pattern: 'darts',
    number: '17',
    garlands: 6,
  });
  c.rec = { et: { 100: 5.412, 200: 8.845 }, top: 108.4, pitch: 12.6, blown: 1, wrecks: 0, purse: 14200, fouls: 1 };
  c.log = [
    'Day 1. Uncle Lek hands you the keys to the family boat and 10,000 baht.',
    'Day 3. Beat Auntie Daeng over 100 m (margin 6.4 m). +3,000 baht.',
    '   RIVER GAZETTE: "BAAN SUAN SPECIAL BEATS THE DUCK BOAT BY 6.4 M"',
    'Day 6. Beat The Temple School over 100 m. +4,950 baht.',
    'Day 10. Won the Lantern Cup final against The Pickup Brothers!',
    '   RIVER GAZETTE: "BAAN SUAN SPECIAL BY A GARLAND: 0.9 M"',
    'Day 12. Caught first Giant snakehead (3.40 kg) at Pa Sak reservoir. +40 baht.',
    'Day 13. Lost to Bang Pakong Marine over 200 m (prop too small on top end). -1,200 baht.',
    '   RIVER GAZETTE: "BANG PAKONG BULLET TOO QUICK FOR BAAN SUAN SPECIAL"',
  ];

  CH.ensure(c, 424242);
  c.champ.fav = 'fon';
  c.day = 14;

  const fish = {
    seed: 919191,
    water: 'cp-mill-reach',
    at: { 'cp-mill-reach': 0 },
    hour: 17.6,
    owned: {
      rod: ['pole', 'light', 'medium'],
      reel: ['small', 'mid'],
      line: ['n1', 'n4', 'n10', 'n20'],
      hook: ['h26', 'h12', 'h6', 'h1'],
      float: ['f05', 'f2', 'f8'],
      weight: ['w10', 'w30'],
      net: true,
      traps: ['bottle', 'pot'],
    },
    bait: { bran: 16, worm: 14, bloodworm: 12, shrimp: 8, live: 2, spinner: 2, frog: 1, ground: 4 },
    kit: { rod: 'medium', reel: 'mid', line: 'n10', hook: 'h6', float: 'f2', weight: 'w10', bait: 'worm', rig: 'float', depthSet: 1.6 },
    licences: { predator: 370 },
    traps: { pot: { water: 'cp-noi-canal', day: 12 } },
    keepnet: [
      { sp: 'barbonymus-gonionotus', g: 640, day: 14 },
      { sp: 'channa-striata', g: 1380, day: 14 },
      { sp: 'anabas-testudineus', g: 190, day: 13 },
    ],
    caughtIds: [
      'channa-striata', 'channa-micropeltes', 'barbonymus-gonionotus', 'barbonymus-schwanenfeldii',
      'hampala-macrolepidota', 'anabas-testudineus', 'clarias-macrocephalus', 'chitala-ornata',
      'hemibagrus-wyckioides', 'oreochromis-niloticus', 'trichopodus-pectoralis', 'labeo-rohita',
    ],
    stats: { caught: 24, released: 14, recaptures: 3, sold: 2450 },
    lastCatchId: 'channa-micropeltes',
    journalFilter: 'all',
    orders: [
      { text: 'The cook at the pier wants 2.5 kg of Java barb, fresh.', have: 0.64, need: 2.5, unit: 'kg', pay: 380, done: false },
      { text: 'A dealer wants 3 climbing perch for tanks.', have: 1, need: 3, unit: '', pay: 240, done: false },
      { text: 'Fisheries station: 6 different kinds at Rice Mill reach.', have: 6, need: 6, unit: '', pay: 360, done: false },
    ],
  };

  return {
    c,
    fish,
    boatUid: 'boat-001',
    // Fast test-and-tune loop memory
    lastTunedKey: 'propPitch',
    lastTuneDelta: null,
    prevTuneUndo: null,
    wsTab: 'tune',
    wsCat: 'deals',
    wsScrollY: 0,
    wsFocusSlider: null,
    testRuns: [
      {
        et: 8.845, trap: 108.4, d: 200, boatUid: 'boat-001', condKey: 'd14:c1:w0',
        set: 'prop 0.24×0.34 · gear 0.85',
        splits: [{ m: 20, t: 2.184 }, { m: 100, t: 5.412 }, { m: 200, t: 8.845 }],
        tune: { enginePos: 0.23, shaftLength: 3.1, shaftAngle: 8.5, propDiameter: 0.24, propPitch: 0.34, gearRatio: 0.85 },
      },
      {
        et: 9.012, trap: 104.2, d: 200, boatUid: 'boat-001', condKey: 'd14:c1:w0',
        set: 'prop 0.24×0.30 · gear 0.85',
        splits: [{ m: 20, t: 2.152 }, { m: 100, t: 5.488 }, { m: 200, t: 9.012 }],
        tune: { enginePos: 0.23, shaftLength: 3.1, shaftAngle: 8.5, propDiameter: 0.24, propPitch: 0.30, gearRatio: 0.85 },
      },
      {
        et: 9.218, trap: 101.6, d: 200, boatUid: 'boat-001', condKey: 'd14:c1:w0',
        set: 'prop 0.25×0.28 · gear 0.90',
        splits: [{ m: 20, t: 2.129 }, { m: 100, t: 5.591 }, { m: 200, t: 9.218 }],
        tune: { enginePos: 0.22, shaftLength: 3.0, shaftAngle: 9.0, propDiameter: 0.25, propPitch: 0.28, gearRatio: 0.90 },
      },
    ],
    // Pier ambience & preview override
    pierTod: 17.6,
    pierChop: 0.8, pierWx: 'clear', actualWx: 'clear',
    actualTod: 17.6,
    actualChop: 0.8,
    previewOverride: false,
    pierIdle: false,
    showHint: true,
    // Separate Freebuild in-memory library
    freebuild: {
      activeName: PRESETS[1].name,
      dirty: false,
      spec: JSON.parse(JSON.stringify(PRESETS[1])),
      saved: [
        { name: 'Mill Creek Rocket', spec: JSON.parse(JSON.stringify(PRESETS[1])) },
        { name: 'Monsoon Mule', spec: JSON.parse(JSON.stringify(PRESETS[2])) },
      ],
    },
    // Pass C sample memories
    longReturnMode: false,
    gazetteEvents: [
      {
        id: 'evt-champ-qf1', day: 14, kind: 'race', source: 'CHAMPIONSHIP S1 M2',
        lead: 'THUNDER THROUGH BY 0.162 SECONDS',
        body: 'Rain Dog had the better 20-metre time. By fifty metres the advantage had changed banks.',
        participants: ['Big Chai', 'The Monsoon Sisters'], link: 'race',
      },
      {
        id: 'evt-fish-snakehead', day: 12, kind: 'fish', source: 'PA SAK RESERVOIR',
        lead: 'GIANT SNAKEHEAD RECORDED (3.42 KG)',
        body: 'First confirmed Giant snakehead entered in the journal from Pa Sak reservoir on 10 lb nylon.',
        participants: ['Channa micropeltes'], link: 'journal',
      },
      {
        id: 'evt-cup-final', day: 10, kind: 'race', source: 'LANTERN CUP FINAL',
        lead: 'BAAN SUAN SPECIAL TAKES LANTERN CUP',
        body: 'Decided by 0.9 m at the finish stripe against The Pickup Brothers.',
        participants: ['Baan Suan Special', 'The Pickup Brothers'], link: 'log',
      },
    ],
    // Species catalogue loaded async
    species: [],
    speciesById: {},
  };
}

/** Populate Meeting 1 (closed in memory) and Meeting 2 (R1 + QF #1 done) with ZERO localStorage writes. */
export function advanceSampleBracket(c, runHeadlessFn) {
  c.champ.due = 7;
  CH.openMeeting(c, true);
  for (let guard = 0; guard < 40; guard++) {
    const r = CH.runNext(c);
    if (!r) break;
    if (r.needPlayer) CH.runNext(c, runHeadlessFn({ ...r.opts, playerRT: 0.19 }).race);
  }
  closeMeetingInMemory(c);

  c.champ.due = 14;
  CH.openMeeting(c, true);
  let guard = 12;
  while (guard-- > 0) {
    const nx = CH.nextRace(c);
    if (!nx || nx.rd === 'SF') break;
    if (nx.rd === 'QF' && nx.i >= 1) break;
    if (nx.mine) {
      const opts = CH.raceOpts(c, nx);
      opts.playerRT = 0.19;
      const { race } = runHeadlessFn(opts);
      CH.runNext(c, race);
    } else {
      CH.runNext(c);
    }
  }
  c.day = 14;
}

/** The meet whose water the pier and the calendar show: your next ladder race, or the last one when the ladder is done. */
const nextMeet = (c) => { const i = c.beaten.findIndex((b) => !b); return i < 0 ? C.RIVALS.length - 1 : i; };
export function calendarDays(state, count = 7) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const day = state.c.day + i;
    const f = fmtDate(day);
    const evts = [];
    const chDue = state.c.champ.due;
    if (day === chDue || (day > chDue && (day - chDue) % 7 === 0)) evts.push(['CHAMP', 'pk']);
    if (day % 5 === 0) evts.push(['CUP', 'ora']);
    if ((day - 1) % 7 === 6) evts.push(['MATCH', 'cy']);
    if (state.c.works) { const w = F.ahead(state.c).find((x) => x[0] === day), W = state.c.works; if (w) evts.push([/^Round/.test(w[1]) ? 'WORKS' : /test/.test(w[1]) ? 'TESTS' : /contract/.test(w[1]) ? 'SEATS' : 'NEW SEASON', W.me && !W.me.waiting ? 'yel' : 'good']); }
    const cond = C.conditions({ day }, nextMeet(state.c));
    const env = envOf(waterById(state.fish.water), day, state.fish.seed);
    out.push({ day, i, ...f, evts, chop: cond.chop, wx: env.weather, closed: env.closed });
  }
  return out;
}

// ---------------------------------------------------------------- the real game behind the shell
/** What counts as a usable part of the save. Each hands back the part, brought up to date, or null. */
export const VALID = {
  career: (j) => { try { return j && typeof j === 'object' && j.v === 1 && j.tune && C.hasBoat(j) ? C.migrate(j) : null; } catch (e) { return null; } },
  fishing: (j) => { try { return migrateFish(j); } catch (e) { return null; } },
  boats: (j) => (Array.isArray(j) ? j.filter((b) => b && b.spec && b.spec.livery && typeof b.name === 'string') : null),
};
/** The paper, from what the career's own log says happened. Nothing is made up. */
function gazetteFrom(c) {
  const out = [];
  for (let i = c.log.length - 1; i >= 0 && out.length < 12; i--) { const m = /RIVER GAZETTE: "(.*)"/.exec(c.log[i]); if (!m) continue; const prev = (c.log[i - 1] || '').trim(), d = /^Day (\d+)\./.exec(prev);
    out.push({ id: 'log-' + i, day: d ? +d[1] : c.day, kind: 'race', source: 'THE RIVER', lead: m[1], body: prev.replace(/^Day \d+\.\s*/, ''), participants: [], link: 'log' }); }
  { const L = c.champ && c.champ.done && c.champ.done[c.champ.done.length - 1], w = L && L.placed && L.seeds.find((id) => L.placed[id] === 'W'); /* the last meeting, under the day it was held */
    if (w) { const at = c.champ.due - 7, p = L.placed.you, ru = L.seeds.find((id) => L.placed[id] === 'F'), nm = (id) => CH.nameOf(c, id), it = { id: `meet-${L.s}-${L.k}`, day: at, kind: 'race', source: `CHAMPIONSHIP S${L.s} M${L.k + 1}`, lead: (w === 'you' ? `${c.name} wins at ${L.info.place}` : p === 'F' ? `${c.name} second at ${L.info.place}` : `${nm(w)} ${w === 'you' ? 'win' : 'wins'} at ${L.info.place}`).toUpperCase(), body: `${nm(w)} beat ${nm(ru)} in the final.${L.enter && p && p !== 'OUT' && p !== 'W' && p !== 'F' ? ` ${c.name} ${CH.PLACE_WORDS[p]}.` : ''}`, participants: [], link: 'race' };
      const n = out.findIndex((x) => x.day <= at); if (n < 0) out.push(it); else out.splice(n, 0, it); } }
  { const W = c.works, hush = W && W.last && !W.last.seen ? W.last.day : Infinity; if (W) for (const n of W.news.filter((x) => !(x.d >= hush && /^(Round|A new record)/.test(x.t))).slice(-5)) { const i = out.findIndex((x) => x.day <= n.d), it = { id: 'works-' + n.d + '-' + n.t.length, day: n.d, kind: 'race', source: 'THE FACTORIES', lead: ((h) => (h.length > 64 ? h.slice(0, 64).replace(/[ ,]+[^ ]*$/, '') + '…' : h))(n.t.split(/\.(?: |$)/)[0]).toUpperCase(), body: n.t, participants: [], link: 'race' }; if (i < 0) out.push(it); else out.splice(i + (out[i].day === n.d ? 1 : 0), 0, it); } }
  const news = (c.champ && c.champ.news) || []; news.slice(-4).reverse().forEach((n, j) => out.push({ id: 'news-' + (news.length - j), day: c.day, kind: 'race', source: 'THE CHAMPIONSHIP', lead: n.split(':')[0].toUpperCase(), body: n, participants: [], link: 'race' }));
  return out;
}
export const WX = { rain: 'rain', overcast: 'cloud', clear: 'clear' };
/** The water at the pier is the water your next ladder race is run on today: the pier and the race card say the same thing. */
export function todaysWater(s) {
  const on = clockOn(), i = nextMeet(s.c), k = s.c.day + ':' + i + ':' + s.fish.water + (on ? ':' + s.fish.hour : ''); if (s.wxKey === k) return; s.wxKey = k; const cond = C.conditions(s.c, i);
  s.pierTod = s.actualTod = on ? s.fish.hour : cond.hour; /* with the test clock on, the light is the time it is, not the time of the next meet */ s.pierChop = s.actualChop = cond.chop; s.previewOverride = false;
  s.pierWx = s.actualWx = envOf(waterById(s.fish.water), s.c.day, s.fish.seed).weather; /* one sky for the day: the calendar, the pier, the workshop, the fishing and the race all take it from here. The chop is the water, not the weather. */
}
/** The player's real game, read from the one save (save.js). A save from before it is taken in and backed up; one that cannot be read is put aside before anything is written. */
export function createRealState() {
  const s = createMockState(), L = SAVE.load(localStorage, VALID, new Date().toISOString().replace(/[-:.]/g, ''));
  s.isNew = !L.career; s.c = L.career || C.newCareer(); CH.ensure(s.c);
  s.fish = L.fishing; if (!s.fish) { s.fish = newFishGame((Date.now() & 0x7fffffff) || 1); s.fish.money = 0; s.fish.day = s.c.day; } /* a new angler has the career's money, not a second purse, and is on the career's day */
  s.boats = L.boats || []; s.rev = L.rev; s.saveFrom = L;
  { const N = Number.isFinite, ok = (r) => r && typeof r === 'object' && N(r.et) && r.et > 0 && N(r.d) && N(r.trap) && r.tune && typeof r.tune === 'object' && r.snap && r.snap.spec && r.snap.parts && r.snap.driver && Array.isArray(r.splits) && r.splits.every((x) => x && N(x.m) && N(x.t)); /* the workshop's last six runs are in the career's save, and go where it goes */
    s.c.tests = (Array.isArray(s.c.tests) ? s.c.tests : []).filter(ok).slice(0, 6); Object.defineProperty(s, 'testRuns', { get: () => s.c.tests || (s.c.tests = []), set: (v) => { s.c.tests = v; } }); }
  s.lastTunedKey = 'propPitch'; s.wsTab = 'tune'; s.showHint = s.isNew; s.longReturnMode = false;
  s.boatUid = 'boat-' + ((s.c.champ.seed >>> 0) % 46656).toString(36);
  s.previewOverride = false; todaysWater(s);
  Object.defineProperty(s, 'gazetteEvents', { get: () => gazetteFrom(s.c), set: () => {} });
  s.freebuild = { saved: s.boats };
  return s;
}
