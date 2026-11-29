import { attrs, html } from '../lib/html.js';

// Rosca com o total no centro (inspirada no "Donut Chart" do 21st.dev, refeita em SVG no design kit do Hub): ao passar o
// mouse ou focar um item da legenda, o centro mostra o valor e a parte daquele item. A legenda é uma lista de verdade (leitor
// de tela lê nomes, números e porcentagens nela); o desenho é decorativo.

const R = 52;
const C = 2 * Math.PI * R;
const GAP = 1.2; // respiro entre as fatias (em unidades do traço)

const nf = new Intl.NumberFormat('pt-BR');

/** Fatias: parte do total (%) e onde cada uma começa no círculo. Itens com zero ficam fora do desenho, mas na legenda. */
export function donutSlices(items) {
  const total = items.reduce((n, it) => n + Math.max(0, Number(it.value) || 0), 0);
  let offset = 0;
  return items.map((it, i) => {
    const value = Math.max(0, Number(it.value) || 0);
    const share = total === 0 ? 0 : value / total;
    const len = share * C;
    const slice = { ...it, i, value, pct: Math.round(share * 1000) / 10, dash: Math.max(0, len - (share < 1 ? GAP : 0)), offset };
    offset += len;
    return slice;
  });
}

/** `items`: [{ label, value, text? }]; `unit`: palavra do total ("leads", "alunas"). */
export function donut({ id, items, unit, caption }) {
  const slices = donutSlices(items);
  const total = slices.reduce((n, s) => n + s.value, 0);
  const pctText = (p) => `${String(p).replace('.', ',')}%`;
  return html`<div class="dn" data-donut="${id}" data-total="${nf.format(total)}" data-unit="${unit}">
    <div class="dn-figure">
      <svg class="dn-svg" viewBox="0 0 140 140" aria-hidden="true" focusable="false">
        <circle class="dn-track" cx="70" cy="70" r="${R}"></circle>
        ${slices.filter((s) => s.value > 0).map(
          (s) => html`<circle${attrs({ class: `dn-slice dn-c${(s.i % 7) + 1}`, cx: '70', cy: '70', r: String(R), 'stroke-dasharray': `${s.dash.toFixed(2)} ${C.toFixed(2)}`, 'stroke-dashoffset': String((-s.offset).toFixed(2)), transform: 'rotate(-90 70 70)', 'data-i': String(s.i) })}></circle>`,
        )}
      </svg>
      <div class="dn-center" aria-hidden="true"><strong class="dn-center-value">${nf.format(total)}</strong><span class="dn-center-label">${unit}</span></div>
    </div>
    <ul class="dn-legend" aria-label="${caption}">${slices.map(
      (s) => html`<li${attrs({ class: 'dn-item', tabindex: '0', 'data-i': String(s.i), 'data-value': s.text ?? nf.format(s.value), 'data-pct': pctText(s.pct), 'data-label': s.label })}>
        <span${attrs({ class: `dn-swatch dn-c${(s.i % 7) + 1}` })} aria-hidden="true"></span>
        <span class="dn-name">${s.label}</span>
        <span class="dn-num">${s.text ?? nf.format(s.value)}</span>
        <span class="dn-pct">${pctText(s.pct)}</span>
      </li>`,
    )}</ul>
  </div>`;
}

/** Liga o destaque das roscas dentro de `root` (delegado). Devolve a limpeza. */
export function bindDonuts(root) {
  const set = (box, item) => {
    const value = box.querySelector('.dn-center-value');
    const label = box.querySelector('.dn-center-label');
    for (const el of box.querySelectorAll('.dn-slice, .dn-item')) el.classList.toggle('is-dim', !!item && el.dataset.i !== item.dataset.i);
    for (const el of box.querySelectorAll('.dn-item')) el.classList.toggle('is-on', !!item && el === item);
    if (item) {
      value.textContent = item.dataset.pct;
      label.textContent = item.dataset.label;
    } else {
      value.textContent = box.dataset.total;
      label.textContent = box.dataset.unit;
    }
  };
  const itemFor = (box, target) => {
    const i = target.closest('[data-i]')?.dataset.i;
    return i === undefined ? null : box.querySelector(`.dn-item[data-i="${i}"]`);
  };
  const onOver = (event) => {
    const box = event.target.closest?.('.dn');
    if (box && root.contains(box)) set(box, itemFor(box, event.target));
  };
  const onOut = (event) => {
    const box = event.target.closest?.('.dn');
    if (box && !box.contains(event.relatedTarget)) set(box, null);
  };
  const onFocus = (event) => {
    const box = event.target.closest?.('.dn');
    if (box && event.target.classList?.contains('dn-item')) set(box, event.target);
  };
  const onBlur = (event) => {
    const box = event.target.closest?.('.dn');
    if (box && !box.contains(event.relatedTarget)) set(box, null);
  };
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('focusout', onBlur);
  return () => {
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    root.removeEventListener('focusin', onFocus);
    root.removeEventListener('focusout', onBlur);
  };
}
