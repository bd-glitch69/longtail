// LONG/TAIL: the championship screens (standings, the meeting and its bracket, team pages, the record book).
import { dunked } from './sim.js';
import * as C from './career.js';
import * as CH from './champ.js';

const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const baht = (n) => Math.round(n).toLocaleString() + ' ฿', J = (x) => JSON.parse(JSON.stringify(x));
const ABBR = { W: 'W', F: 'F', SF: 'SF', QF: 'QF', PW: 'pW', PF: 'pF', PSF: 'pS', PQF: '-', OUT: 'x' };
const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

export function initChampUI(env, get, save, redraw) {
  let view = 'main', msg = '', running = false;
  const c = () => get(), ch = () => CH.ensure(get());
  const link = (id, text) => `<a data-act="ch-team" data-v="${id}" style="cursor:pointer;color:${id === CH.YOU ? '#ffe14a' : '#8eefff'};text-decoration:underline dotted">${esc(text || CH.nameOf(c(), id))}</a>`;
  const kwkg = (id) => { const sp = CH.teamSpec(c(), id); return `${Math.round(sp.engineKw * (1 + 0.85 * sp.boostBar))} kW, ${Math.round(sp.hullMass + sp.engineMass + sp.driverMass + (sp.ballast || 0))} kg`; };

  /** One line in the header of every career screen. */
  function chip() { const h = ch(); return h.cur ? `Season ${h.s}: meeting ${h.k + 1} is under way` : `Season ${h.s}, meeting ${h.k + 1} of ${CH.MEETINGS}: ${h.due <= c().day ? 'TODAY' : 'day ' + h.due}`; }
  const overdue = () => { const h = ch(); return !h.cur && c().day > h.due; };

  function table() {
    const h = ch(), rows = CH.standings(c());
    return `<div class="panel"><h3>STANDINGS <small>season ${h.s}, after ${h.k} of ${CH.MEETINGS} meetings</small></h3><table class="cht"><tr><th></th><th>Team</th><th>Boat</th><th>Pts</th><th>Meetings</th></tr>${rows.map((r, i) => `<tr${r.id === CH.YOU ? ' class="me"' : r.id === h.fav ? ' class="fav"' : ''}><td>${i + 1}</td><td>${r.id === h.fav ? '♥ ' : ''}${link(r.id)}${(CH.statsOf(c(), r.id).titles ? ' <span style="color:#ffe14a" title="titles">' + '★'.repeat(Math.min(5, CH.statsOf(c(), r.id).titles)) + '</span>' : '')}</td><td><small>${esc(CH.boatOf(c(), r.id))}, ${kwkg(r.id)}</small></td><td><b>${r.pts}</b></td><td><small>${(h.places[r.id] || []).map((p) => ABBR[p]).join(' ')}</small></td></tr>`).join('')}</table>
      <small>W won the meeting, F lost the final, SF and QF where they went out; pW pF pS the plate (for first-round losers); x did not race. Points ${Object.entries(CH.POINTS).filter(([k]) => k !== 'OUT').map(([k, v]) => ABBR[k] + ' ' + v).join(', ')}.</small></div>`;
  }
  function raceLine(r, idx, live) {
    const A = CH.nameOf(c(), r.a), B = CH.nameOf(c(), r.b), w = r.w === 0 ? r.a : r.b, x = r.x, cell = (i) => (!x ? '' : x[i][3] ? 'red light' : x[i][0] ? (+x[i][0]).toFixed(2) + ' s' : esc(String(x[i][4]).toLowerCase()));
    return `<div class="chr"><span>${r.w === 0 ? '<b>' + link(r.a, A) + '</b>' : link(r.a, A)} <small>${cell(0)}</small> v ${r.w === 1 ? '<b>' + link(r.b, B) + '</b>' : link(r.b, B)} <small>${cell(1)}</small><br><small>${esc(CH.nameOf(c(), w))} through: ${esc(r.why)}${r.up ? ' <b style="color:#ff2e93">UPSET</b>' : ''}${x && x[0][1] && x[1][1] ? `, traps ${+x[0][1]} and ${+x[1][1]} km/h` : ''}</small></span>${r.sp ? `<button data-act="ch-replay" data-v="${live ? 'cur' : 'last'}:${idx}" class="alt">WATCH</button>` : ''}</div>`;
  }
  function bracket(m, live) {
    const out = []; for (const [code, name] of Object.entries(CH.ROUND_NAMES)) { const rs = m.races.map((r, i) => [r, i]).filter(([r]) => r.rd === code); if (rs.length) out.push(`<div class="chrd">${name}</div>` + rs.map(([r, i]) => raceLine(r, i, live)).join('')); }
    return out.join('');
  }
  function meetingCard() {
    const h = ch(), cc = c();
    if (h.cur) { const m = h.cur, nx = CH.nextRace(cc);
      let ctl = '';
      if (running) ctl = `<div class="panel rival next"><div><b>RACING...</b> ${m.races.length} of 22 run${nx ? ': ' + CH.ROUND_NAMES[nx.rd].toLowerCase() : ''}</div></div>`;
      else if (nx) { const mine = nx.mine, can = CH.canStart(cc, CH.YOU);
        ctl = `<div class="panel rival next"><div><b>NEXT: ${CH.ROUND_NAMES[nx.rd]}</b>${h.fav && (nx.a === h.fav || nx.b === h.fav) ? ' <span style="color:#ff8ac0">♥ your team is racing</span>' : ''}<br>${link(nx.a)} <small>(${kwkg(nx.a)})</small> v ${link(nx.b)} <small>(${kwkg(nx.b)})</small>${mine && !can ? '<br><span style="color:#ff8a8a">Your boat cannot start. Mend it in the workshop, or give the other crew a walkover.</span>' : ''}</div>
          <span>${mine ? (can ? '<button data-act="ch-go">RACE</button>' : '<button data-act="ch-sim1">FORFEIT</button>') : '<button data-act="ch-watch" class="alt">WATCH IT</button> <button data-act="ch-sim1">RESULT</button>'}</span></div>
          <div class="presets" style="margin:6px 0"><button data-act="ch-simround" ${mine ? 'disabled' : ''}>RUN THE REST OF THE ROUND</button><button data-act="ch-simall" ${mine ? 'disabled' : ''}>${m.enter ? 'RUN ON TO MY NEXT RACE' : 'RUN THE WHOLE MEETING'}</button></div>`; }
      else ctl = `<div class="presets"><button data-act="ch-close" class="pk on">CLOSE THE MEETING: POINTS AND PRIZES</button></div>`;
      return `<div class="panel"><h3>MEETING ${m.k + 1} AT ${esc(m.info.place).toUpperCase()} <small>${+m.info.dist} m, ${esc(m.info.words)}${m.enter ? '' : '; you are watching from the bank'}</small></h3>${ctl}${bracket(m, true)}</div>`; }
    const info = CH.meetingInfo(h), days = h.due - cc.day, seeds = CH.standings(cc).map((x) => x.id), rank = seeds.indexOf(CH.YOU), opp = seeds[15 - rank], d = C.DRIVERS[cc.driver], rc = CH.running(cc);
    return `<div class="panel"><h3>NEXT MEETING <small>season ${h.s}, meeting ${h.k + 1} of ${CH.MEETINGS}</small></h3>
      <b>${esc(info.place)}</b>, ${info.dist} m. ${days > 0 ? `In ${days} day${days > 1 ? 's' : ''} (day ${h.due}).` : 'Today.'} <small>The water is not known until the day.</small><br>
      <small>Sixteen boats, knockout, seeded by the standings: you are seeded ${ordinal(rank + 1)} and would meet ${link(opp)} first. First-round losers race for the plate, so everyone gets at least two races.
      Entry ${baht(CH.ENTRY)}; your backers pay ${baht(CH.sponsorPay(h, CH.YOU, rank))} for turning up${d.wage ? `; ${esc(d.name)} wants ${baht(d.wage)} a race` : ''}. Running this boat costs ${baht(rc.meeting)} a meeting (upkeep ${baht(rc.upkeep)}, hands and haulage ${baht(rc.haul)}, mechanic ${baht(rc.mech)}) and ${baht(rc.fuel)} of ${rc.raceFuel ? 'race fuel' : 'fuel'} a race. Prizes: winner ${baht(CH.PRIZE.W)}, finalist ${baht(CH.PRIZE.F)}, semi ${baht(CH.PRIZE.SF)}, quarter ${baht(CH.PRIZE.QF)}, plate ${baht(CH.PRIZE.PW)}. The title pays ${baht(CH.TITLE_MONEY[0])}.</small>
      <div class="presets" style="margin-top:8px">${days > 0 ? `<button data-act="ch-wait">WORK THE FERRY UNTIL THE MEETING (+${baht(800 * days)})</button>` : `<button data-act="ch-enter" class="pk on" ${CH.canStart(cc, CH.YOU) && cc.money >= CH.ENTRY ? '' : 'disabled'}>ENTER YOUR BOAT</button><button data-act="ch-skip">SIT THIS ONE OUT AND WATCH</button>`}</div>
      ${days <= 0 && !CH.canStart(cc, CH.YOU) ? '<small style="color:#ff8a8a">Your boat cannot start: mend it first, or watch from the bank.</small>' : ''}${msg ? `<div style="color:#ffe14a;margin-top:6px">${msg}</div>` : ''}</div>`;
  }
  function lastMeeting() {
    const h = ch(), m = h.done[h.done.length - 1]; if (!m || h.cur) return '';
    const win = m.seeds.find((id) => m.placed[id] === 'W');
    return `<details class="panel fold"><summary>LAST MEETING: ${esc(m.info.place)}, ${+m.info.dist} m, ${esc(m.info.words)}. Won by ${esc(CH.nameOf(c(), win))}${m.mine && m.enter ? `; you: ${CH.PLACE_WORDS[m.mine.place]}` : ''}</summary><div class="unpanel">${bracket(m, false)}</div></details>`;
  }
  function calendar() { const h = ch(), rows = []; for (let k = 0; k < CH.MEETINGS; k++) { const info = CH.meetingInfo(h, k), done = h.done.find((m) => m.s === h.s && m.k === k), win = done && done.seeds.find((id) => done.placed[id] === 'W');
      rows.push(`<div class="part"><span>${k + 1}. ${esc(info.place)}, ${info.dist} m</span><span><small>${done ? 'won by ' + link(win) : k === h.k && h.cur ? 'today' : k < h.k ? 'run' : 'day ' + (h.due + 7 * (k - h.k))}</small></span></div>`); }
    return `<details class="panel fold"><summary>THE CALENDAR: season ${h.s}, ${CH.MEETINGS} meetings a week apart</summary><div class="unpanel">${rows.join('')}</div></details>`; }
  function news() { const h = ch(); return h.news.length ? `<div class="panel"><h3>RIVER GAZETTE, CHAMPIONSHIP PAGE</h3>${h.news.slice(-8).reverse().map((n) => `<div class="gaz">${esc(n)}</div>`).join('')}</div>` : ''; }
  function main() {
    return `<div class="presets" style="margin-bottom:8px"><button data-act="ch-view" data-v="main" class="pk on">THE SEASON</button><button data-act="ch-view" data-v="teams">THE TEAMS</button><button data-act="ch-view" data-v="history">RECORD BOOK</button></div>
      <div class="cols"><div>${meetingCard()}${lastMeeting()}${calendar()}${news()}</div><div>${table()}</div></div>`;
  }
  const nav = (on) => `<div class="presets" style="margin-bottom:8px">${[['main', 'THE SEASON'], ['teams', 'THE TEAMS'], ['history', 'RECORD BOOK']].map(([k, l]) => `<button data-act="ch-view" data-v="${k}" class="${on === k ? 'pk on' : ''}">${l}</button>`).join('')}</div>`;
  function teams() {
    const cc = c(), rows = CH.standings(cc);
    return nav('teams') + `<div class="panel"><h3>THE SIXTEEN</h3>${rows.map((r, i) => { const st = CH.statsOf(cc, r.id), d = r.id === CH.YOU ? null : CH.seatOf(cc, r.id), t = r.id === CH.YOU ? cc : CH.teamOf(cc.champ, r.id);
      return `<div class="part"><span><b>${i + 1}. ${link(r.id)}</b> <small>${esc(CH.boatOf(cc, r.id))}: ${esc(C.ENGINES[t.engine].name)}${t.turbo !== 'none' ? ' + ' + esc(C.TURBOS[t.turbo].name) : ''} in a ${esc(C.HULLS[t.hull].name.toLowerCase())}, ${kwkg(r.id)}</small><br><small>${d ? esc(d.creed) : 'Your boat.'} ${st.races} races, ${st.wins} won, ${st.mw} meetings, ${st.titles} title${st.titles === 1 ? '' : 's'}.</small></span><button data-act="ch-team" data-v="${r.id}">PROFILE</button></div>`; }).join('')}</div>`;
  }
  function team(id) {
    const cc = c(), h = ch(), me = id === CH.YOU, t = me ? cc : CH.teamOf(h, id), d = me ? null : CH.seatOf(cc, id), st = CH.statsOf(cc, id), sp = CH.teamSpec(cc, id), rank = CH.standings(cc).findIndex((r) => r.id === id) + 1;
    const dmg = t.engDmg[t.engine] || 0, cond = t.hullBroken ? 'the hull is wrecked' : dmg >= 1 ? 'the engine is scrap' : dmg > 0.5 ? 'the engine is badly hurt' : dmg > 0.15 ? 'the engine is tired' : 'the boat is sound';
    const extras = Object.keys(C.EXTRAS).filter((x) => t[x]).map((x) => C.EXTRAS[x].name), past = h.hist.map((s) => `S${s.s}: ${ordinal(s.table.findIndex((r) => r[0] === id) + 1)}${s.champ === id ? ' ★' : ''}`).join(', ');
    const money = me ? baht(cc.money) : t.money < 0 ? `owes the boatyard about ${baht(Math.round(-t.money / 1000) * 1000)}` : `about ${baht(Math.round(t.money / 1000) * 1000)} in the tin`;
    const pct = (a, b) => (b ? Math.round(100 * a / b) + '%' : '-');
    return nav('') + `<div class="cols"><div><div class="panel"><h3>${esc(me ? 'YOU' : d.team.toUpperCase())} <small>${ordinal(rank)} in the standings</small>${me ? '' : ` <button data-act="ch-fav" data-v="${id}" style="float:right;padding:2px 8px" class="${h.fav === id ? 'pk on' : ''}">${h.fav === id ? '♥ FOLLOWING' : '♡ FOLLOW'}</button>`}</h3>
      <canvas id="chprev" width="320" height="110" style="width:100%;image-rendering:pixelated;background:linear-gradient(#f2a13a 0 62%,#17513f 62%);border:1px solid #fff3"></canvas>
      <div><b>"${esc(sp.name)}"</b>${d ? `, driven by <b>${esc(d.driver)}</b>` : ''}</div>${d ? `<div><i>${esc(d.say)}</i></div><div style="margin:4px 0">${esc(d.creed)}</div>` : ''}
      <small>Driver: skill ${sp.skill.toFixed(2)}, nerve ${sp.reckless.toFixed(2)}${sp.reckless > 0.8 ? ' (goes on a guess: jumps the lights about one start in twelve)' : ''}, steadiness ${sp.steady.toFixed(2)}, care for engines ${sp.care.toFixed(2)}, ${sp.driverMass} kg.</small></div>
      <div class="panel"><h3>THE BOAT <small>what anyone on the bank can see</small></h3>
      ${[['Hull', C.HULLS[t.hull].name + `, ${sp.hullLength} m, ${sp.hullMass} kg`], ['Engine', C.ENGINES[t.engine].name + `, ${sp.engineKw} kW, redline ${sp.redline}`], ['Blower', C.TURBOS[t.turbo].name + (sp.boostBar ? `, +${sp.boostBar} bar` : '')], ['Shaft', C.SHAFTS[t.shaft].name], ['Gearbox', C.GEARBOXES[t.gearbox].name], ['Propeller', C.PROPS[t.prop].name], ['Extras', extras.join(', ') || 'none']].map(([k, v]) => `<div class="part"><span>${k}</span><span>${esc(v)}</span></div>`).join('')}
      <div class="part"><span>All up</span><span><b>${kwkg(id)}</b></span></div><div class="part"><span>Condition</span><span>${cond}</span></div>
      <div class="part"><span>In the shed</span><span><small>${C.KINDS.flatMap((k) => t.owned[k].filter((x) => x !== t[k] && C.TABLES[k][x].price > 0).map((x) => C.TABLES[k][x].name)).map(esc).join(', ') || 'nothing spare'}</small></span></div>
      <small>The setup (prop size, pitch, gearing, where the engine sits) is the crew's own business.</small></div></div>
      <div><div class="panel"><h3>RECORD</h3>
      ${[['This season', (h.places[id] || []).map((p) => ABBR[p]).join(' ') || 'no meetings yet'], ['Past seasons', past || 'none yet'], ...(me || !h.hist.length ? [] : [['Power, season by season', h.hist.map((s) => s.kw[id] + ' kW').join(' → ')]]), ['Titles', st.titles], ['Meetings won / finals', `${st.mw} / ${st.finals}`], ['Races won', `${st.wins} of ${st.races} (${pct(st.wins, st.races)})`], ['Did not finish', `${st.dnf} (${pct(st.dnf, st.races)})`], ['Red lights', st.red], ['Engines blown', st.blown], ['Boats wrecked', st.wrecks], ...(cc.structural ? [['Structural breakages', st.breaks]] : []),
        ['Best times', Object.entries(st.best).map(([dd, e]) => `${dd} m ${e.toFixed(2)}`).join(', ') || 'none']].map(([k, v]) => `<div class="part"><span>${k}</span><span>${v}</span></div>`).join('')}</div>
      <div class="panel"><h3>MONEY</h3><div class="part"><span>Now</span><span>${money}</span></div><div class="part"><span>Prizes and backers, all time</span><span>${baht(st.earn)}</span></div><div class="part"><span>Costs to run</span><span>${(() => { const r = CH.running(me ? c() : t); return baht(r.meeting) + ' a meeting, ' + baht(r.fuel) + ' a race'; })()}</span></div><div class="part"><span>Spent on running it, all time</span><span>${baht(st.run || 0)}</span></div>${me ? '' : `<div class="part"><span>Spent on mending</span><span>${baht(st.mend)}</span></div><div class="part"><span>Spent on parts</span><span>${baht(st.bought)}</span></div><div class="part"><span>Backers</span><span>${d.traits.backer ? baht(d.traits.backer) + ' a meeting on top of the usual' : 'only what the standings bring'}</span></div>`}</div>
      ${me ? '' : `<div class="panel"><h3>LATELY</h3>${t.log.length ? t.log.slice().reverse().map((l) => `<div class="gaz">${esc(l)}</div>`).join('') : '<small>Nothing to report.</small>'}</div>`}</div></div>`;
  }
  function history() {
    const cc = c(), h = ch(), titles = {}; for (const s of h.hist) titles[s.champ] = (titles[s.champ] || 0) + 1;
    return nav('history') + `<div class="cols"><div><div class="panel"><h3>CHAMPIONS OF THE RIVER</h3>${h.hist.length ? h.hist.slice().reverse().map((s) => `<div class="part"><span><b>Season ${s.s}: ${link(s.champ)}</b> ${s.table[0][1]} pts<br><small>then ${s.table.slice(1, 4).map((r) => esc(CH.nameOf(cc, r[0])) + ' ' + r[1]).join(', ')}. Meetings: ${s.mw.map((id) => esc(CH.nameOf(cc, id))).join(', ')}.</small><details><summary><small>the whole table</small></summary><small>${s.table.map((r, i) => `${i + 1}. ${esc(CH.nameOf(cc, r[0]))} ${r[1]}${s.kw[r[0]] ? ' (' + s.kw[r[0]] + ' kW)' : ''}`).join('<br>')}</small></details></span></div>`).join('') : '<small>Nobody yet. The first season is being raced.</small>'}</div>
      <div class="panel"><h3>TITLES</h3>${Object.entries(titles).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<div class="part"><span>${link(id)}</span><span>${'★'.repeat(n)} ${n}</span></div>`).join('') || '<small>None awarded yet.</small>'}</div></div>
      <div><div class="panel"><h3>RIVER RECORDS <small>clean runs in championship races</small></h3>${Object.entries(h.rec).map(([dd, r]) => `<div class="part"><span>${dd} m</span><span><b>${r.et.toFixed(3)} s</b> at ${r.trap} km/h, ${link(r.id)}, season ${r.s}</span></div>`).join('') || '<small>None yet.</small>'}</div>
      <div class="panel"><h3>ALL-TIME</h3><table class="cht"><tr><th>Team</th><th>Races</th><th>Won</th><th>Mtgs</th><th>DNF</th><th>Red</th><th>Blown</th><th>Wrecks</th></tr>${[...h.teams.map((t) => t.id), CH.YOU].map((id) => [id, CH.statsOf(cc, id)]).sort((a, b) => b[1].wins - a[1].wins).map(([id, s]) => `<tr${id === CH.YOU ? ' class="me"' : ''}><td>${link(id)}</td><td>${s.races}</td><td>${s.wins}</td><td>${s.mw}</td><td>${s.dnf}</td><td>${s.red}</td><td>${s.blown}</td><td>${s.wrecks}</td></tr>`).join('')}</table></div>
      ${news()}</div></div>`;
  }
  function html() { if (view.startsWith('team:')) return team(view.slice(5)); return view === 'teams' ? teams() : view === 'history' ? history() : main(); }
  function after() { if (view.startsWith('team:')) { const el = document.getElementById('chprev'); if (el) env.preview(el, CH.teamSpec(c(), view.slice(5))); } }

  function watch(m, r) { // any race of the latest meeting can be watched: the same boats, water, seed and reactions give the same race
    save(); env.hide(); env.race({ champ: 'watch', watch: true, title: `${CH.ROUND_NAMES[r.rd].toUpperCase()}: WATCH`, specs: J(r.sp), distance: m.info.dist, chop: m.info.chop, wind: m.info.wind, hour: m.info.hour, seed: r.o.seed, structural: r.o.st, dunk: dunked(r.o.v), watchRT: r.o.rt[0] === null ? undefined : r.o.rt[0], aiRT: r.o.rt[1], rival: { name: `${CH.nameOf(c(), r.a)} v ${CH.nameOf(c(), r.b)}` } });
  }
  /** Returns true when the click was handled without a redraw being wanted. */
  function click(a, v) {
    const cc = c(), h = ch(); if (running) return true; msg = '';
    if (a === 'ch-view') view = v; else if (a === 'ch-team') view = 'team:' + v;
    else if (a === 'ch-fav') h.fav = h.fav === v ? null : v;
    else if (a === 'ch-wait') { while (cc.day < h.due) C.ferryDay(cc); }
    else if (a === 'ch-enter' || a === 'ch-skip') { if (!h.cur) CH.openMeeting(cc, a === 'ch-enter'); view = 'main'; }
    else if (a === 'ch-sim1') CH.runNext(cc);
    else if (a === 'ch-simround' || a === 'ch-simall') { // a few races at a time, so the bracket fills in as the river runs them
      const rd = a === 'ch-simround' ? (CH.nextRace(cc) || {}).rd : null, more = () => { const n = CH.nextRace(cc); return n && (!rd || n.rd === rd) && !(n.mine && CH.canStart(cc, CH.YOU)); };
      const step = () => { const t0 = performance.now(); while (more() && performance.now() - t0 < 90) CH.runNext(cc); if (more()) { redraw(); setTimeout(step, 0); } else { running = false; save(); redraw(); } };
      running = true; redraw(); setTimeout(step, 0); return true; }
    else if (a === 'ch-close') { const s0 = h.s, mine = CH.finishMeeting(cc); if (mine) msg = mine.place === 'OUT' ? 'The meeting is over. You watched.' : `You ${CH.PLACE_WORDS[mine.place]}: ${mine.pts} points and ${baht(mine.prize)}.`;
      if (h.s !== s0) { const L = h.hist[h.hist.length - 1]; msg += ` <b>SEASON ${s0} IS OVER. ${esc(CH.nameOf(cc, L.champ)).toUpperCase()} ${L.champ === CH.YOU ? 'ARE' : 'IS'} CHAMPION OF THE RIVER</b> with ${L.table[0][1]} points, ahead of ${esc(CH.nameOf(cc, L.table[1][0]))} and ${esc(CH.nameOf(cc, L.table[2][0]))}. You finished ${ordinal(L.table.findIndex((r) => r[0] === CH.YOU) + 1)}. Season ${h.s} starts in a fortnight; everyone keeps their boats, their debts and their grudges.`; } }
    else if (a === 'ch-watch') { const r = CH.runNext(cc); if (r && r.rec && r.rec.sp) { watch(h.cur, r.rec); return true; } }
    else if (a === 'ch-replay') { const [w, i] = v.split(':'), m = w === 'cur' ? h.cur : h.done[h.done.length - 1], r = m && m.races[+i]; if (r && r.sp) { watch(m, r); return true; } }
    else if (a === 'ch-go') { const r = CH.runNext(cc); if (r && r.needPlayer) { const o = r.opts; save(); env.hide();
      env.race({ champ: 'me', specs: J(o.specs), distance: o.distance, chop: o.chop, wind: o.wind, hour: o.hour, seed: o.seed, structural: o.structural, aiRT: o.aiRT, rival: { name: CH.nameOf(cc, r.nx.b) } }); return true; } }
    save(); return false;
  }
  /** Your own championship race has been run in the viewer: book it and say what it meant. */
  function settle(race) {
    const cc = c(), money0 = cc.money, r = CH.runNext(cc, race), lines = [], won = r.rec.w === 0, d = C.DRIVERS[cc.driver];
    lines.push(`${CH.ROUND_NAMES[r.rec.rd]} v ${CH.nameOf(cc, r.rec.b)}: ${won ? 'through' : 'beaten'} (${r.rec.why})`); if (d.wage) lines.push(`${d.name}'s fee -${d.wage.toLocaleString()}`); lines.push(`Fuel -${CH.running(cc).fuel.toLocaleString()}`);
    if (C.wreckWater(race.boats[0])) lines.push(`The engine went into the river turning: +${(C.wreckWater(race.boats[0]) * 100).toFixed(0)}% wear.`);
    const dmg = cc.engDmg[cc.engine] || 0; if (dmg >= 1) lines.push(...['The engine is scrap until rebuilt.', C.whyBlown(race.boats[0])].filter(Boolean)); else if (dmg > 0.02) lines.push(`Engine wear ${(dmg * 100).toFixed(0)}%: it carries into your next race today unless you mend it.`); if (cc.hullBroken) lines.push('The hull is wrecked.');
    const nx = CH.nextRace(cc); lines.push(nx ? (nx.a === CH.YOU || nx.b === CH.YOU ? `Next for you: ${CH.ROUND_NAMES[nx.rd].toLowerCase()}.` : 'The meeting goes on.') : 'That was the last race of the meeting.');
    save(); view = 'main'; return { won, delta: cc.money - money0, lines };
  }
  /** A meeting whose day has passed is run without you. */
  function catchUp() { let n = 0; while (overdue() && n < 3) { CH.simMeeting(c(), false); n++; } if (n) { msg = `${n > 1 ? n + ' meetings were' : 'A meeting was'} held while you were busy elsewhere. You did not race.`; save(); } return n; }
  /** A line for the front page of the career. */
  function banner() { const h = ch(), cc = c(), rows = CH.standings(cc), me = rows.findIndex((r) => r.id === CH.YOU) + 1, info = CH.meetingInfo(h), days = h.due - cc.day, champ = h.hist.length ? h.hist[h.hist.length - 1].champ : null;
    return `<div class="panel rival next" style="margin-bottom:12px"><div><b>THE CHAMPIONSHIP</b> <small>season ${h.s}, meeting ${h.k + 1} of ${CH.MEETINGS}</small><br>${h.cur ? 'A meeting is under way at ' + esc(h.cur.info.place) + '.' : `${esc(info.place)}, ${info.dist} m, ${days > 0 ? 'in ' + days + ' day' + (days > 1 ? 's' : '') : 'TODAY'}.`} You are ${ordinal(me)} of 16; ${esc(CH.nameOf(cc, rows[0].id))} lead${rows[0].id === CH.YOU ? '' : 's'}${champ ? '; reigning champion ' + esc(CH.nameOf(cc, champ)) : ''}.${h.fav ? ' ♥ ' + esc(CH.nameOf(cc, h.fav)) + ' ' + ordinal(rows.findIndex((r) => r.id === h.fav) + 1) + '.' : ''}<br><small>The meetings go ahead whether you turn up or not.</small></div><button data-act="tab" data-v="champ">${days <= 0 || h.cur ? 'GO TO THE MEETING' : 'CHAMPIONSHIP'}</button></div>`; }
  return { html, after, click, settle, chip, overdue, catchUp, banner, open: () => { view = 'main'; } };
}
