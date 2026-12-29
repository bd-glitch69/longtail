// THE HULL SHOP: a hull, a shaft and a propeller made to measure, on one bench, for free-build and for the career's workshop. What a design is, what it weighs and what it costs: src/hullwork.js.
// It works on its own copy. The boat hears of it once, when you have it built. It gives figures and no opinion: whether she stays in one piece is the river's business.
import * as H from '../src/hullwork.js';
import { buildBoat, dunk } from '../src/sim.js';
import { initStruct, peakPropTorque } from '../src/struct.js';
import { Moored } from '../src/wake.js';
import { Tank } from './benchui.js';
import { copyText } from './slips.js';
import { baht, esc } from './state.js';

const TABS = [['hull', 'SIZE'], ['shape', 'SHAPE'], ['build', 'BUILD'], ['load', 'WEIGHT'], ['shaft', 'SHAFT'], ['prop', 'PROP']], KINDS = ['hull', 'shaft', 'prop'], copy = (o) => JSON.parse(JSON.stringify(o)), WORK = { hull: 'hullWork', shaft: 'shaftWork', prop: 'propWork' };
/** Which part a tab is about. */
const partOf = (tab) => (tab === 'shaft' || tab === 'prop' ? tab : 'hull');
let F = null;

/** o: { spec: the boat as she is, shop: null or { money, price(kind, work), stop } }. acts: { set({ hull, shaft, prop: codes of what is new }, enginePos, load: where the driver and the sand are), quiet(), app }. */
export function openHullShop(o, acts) {
  if (F) return; if (acts.quiet) acts.quiet();
  F = { o, acts, tab: 'hull', d: Object.fromEntries(KINDS.map((k) => [k, H.read(k, o.spec[WORK[k]]) || H.like(k, o.spec)])), touched: {}, pos: o.spec.enginePos, load: H.loadOf(o.spec), back: [], tank: new Tank(), sure: false, timer: 0 }; F.was = look(o.spec);
  const el = F.el = document.createElement('div'); el.className = 'fab hsh'; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'The hull shop');
  el.innerHTML = `<div class="fab-top"><b class="fab-title">HULL SHOP</b><span class="mut sec-txt fab-eng">${esc(o.spec.name.replace(/ \*$/, ''))}</span><span class="fab-acts"><button class="mini ghost" data-h="undo" title="Take back the last thing you did">UNDO</button><button class="mini alt" data-h="daft" title="A hull nobody asked for">GO STUPID</button><button class="sm ghost" data-h="leave">LEAVE</button><button class="sm pk" data-h="fit"></button></span></div>
    <div class="fab-main"><div class="fab-see"><div class="fab-pic"><canvas id="hsPic" width="320" height="110"></canvas><div class="fab-tip sec-txt" id="hsTip"></div></div>
      <div class="fab-nums"><canvas id="hsCut"></canvas><div id="fabStats"></div></div></div>
      <div class="fab-side"><div class="seg fab-tabs">${TABS.map(([k, l]) => `<button class="seg-btn" data-htab="${k}">${l}</button>`).join('')}</div><div class="fab-body" id="hsBody"></div></div></div>`;
  document.body.appendChild(el); el.focus({ preventScroll: true });
  for (const k of ['keydown', 'keyup']) el.addEventListener(k, (e) => { e.stopPropagation(); if (k === 'keydown' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.target.type !== 'text') { e.preventDefault(); undo(); } });
  el.addEventListener('click', press); el.addEventListener('input', slide); el.addEventListener('change', () => { if (F) F.held = null; }); worked(); panel();
  const paint = () => { if (!F || !F.el.isConnected) return; F.tank.paint(F.el.querySelector('#hsPic'), F.spec); }; paint(); F.timer = setInterval(paint, 50);
}
export const hullShopOpen = () => !!F;
export function closeHullShop() { if (!F) return; clearInterval(F.timer); F.el.remove(); F = null; }

