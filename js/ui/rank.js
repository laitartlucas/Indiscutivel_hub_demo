import { attrs, html } from '../lib/html.js';

// Ranking com medalhas e barra proporcional (inspirado no "Leaderboard Table" e no "Rank Bars" do 21st.dev, refeito no design
// kit do Hub): as três primeiras ganham medalha (ouro, prata, bronze) e cada linha tem uma barra do tamanho do seu valor em
// relação à primeira, para a diferença entre as posições ficar visível. A lista é ordenada (<ol>): a posição é lida.

const MEDALS = ['Ouro', 'Prata', 'Bronze'];

/** Largura (%) de cada barra em relação ao maior valor; mínimo 3% para quem tem algo. */
export function rankWidths(values) {
  const max = Math.max(0, ...values);
  return values.map((v) => (max === 0 || v <= 0 ? 0 : Math.max(3, Math.round((v / max) * 100))));
}

/**
 * `rows`: [{ href, name, avatar (SafeHtml), sub, value (número), valueText, valueSr? }] já na ordem.
 * `label`: nome da lista para leitor de tela.
 */
export function rankList({ rows, label }) {
  const widths = rankWidths(rows.map((r) => r.value));
  return html`<ol class="rk" aria-label="${label}">${rows.map(
    (r, i) => html`<li${attrs({ class: `rk-row${i === 0 ? ' is-first' : ''}` })}><a class="rk-link" href="${r.href}">
      ${i < 3 ? html`<span${attrs({ class: `rk-medal rk-medal-${i + 1}`, title: `${MEDALS[i]}` })} aria-hidden="true">${i + 1}</span>` : html`<span class="rk-pos" aria-hidden="true">${i + 1}</span>`}
      <span class="rk-avatar" aria-hidden="true">${r.avatar}</span>
      <span class="rk-main">
        <span class="rk-top"><span class="rk-name"><span class="sr-only">${i + 1}º lugar: </span>${r.name}</span><strong class="rk-value">${r.valueText}${r.valueSr ? html`<span class="sr-only"> ${r.valueSr}</span>` : ''}</strong></span>
        <span class="rk-sub">${r.sub}</span>
        <span class="rk-track" aria-hidden="true"><span class="rk-fill" data-w="${widths[i]}"></span></span>
      </span>
    </a></li>`,
  )}</ol>`;
}
