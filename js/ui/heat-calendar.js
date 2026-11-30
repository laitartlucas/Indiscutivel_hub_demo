// Interação do mapa de Constância (como o "Heat Calendar" do 21st.dev): passar o mouse (ou focar com o teclado) mostra o dia e
// o XP; clicar em um dia e depois em outro seleciona o intervalo e mostra o total dele (dias, dias com XP e XP). As setas
// andam pelo mapa (←/→ um dia, ↑/↓ uma semana... no mapa, cada coluna é uma semana) e Enter/Espaço marca o intervalo.

const nf = new Intl.NumberFormat('pt-BR');
const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

const dayText = (iso) => dayFmt.format(new Date(`${iso}T00:00:00Z`)).replace('.', '');
const longText = (iso) => longFmt.format(new Date(`${iso}T00:00:00Z`));
const xpText = (n) => `${nf.format(n)} XP`;

/** Resumo de um intervalo de dias [{ date, xp }] (inclusive), na ordem do mapa. */
export function rangeSummary(cells, a, b) {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const inside = cells.filter((c) => c.date >= from && c.date <= to && !c.future);
  return { from, to, days: inside.length, active: inside.filter((c) => c.xp > 0).length, xp: inside.reduce((n, c) => n + c.xp, 0) };
}

export function rangeText(r) {
  const span = r.from === r.to ? dayText(r.from) : `${dayText(r.from)} a ${dayText(r.to)}`;
  return `${span}: ${r.days} ${r.days === 1 ? 'dia' : 'dias'}, ${r.active} com XP, ${xpText(r.xp)}.`;
}

/** Liga o mapa dentro de `root`. Devolve a limpeza. */
export function bindHeatCalendar(root) {
  let anchor = null;
  const cellsOf = (heat) => [...heat.querySelectorAll('.heat-cell[data-date]')];
  const dataOf = (cell) => ({ date: cell.dataset.date, xp: Number(cell.dataset.xp) || 0, future: cell.classList.contains('is-future') });

  const tipFor = (heat) => heat.closest('.heat-wrap')?.querySelector('.heat-tip');
  const showTip = (cell) => {
    const heat = cell.closest('.heat');
    const tip = tipFor(heat);
    if (!tip) return;
    const d = dataOf(cell);
    tip.querySelector('.heat-tip-day').textContent = longText(d.date);
    tip.querySelector('.heat-tip-xp').textContent = d.future ? 'ainda não chegou' : d.xp > 0 ? xpText(d.xp) : 'sem XP';
    const wrap = heat.closest('.heat-wrap').getBoundingClientRect();
    const box = cell.getBoundingClientRect();
    tip.hidden = false;
    // Posição pela CSSOM (o CSP não aceita style="" no HTML); fica acima do quadradinho, sem sair da caixa.
    const left = Math.min(wrap.width - 70, Math.max(70, box.left - wrap.left + box.width / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${box.top - wrap.top}px`;
    for (const c of cellsOf(heat)) c.classList.toggle('is-hover', c === cell);
  };
  const hideTip = (heat) => {
    const tip = tipFor(heat);
    if (tip) tip.hidden = true;
    for (const c of heat.querySelectorAll('.is-hover')) c.classList.remove('is-hover');
  };

  const paintRange = (heat, a, b) => {
    const out = heat.closest('.growth-card')?.querySelector('.heat-range');
    const cells = cellsOf(heat);
    const data = cells.map(dataOf);
    if (!a) {
      for (const c of cells) c.classList.remove('is-picked', 'is-anchor');
      if (out) out.textContent = 'Clique em um dia e depois em outro para ver o total do período.';
      return;
    }
    const r = rangeSummary(data, a, b ?? a);
    for (const c of cells) {
      c.classList.toggle('is-picked', c.dataset.date >= r.from && c.dataset.date <= r.to);
      c.classList.toggle('is-anchor', !b && c.dataset.date === a);
    }
    if (out) out.textContent = b ? rangeText(r) : `${dayText(a)} marcado. Clique em outro dia para fechar o período.`;
  };
  const pick = (cell) => {
    const heat = cell.closest('.heat');
    const date = cell.dataset.date;
    if (!anchor) {
      anchor = date;
      paintRange(heat, anchor, null);
    } else {
      paintRange(heat, anchor, date);
      anchor = null;
    }
  };

  const onOver = (event) => {
    const cell = event.target.closest?.('.heat .heat-cell[data-date]');
    if (cell && root.contains(cell)) showTip(cell);
  };
  const onOut = (event) => {
    const heat = event.target.closest?.('.heat');
    if (heat && !heat.contains(event.relatedTarget) && document.activeElement !== heat) hideTip(heat);
  };
  const onClick = (event) => {
    const cell = event.target.closest?.('.heat .heat-cell[data-date]');
    if (cell && root.contains(cell) && !cell.classList.contains('is-future')) pick(cell);
    if (event.target.closest?.('[data-action="heat-clear"]')) {
      anchor = null;
      const heat = event.target.closest('.growth-card')?.querySelector('.heat');
      if (heat) paintRange(heat, null);
    }
  };
  const focusIndex = (heat, index) => {
    const cells = cellsOf(heat).filter((c) => !c.classList.contains('is-future'));
    const i = Math.min(cells.length - 1, Math.max(0, index));
    heat.dataset.index = String(i);
    if (cells[i]) showTip(cells[i]);
  };
  const onKey = (event) => {
    const heat = event.target.closest?.('.heat');
    if (!heat || event.target !== heat) return;
    const cells = cellsOf(heat).filter((c) => !c.classList.contains('is-future'));
    const current = heat.dataset.index === undefined ? cells.length - 1 : Number(heat.dataset.index);
    // O mapa é preenchido por coluna (semana): ↑/↓ = dia anterior/seguinte, ←/→ = semana anterior/seguinte.
    const moves = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7, Home: -Infinity, End: Infinity };
    if (event.key in moves) {
      event.preventDefault();
      const step = moves[event.key];
      focusIndex(heat, step === -Infinity ? 0 : step === Infinity ? cells.length - 1 : current + step);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (cells[current]) pick(cells[current]);
    }
  };
  const onFocus = (event) => {
    const heat = event.target.closest?.('.heat');
    if (heat && event.target === heat) focusIndex(heat, heat.dataset.index === undefined ? Infinity : Number(heat.dataset.index));
  };
  const onBlur = (event) => {
    const heat = event.target.closest?.('.heat');
    if (heat && event.target === heat) hideTip(heat);
  };
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('focusout', onBlur);
  return () => {
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
    root.removeEventListener('focusin', onFocus);
    root.removeEventListener('focusout', onBlur);
  };
}