const code = (k) => H.write(k, F.d[k]), fresh = () => KINDS.filter((k) => F.touched[k] && code(k) !== F.o.spec[WORK[k]]);
function mark() { F.back.push(copy({ d: F.d, touched: F.touched, pos: F.pos, load: F.load })); if (F.back.length > 80) F.back.shift(); }
function undo() { const b = F.back.pop(); if (!b) return; Object.assign(F, b); worked(); panel(); }

/** What a boat's hull, shaft and blades can stand, and how she sits, in figures. */
function look(s) {
  const b = buildBoat(s, 0), st = initStruct(b); let floats = 0; for (let i = 0; i < b.sb.length; i++) floats += 1000 * b.sb[i] * b.ds * dunk(b, i, b.fb) * 0.72;
  const m = new Moored(buildBoat(s, 0)).b, c = Math.cos(m.th), n = Math.sin(m.th); let dry = 9; for (let i = 0; i < m.sx.length; i++) { const lx = m.sx[i] - m.cgx, ly = m.sy[i] - m.cgy; dry = Math.min(dry, b.fb + (m.y + n * lx + c * ly)); }
  return { lift: 100 * (b.vt ? b.vk : 1), slap: 100 * (b.vt ? b.vk * b.vs : 1), mid: 100 * (b.cgx / b.L + 0.5), nose: m.th * 180 / Math.PI, tip: b.I, hull: s.hullMass, all: s.hullMass + s.engineMass + s.driverMass + (s.ballast || 0), floats, dry: floats < b.M ? 0 : Math.max(0, dry * 100), bend: st.Mcap / 1000, skin: st.pcap / 1000, twist: st.Tcap / 1000, pull: peakPropTorque(s, b.Tpk) / 1000, tail: st.Bcap / 1000, cd: s.shaftCd, blade: st.bladeCap / 1000, spin: s.propInertia || 0.02, st, b, m };
}
function worked() {
  const s = F.spec = copy(F.o.spec); for (const k of KINDS) if (F.touched[k]) H.onto(s, k, code(k)); s.enginePos = F.pos; H.loadOnto(s, F.load); F.now = look(s); F.sure = false; stats(); cut(); F.el.querySelector('[data-h=undo]').disabled = !F.back.length;
  const p = partOf(F.tab), made = F.touched[p] || F.o.spec[WORK[p]] ? H.make(p, F.d[p]) : null; F.el.querySelector('#hsTip').innerHTML = made ? `<b class="yel">${esc(made.name)}.</b> ${esc(made.note.replace('Made to measure. ', '').replace('Made to measure, u', 'U'))}` : `This is the ${p === 'prop' ? 'propeller' : p} on her now. Move anything and it is a new one, made to measure.`;
}
function stats() {
  const a = F.now, b = F.was, row = (l, x, y, u, p, good) => { const d = +(x - y).toFixed(p); return `<div><small>${l}</small><b>${p ? x.toFixed(p) : Math.round(x).toLocaleString()}${u}</b><i class="${!d ? 'mut' : good === 0 ? 'cy' : d * good > 0 ? 'good' : 'ora'}">${d ? (d > 0 ? '+' : '−') + (p ? Math.abs(d).toFixed(p) : Math.round(Math.abs(d)).toLocaleString()) : '–'}</i></div>`; };
  const boat = row('Whole boat', a.all, b.all, ' kg', 0, -1);
  F.el.querySelector('#fabStats').innerHTML = F.tab === 'shaft' ? row('Stands a twist of', a.twist, b.twist, ' kN·m', 1, 1) + row('Engine twists it', a.pull, b.pull, ' kN·m', 1, 0) + row('Tube stands', a.tail, b.tail, ' kN·m', 1, 1) + row('Drag', a.cd, b.cd, ' Cd', 2, -1) + boat
    : F.tab === 'prop' ? row('Each blade stands', a.blade, b.blade, ' kN', 1, 1) + row('Flywheel effect', a.spin, b.spin, '', 3, 0) + boat
      : F.tab === 'shape' ? row('Hull', a.hull, b.hull, ' kg', 0, -1) + row('Floats up to', a.floats, b.floats, ' kg', 0, 1) + row('Side showing', a.dry, b.dry, ' cm', 0, 1) + row('Nose at rest', a.nose, b.nose, '°', 1, 0) + row('Lift vs flat', a.lift, b.lift, '%', 0, 1) + row('Slap vs flat', a.slap, b.slap, '%', 0, -1)
      : F.tab === 'load' ? boat + row('Side showing', a.dry, b.dry, ' cm', 0, 1) + row('Balance point', a.mid, b.mid, '%', 0, 0) + row('Nose at rest', a.nose, b.nose, '°', 1, 0) + row('Slow to tip', a.tip, b.tip, ' kg·m²', 0, 0)
      : row('Hull', a.hull, b.hull, ' kg', 0, -1) + boat + row('Floats up to', a.floats, b.floats, ' kg', 0, 1) + row('Side showing', a.dry, b.dry, ' cm', 0, 1) + row('Stands a bend of', a.bend, b.bend, ' kN·m', 1, 1) + row('Bottom stands', a.skin, b.skin, ' kPa', 0, 1);
  bill();
}
function bill() {
  const { o } = F, list = fresh(), due = o.shop ? list.reduce((n, k) => n + o.shop.price(k, code(k)), 0) : 0, moved = Math.abs(F.pos - o.spec.enginePos) > 1e-9 || JSON.stringify(H.loadOf(F.load)) !== JSON.stringify(H.loadOf(o.spec)), fit = F.el.querySelector('[data-h=fit]'), short = o.shop ? due - o.shop.money : 0, stop = o.shop && list.includes('hull') ? o.shop.stop : '';
  fit.disabled = (!list.length && !moved) || short > 0 || !!stop; fit.textContent = !list.length && !moved ? 'ON THE BOAT' : stop ? 'MEND THE WRECK FIRST' : short > 0 ? `${baht(short)} SHORT` : !o.shop || !list.length ? 'FIT IT' : F.sure ? `SURE? ${baht(due)}` : due ? `BUILD IT · ${baht(due)}` : 'FIT IT · FREE'; F.due = due;
  const e = F.el.querySelector('#hsBill'); if (e) e.innerHTML = billHtml();
}
function billHtml() {
  const list = fresh(); if (!F.o.shop) return '<div class="mut sec-txt fab-note">Free-build: nothing costs anything here.</div>'; if (!list.length) return '<div class="mut sec-txt fab-note">Made once, for you: you pay for the material, the hours, the drawing and any mould. Nothing is spent until you press BUILD IT.</div>';
  return `<div class="fab-note">${list.map((k) => `<div class="row-between"><span class="mut sec-txt">${esc(H.make(k, F.d[k]).name)}</span><b class="yel">${F.o.shop.price(k, code(k)) ? baht(F.o.shop.price(k, code(k))) : 'yours already'}</b></div>`).join('')}<div class="row-between"><span class="mut sec-txt">Your wallet</span><b>${baht(F.o.shop.money)}</b></div></div>`;
}

