import { runHeadless as runRaw, buildBoat, topOf } from './sim.js';
import { initStruct, peakPropTorque } from './struct.js';
// Career screens: the river (ladder), the workshop (parts, repairs, tuning), the crew and the ledger.
import * as C from './career.js';
import { spinOf } from './engine-mods.js';
import { initChampUI } from './champui.js';
import { PARAMS, HINTS, PRESETS, liveryEditor, liveryInput, cleanLivery } from './presets.js';

const openCats = new Set(['hull', 'engine']);
const TUNE = ['enginePos', 'shaftLength', 'shaftAngle', 'propDiameter', 'propPitch', 'gearRatio'];
const baht = (n) => n.toLocaleString() + ' ฿';

export function initCareerUI(env) {
  let tuneMsg = '', detMsg = '';
  // Three fixed races and the final-state hashes they gave on the build PC (node and Chromium) on 20 Dec 2026.
  // Any change to sim.js changes these: re-record them with `node tools/hashes.mjs`.
  const DET_REF = 'da45ac72 b2cbc6c 59836bb9 c7e2fad8'; // 25 Dec: the simulated engine pushes the boat (src/dyno.js); with DRIVE.gas off the four of before come out, c7c083ca 6fc86e90 ed8e6e5a 7928249e. Those: all four re-recorded 22 Dec: boats are put on the line dry (sim.js START), and two of the river's boats were set up again for it
  function detCheck() { const out = []; for (const [a, b, chop, wind, seed] of [[1, 2, 1, 0, 77], [3, 1, 2.2, 5, 1234], [4, 2, 1.5, 8, 9]]) out.push(runRaw({ specs: [PRESETS[a], PRESETS[b]], distance: 300, chop, wind, seed, playerRT: 0.2 }).hash); out.push(runRaw({ specs: [PRESETS[4], PRESETS[3]], distance: 300, chop: 2.2, wind: 5, seed: 1234, playerRT: 0.2, structural: true }).hash); return out.join(' '); }
  const scoutCache = {}, oddsCache = {};
  // every race the career runs or previews follows the career's structural-failure switch, so the scouting and the bookmaker see what the river will see
  const runHeadless = (o) => runRaw(Object.assign({ structural: !!c.structural }, o));
  /** The strength of the boat as fitted, or with one part swapped: read from the same numbers the race uses. */
  function strength(kind, id) { const cc = kind ? Object.assign({}, c, { [kind]: id }) : c, sp = C.buildSpec(cc), b = buildBoat(sp, 0), st = initStruct(b); return { st, need: peakPropTorque(sp, topOf(b)) }; }
  function sinfo(kind, id) { if (!c.structural || (kind !== 'hull' && kind !== 'shaft' && kind !== 'prop')) return ''; const { st, need } = strength(kind, id);
    if (kind === 'hull') return ` &middot; <span style="color:#9fe">${st.mat.name}, ${(st.skinT * 1000).toFixed(1)} mm skin: bends at ${(st.Mcap / 1000).toFixed(0)} kN m, holes at ${(st.pcap / 1000).toFixed(0)} kPa</span>`;
    if (kind === 'shaft') { const m = st.Tcap / Math.max(1, need); return ` &middot; <span style="color:${m < 1.3 ? '#ff8a8a' : m < 2 ? '#ffd23a' : '#9fe'}">carries ${st.Tcap.toFixed(0)} N m: ${m.toFixed(1)} times your engine's ${need.toFixed(0)} N m; tube ${st.Bcap.toFixed(0)} N m in bending</span>`; }
    return ` &middot; <span style="color:#9fe">${st.blades} blades, each root carries ${(st.bladeCap / 1000).toFixed(1)} kN at the size set</span>`; }
  /** The bookmaker has watched both crews practise on tonight's water and prices the card from those two times. */
  function odds(U) {
    const k = c.day + ':card' + (c.structural ? 's' : ''); if (oddsCache[k]) return oddsCache[k];
    const t = [U.a, U.b].map((i) => { const sp = JSON.parse(JSON.stringify(C.RIVALS[i].spec)), b = runHeadless({ specs: [sp, sp], distance: U.dist, chop: U.cond.chop, wind: U.cond.wind, seed: U.seed, playerRT: 0.2, aiRT: 0.2 }).result.boats[0]; return b.status === 'FINISHED' && b.et ? b.et : 60; });
    const fav = t[0] <= t[1] ? 0 : 1, r = Math.max(t[0], t[1]) / Math.min(t[0], t[1]), dog = Math.round(Math.max(1.2, Math.min(8, 1 + (r - 1) * 25)) * 10) / 10, fv = Math.round(Math.max(0.1, Math.min(0.9, 1 / dog)) * 100) / 100, pays = [0, 0];
    pays[fav] = fv; pays[1 - fav] = dog; return (oddsCache[k] = pays);
  }
  /** What a crew does alone on today's water, by running their boat through the simulation once (cached per day). */
  function scout(key, spec, dist, cond) {
    const k = c.day + ':' + (c.structural ? 's' : '') + key; if (scoutCache[k]) return scoutCache[k];
    const sp = JSON.parse(JSON.stringify(spec)), b = runHeadless({ specs: [sp, sp], distance: dist, chop: cond.chop, wind: cond.wind, seed: cond.seed, playerRT: 0.2, aiRT: 0.2 }).result.boats[0];
    return (scoutCache[k] = b.status === 'FINISHED' && b.et ? `ran about ${b.et.toFixed(1)} s over ${dist} m` : `did not finish (${String(b.status).toLowerCase()})`);
  }
  const el = document.getElementById('career');
  let c = C.loadCareer(), tab = 'river', bet = 0, busy = false;
  const champ = initChampUI({ race: (o) => env.race(o), hide: () => el.classList.remove('on'), preview: (cv, sp) => env.preview(cv, sp) }, () => c, () => C.saveCareer(c), () => show());
  const ui = { get career() { return c; }, show, hide: () => el.classList.remove('on'), settle: (i, race, b, daily) => { const sum = C.settle(c, i, race, b, daily); if (daily && daily.cup) C.cupAfter(c, daily, race.result.winner === 0, sum, (a, b2, dist, seed) => runHeadless({ specs: [a, b2], distance: dist, chop: 1, seed }).result); return sum; }, settleCard: (race, pick, stake, pays) => C.settleCard(c, race, pick, stake, pays), champSettle: (race) => { tab = 'champ'; return champ.settle(race); } };

  function kv(spec) { return `${spec.engineKw * (1 + 0.85 * spec.boostBar) | 0} kW, ${(spec.hullMass + spec.engineMass + spec.driverMass) | 0} kg`; }
  let next = 0, focus = 0;
  function river() {
    next = C.RIVALS.findIndex((_, i) => !c.beaten[i]); focus = next < 0 ? C.RIVALS.length - 1 : next;
    const intro = c.wins + c.losses === 0 ? '<div class="panel" style="border-color:#19e3ff"><b>How it works.</b> Press RACE, then hit SPACE (or tap) when the lights go green. That is all you do: the driver and the water do the rest. Afterwards the mechanic tells you what to change in the WORKSHOP.</div>' : '';
    const paper = [...c.log].reverse().find((l) => l.includes('RIVER GAZETTE')), gazette = paper ? `<div class="gaz"><small>THE RIVER GAZETTE</small> <b>${paper.replace(/^\s*RIVER GAZETTE:\s*/, '').replace(/^"|"$/g, '')}</b></div>` : '';
    return intro + gazette + (c.champion ? '<div class="panel" style="border-color:#ffe14a;color:#ffe14a"><b>KING OF THE RIVER.</b> Every crew on the water has lost to you. Rematches still pay.</div>' : '')
      + (!C.canRace(c) ? `<div class="panel" style="border-color:#ff2e2e">Your boat cannot race: ${c.hullBroken ? 'the hull is wrecked' : (c.engDmg[c.engine] || 0) >= 1 ? 'the engine is scrap' : C.STRUCT_PARTS.filter((p) => C.structWear(c, p) >= 1).map((p) => 'the ' + C.STRUCT_NAMES[p].toLowerCase() + ' is broken').join(', ')}. See the workshop.</div>` : '')
      + rivalCard(C.RIVALS[focus], focus)
      + (() => { const K = C.cup(c); return K.stage === 'none' ? '' : (() => { const K = C.cup(c), wage = C.DRIVERS[c.driver].wage;
        if (K.stage === 'none') return `<div class="panel"><small><b>THE LANTERN CUP</b> ${c.cups ? '(you have won it ' + c.cups + (c.cups === 1 ? ' time' : ' times') + ') ' : ''}is run every fifth day: four boats, knockout, semi-final one day and the final the next. Next one in ${K.inDays} day${K.inDays === 1 ? '' : 's'}.</small></div>`;
        const R = K.R, ok = C.canRace(c) && c.money >= R.entry + wage;
        if (K.stage === 'final') return `<div class="panel rival" style="border-color:#ff3fa4"><div><b>LANTERN CUP FINAL: ${R.name}</b> <span style="color:#ff3fa4">TODAY ONLY</span><br><small>"${R.boat}": ${kv(R.spec)}. <i>${R.say}</i></small><br>${R.dist} m &middot; the cup pays <b>${baht(R.purse)}</b><br><small>${K.cond.words} (chop ${K.cond.chop}). Race anything else today and you forfeit.</small></div><button data-act="cup" class="pk" ${ok ? '' : 'disabled'}>RACE THE FINAL</button></div>`;
        return `<div class="panel rival" style="border-color:#ff3fa4"><div><b>THE LANTERN CUP: semi-final v ${R.name}</b> <span style="color:#ff3fa4">TODAY</span><br><small>Four boats, knockout. Beat "${R.boat}" (${kv(R.spec)}) over ${R.dist} m today; ${K.others[0].name} and ${K.others[1].name} race the other semi, and you meet the winner tomorrow.</small><br>Entry ${baht(R.entry)} &middot; the cup pays <b>${baht(K.prize)}</b><br><small>${K.cond.words} (chop ${K.cond.chop})</small></div><button data-act="cup" class="pk" ${ok ? '' : 'disabled'}>${c.money < R.entry + wage ? 'CANNOT AFFORD' : 'ENTER'}</button></div>`; })(); })()
      + foldR('daily', (() => { const R = C.challenger(c); return `<b>Today's challenger:</b> ${R.name}, ${R.dist} m, purse ${baht(R.purse)}`; })(), (() => { const R = C.challenger(c), need = R.entry + C.DRIVERS[c.driver].wage + bet, ok = C.canRace(c) && c.money >= need;
        return `<div class="panel rival" style="border-color:#19e3ff"><div><b>TODAY'S CHALLENGER: ${R.name}</b> <span style="color:#19e3ff">ONE DAY ONLY</span><br><small>"${R.boat}": ${kv(R.spec)}${R.spec.boostBar ? ', turbo' : ''}${R.spec.limiter ? '' : ', no limiter'}. Driver skill ${R.spec.skill}, nerve ${R.spec.reckless}. <i>${R.say}</i></small><br>
          ${R.dist} m &middot; purse <b>${baht(R.purse)}</b> &middot; entry ${baht(R.entry)}<br><small>Scouting: on a practice pass in today's water they <b>${scout('daily', R.spec, R.dist, C.conditions(c, 99))}</b>.</small><br><small>Today's river: ${C.conditions(c, 99).words} (chop ${C.conditions(c, 99).chop})</small></div><button data-act="daily" class="pk" ${ok ? '' : 'disabled'}>${c.money < need ? 'CANNOT AFFORD' : 'RACE'}</button></div>`; })())
      + foldR('card', (() => { const U = C.undercard(c); return `<b>Tonight's undercard:</b> ${C.RIVALS[U.a].name} v ${C.RIVALS[U.b].name}${U.done ? ' (run)' : ', watch and bet'}`; })(), (() => { const U = C.undercard(c), A = C.RIVALS[U.a], B = C.RIVALS[U.b], st = Math.min(bet || 500, U.cap, Math.max(0, c.money)); if (!U.done) U.pays = odds(U);
        return `<div class="panel rival" style="border-color:#ffe14a"><div><b>TONIGHT'S UNDERCARD: ${A.name} v ${B.name}</b> <span style="color:#ffe14a">WATCH AND BET</span><br><small>"${A.boat}" (${kv(A.spec)}) against "${B.boat}" (${kv(B.spec)}) over ${U.dist} m. ${U.cond.words} (chop ${U.cond.chop}). The bookmaker has watched both practise and set his prices; nobody knows who wins until the boats are on the water. Watching does not use up your day.</small><br>
          ${U.done ? 'Tonight\'s card has been run.' : `Stake ${baht(st)} (set by the side bet above, 500 if none; the bookmaker takes 2,000 at most): ${A.name} pays ${U.pays[0]} to 1, ${B.name} pays ${U.pays[1]} to 1`}</div><span>${U.done || st <= 0 ? '' : `<button data-act="card" data-v="0" class="alt">BACK ${A.name.toUpperCase()}</button> <button data-act="card" data-v="1" class="alt">BACK ${B.name.toUpperCase()}</button>`}</span></div>`; })())
      + foldR('bet', `<b>Side bet:</b> ${bet ? baht(bet) : 'none'}`, `<div class="panel"><div class="row" style="grid-template-columns:auto 1fr"><label>Side bet with the other crew</label><span>${[0, 500, 2000, 10000, 50000].filter((b) => b === 0 || b <= c.money).map((b) => `<button data-act="bet" data-v="${b}" class="${b === bet ? 'pk on' : 'alt'}">${b ? baht(b) : 'none'}</button>`).join(' ')}</span></div></div>`)
      + (() => { const K = C.cup(c); return K.stage === 'none' ? (() => { const K = C.cup(c), wage = C.DRIVERS[c.driver].wage;
        if (K.stage === 'none') return `<div class="panel"><small><b>THE LANTERN CUP</b> ${c.cups ? '(you have won it ' + c.cups + (c.cups === 1 ? ' time' : ' times') + ') ' : ''}is run every fifth day: four boats, knockout, semi-final one day and the final the next. Next one in ${K.inDays} day${K.inDays === 1 ? '' : 's'}.</small></div>`;
        const R = K.R, ok = C.canRace(c) && c.money >= R.entry + wage;
        if (K.stage === 'final') return `<div class="panel rival" style="border-color:#ff3fa4"><div><b>LANTERN CUP FINAL: ${R.name}</b> <span style="color:#ff3fa4">TODAY ONLY</span><br><small>"${R.boat}": ${kv(R.spec)}. <i>${R.say}</i></small><br>${R.dist} m &middot; the cup pays <b>${baht(R.purse)}</b><br><small>${K.cond.words} (chop ${K.cond.chop}). Race anything else today and you forfeit.</small></div><button data-act="cup" class="pk" ${ok ? '' : 'disabled'}>RACE THE FINAL</button></div>`;
        return `<div class="panel rival" style="border-color:#ff3fa4"><div><b>THE LANTERN CUP: semi-final v ${R.name}</b> <span style="color:#ff3fa4">TODAY</span><br><small>Four boats, knockout. Beat "${R.boat}" (${kv(R.spec)}) over ${R.dist} m today; ${K.others[0].name} and ${K.others[1].name} race the other semi, and you meet the winner tomorrow.</small><br>Entry ${baht(R.entry)} &middot; the cup pays <b>${baht(K.prize)}</b><br><small>${K.cond.words} (chop ${K.cond.chop})</small></div><button data-act="cup" class="pk" ${ok ? '' : 'disabled'}>${c.money < R.entry + wage ? 'CANNOT AFFORD' : 'ENTER'}</button></div>`; })() : ''; })()
      + `<div class="panel"><h3>THE LADDER</h3>${C.RIVALS.map((R, i) => rivalCard(R, i, true)).join('')}</div>`;
  }
  const rivalCard = (R, i, compact) => { if (compact && i === focus) return ''; if (compact) { const open = C.unlocked(c, i), need = R.entry + C.DRIVERS[c.driver].wage + bet, ok = open && C.canRace(c) && c.money >= need;
          return `<div class="lrow ${open ? '' : 'locked'}"><span><b>${i + 1}. ${R.name}</b> ${c.beaten[i] ? '<span style="color:#35ff6b">beaten</span>' : ''} <small>${R.dist} m &middot; ${c.beaten[i] ? 'rematch pays' : 'purse'} ${baht(C.purseFor(c, i))}${R.entry ? ' &middot; entry ' + baht(R.entry) : ''}${open ? ' &middot; ' + C.conditions(c, i).words.split(': ')[1] : ''}</small></span>${open ? `<button data-act="race" data-v="${i}" ${ok ? '' : 'disabled'}>${c.money < need ? 'CANNOT AFFORD' : 'REMATCH'}</button>` : '<small>locked</small>'}</div>`; }
        const open = C.unlocked(c, i), cond = C.conditions(c, i), need = R.entry + C.DRIVERS[c.driver].wage + bet, ok = open && C.canRace(c) && c.money >= need;
        return `<div class="panel rival ${open ? '' : 'locked'} ${i === next ? 'next' : ''}"><div><b>${i + 1}. ${R.name}</b> ${c.beaten[i] ? '<span style="color:#35ff6b">BEATEN</span>' : i === next ? '<span style="color:#ffe14a">NEXT</span>' : ''}<br>
          <small>${open ? `"${R.boat}": ${kv(R.spec)}. Driver skill ${R.spec.skill}, nerve ${R.spec.reckless}. <i>${R.say}</i>` : 'Will not race you until you have beaten ' + C.RIVALS[i - 1].name + '.'}</small><br>
          ${R.dist} m &middot; purse <b>${baht(C.purseFor(c, i))}</b> &middot; entry ${R.entry ? baht(R.entry) : 'free'}${open ? `${i >= (next < 0 ? C.RIVALS.length - 2 : next - 1) ? `<br><small>Scouting: on a practice pass in today's water they <b>${scout(i, R.spec, R.dist, cond)}</b>. Your boat on the same water <b>${scout('me' + i + JSON.stringify(C.buildSpec(c)), C.buildSpec(c), R.dist, cond)}</b> (reaction not counted).</small>` : ''}<br><small>Today's river: ${cond.words} (chop ${cond.chop}) &middot; tomorrow: ${C.conditions({ day: c.day + 1 }, i).words.split(': ')[1]}</small>` : ''}</div>
          <button data-act="race" data-v="${i}" class="pk" ${ok ? '' : 'disabled'}>${open ? (c.money < need ? 'CANNOT AFFORD' : 'RACE') : 'LOCKED'}</button></div>`; };
  function foldR(key, sum, body) { const k = 'r-' + key; return `<details class="panel fold" data-cat="${k}" ${openCats.has(k) ? 'open' : ''}><summary>${sum}</summary><div class="unpanel">${body}</div></details>`; }
  function fold(kind, title, sm, body) { // a shop section that folds away, showing what is fitted and how much of it you own
    const T = C.TABLES[kind], open = openCats.has(kind);
    return `<details class="panel fold" data-cat="${kind}" ${open ? 'open' : ''}><summary><h3 style="display:inline;border:0">${title}</h3> <small>fitted: <b>${T[c[kind]].name}</b> &middot; own ${c.owned[kind].length} of ${Object.keys(T).length}</small>${sm}</summary>${body}</details>`;
  }
  function part(kind, id, o, stats) {
    const own = kind === 'extra' ? c[id] : c.owned[kind].includes(id), fitted = kind === 'extra' ? c[id] : c[kind] === id;
    const wear = kind === 'engine' && (c.engDmg[id] || 0) > 0.02 ? ` <span style="color:#ff7a1a">wear ${(c.engDmg[id] * 100).toFixed(0)}%</span>` : '';
    const sw = c.structural && kind !== 'extra' ? ({ hull: Math.max((c.wearHull || {})[id] || 0, (c.wearSkin || {})[id] || 0), shaft: (c.wearShaft || {})[id] || 0, prop: (c.wearProp || {})[id] || 0 })[kind] || 0 : 0;
    return `<div class="part"><div><b>${o.name}</b>${wear}${sw > 0.02 ? ` <span style="color:#ff7a1a">${sw >= 1 ? 'broken' : (sw * 100).toFixed(0) + '% used up'}</span>` : ''} <small>${stats}${sinfo(kind, id)}</small><br><small>${o.note || ''}</small></div><button data-act="buy" data-k="${kind}" data-v="${id}" class="${fitted ? 'on' : own ? 'alt' : ''}" ${fitted || (!own && c.money < C.priceOf(c, kind, id)) ? 'disabled' : ''}>${fitted ? 'FITTED' : own ? 'FIT' : (C.priceOf(c, kind, id) < o.price ? '<s style="opacity:.55;font-weight:400">' + o.price.toLocaleString() + '</s> ' : '') + baht(C.priceOf(c, kind, id))}</button>${C.sellValue(c, kind, id) ? ` <button data-act="sell" data-k="${kind}" data-v="${id}" title="Sell to the scrap man">SELL ${baht(C.sellValue(c, kind, id))}</button>` : ''}</div>`;
  }
  function workshop() {
    const er = C.engineRepairCost(c), hr = C.hullRepairCost(c), spec = C.buildSpec(c);
    return `<div class="cols"><div>
      <div class="panel" style="border-color:#ffe14a88"><h3>TODAY AT THE SCRAPYARD <small>(35% off, today only; tomorrow it is something else)</small></h3>${C.deals(c).map(([k, id]) => part(k, id, C.TABLES[k][id], k)).join('')}</div>
      ${fold('hull', 'HULLS', ``, `${Object.entries(C.HULLS).sort((a, b) => a[1].price - b[1].price).map(([id, h]) => part('hull', id, h, `${h.hullLength} m, ${h.hullMass} kg, beam ${h.beam}`)).join('')}`)}
      ${fold('engine', 'ENGINES', ``, `${Object.entries(C.ENGINES).sort((a, b) => a[1].price - b[1].price).map(([id, e]) => part('engine', id, e, `${e.engineKw} kW, ${e.engineMass} kg, ${Math.round(e.redline * spinOf(id))} rpm, block x${e.strength}`)).join('')}`)}
      ${fold('prop', 'PROPELLERS', ` <small>(the blank sets what sizes the prop man can cut)</small>`, `${Object.entries(C.PROPS).sort((a, b) => a[1].price - b[1].price).map(([id, x]) => part('prop', id, x, `${x.dMin} to ${x.dMax} m across, pitch to ${x.pMax} m, spinning mass ${x.inertia}`)).join('')}`)}
      ${fold('gearbox', 'GEARBOXES', ` <small>(engine turns : prop turns)</small>`, `${Object.entries(C.GEARBOXES).sort((a, b) => a[1].price - b[1].price).map(([id, x]) => part('gearbox', id, x, x.gMin === x.gMax ? '1 : 1 only' : `${x.gMin} to ${x.gMax} : 1, ${x.mass} kg`)).join('')}`)}
      ${fold('shaft', 'SHAFTS', ` <small>(at speed the shaft is most of your drag)</small>`, `${Object.entries(C.SHAFTS).sort((a, b) => a[1].price - b[1].price).map(([id, x]) => part('shaft', id, x, `drag ${x.shaftCd}, ${x.lenMin} to ${x.lenMax} m long`)).join('')}`)}
      ${fold('turbo', 'TURBOS AND SUPERCHARGERS', ``, `${Object.entries(C.TURBOS).sort((a, b) => a[1].price - b[1].price).map(([id, t]) => part('turbo', id, t, t.boostBar ? `${t.boostBar} bar, lag ${t.turboLag} s, wakes at ${Math.round(t.spool * 100)}% of redline` : '')).join('')}`)}
      <div class="panel"><h3>EXTRAS</h3>${Object.entries(C.EXTRAS).map(([id, x]) => part('extra', id, x, '')).join('')}</div>
    </div><div>
      <div class="panel"><input id="cname" maxlength="24" value="${c.name.replace(/"/g, '')}" style="font:inherit;background:#10121b;color:#ffe14a;border:1px solid #fff5;padding:3px;width:100%;margin-bottom:6px">
        <canvas id="cpreview" width="320" height="110" style="width:100%;image-rendering:pixelated;background:linear-gradient(#f2a13a 0 62%,#17513f 62%);border:1px solid #fff3"></canvas><div id="cstats" style="white-space:pre-wrap;color:#cfe;margin-top:6px"></div><canvas id="cdyno" style="width:100%;display:block;margin-top:6px;border:1px solid #fff3;border-radius:6px"></canvas>
        <div class="presets" style="margin:8px 0 0;gap:6px">
          <button id="cda_toggle" class="alt">START ENGINE</button>
          <button id="cda_rev" class="pk" disabled>HOLD: REV [WOT]</button>
          <button id="cda_pull" class="alt" disabled>DYNO PULL</button>
          <button id="cda_bench" class="alt">AUDIO BENCH</button>
        </div></div>
      <div class="panel"><h3>LIVERY AND DRIVER <small>(free: paint is cheap and hair is personal)</small></h3>${liveryEditor(c.livery)}</div>
      <div class="panel"><h3>CONDITION</h3>
        <div class="part"><div>Engine: ${(c.engDmg[c.engine] || 0) >= 1 ? '<b style="color:#ff2e2e">SCRAP</b>' : 'wear ' + ((c.engDmg[c.engine] || 0) * 100).toFixed(0) + '%'}<br><small>Wear carries into the next race. At 100% it lets go.</small></div><button data-act="repair" data-v="engine" ${er && c.money >= er ? '' : 'disabled'}>${er ? 'MEND ' + baht(er) : 'SOUND'}</button></div>
        <div class="part"><div>Hull: ${c.hullBroken ? '<b style="color:#ff2e2e">WRECKED</b>' : 'sound'}</div><button data-act="repair" data-v="hull" ${hr && c.money >= hr ? '' : 'disabled'}>${hr ? 'MEND ' + baht(hr) : 'SOUND'}</button></div>
        ${c.structural ? C.STRUCT_PARTS.map((p) => { const w = C.structWear(c, p), cost = C.structRepairCost(c, p), act = p === 'hull' ? 'hullwear' : p; return `<div class="part"><div>${C.STRUCT_NAMES[p]} structure: ${w >= 1 ? '<b style="color:#ff2e2e">BROKEN</b>' : w > 0.02 ? (100 - w * 100).toFixed(0) + '% of its life left' : 'sound'}${p === 'hull' ? '<br><small>Loads above 60% of a part\'s strength use it up. It carries over until mended; at 0% it breaks.</small>' : ''}</div><button data-act="repair" data-v="${act}" ${cost && c.money >= cost ? '' : 'disabled'}>${cost ? 'MEND ' + baht(cost) : p === 'hull' && c.hullBroken ? 'WRECKED' : 'SOUND'}</button></div>`; }).join('') : ''}</div>
      <div class="panel"><h3>SETUP <small>(free: the prop man likes you)</small></h3><small style="display:block;margin-bottom:6px">Ranges come from what is fitted: prop <b>${C.PROPS[c.prop].name}</b>, gearbox <b>${C.GEARBOXES[c.gearbox].name}</b>, shaft <b>${C.SHAFTS[c.shaft].name}</b>. ${c.gearbox === 'direct' ? 'Direct drive has one ratio: buy a gearbox to change it.' : ''}</small>${PARAMS.filter((p) => TUNE.includes(p[0])).map((p) => { const r = C.tuneRange(c, p[0]); return r ? [p[0], p[1], r[0], r[1], p[4], p[5]] : p; }).map(([k, label, min, max, step, unit]) => `<div class="row" title="${HINTS[k] || ''}"><label>${label}</label><input data-tune="${k}" type="range" min="${min}" max="${max}" step="${step}" value="${c.tune[k]}"><output id="t_${k}">${c.tune[k]} ${unit}</output></div>`).join('')}
        <details style="margin-top:6px"><summary style="cursor:pointer;color:#19e3ff">Tuning crib (what the simulation actually rewards)</summary><small>
          &bull; <b>Prop too small</b>: the engine sits on its redline and the driver holds it back. Add pitch first, then diameter.<br>
          &bull; <b>Prop too big</b>: the engine bogs below its torque peak, and a turbo never spools. On a big turbo it can also break the block below the redline.<br>
          &bull; <b>Shaft drag</b>: above about 45 km/h most of your drag is the shaft in the water. A small prop spun fast (gear below 1) sits shallower; a faired housing halves what is left.<br>
          &bull; <b>Engine position</b>: changes how the boat sits at rest, but under way the driver moves his own weight to cancel most of it. On an ordinary boat it is worth a few tenths over 300 m. It matters on very light, very powerful hulls, where aft weight lets the air under the bow.<br>
          &bull; <b>Shaft</b>: longer reaches the water flatter, but swings the prop further every time the boat pitches.<br>
          &bull; <b>Rough water</b> punishes light boats with no limiter. Check tomorrow's river before you spend.<br>
          &bull; TEST RUN is the same water all day, so two runs compare exactly.</small></details>
        <button data-act="test" class="alt" style="margin-top:6px;width:100%">TEST RUN ON EMPTY WATER (free, no wear booked)</button>
        <button data-act="autotune" class="alt" style="margin-top:6px;width:100%" ${c.money >= 500 && C.canRace(c) ? '' : 'disabled'}>PAY THE PROP MAN 500 ฿: he tries eighteen props on the test water and fits the quickest</button>${tuneMsg ? `<div style="color:#7dff8a;margin-top:6px"><small>${tuneMsg}</small></div>` : ''}</div>
    </div></div>`;
  }
  function crew() {
    return `<div class="panel"><h3>DRIVERS</h3><small>The driver does everything after the launch: throttle, shaft, his own weight. Paid per race, win or lose. Drivers get sharper the more they race for you.</small>${Object.entries(C.DRIVERS).map(([id, d]) =>
      `<div class="part"><div><b>${d.name}</b> <small>${d.driverMass} kg, skill ${C.driverSkill(c, id)}${C.driverSkill(c, id) > d.skill ? ' (was ' + d.skill + ')' : ''}, nerve ${d.reckless}, ${(c.xp || {})[id] || 0} race${((c.xp || {})[id] || 0) === 1 ? "" : "s"} with you</small><br><small>${d.note}</small></div><button data-act="driver" data-v="${id}" class="${c.driver === id ? 'on' : 'alt'}" ${c.driver === id ? 'disabled' : ''}>${c.driver === id ? 'DRIVING' : d.wage ? baht(d.wage) + ' / race' : 'FREE'}</button></div>`).join('')}</div>`;
  }
  function ledger() {
    return `<div class="panel"><h3>LEDGER</h3>Won ${c.wins}, lost ${c.losses}. Crews beaten ${c.beaten.filter(Boolean).length} of ${C.RIVALS.length}.<div style="margin:8px 0;white-space:pre-wrap">${c.log.slice(-16).reverse().join('\n')}</div>
      <button data-act="ferry" class="alt">WORK THE FERRY FOR A DAY (+800 ฿)</button> <button data-act="reset">START A NEW CAREER</button></div>
      <div class="panel"><h3>MOVE THIS CAREER TO ANOTHER DEVICE</h3><small>Each device keeps its own save. COPY makes a code of this career; paste a code here and LOAD to replace this device's career with it.</small><br><input id="savebox" autocomplete="off" placeholder="save code" style="width:100%;margin:6px 0"><button data-act="savecode" class="alt">COPY SAVE CODE</button> <button data-act="loadcode" class="alt">LOAD CODE</button> <span id="savemsg" style="color:#ff7a1a"></span></div>
      <div class="panel"><h3>RECORDS</h3>${(() => { const r = c.rec || { et: {}, top: 0, pitch: 0, blown: 0, wrecks: 0, purse: 0, fouls: 0 }; return `Best times: ${Object.keys(r.et).length ? Object.entries(r.et).map(([d, t]) => d + ' m in ' + t.toFixed(3) + ' s').join(', ') : 'none yet'}<br>Top speed ${r.top} km/h &middot; steepest pitch survived ${r.pitch}&deg; &middot; biggest day ${baht(r.purse)}<br>Engines destroyed ${r.blown} &middot; hulls wrecked ${r.wrecks} &middot; red lights ${r.fouls}`; })()}</div>
      <div class="panel"><h3>WHAT IS SIMULATED</h3><small>Everything on the water is computed, 240 times a second, side-on: the hull is 24 strips, each floated, lifted and dragged by the water under it; the propeller only pushes with the part of it that is in the water, and an unloaded engine revs away; the turbo lags; the block has a limit; the air under a light hull lifts it. The driver sees it all a little late and has three controls: throttle, shaft and his own weight. Nothing decides a race except that. It is a game model, not a naval architect's: no rolling, no steering, and the numbers are tuned by eye. Time of day and rain are scenery.</small></div>
      <div class="panel" style="border-color:${c.structural ? '#ff7a1a' : '#fff3'}"><h3>STRUCTURAL FAILURE <small>(on in a new career; a save from before keeps what it had)</small></h3><small>${c.structural ? '<b style="color:#ff7a1a">ON.</b>' : '<b>OFF.</b>'} With it on, hulls, shafts and propellers have a strength worked out from what they are made of and how big they are, and the race works out the loads on them: a hull can break its back or be holed on a hard landing, a drive shaft can twist off, a tail can fold, a prop can throw a blade. The same rules apply to the other boat. Damage carries over and costs money to mend. Nothing is rolled: the same race always breaks the same way. On the ladder, rival crews turn up mended each day, as they do with engines; in the championship they pay for their own mending.</small><br><button data-act="structural" class="${c.structural ? 'on' : 'alt'}" style="margin-top:6px">${c.structural ? 'SWITCH IT OFF' : 'SWITCH IT ON'}</button></div>
      <div class="panel"><h3>DETERMINISM</h3><button data-act="detcheck" class="alt" style="margin-top:2px">RUN THE DETERMINISM CHECK ON THIS DEVICE</button> <small>${detMsg || 'Four fixed races (one with structural failure on), about a second. Challenge links only replay exactly if this device computes the same races as the sender.'}</small></div>`;
  }
  let tuning = false;
  function show(t) {
    if (champ.overdue() && !busy) { busy = true; el.classList.add('on'); el.innerHTML = '<div class="top"><h1>LONG<span>/</span>TAIL</h1></div><div class="panel">The championship meeting went ahead without you. The river is racing...</div>'; setTimeout(() => { champ.catchUp(); busy = false; show(t); }, 30); return; }
    if (t) tab = t; if (bet > c.money) bet = 0;
    el.classList.add('on');
    el.innerHTML = `<div class="top"><h1>LONG<span>/</span>TAIL</h1>
      <div class="sub"><span class="chip">Day <b>${c.day}</b></span><span class="chip money"><b>${baht(c.money)}</b></span><span class="chip">"${c.name}"</span><span class="chip">${C.DRIVERS[c.driver].name} driving</span><span class="chip" data-act="tab" data-v="champ" style="cursor:pointer;border-color:#19e3ff">${champ.chip()}</span>${c.champion ? '<span class="chip gold">KING OF THE RIVER</span>' : ''}${c.cups ? `<span class="chip gold">Lantern Cups: ${c.cups}</span>` : ''}${!C.canRace(c) ? '<span class="chip" style="border-color:#ff2e2e;color:#ff8a8a">BOAT NEEDS REPAIR</span>' : ''}</div>
      <div class="presets">${[['river', 'THE RIVER'], ['champ', 'CHAMPIONSHIP'], ['workshop', 'WORKSHOP'], ['crew', 'CREW'], ['ledger', 'LEDGER']].map(([k, l]) => `<button data-act="tab" data-v="${k}" class="${tab === k ? 'pk on' : ''}">${l}</button>`).join('')}<button data-act="online" class="alt" style="margin-left:auto;border-color:#ff2e93;color:#ff8ac0">ONLINE</button><button data-act="bench" class="alt" style="margin-left:0;margin-left:auto;margin-right:6px">AUDIO BENCH</button><button data-act="sandbox" class="alt" style="margin-left:0">FREE-BUILD SANDBOX</button></div></div>
      ${tab === 'river' ? champ.banner() : ''}${{ river, workshop, crew, ledger, champ: champ.html }[tab]()}`;
    if (tab === 'workshop') paint(); if (tab === 'champ') champ.after();
  }
  function paint() { const spec = C.buildSpec(c); env.preview(document.getElementById('cpreview'), spec); document.getElementById('cstats').textContent = env.stats(spec); if (env.wireDyno) env.wireDyno('cda', () => C.buildSpec(c), () => document.getElementById('cdyno')); if (env.syncDyno) env.syncDyno(); }
  el.addEventListener('click', (e) => {
    if (tuning) return; /* the boat is out on the test water with a trial prop on it */
    if (e.target.dataset.scheme !== undefined) { liveryInput(c.livery, e.target); C.saveCareer(c); show(); return; }
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, v = b.dataset.v;
    if (a.startsWith('ch-')) { if (!champ.click(a, v)) show(); return; }
    if (a === 'tab') tab = v; else if (a === 'bet') bet = +v; else if (a === 'buy') C.buy(c, b.dataset.k, v); else if (a === 'sell') C.sell(c, b.dataset.k, v); else if (a === 'detcheck') { const got = detCheck(); detMsg = got === DET_REF ? `<span style="color:#7dff8a">MATCH: ${got}. This device computes the same races as the build PC.</span>` : `<span style="color:#ff7a1a">DIFFERENT: this device ${got}, build PC ${DET_REF}. Challenge ghosts will not replay exactly here (or the simulation has changed since the reference was recorded).</span>`; }
    else if (a === 'savecode') { const code = C.exportCareer(c), box = document.getElementById('savebox'); box.value = code; box.select(); try { navigator.clipboard.writeText(code).catch(() => {}); } catch (e2) { /* select-and-copy by hand */ } return; }
    else if (a === 'loadcode') { const got = C.importCareer(document.getElementById('savebox').value); if (!got) { document.getElementById('savemsg').textContent = 'That is not a LONG/TAIL save code.'; return; } if (!confirm('Replace the career on this device with the one in the code?')) return; c = got; } else if (a === 'repair') C.repair(c, v); else if (a === 'structural') c.structural = !c.structural; else if (a === 'driver') c.driver = v;
    else if (a === 'ferry') C.ferryDay(c); else if (a === 'reset') { if (confirm('Throw this career away and start again?')) c = C.newCareer(); }
    else if (a === 'sandbox') { ui.hide(); env.sandbox(); return; }
    else if (a === 'online') { C.saveCareer(c); env.online(); return; }
    else if (a === 'bench') { if (env.openBench) env.openBench(C.buildSpec(c)); return; }
    else if (a === 'test') { C.saveCareer(c); ui.hide(); { const nx = C.RIVALS[Math.max(0, c.beaten.findIndex((x) => !x))] || C.RIVALS[C.RIVALS.length - 1]; env.race({ structural: !!c.structural, specs: [C.buildSpec(c), C.buildSpec(c)], distance: nx.dist, chop: 1, wind: 0, seed: c.day, test: true, rival: { name: 'test' } }); } return; }
    else if (a === 'daily') { const R = C.challenger(c), cond = C.conditions(c, 99); C.saveCareer(c); ui.hide(); env.race({ structural: !!c.structural, specs: [C.buildSpec(c), R.spec], distance: R.dist, chop: cond.chop, wind: cond.wind, hour: cond.hour, seed: cond.seed, idx: -1, bet, rival: R, daily: R }); return; }
    else if (a === 'autotune') { if (c.money < 500 || !C.canRace(c)) return; const nx = C.RIVALS[Math.max(0, c.beaten.findIndex((x) => !x))] || C.RIVALS[C.RIVALS.length - 1];
      const run = () => { const sp = C.buildSpec(c), b = runHeadless({ specs: [sp, sp], distance: nx.dist, chop: 1, wind: 0, seed: c.day, playerRT: 0.2, aiRT: 0.2 }).result.boats[0]; return b.status === 'FINISHED' && b.dmg < 0.5 ? b.et : 1e9; };
      tuning = true; /* nineteen whole races: one at a time between frames, so the page keeps drawing and says how far he has got (a phone took many seconds, frozen) */
      const was = { ...c.tune }; let best = 1e9, before = 1e9, keep = was;
      const pr = C.PROPS[c.prop], r2 = (x) => Math.round(x * 100) / 100, pitches = [0, 1, 2, 3, 4, 5].map((q) => r2(0.14 + (pr.pMax - 0.14) * q / 5)), dias = [0, 1, 2].map((q) => r2(pr.dMin + (pr.dMax - pr.dMin) * q / 2));
      const jobs = [null]; for (const propPitch of pitches) for (const propDiameter of dias) jobs.push({ propPitch, propDiameter });
      const label = b.textContent; b.disabled = true; let n = 0;
      const step = () => { const btn = el.querySelector('[data-act=autotune]'); if (btn) { btn.disabled = true; btn.textContent = `The prop man is on the test water: run ${n + 1} of ${jobs.length}...`; }
        setTimeout(() => { const job = jobs[n]; c.tune = job ? { ...was, ...job } : { ...was }; const t = run(); if (!job) { before = t; best = t; } else if (t < best) { best = t; keep = { ...c.tune }; }
          if (++n < jobs.length) return step();
                c.tune = keep; c.money -= 500;
          tuneMsg = best >= 1e9 ? 'The prop man could not get this boat to the end of the course in one piece with any prop he owns. Something else is wrong with it.' : best < before ? `The prop man fitted a ${keep.propDiameter} m prop with ${keep.propPitch} m pitch: ${best.toFixed(2)} s over ${nx.dist} m on the test water${before < 1e9 ? ', was ' + before.toFixed(2) + ' s' : ''}. He only cuts the blank you own (${C.PROPS[c.prop].name}); a different blank, the gearing, the shaft and the engine position are yours to find.` : `The prop man tried eighteen props and none beat what you had (${before.toFixed(2)} s over ${nx.dist} m). He kept the 500.`;
          c.log.push(`Day ${c.day}. Paid the prop man 500 baht. ${best < before ? 'New prop fitted.' : 'No better prop found.'}`);
          tuning = false; const y = el.scrollTop; C.saveCareer(c); show(); el.scrollTop = y; void label; }, 30); };
      step(); return; }
    else if (a === 'cup') { const K = C.cup(c); if (K.stage === 'none') return; const R = K.R; C.saveCareer(c); ui.hide(); env.race({ structural: !!c.structural, specs: [C.buildSpec(c), R.spec], distance: R.dist, chop: K.cond.chop, wind: K.cond.wind, hour: K.cond.hour, seed: K.cond.seed, idx: -1, bet: 0, rival: R, daily: R }); return; }
    else if (a === 'card') { const U = C.undercard(c), A = C.RIVALS[U.a], B = C.RIVALS[U.b], st = Math.min(bet || 500, U.cap, c.money); if (U.done || st <= 0) return; U.pays = odds(U); C.saveCareer(c); ui.hide();
      env.race({ structural: !!c.structural, specs: [JSON.parse(JSON.stringify(A.spec)), JSON.parse(JSON.stringify(B.spec))], distance: U.dist, chop: U.cond.chop, wind: U.cond.wind, hour: U.cond.hour, seed: U.seed, watch: true, watchRT: U.rtA, pick: +v, stake: st, pays: U.pays, rival: { name: 'Undercard, ' + A.name + ' v ' + B.name } }); return; }
    else if (a === 'race') { const i = +v, R = C.RIVALS[i], cond = C.conditions(c, i); C.saveCareer(c); ui.hide(); env.race({ structural: !!c.structural, specs: [C.buildSpec(c), JSON.parse(JSON.stringify(R.spec))], distance: R.dist, chop: cond.chop, wind: cond.wind, hour: cond.hour, seed: cond.seed, idx: i, bet, rival: R }); return; }
    C.saveCareer(c); show();
  });
  el.addEventListener('toggle', (e) => { const k = e.target.dataset && e.target.dataset.cat; if (k) { if (e.target.open) openCats.add(k); else openCats.delete(k); } }, true);
  el.addEventListener('input', (e) => {
    if (tuning) return;
    const k = e.target.dataset.tune; if (k) { c.tune[k] = +e.target.value; document.getElementById('t_' + k).textContent = c.tune[k] + ' ' + PARAMS.find((p) => p[0] === k)[5]; C.saveCareer(c); paint(); if (env.syncDyno) env.syncDyno(); }
    else if (e.target.dataset.liv) { if (liveryInput(c.livery, e.target)) { C.saveCareer(c); paint(); } }
    else if (e.target.id === 'cname') { c.name = e.target.value.replace(/[^A-Za-z0-9 _.,!?()\-\u0E00-\u0E7F]/g, '').slice(0, 24) || 'Nameless'; C.saveCareer(c); }
  });
  return ui;
}
