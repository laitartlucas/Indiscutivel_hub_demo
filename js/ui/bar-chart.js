import { attrs, html } from '../lib/html.js';
import { placeTip } from './area-chart.js';

// Barras com o valor ao passar o dedo/mouse ou com as setas do teclado (mesmo comportamento do gráfico de área): uma ou duas
// séries lado a lado e, opcional, uma marca de meta em cada coluna. SVG desenhado pelo Hub (sem biblioteca); as alturas são
// atributos do SVG, então não dependem de applySizes. Quem usa leitor de tela lê a tabela que cada tela já monta.

const W = 640;
const H = 180;
const TOP = 10;

/**
 * Geometria das colunas: `points` [{ values: [n, n?], target? }]. Todas as séries e metas na mesma escala (o maior valor
 * vira o topo). Devolve x/largura/altura de cada barra e o y da meta.
 */
export function barGeometry(points, seriesCount) {
  const n = points.length;
  const max = Math.max(0, ...points.flatMap((p) => [...p.values.map((v) => Number(v) || 0), Number(p.target) || 0]));
  const slot = n ? W / n : W;
  const groupW = Math.min(slot * 0.62, seriesCount === 2 ? 56 : 40);
  const barW = seriesCount === 2 ? groupW / 2 - 1.5 : groupW;
  const usable = H - TOP;
  const h = (v) => (max === 0 || !(v > 0) ? 0 : Math.max(2, Math.round((v / max) * usable * 10) / 10));
  return points.map((p, i) => {
    const center = slot * i + slot / 2;
    const left = center - groupW / 2;
    const bars = p.values.slice(0, seriesCount).map((v, s) => {
      const height = h(Number(v) || 0);
      return { x: Math.round((left + s * (barW + 3)) * 10) / 10, w: Math.round(barW * 10) / 10, y: Math.round((H - height) * 10) / 10, h: height };
    });
    const target = Number(p.target) > 0 ? Math.round((H - h(Number(p.target))) * 10) / 10 : null;
    return { center: Math.round(center * 10) / 10, left: Math.round((left - 4) * 10) / 10, width: Math.round((groupW + 8) * 10) / 10, bars, target, top: Math.min(...bars.map((b) => b.y), target ?? H) };
  });
}

/**
 * `points`: [{ label, values: [n, n?], tip: [texto, texto?], target?, current? }]; `series`: [{ name, tone }] (tone: 'green' |
 * 'gold' | 'wine' | 'muted'); `name`: o que o gráfico mede (rótulo do foco pelo teclado); `compact`: altura menor.
 */
export function barChart({ points, series, name, compact = false, summary = [] }) {
  const geo = barGeometry(points, series.length);
  return html`<div${attrs({ class: `bc${compact ? ' bc--compact' : ''}` })}>
    ${summary.length ? html`<dl class="ac-summary">${summary.map((s) => html`<div class="ac-stat"><dt>${s.label}</dt><dd>${s.value}</dd></div>`)}</dl>` : ''}
    <div${attrs({ class: 'bc-plot', tabindex: '0', role: 'group', 'aria-label': `${name}: use as setas para ver cada coluna`, 'data-points': JSON.stringify(points.map((p, i) => ({ l: p.label, t: p.tip, c: geo[i].center, y: geo[i].top }))) })}>
      <svg class="bc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <g class="ac-grid">${[TOP, (H + TOP) / 2, H].map((y) => html`<line x1="0" y1="${y}" x2="${W}" y2="${y}"></line>`)}</g>
        ${geo.map(
          (g, i) => html`<g${attrs({ class: `bc-col${points[i].current ? ' is-current' : ''}`, 'data-i': String(i) })}>
            <rect class="bc-hit" x="${g.left}" y="0" width="${g.width}" height="${H}"></rect>
            ${g.bars.map((b, s) => html`<rect${attrs({ class: `bc-bar is-${series[s]?.tone ?? 'green'}`, x: String(b.x), y: String(b.y), width: String(b.w), height: String(b.h), rx: '3' })}></rect>`)}
            ${g.target !== null ? html`<line class="bc-target" x1="${g.left + 2}" x2="${g.left + g.width - 2}" y1="${g.target}" y2="${g.target}"></line>` : ''}
          </g>`,
        )}
      </svg>
      <div class="ac-tip" hidden><span class="ac-tip-label"></span><strong class="ac-tip-value"></strong>${series.length > 1 || points.some((p) => p.tip?.length > 1) ? html`<strong class="ac-tip-value ac-tip-value-2"></strong>` : ''}</div>
    </div>
    <ol${attrs({ class: 'bc-axis', 'data-n': String(points.length), 'data-dense': points.length > 8 ? 'true' : false })} aria-hidden="true">${points.map((p) => html`<li${attrs({ class: p.current ? 'is-current' : false })}>${p.label}</li>`)}</ol>
  </div>`;
}

/** Liga a dica das barras dentro de `root` (delegado). Devolve a limpeza. */
export function bindBarCharts(root) {
  const dataOf = (plot) => {
    try {
      return JSON.parse(plot.dataset.points ?? '[]');
    } catch {
      return [];
    }
  };
  const show = (plot, index) => {
    const p = dataOf(plot)[index];
    if (!p) return;
    plot.dataset.index = String(index);
    for (const col of plot.querySelectorAll('.bc-col')) col.classList.toggle('is-active', col.dataset.i === String(index));
    plot.classList.add('is-hovering');
    const tip = plot.querySelector('.ac-tip');
    tip.querySelector('.ac-tip-label').textContent = p.l;
    tip.querySelector('.ac-tip-value').textContent = p.t?.[0] ?? '';
    const second = tip.querySelector('.ac-tip-value-2');
    if (second) {
      second.textContent = p.t?.[1] ?? '';
      second.hidden = !p.t?.[1];
    }
    tip.hidden = false;
    placeTip(plot, tip, (p.c / W) * 100, (p.y / H) * 100);
  };
  const hide = (plot) => {
    for (const col of plot.querySelectorAll('.bc-col.is-active')) col.classList.remove('is-active');
    plot.classList.remove('is-hovering');
    const tip = plot.querySelector('.ac-tip');
    if (tip) tip.hidden = true;
    delete plot.dataset.index;
  };
  const onMove = (event) => {
    const plot = event.target.closest?.('.bc-plot');
    if (!plot || !root.contains(plot)) return;
    const n = dataOf(plot).length;
    const box = plot.getBoundingClientRect();
    if (!n || box.width === 0) return;
    show(plot, Math.min(n - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * n))));
  };
  const onLeave = (event) => {
    const plot = event.target.closest?.('.bc-plot');
    if (plot && !plot.contains(event.relatedTarget)) hide(plot);
  };
  const onKey = (event) => {
    const plot = event.target.closest?.('.bc-plot');
    if (!plot || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const n = dataOf(plot).length;
    const current = plot.dataset.index === undefined ? n - 1 : Number(plot.dataset.index);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : current + (event.key === 'ArrowRight' ? 1 : -1);
    show(plot, Math.min(n - 1, Math.max(0, next)));
  };
  const onFocus = (event) => {
    const plot = event.target.closest?.('.bc-plot');
    if (plot && event.target === plot) show(plot, dataOf(plot).length - 1);
  };
  const onBlur = (event) => {
    const plot = event.target.closest?.('.bc-plot');
    if (plot && event.target === plot) hide(plot);
  };
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerout', onLeave);
  root.addEventListener('keydown', onKey);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('focusout', onBlur);
  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerout', onLeave);
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('focusin', onFocus);
    root.removeEventListener('focusout', onBlur);
  };
}