// ---- the drawing beside the figures: a cut through what you are working on, to scale
function cut() {
  const cv = F.el.querySelector('#hsCut'), r = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth || 260, H0 = cv.clientHeight || 100; cv.width = W * r; cv.height = H0 * r; const c = cv.getContext('2d'), v = (k, x) => H.value(k, F.d[k], x), s = F.spec; c.scale(r, r); c.clearRect(0, 0, W, H0); c.font = '10px ui-monospace, Menlo, Consolas, monospace'; c.lineJoin = 'round';
  const say = (t, x, y, al = 'left', col = '#9ca2b8') => { c.fillStyle = col; c.textAlign = al; c.fillText(t, x, y); };
  if (F.tab === 'shaft') { const tx = phone() ? 0.5 : 0.56, R = (s.tubeD || 0.05) / 2, k = (s.tubeK || 0.84), z = Math.min((H0 / 2 - 6) / 0.09, W * 0.2 / 0.09), x = W * 0.3, y = H0 / 2; c.fillStyle = '#5c6679'; c.beginPath(); c.arc(x, y, Math.max(4, R * z), 0, 6.3); c.fill(); c.fillStyle = '#0c0f19'; c.beginPath(); c.arc(x, y, R * k * z, 0, 6.3); c.fill(); c.fillStyle = '#ffe14a'; c.beginPath(); c.arc(x, y, Math.max(2, (s.coreD || 0.022) / 2 * z), 0, 6.3); c.fill(); say(`shaft ${((s.coreD || 0.022) * 1000).toFixed(0)} mm`, W * tx, H0 / 2 - 6, 'left', '#ffe14a'); say(`tube ${(R * 2000).toFixed(0)} mm`, W * tx, H0 / 2 + 10); return; }
  if (F.tab === 'prop') { const tx = phone() ? 0.5 : 0.6, n = s.propBlades || 3, D = s.propDiameter, z = Math.min((H0 - 10) / 0.5, W * 0.5 / 0.5), x = W * 0.3, y = H0 / 2; c.fillStyle = '#c9a227'; for (let i = 0; i < n; i++) { c.save(); c.translate(x, y); c.rotate(i * 2 * Math.PI / n); const w = 1.37 * D / n * z * 0.5; c.beginPath(); c.moveTo(-w * 0.35, 0); c.quadraticCurveTo(-w * 1.5, -D * z * 0.36, 0, -D * z / 2); c.quadraticCurveTo(w * 1.1, -D * z * 0.3, w * 0.35, 0); c.fill(); c.restore(); } c.fillStyle = '#5c6679'; c.beginPath(); c.arc(x, y, Math.max(3, D * z * 0.09), 0, 6.3); c.fill(); say(`cut to ${(D * 100).toFixed(0)} cm`, W * tx, H0 / 2 - 6, 'left', '#ffe14a'); say(`root ${((s.propTf || 0.06) * D * 1000).toFixed(0)} mm`, W * tx, H0 / 2 + 10); return; }
  if (F.tab === 'shape' || F.tab === 'load') { plans(c, W, H0, say); return; }
  const B = s.beam, h = F.now.b.fb, t = F.now.st.skinT, z = Math.min((W - 84) / Math.max(1.1, B), (H0 - 24) / Math.max(0.6, h)), x0 = W / 2 - B * z / 2, y1 = H0 - 14, wl = y1 - Math.max(0, h - F.now.dry / 100) * z; c.fillStyle = '#1c4f55'; c.fillRect(0, wl, W, H0 - wl); const vd = F.now.b.vd * z, tub = () => { c.beginPath(); c.moveTo(x0, y1 - h * z); c.lineTo(x0, y1 - vd); c.lineTo(x0 + B * z / 2, y1); c.lineTo(x0 + B * z, y1 - vd); c.lineTo(x0 + B * z, y1 - h * z); }; c.fillStyle = '#0c0f19'; tub(); c.fill();
  c.strokeStyle = (s.livery && s.livery.hull) || '#c98a5a'; c.lineWidth = Math.max(1.4, Math.min(9, t * 1000 * 0.22)); tub(); c.stroke(); say(`${B.toFixed(2)} m`, W / 2, H0 - 3, 'center', '#dfe6ee'); say(`${(h * 100).toFixed(0)} cm`, x0 - 7, y1 - h * z / 2, 'right', '#dfe6ee'); say(`${(t * 1000).toFixed(1)} mm`, x0 + B * z + 7, y1 - h * z / 2, 'left', '#ffe14a');
}

