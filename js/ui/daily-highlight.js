// Aviso do dia (Fase 3): modal animado no Painel da aluna, no primeiro acesso do dia, com os desafios e avisos importantes
// que a mentora escolheu destacar. Inspirado no "Animated Modal" (Aceternity, 21st.dev), refeito com <dialog> nativo:
// foco preso, Esc fecha, o fundo escurece. Ao fechar (ou abrir um item), o dia fica marcado como visto no servidor.
// "Vamos lá" leva à tela do primeiro aviso que tem link (ex.: o check-in); "Agora não" só fecha.
import { html } from '../lib/html.js';
import { mount } from '../lib/dom.js';
import { icon } from '../ih-icons.js';
import { dailyTitle, highlightIcon } from '../lib/daily-highlight.js';
import { tzOffsetMinutes } from '../lib/tasks.js';
import { lockScroll, unlockScroll } from './scroll-lock.js';

const BASE = '/api/v1/notifications/daily-highlight';
const safeLink = (link) => (typeof link === 'string' && /^#\/[\w\-/?=&%.]*$/.test(link) ? link : null);

/**
 * Busca o aviso do dia e, se houver, abre o modal. Devolve uma função que fecha (para a tela que sai).
 * Falha em silêncio: o aviso é um extra e nunca atrapalha o Painel.
 */
export function showDailyHighlight(api, { isActive = () => true } = {}) {
  let dialog = null;
  const tz = tzOffsetMinutes();
  api
    .get(`${BASE}?tzOffset=${tz}`)
    .then((data) => {
      if (!isActive() || !data?.show || !Array.isArray(data.items) || data.items.length === 0) return;
      dialog = open(data.items, () => api.post(`${BASE}/seen`, { tzOffset: tz }).catch(() => {}));
    })
    .catch(() => {});
  return () => dialog?.close();
}

function open(items, markSeen) {
  const opener = document.activeElement;
  const target = items.map((item) => safeLink(item.link)).find(Boolean) ?? null;
  const dialog = document.createElement('dialog');
  dialog.className = 'daily-dialog';
  dialog.setAttribute('aria-labelledby', 'daily-title');
  dialog.setAttribute('aria-describedby', 'daily-sub');
  mount(
    dialog,
    html`<div class="daily-hero">
        <span class="daily-kicker">${icon('sparkle', { size: 14, stroke: 2 })} Seu dia na mentoria</span>
        <h2 class="daily-title" id="daily-title">${dailyTitle(items)}</h2>
        <p class="daily-sub" id="daily-sub">Separamos o que a sua mentora quer que você veja hoje.</p>
      </div>
      <ul class="daily-list">
        ${items.map((item) => {
          const link = safeLink(item.link);
          const inner = html`<span class="daily-item-icon" aria-hidden="true">${icon(highlightIcon(item.kind), { size: 18, stroke: 1.9 })}</span>
            <span class="daily-item-text"><span class="daily-item-title">${item.title}</span>${item.body ? html`<span class="daily-item-body">${item.body}</span>` : ''}</span>`;
          return html`<li class="daily-item">${link ? html`<a class="daily-link" href="${link}" data-daily-link>${inner}</a>` : html`<div class="daily-link">${inner}</div>`}</li>`;
        })}
      </ul>
      <div class="daily-actions">${target ? html`<button type="button" class="btn btn-ghost" data-daily-close>Agora não</button>` : ''}<button type="button" class="btn btn-primary" data-daily-go>Vamos lá</button></div>`,
  );
  let seen = false;
  const finish = () => {
    if (seen) return;
    seen = true;
    markSeen();
  };
  dialog.querySelector('[data-daily-close]')?.addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-daily-go]').addEventListener('click', () => {
    dialog.close();
    if (target) window.location.hash = target.slice(1);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-daily-link]')) {
      finish();
      dialog.close();
    } else if (event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    finish();
    dialog.remove();
    unlockScroll();
    if (opener instanceof HTMLElement && document.contains(opener)) opener.focus({ preventScroll: true });
  });
  document.body.append(dialog);
  lockScroll();
  dialog.showModal();
  dialog.querySelector('[data-daily-go]').focus();
  return dialog;
}
