import { attrs, html } from '../lib/html.js';

// Linha do tempo agrupada por dia (inspirada no "Activity Timeline" do 21st.dev, refeita no design kit do Hub): "Hoje",
// "Ontem" ou a data, e em cada grupo os acontecimentos com a hora, presos a um trilho vertical.

const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** "Hoje", "Ontem" ou "12 de nov." no fuso do navegador. `now` entra para os testes. */
export function dayHeading(date, now = new Date()) {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const key = dayKey(date);
  if (key === today) return 'Hoje';
  if (key === yesterday) return 'Ontem';
  return dayFmt.format(date).replace('.', '');
}

/** Agrupa `items` ({ at, ... }) por dia local, mais recentes primeiro, mantendo a ordem dentro do dia. */
export function groupByDay(items, now = new Date()) {
  const groups = [];
  const sorted = [...items].filter((it) => !Number.isNaN(new Date(it.at).getTime())).sort((a, b) => new Date(b.at) - new Date(a.at));
  for (const it of sorted) {
    const date = new Date(it.at);
    const key = dayKey(date);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(it);
    else groups.push({ key, heading: dayHeading(date, now), items: [it] });
  }
  return groups;
}

/** `items`: [{ at, title (SafeHtml|texto), sub, tone? }]. */
export function timeline({ items, label }) {
  const groups = groupByDay(items);
  return html`<div class="tl" role="list" aria-label="${label}">${groups.map(
    (g) => html`<div class="tl-group" role="listitem">
      <p class="tl-day">${g.heading}</p>
      <ul class="tl-items">${g.items.map(
        (it) => html`<li class="tl-item"><span${attrs({ class: `tl-dot${it.tone ? ` is-${it.tone}` : ''}` })} aria-hidden="true"></span>
          <span class="tl-main"><span class="tl-title">${it.title}</span>${it.sub ? html`<span class="tl-sub">${it.sub}</span>` : ''}</span>
          <time class="tl-time" datetime="${new Date(it.at).toISOString()}">${timeFmt.format(new Date(it.at))}</time></li>`,
      )}</ul>
    </div>`,
  )}</div>`;
}
