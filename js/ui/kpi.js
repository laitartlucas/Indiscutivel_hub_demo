import { compareCaption, overviewKpis } from '../lib/commercial.js';
import { variationSentence, variationText } from '../lib/reports.js';
import { attrs, html } from '../lib/html.js';
import { icon } from '../ih-icons.js';

// Cartões de números com variação e mini-gráfico (inspirados no "Kpi Counter" e no "Sparkline" do 21st.dev, refeitos no
// design kit do Hub, sem biblioteca). O mini-gráfico é decorativo (aria-hidden): a variação tem frase própria para leitor de tela.

const SW = 64;
const SH = 24;
const PAD = 2.5;

/** Pontos do mini-gráfico (x de 0 a W, y invertido com respiro de PAD). Série toda zero = linha no chão. */
export function sparkPoints(values, W = SW, H = SH) {
  const list = values.map((v) => (Number.isFinite(v) ? v : 0));
  if (list.length < 2) return [];
  const max = Math.max(...list);
  const min = Math.min(0, ...list);
  const span = max - min || 1;
  const step = W / (list.length - 1);
  return list.map((v, i) => ({ x: Math.round(i * step * 10) / 10, y: Math.round((H - PAD - ((v - min) / span) * (H - PAD * 2)) * 10) / 10 }));
}

/** Mini-gráfico em área com o último ponto marcado; vazio sem série. `width`/`height` mudam o tamanho (sem distorcer). */
export function sparkline(values, { width: W = SW, height: H = SH } = {}) {
  const pts = sparkPoints(values, W, H);
  if (!pts.length) return '';
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
  const last = pts[pts.length - 1];
  return html`<svg class="kpi-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false">
    <path class="kpi-spark-area" d="${line} L${W} ${H} L0 ${H} Z"></path>
    <path class="kpi-spark-line" d="${line}"></path>
    <circle class="kpi-spark-dot" cx="${last.x}" cy="${last.y}" r="2.5"></circle>
  </svg>`;
}

/**
 * Selo da variação: seta e texto ("+12%", "−3 pp"). A cor diz se é boa notícia (`good` = direção boa: 'up' ou 'down'),
 * separada da direção: perder MENOS oportunidades é verde mesmo com a seta para baixo.
 */
export function deltaBadge(delta, good = 'up') {
  if (!delta) return '';
  const moved = delta.kind === 'up' || delta.kind === 'down';
  const tone = !moved ? 'neutral' : delta.kind === good ? 'good' : 'bad';
  return html`<span${attrs({ class: `kpi-delta is-${tone}` })}>${moved ? icon(delta.kind === 'up' ? 'chevronUp' : 'chevronDown', { size: 13, stroke: 2.2 }) : ''}<span aria-hidden="true">${delta.kind === 'none' ? 'sem base' : variationText(delta)}</span><span class="sr-only">${variationSentence(delta)} em relação ao período anterior</span></span>`;
}

/** Faixa de cartões do resumo comercial (Comercial › Visão geral e Relatórios › Comercial). */
export function commercialKpiStrip(overview, label) {
  const caption = compareCaption(overview);
  const kpis = overviewKpis(overview);
  const months = kpis.find((k) => k.sparkLabels)?.sparkLabels ?? [];
  return html`<section class="cc-kpis-block" aria-label="${label}">
    <div class="cc-kpis">${kpis.map(
      (k) => html`<div${attrs({ class: `cc-kpi${k.gold ? ' is-gold' : ''}`, role: 'group', 'aria-label': k.label })}>
        <span class="lead-kpi-label">${k.label}</span>
        <span class="cc-kpi-value">${k.value}</span>
        ${k.delta ? html`<span class="cc-kpi-trend">${deltaBadge(k.delta, k.good)}${sparkline(k.spark)}</span>` : ''}
        <span class="lead-kpi-note">${k.note}</span>
      </div>`,
    )}</div>
    ${caption ? html`<p class="cc-kpis-caption">${caption} O mini-gráfico mostra os últimos ${months.length} meses (${months[0]} a ${months[months.length - 1]}).</p>` : ''}
  </section>`;
}
