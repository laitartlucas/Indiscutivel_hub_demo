import { attrs, html } from '../lib/html.js';

// Gráfico de área com o valor ao passar o dedo/mouse ou com as setas do teclado (inspirado no "Active Users Area Chart" e no
// "Area Chart Analytics Card" do 21st.dev, refeito em SVG no design kit do Hub, sem biblioteca). Quem usa leitor de tela lê a
// tabela que acompanha o gráfico (cada tela monta a sua); aqui o SVG é decorativo.

const W = 640;
const H = 200;
const TOP = 14;
const BOTTOM = 6;

/** Coordenadas dos pontos no viewBox (x espalhado de ponta a ponta; y do zero no chão até o maior valor no topo). */
export function areaPoints(values, scaleMax = null) {
  const list = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const max = scaleMax ?? Math.max(0, ...list);
  const step = list.length > 1 ? W / (list.length - 1) : 0;
  return list.map((v, i) => ({
    x: list.length > 1 ? Math.round(i * step * 10) / 10 : W / 2,
    y: Math.round((H - BOTTOM - (max === 0 ? 0 : (v / max) * (H - TOP - BOTTOM))) * 10) / 10,
  }));
}

/** Curva suave (cúbica com tangentes horizontais), que nunca passa do valor real como uma spline livre passaria. */
function smoothPath(pts) {
  if (pts.length === 1) return `M0 ${pts[0].y} L${W} ${pts[0].y}`;
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const mid = Math.round(((a.x + b.x) / 2) * 10) / 10;
    d += ` C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`;
  }
  return d;
}

/**
 * `points`: [{ label, value, text, value2?, text2? }] na ordem do tempo; o último é o período atual (ponto dourado).
 * Com `value2`, uma segunda linha (dourada, sem área) na MESMA escala, com os nomes de `names` na dica (ex.: Contratado e
 * Recebido, como o "Total Sales Chart" do 21st.dev). `summary`: [{ label, value }] acima do gráfico. `name`: o que o gráfico
 * mede (rótulo do foco pelo teclado).
 */
export function areaChart({ id, points, summary = [], name, names = null, ownScale2 = false }) {
  const two = points.some((p) => p.value2 !== undefined);
  // `ownScale2`: a segunda linha tem a própria escala (medidas de natureza diferente, como XP e metas); a dica mostra os números.
  const scale = Math.max(0, ...points.flatMap((p) => [Number(p.value) || 0, two && !ownScale2 ? Number(p.value2) || 0 : 0]));
  const pts = areaPoints(points.map((p) => p.value), scale);
  const pts2 = two ? areaPoints(points.map((p) => p.value2), ownScale2 ? null : scale) : null;
  const line = smoothPath(pts);
  const last = pts[pts.length - 1];
  return html`<div class="ac">
    ${summary.length ? html`<dl class="ac-summary">${summary.map((s) => html`<div class="ac-stat"><dt>${s.label}</dt><dd>${s.value}</dd></div>`)}</dl>` : ''}
    <div${attrs({ class: 'ac-plot', tabindex: '0', role: 'group', 'aria-label': `${name}: use as setas para ver cada ponto`, 'data-points': JSON.stringify(points.map((p, i) => ({ l: p.label, t: two && names ? `${names[0]}: ${p.text}` : p.text, t2: two ? `${names?.[1] ?? ''}: ${p.text2}` : undefined, x: pts[i].x, y: pts[i].y, y2: pts2?.[i].y }))) })}>
      <svg class="ac-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">
        <defs><linearGradient id="${id}-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="ac-stop-top"></stop><stop offset="100%" class="ac-stop-bottom"></stop></linearGradient></defs>
        <g class="ac-grid">${[TOP, (H - BOTTOM + TOP) / 2, H - BOTTOM].map((y) => html`<line x1="0" y1="${y}" x2="${W}" y2="${y}"></line>`)}</g>
        <path class="ac-area" fill="url(#${id}-fill)" d="${line} L${pts.length === 1 ? W : last.x} ${H - BOTTOM} L${pts.length === 1 ? 0 : pts[0].x} ${H - BOTTOM} Z"></path>
        <path class="ac-line" d="${line}"></path>
        ${pts2 ? html`<path class="ac-line ac-line-2" d="${smoothPath(pts2)}"></path>` : ''}
        <line class="ac-guide" x1="0" y1="${TOP}" x2="0" y2="${H - BOTTOM}" hidden></line>
        <circle class="ac-hover" r="5" cx="0" cy="0" hidden></circle>
        ${pts2 ? html`<circle class="ac-hover ac-hover-2" r="5" cx="0" cy="0" hidden></circle><circle class="ac-last ac-last-2" r="5" cx="${pts2[pts2.length - 1].x}" cy="${pts2[pts2.length - 1].y}"></circle>` : ''}
        <circle class="ac-last" r="5" cx="${last.x}" cy="${last.y}"></circle>
      </svg>
      <div class="ac-tip" hidden><span class="ac-tip-label"></span><strong class="ac-tip-value"></strong>${pts2 ? html`<strong class="ac-tip-value ac-tip-value-2"></strong>` : ''}</div>
    </div>
    <ol${attrs({ class: 'ac-axis', 'data-dense': points.length > 8 ? 'true' : false })} aria-hidden="true">${points.map(
      (p, i) => html`<li${attrs({ class: i === points.length - 1 ? 'is-current' : false, 'data-l': String(Math.round((pts[i].x / W) * 1000) / 10) })}>${p.label}</li>`,
    )}</ol>
  </div>`;
}


