import { mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { icon } from '../ih-icons.js';
import { chartSummary, deltaSpoken, deltaText, formatCount, lastMonths, PRIVACY_NOTE, updatedAgo } from '../../shared/active-students.js';
import { AUTOMATIC_NOTE, AUTOMATIC_TITLE, CLIENTS_HREF, activeErrorMessage, monthGainSpoken, monthGainText, monthGainTone } from '../lib/active-clients.js';
import { alert, button, skeleton } from './components.js';

// "Alunas ativas (clientes)": desde os ajustes de 26/11 o número é calculado dos clientes da aluna (não é mais digitado).
// Peças compartilhadas entre o Painel da aluna (cartão), a lista da mentora (célula) e o Perfil (mini-gráfico, quando há
// histórico). A mentora só vê o número; nunca clientes nem valores.

/** Variação do mês: ▲/▼/= com o texto falado para leitor de tela. Vazio quando não há mês anterior. */
export function deltaBadge(delta) {
  const text = deltaText(delta);
  if (!text) return '';
  const tone = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  return html`<span${attrs({ class: `as-delta is-${tone}`, title: deltaSpoken(delta) })}><span aria-hidden="true">${text}</span><span class="sr-only">${deltaSpoken(delta)}</span></span>`;
}

/** Mini-gráfico de 6 meses (SVG), com resumo em texto como nome acessível. `series` = lastMonths(...). */
export function activeChart(series, { width = 264, height = 96 } = {}) {
  const known = series.filter((p) => p.count !== null);
  const max = Math.max(1, ...known.map((p) => p.count));
  const slot = width / series.length;
  const barW = Math.round(slot * 0.52);
  const top = 16;
  const base = height - 22;
  const bars = series.map((p, i) => {
    const x = Number((i * slot + (slot - barW) / 2).toFixed(1));
    const cx = Number((i * slot + slot / 2).toFixed(1));
    const h = p.count === null ? 0 : Math.max(3, Math.round((p.count / max) * (base - top)));
    return html`<g>${p.count === null
        ? html`<line${attrs({ class: 'as-chart-gap', x1: String(x), x2: String(x + barW), y1: String(base - 1), y2: String(base - 1) })}></line>`
        : html`<rect${attrs({ class: i === series.length - 1 ? 'as-chart-bar is-now' : 'as-chart-bar', x: String(x), y: String(base - h), width: String(barW), height: String(h), rx: '3' })}></rect><text${attrs({ class: 'as-chart-val', x: String(cx), y: String(base - h - 4), 'text-anchor': 'middle' })}>${p.count}</text>`}
      <text${attrs({ class: 'as-chart-label', x: String(cx), y: String(height - 6), 'text-anchor': 'middle' })}>${p.label}</text></g>`;
  });
  return html`<svg class="as-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${chartSummary(series)}">${bars}</svg>`;
}

// ---------------------------------------------------------------- cartão da aluna

/** Clientes novas desde o dia 1º (Brasília): "+3 este mês", com o texto falado para leitor de tela. Vazio sem número. */
export function monthGainBadge(delta) {
  const text = monthGainText(delta);
  if (!text) return '';
  return html`<span${attrs({ class: `as-delta is-${monthGainTone(delta)}`, title: monthGainSpoken(delta) })}><span aria-hidden="true">${text}</span><span class="sr-only">${monthGainSpoken(delta)}</span></span>`;
}

function numberBlock(data, now) {
  const when = data.updatedAt ? updatedAgo(data.updatedAt, now).replace(/^Atualizado /, '') : '';
  return html`<p class="as-value"><span class="as-number">${formatCount(Number.isInteger(data.count) ? data.count : 0)}</span>${monthGainBadge(data.deltaMonth)}</p>
    <p class="as-meta"><span class="as-auto">${icon('refresh', { size: 13, stroke: 2 })}<span>Automático</span></span>${when ? html`<span class="as-sep" aria-hidden="true">·</span><span>Atualizado ${when}</span>` : ''}</p>`;
}

function privacyNote() {
  return html`<p class="as-privacy">${icon('lock', { size: 14, stroke: 2 })}<span>${PRIVACY_NOTE}</span></p>`;
}

const head = (extra = '') => html`<div class="dash-card-head"><h2 id="as-title">${AUTOMATIC_TITLE}</h2>${extra}</div>`;

function cardBody(state, now) {
  if (state.status === 'unavailable') return html``;
  if (state.status === 'loading') return html`${head()}${skeleton(3)}`;
  if (state.status === 'error') {
    return html`${head()}<div class="stack">${alert({ tone: 'danger', message: state.message })}<div class="row">${button({ label: 'Tentar de novo', variant: 'ghost', extra: { 'data-action': 'retry' } })}</div></div>`;
  }
  const data = state.data ?? {};
  const history = Array.isArray(data.history) && data.history.some((p) => Number.isInteger(p?.count)) ? data.history : null;
  return html`${head(html`<a class="as-link" href="${CLIENTS_HREF}">Ver clientes${icon('arrowRight', { size: 14 })}</a>`)}
    ${numberBlock(data, now)}
    <p class="as-explain">${AUTOMATIC_NOTE}</p>
    ${history ? html`<div class="as-chart-wrap">${activeChart(lastMonths(history, now.toISOString()))}</div>` : ''}
    ${privacyNote()}`;
}

/**
 * Cartão "Alunas ativas (clientes)" do Painel da aluna: só leitura, calculado pelo servidor a partir dos clientes dela.
 * Carrega sozinho (falha só este cartão) e tenta de novo. Devolve `dispose`.
 */
export function mountActiveCard({ host, api, now = () => new Date() }) {
  let disposed = false;
  let state = { status: 'loading' };
  let seq = 0;

  function paint() {
    mount(host, cardBody(state, now()));
  }

  async function load() {
    const mine = ++seq;
    state = { status: 'loading' };
    paint();
    try {
      const data = await api.get('/api/v1/account/active-students');
      if (disposed || mine !== seq) return;
      state = { status: 'ready', data };
    } catch (error) {
      if (disposed || mine !== seq) return;
      // 404: servidor ainda sem a rota (versão antiga): o cartão simplesmente não aparece, sem alerta de erro.
      state = error?.status === 404 ? { status: 'unavailable' } : { status: 'error', message: activeErrorMessage(error) };
    }
    host.hidden = state.status === 'unavailable';
    paint();
  }

  host.addEventListener('click', (event) => {
    if (event.target.closest('[data-action]')?.dataset.action === 'retry') load();
  });
  load();
  return () => {
    disposed = true;
  };
}
