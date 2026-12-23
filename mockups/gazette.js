// C2: THE RIVER GAZETTE — Compact local newspaper built from completed measured events.
// Deduplicated by event ID; leaves Pier audio intact; deep-links into Race, Journal, or Log.
import { esc, fmtDate } from './state.js';

export function openGazette(ctxApp) {
  const { state, openModal, closeModal, go } = ctxApp;
  const seen = new Set();
  const editions = (state.gazetteEvents || []).filter(ev => {
    if (!ev || seen.has(ev.id)) return false;
    seen.add(ev.id);
    return true;
  });
  const lead = editions[0] || {
    id: 'quiet', day: state.c.day, source: 'THE MILL PIER',
    lead: 'QUIET MORNING BELOW THE MILL',
    body: 'Water level steady. No championship heats or new records entered today.',
    participants: [], link: null,
  };
  const rest = editions.slice(1, 3);
  const archive = editions.slice(3);

  openModal(`
    <div class="gaz-paper">
      <div class="gaz-mast">
        <div>
          <div style="font-size:9.5px;letter-spacing:0.2em;color:#d6c7a8">CHAO PHRAYA · MILL PIER EDITION</div>
          <h2 style="font-family:var(--serif);font-style:normal;color:#f5ebd2;font-size:22px;margin:2px 0">THE RIVER GAZETTE</h2>
        </div>
        <button class="sm ghost" id="gzClose">CLOSE</button>
      </div>
      <div class="gaz-meta">Day ${state.c.day} · ${esc(fmtDate(state.c.day).full)} · Measured facts only — no fabricated quotes</div>

      <article class="gaz-lead">
        <div class="gaz-src">${esc(lead.source)} · DAY ${lead.day}</div>
        <h3>${esc(lead.lead)}</h3>
        <p>${esc(lead.body)}</p>
        ${lead.link ? `<button class="sm ghost" data-glink="${lead.link}">OPEN ${lead.link.toUpperCase()} →</button>` : ''}
      </article>

      ${rest.length ? `<div class="grid-2" style="gap:8px;margin-top:8px">
        ${rest.map(ev => `<article class="gaz-item">
          <div class="gaz-src">${esc(ev.source)} · DAY ${ev.day}</div>
          <b>${esc(ev.lead)}</b>
          <p>${esc(ev.body)}</p>
          ${ev.link ? `<button class="sm ghost" data-glink="${ev.link}">VIEW →</button>` : ''}
        </article>`).join('')}
      </div>` : ''}

      ${archive.length ? `<div style="margin-top:8px;border-top:1px solid #d6c7a844;padding-top:6px">
        <div class="gaz-src">ARCHIVE</div>
        ${archive.map(ev => `<div class="sec-txt" style="padding:2px 0">Day ${ev.day} · ${esc(ev.lead)}</div>`).join('')}
      </div>` : ''}
    </div>
  `);
  document.getElementById('gzClose').onclick = closeModal;
  document.querySelectorAll('[data-glink]').forEach(b => b.onclick = () => {
    const dest = b.dataset.glink;
    closeModal();
    if (dest === 'race') go('race', { view: 'bracket' });
    else if (dest === 'journal') go('journal');
    else go('journal');
  });
}