/** Põe a dica acima do ponto sem sair da caixa do gráfico (e abaixo dele quando não cabe em cima). Pela CSSOM: o CSP não aceita style="". */
export function placeTip(plot, tip, xPct, yPct) {
  const plotW = plot.clientWidth;
  const plotH = plot.clientHeight;
  const tipW = tip.offsetWidth;
  const tipH = tip.offsetHeight;
  const x = Math.min(plotW - tipW / 2, Math.max(tipW / 2, (xPct / 100) * plotW));
  const y = (yPct / 100) * plotH;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
  tip.classList.toggle('is-below', y - tipH - 12 < -8);
}

/**
 * Liga o "valor ao passar" de todos os gráficos que aparecerem dentro de `root` (delegado: vale para gráficos remontados).
 * Devolve a limpeza.
 */
export function bindAreaCharts(root) {
  const dataOf = (plot) => {
    try {
      return JSON.parse(plot.dataset.points ?? '[]');
    } catch {
      return [];
    }
  };
  const show = (plot, index) => {
    const data = dataOf(plot);
    const p = data[index];
    if (!p) return;
    plot.dataset.index = String(index);
    const guide = plot.querySelector('.ac-guide');
    const dot = plot.querySelector('.ac-hover:not(.ac-hover-2)');
    const dot2 = plot.querySelector('.ac-hover-2');
    if (dot2 && p.y2 !== undefined) {
      dot2.setAttribute('cx', String(p.x));
      dot2.setAttribute('cy', String(p.y2));
      dot2.removeAttribute('hidden');
    }
    guide.setAttribute('x1', String(p.x));
    guide.setAttribute('x2', String(p.x));
    dot.setAttribute('cx', String(p.x));
    dot.setAttribute('cy', String(p.y));
    guide.removeAttribute('hidden');
    dot.removeAttribute('hidden');
    const tip = plot.querySelector('.ac-tip');
    tip.querySelector('.ac-tip-label').textContent = p.l;
    tip.querySelector('.ac-tip-value').textContent = p.t;
    const second = tip.querySelector('.ac-tip-value-2');
    if (second) second.textContent = p.t2 ?? '';
    tip.hidden = false;
    placeTip(plot, tip, (p.x / W) * 100, (Math.min(p.y, p.y2 ?? p.y) / H) * 100);
  };
  const hide = (plot) => {
    plot.querySelector('.ac-guide')?.setAttribute('hidden', '');
    for (const dot of plot.querySelectorAll('.ac-hover')) dot.setAttribute('hidden', '');
    const tip = plot.querySelector('.ac-tip');
    if (tip) tip.hidden = true;
    delete plot.dataset.index;
  };
  const indexAt = (plot, clientX) => {
    const n = dataOf(plot).length;
    const box = plot.getBoundingClientRect();
    if (n < 2 || box.width === 0) return 0;
    return Math.min(n - 1, Math.max(0, Math.round(((clientX - box.left) / box.width) * (n - 1))));
  };
  const onMove = (event) => {
    const plot = event.target.closest?.('.ac-plot');
    if (plot && root.contains(plot)) show(plot, indexAt(plot, event.clientX));
  };
  const onLeave = (event) => {
    const plot = event.target.closest?.('.ac-plot');
    if (plot && !plot.contains(event.relatedTarget)) hide(plot);
  };
  const onKey = (event) => {
    const plot = event.target.closest?.('.ac-plot');
    if (!plot || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const n = dataOf(plot).length;
    const current = plot.dataset.index === undefined ? n - 1 : Number(plot.dataset.index);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : current + (event.key === 'ArrowRight' ? 1 : -1);
    show(plot, Math.min(n - 1, Math.max(0, next)));
  };
  const onFocus = (event) => {
    const plot = event.target.closest?.('.ac-plot');
    if (plot && event.target === plot) show(plot, dataOf(plot).length - 1);
  };
  const onBlur = (event) => {
    const plot = event.target.closest?.('.ac-plot');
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
