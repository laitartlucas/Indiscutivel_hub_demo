import { html } from '../lib/html.js';

// Funil em área contínua (inspirado no "Conversion Funnel Area Chart" do 21st.dev, refeito em SVG no design kit do Hub): a
// largura de cada etapa é a quantidade que chegou nela, então a queda entre etapas aparece como um estreitamento. Os números
// ficam em texto, numa lista ordenada (o leitor de tela lê a lista; o desenho é decorativo).

const W = 600;
const H = 150;
const MIN = 6; // altura mínima, para uma etapa com poucos ainda aparecer

/** Contorno superior (y) de cada etapa, centrado na altura; a 1ª etapa ocupa a altura toda. */
export function funnelHeights(counts) {
  const first = Math.max(0, counts[0] ?? 0);
  return counts.map((c) => (first === 0 || c <= 0 ? 0 : Math.max(MIN, Math.round((c / first) * H * 10) / 10)));
}

function funnelPath(heights) {
  const n = heights.length;
  const step = W / n;
  const flat = step * 0.55;
  const top = heights.map((h) => (H - h) / 2);
  const bottom = heights.map((h) => (H + h) / 2);
  let d = `M0 ${top[0]}`;
  for (let i = 0; i < n; i++) {
    const x0 = i * step;
    d += ` L${x0 + flat} ${top[i]}`;
    if (i < n - 1) {
      const x1 = (i + 1) * step;
      const mid = (x0 + flat + x1) / 2;
      d += ` C${mid} ${top[i]} ${mid} ${top[i + 1]} ${x1} ${top[i + 1]}`;
    } else d += ` L${W} ${top[i]}`;
  }
  d += ` L${W} ${bottom[n - 1]}`;
  for (let i = n - 1; i >= 0; i--) {
    const x0 = i * step;
    if (i < n - 1) {
      const x1 = (i + 1) * step;
      const mid = (x0 + flat + x1) / 2;
      d += ` L${x1} ${bottom[i + 1]} C${mid} ${bottom[i + 1]} ${mid} ${bottom[i]} ${x0 + flat} ${bottom[i]}`;
    } else d += ` L${x0 + flat} ${bottom[i]}`;
  }
  return `${d} L0 ${bottom[0]} Z`;
}

/** `stages`: [{ label, countText, note }] na ordem; `counts`: números para o desenho. */
export function funnelChart({ id, stages, counts, caption }) {
  const heights = funnelHeights(counts);
  const step = W / stages.length;
  return html`<div class="fn">
    <ol class="fn-stages" aria-label="${caption}">${stages.map(
      (s) => html`<li class="fn-stage"><span class="fn-name">${s.label}</span><strong class="fn-count">${s.countText}</strong>${s.note ? html`<span class="fn-note">${s.note}</span>` : ''}</li>`,
    )}</ol>
    <svg class="fn-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs><linearGradient id="${id}-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" class="fn-stop-a"></stop><stop offset="100%" class="fn-stop-b"></stop></linearGradient></defs>
      <path class="fn-area" fill="url(#${id}-g)" d="${funnelPath(heights)}"></path>
      ${stages.slice(1).map((_, i) => html`<line class="fn-sep" x1="${(i + 1) * step}" y1="0" x2="${(i + 1) * step}" y2="${H}"></line>`)}
    </svg>
  </div>`;
}