/** Her outline from the side, stretched upwards three times so that a few centimetres can be seen, and under it her bottom from above. Both from the numbers the race reads. */
function plans(c, W, H0, say) {
  const b = F.now.b, m = F.now.m, s = F.spec, L = b.L, col = (s.livery && s.livery.hull) || '#c98a5a', z = (W - 16) / L, X = (x) => 8 + (x + L / 2) * z, top = b.keelY(1) + b.fb, zy = Math.min(z * 3, (H0 * 0.62 - 6) / (top + 0.1)), yk = H0 * 0.62, Y = (y) => yk - y * zy, N = 40;
  { const cs = Math.cos(m.th), sn = Math.sin(m.th), at = (x) => m.cgy - (m.y + sn * (x - m.cgx)) / cs; c.fillStyle = '#1c4f55'; c.beginPath(); c.moveTo(0, yk + 3); c.lineTo(0, Y(at(-L / 2))); c.lineTo(W, Y(at(L / 2))); c.lineTo(W, yk + 3); c.fill(); }
  c.beginPath(); for (let i = 0; i <= N; i++) c.lineTo(X(-L / 2 + i / N * L), Y(b.keelY(i / N))); for (let i = N; i >= 0; i--) c.lineTo(X(-L / 2 + i / N * L), Y(b.keelY(i / N) + b.fb)); c.closePath(); c.fillStyle = col; c.globalAlpha = 0.45; c.fill(); c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = 1.5; c.stroke();
  const zb = Math.min(z, (H0 * 0.38 - 20) / s.beam), y0 = H0 * 0.66 + (H0 * 0.34 - 12) / 2; c.beginPath(); b.sb.forEach((w, i) => c.lineTo(X(b.sx[i] - (i ? 0 : b.ds / 2)), y0 - w * zb / 2)); c.lineTo(X(L / 2), y0); for (let i = b.sb.length - 1; i >= 0; i--) c.lineTo(X(b.sx[i] - (i ? 0 : b.ds / 2)), y0 + b.sb[i] * zb / 2); c.closePath(); c.globalAlpha = 0.45; c.fill(); c.globalAlpha = 1; c.stroke();
  const dot = (x, y, r, k, t) => { c.fillStyle = k; for (const q of [Y(y), y0]) { c.beginPath(); c.arc(X(x), q, r, 0, 6.3); c.fill(); } if (t) say(t, X(x), Y(y) - r - 3, 'center', k); };
  if (F.tab === 'load') { dot(b.xe, 0.35, 5, '#ffe14a', 'engine'); const near = phone() && Math.abs(b.xd0 - b.xe) * z < 37; dot(b.xd0, 0.35 + b.up, 4, '#ff7ab8', near ? '' : 'driver'); if (near) say('driver', X(b.xd0) + 8, Y(0.35 + b.up) + 4, 'left', '#ff7ab8'); if (b.mb) dot(b.xb, b.yb, Math.min(7, 2 + b.mb / 40), '#e3cf9a', b.mb > 0 && Math.abs(b.xb - b.xe) * z > 34 && Math.abs(b.xb - b.xd0) * z > 34 ? 'sand' : ''); c.strokeStyle = '#19e3ff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(X(b.cgx), Y(b.fb + 0.05)); c.lineTo(X(b.cgx), y0 + 8); c.stroke(); say('balance', X(b.cgx), H0 - 2, 'center', '#19e3ff'); }
  else say(W < 200 ? 'side ×3 · from above' : 'side, three times as tall · bottom, from above', W / 2, H0 - 2, 'center');
}

// ---- the controls
const phone = () => document.documentElement.classList.contains('phone');
const block = (l, h, n = '') => `<div class="fab-blk"><div class="part-head h1">${l} <span class="mut">${n}</span></div>${h}</div>`, chips = (h) => `<div class="eb-chips">${h}</div>`;
const dial = (kind, k) => `<label class="fab-dial"><span>${H.DIALS[kind][k].name}</span><input type="range" min="0" max="${H.DIALS[kind][k].max}" step="1" value="${F.d[kind][k]}" data-hd="${kind}:${k}" aria-label="${H.DIALS[kind][k].name}"><b id="hv_${kind}_${k}">${H.worded(kind, F.d[kind], k)}</b></label>`;
const pickOf = (kind, k, names) => chips(names.map((n, i) => `<button class="mini eb-chip ${F.d[kind][k] === i ? 'pk on' : 'ghost'}" data-hp="${kind}:${k}:${i}" aria-pressed="${F.d[kind][k] === i}">${esc(n)}</button>`).join('')), note = (t) => `<div class="mut sec-txt fab-note">${t}</div>`;
function panel() {
  if (!F) return; const body = F.el.querySelector('#hsBody'), at = body.scrollTop, kept = body.dataset.tab === F.tab; F.el.querySelectorAll('[data-htab]').forEach((b) => b.classList.toggle('on', b.dataset.htab === F.tab)); let h = '';
  if (F.tab === 'hull') h = block('HOW BIG', ['len', 'beam', 'side'].map((k) => dial('hull', k)).join(''))
    + note('Long hulls keep their nose down. Wide ones float more and meet more air. High sides let a heavy engine ride in her without the river coming in, and the wind finds them.');
  else if (F.tab === 'shape') h = block('HER BOTTOM', ['vee', 'rock'].map((k) => dial('hull', k)).join('')) + block('HER ENDS', ['nose', 'tran'].map((k) => dial('hull', k)).join(''))
    + note('A V lands softer and lifts less than a flat bottom, and drags more of itself through the water. Rocker curves the bottom up towards the stern, so she turns her nose up more easily; a hook does the opposite. A bow that rises more climbs over waves and catches more air. A wide stern carries a heavy engine; a narrow one lets it sink.');
  else if (F.tab === 'load') { const S = seatMax(), one = (k, max) => { const D = H.LOAD[k], v = F.load[k] === undefined ? D.usual : F.load[k]; return `<label class="fab-dial"><span>${D.name}</span><input type="range" min="${D.min}" max="${max || D.max}" step="${D.step}" value="${v}" data-hl="${k}" aria-label="${D.name}"><b id="hl_${k}">${D.say(Math.min(v, max || D.max))}</b></label>`; };
    h = block('ENGINE', `<label class="fab-dial"><span>From the stern</span><input type="range" min="0.04" max="0.8" step="0.01" value="${F.pos}" data-hpos aria-label="Where the engine sits"><b id="hsPos">${Math.round(F.pos * 100)}%</b></label>`) + block('DRIVER', one('seatAt', S)) + block('SAND', one('ballast') + one('ballastAt')) + note('Moving weight about is free, and so is sand. The engine takes the shaft with it. Weight forward holds the nose down; weight anywhere has to be pushed along.'); }
  else if (F.tab === 'build') h = block('MADE OF', pickOf('hull', 'mat', H.TIMBER.map((t) => t[1].name)) + note(esc(H.TIMBER[F.d.hull.mat][1].note))) + block('HOW STRONG', dial('hull', 'skin') + `<div class="sec-txt mut" style="padding:6px 0 4px">Ribs</div>${pickOf('hull', 'ribs', H.RIBS.map((r) => r[0]))}`) + note('A thicker skin stands more bending and more slamming. Closer ribs hold up the bottom. All of it weighs something.');
  else if (F.tab === 'shaft') h = block('STEEL', pickOf('shaft', 'mat', H.STEELS.map((m) => m[0]))) + block('HOW THICK', ['core', 'wall', 'long'].map((k) => dial('shaft', k)).join('')) + block('WHAT THE WATER SEES', pickOf('shaft', 'fair', H.FAIR.map((f) => f[0]))) + note(`A thick shaft carries more engine, weighs more and drags more. Set at ${F.spec.shaftLength.toFixed(1)} m now; its length is one of your set-up settings.`);
  else h = block('METAL', pickOf('prop', 'mat', H.BRONZES.map((m) => m[0]))) + block('BLADES', ['blades', 'thick'].map((k) => dial('prop', k)).join('')) + block('WHAT IT CAN BE CUT TO', ['big', 'pitch'].map((k) => dial('prop', k)).join('')) + note(`Cut to ${(F.spec.propDiameter * 100).toFixed(0)} cm and ${F.spec.propPitch.toFixed(2)} m of pitch now. Size and pitch are set-up settings; this decides how far they go.`);
  const k = partOf(F.tab), due = `<div id="hsBill">${billHtml()}</div>`; h = (phone() ? h + due : due + h) + /* on a phone the bill grows under the sliders, not over them: the price is on the button as well */ block('SEND IT TO SOMEBODY', `<div class="fab-row"><input type="text" id="hsCode" placeholder="A code from a friend" spellcheck="false" autocomplete="off"><button class="mini ghost" data-h="paste">USE</button><button class="mini alt" data-h="copy">COPY THIS ${k.toUpperCase()}</button></div>`);
  body.innerHTML = h; body.dataset.tab = F.tab; body.scrollTop = kept ? at : 0;
}
/** As far forward as she has room for him. */
const seatMax = () => { const b = F.now.b; return Math.max(1.5, Math.min(H.LOAD.seatAt.max, Math.floor((b.L / 2 - 1.6 - b.xe) * 4) / 4)); };
function press(e) {
  const b = e.target.closest('button'); if (!b || !F) return; const D = b.dataset;
  if (D.htab) { F.tab = D.htab; worked(); panel(); return; }
  if (D.hp) { const [kind, k, i] = D.hp.split(':'); mark(); if (kind === 'hull' && k === 'mat') { F.d.hull.mat = +i; } else F.d[kind][k] = +i; F.touched[kind] = true; worked(); panel(); return; }
  const a = D.h; if (a === 'undo') undo(); else if (a === 'leave') closeHullShop(); else if (a === 'daft') { mark(); F.d.hull = H.daft(Math.random); F.touched.hull = true; if (!['hull', 'shape', 'build'].includes(F.tab)) F.tab = 'hull'; worked(); panel(); }
  else if (a === 'copy') { const k = partOf(F.tab); copyText(code(k), F.acts.app, 'Copied. It works on anybody\'s bench.'); }
  else if (a === 'paste') { const t = F.el.querySelector('#hsCode').value.trim().toUpperCase(), k = KINDS.find((q) => H.read(q, t)); if (!k) { F.el.querySelector('#hsTip').innerHTML = '<span class="ora">That is not one of ours. A hull starts with H1 or H2, a shaft with S1, a propeller with P1.</span>'; return; } mark(); F.d[k] = H.read(k, t); F.touched[k] = true; F.tab = k; worked(); panel(); }
  else if (a === 'fit') { if (F.o.shop && F.due > 0 && !F.sure) { F.sure = true; bill(); return; } const w = Object.fromEntries(fresh().map((k) => [k, code(k)])), acts = F.acts, pos = F.pos, load = H.loadOf(F.load); closeHullShop(); acts.set(w, pos, load); }
}
function slide(e) {
  const t = e.target, D = t.dataset; if (!F || (!D.hd && !D.hl && D.hpos === undefined)) return; if (F.held !== t) { mark(); F.held = t; }
  if (D.hd) { const [kind, k] = D.hd.split(':'); F.d[kind][k] = +t.value; F.touched[kind] = true; F.el.querySelector(`#hv_${kind}_${k}`).textContent = H.worded(kind, F.d[kind], k); } else if (D.hl) { F.load[D.hl] = +(+t.value).toFixed(2); F.el.querySelector(`#hl_${D.hl}`).textContent = H.LOAD[D.hl].say(F.load[D.hl]); } else { F.pos = +(+t.value).toFixed(2); F.el.querySelector('#hsPos').textContent = Math.round(F.pos * 100) + '%'; } worked();
}
