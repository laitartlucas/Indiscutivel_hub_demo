// Sucesso do Cliente (Fase 5): "Minhas clientes" da aluna, a partir da aba "Minhas alunas" do Painel Indiscutível.
// A ficha de cada cliente depois da venda: saúde (calculada), fase, semana, último checkpoint, nota, selos, indicações e
// renovação. Quem precisa de mais atenção aparece primeiro.
import { debounce } from '../lib/debounce.js';
import { mount } from '../lib/dom.js';
import { formatDateOnly } from '../lib/format.js';
import { html } from '../lib/html.js';
import { icon } from '../ih-icons.js';
import { renderShell } from '../shell.js';
import { button, emptyState, searchField, selectField } from '../ui/components.js';
import { createListLoader } from '../ui/list-view.js';
import { dataTable } from '../ui/table.js';
import { daysBetween, endDate, endText, health, lastContact, sealName, weekOf } from '../../shared/customer-success.js';
import { CS_BASE, CS_EYEBROW, clientHref, healthBadge, openClientDialog, openPhasesDialog, phaseDots, renewalCell, sealMark } from './customer-success-ui.js';

const HEALTH_FILTER = [
  { value: '', label: 'Todas' },
  { value: 'ok', label: 'Encantadas' },
  { value: 'warn', label: 'Atenção' },
  { value: 'risk', label: 'Risco' },
];

function columns(phases, today) {
  return [
    {
      key: 'name',
      label: 'Cliente',
      render: (c) => html`<a class="lead-cell" href="${clientHref(c.id)}"><span class="lead-cell-text"><span class="lead-cell-name">${c.name}</span><span class="lead-cell-sub">${[c.niche, c.productName].filter(Boolean).join(' · ') || (c.personId ? 'Venda no Comercial' : 'Cadastro manual')}</span></span></a>`,
    },
    { key: 'health', label: 'Saúde', nowrap: true, render: (c) => healthBadge(c, phases, today) },
    { key: 'phase', label: 'Fase', render: (c) => html`<span class="cs-phase-cell">${phaseDots(c)}<span class="muted">${phases[c.phase].name}</span></span>` },
    { key: 'week', label: 'Semana', align: 'end', nowrap: true, render: (c) => `${weekOf(c, today)}/${c.durationWeeks}` },
    {
      key: 'last',
      label: 'Último checkpoint',
      nowrap: true,
      optional: true,
      render: (c) =>
        c.lastCheckpointOn
          ? html`${formatDateOnly(c.lastCheckpointOn)}<span class="cs-sub muted">há ${daysBetween(c.lastCheckpointOn, today)} dias</span>`
          : html`<span class="muted">nenhum ainda</span><span class="cs-sub muted">desde ${formatDateOnly(lastContact(c))}</span>`,
    },
    { key: 'score', label: 'Nota', align: 'end', nowrap: true, render: (c) => (c.lastScore == null ? '—' : String(c.lastScore)) },
    {
      key: 'seals',
      label: 'Selos',
      optional: true,
      render: (c) =>
        c.seals.length
          ? html`<span class="cs-seals" role="img" aria-label="${`Selos: ${c.seals.map((s) => sealName(s, phases)).join(', ')}`}">${c.seals.map((s) => sealMark(s))}</span>`
          : html`<span class="muted">nenhum ainda</span>`,
    },
    { key: 'referrals', label: 'Indicações', align: 'end', nowrap: true, optional: true, render: (c) => String(c.referrals) },
    { key: 'renewal', label: 'Renovação', nowrap: true, render: (c) => renewalCell(c, endText(c, today) ?? formatDateOnly(endDate(c))) },
  ];
}

export function renderCustomerSuccess({ root, session, api, navigate }) {
  const state = { q: '', level: '' };
  let data = null;

  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'customer-success',
    heading: 'Minhas clientes',
    eyebrow: CS_EYEBROW,
    subtitle: 'A ficha de cada cliente depois da venda: fase, checkpoints, nota, selos, indicações e renovação. A saúde é calculada sozinha. Abra uma cliente para registrar o checkpoint, entregar selos e ver a próxima ação.',
    actions: html`${button({ label: 'Fases do método', variant: 'ghost', id: 'cs-phases', iconStart: icon('map') })}${button({ label: 'Nova cliente', id: 'cs-new', iconStart: icon('plus') })}`,
    content: html`<div class="toolbar">
        <div class="toolbar-search">${searchField({ id: 'cs-search', label: 'Buscar cliente', placeholder: 'Buscar por nome, nicho ou produto…' })}</div>
        <div class="toolbar-actions">${selectField({ id: 'cs-level', label: 'Saúde', value: '', options: HEALTH_FILTER })}</div>
      </div>
      <div id="list-region" aria-live="off"></div>
      <p class="muted cs-rule">Como a saúde é calculada: começa em 100. Checkpoint com mais de 7 dias tira 15 pontos, e com mais de 14 dias tira 35. Nota 7 ou 8 tira 10, e nota abaixo de 7 tira 25. Fase atrasada em relação à semana tira 20. De 80 a 100 é encantada, de 50 a 79 pede atenção e abaixo de 50 é risco.</p>`,
  });

  const region = root.querySelector('#list-region');
  const searchInput = root.querySelector('#cs-search');
  const levelSelect = root.querySelector('#cs-level');

  function paint() {
    if (!data) return;
    const { clients, phases, today } = data;
    if (clients.length === 0) {
      mount(
        region,
        emptyState({
          iconName: 'heart',
          title: 'Nenhuma cliente ainda',
          message: 'Cada venda ganha no Comercial vira uma ficha aqui sozinha. Quem comprou por fora, você cadastra à mão.',
          action: button({ label: 'Cadastrar cliente', extra: { 'data-action': 'create' } }),
        }),
      );
      return;
    }
    const q = state.q.toLowerCase();
    const rows = clients
      .map((c) => ({ c, h: health(c, phases, today) }))
      .filter(({ c, h }) => (!q || [c.name, c.niche, c.productName].filter(Boolean).join(' ').toLowerCase().includes(q)) && (!state.level || h.level === state.level))
      .sort((x, y) => x.h.score - y.h.score || x.c.name.localeCompare(y.c.name, 'pt-BR'))
      .map(({ c }) => c);
    if (rows.length === 0) {
      mount(region, emptyState({ iconName: 'search', title: 'Nenhuma cliente encontrada', message: 'Tente outro nome ou outra faixa de saúde.', action: button({ label: 'Limpar filtros', variant: 'ghost', extra: { 'data-action': 'clear-filters' } }) }));
      return;
    }
    mount(
      region,
      html`${dataTable({ caption: 'Clientes, da que mais precisa de atenção para a mais encantada', columns: columns(phases, today), rows })}<p class="pager-count muted" role="status">${rows.length === clients.length ? (clients.length === 1 ? '1 cliente' : `${clients.length} clientes`) : `${rows.length} de ${clients.length} clientes`}</p>`,
    );
  }

  const loader = createListLoader({
    region,
    errorTitle: 'Não foi possível carregar as clientes',
    fallback: () => searchInput,
    fetchData: () => api.get(`${CS_BASE}/`),
    paint: (result) => {
      data = result;
      paint();
    },
  });

  async function create() {
    const outcome = await openClientDialog({ api, today: data?.today ?? new Date().toISOString().slice(0, 10) });
    if (loader.disposed) return;
    if (outcome.saved && outcome.result?.id) return void navigate(`/sucesso-do-cliente/${encodeURIComponent(outcome.result.id)}`);
    await loader.settle(outcome, 'Cliente cadastrada.');
  }

  async function editPhases() {
    if (!data) return;
    await loader.settle(await openPhasesDialog({ api, phases: data.phases, version: data.phasesVersion }), 'Fases salvas.');
  }

  function clearFilters() {
    scheduleSearch.cancel();
    searchInput.value = '';
    levelSelect.value = '';
    Object.assign(state, { q: '', level: '' });
    paint();
    searchInput.focus();
  }

  const scheduleSearch = debounce((value) => {
    state.q = value.trim();
    paint();
  }, 200);
  searchInput.addEventListener('input', (event) => scheduleSearch(event.target.value));
  levelSelect.addEventListener('change', (event) => {
    state.level = event.target.value;
    paint();
  });
  root.querySelector('#cs-new').addEventListener('click', () => create());
  root.querySelector('#cs-phases').addEventListener('click', () => editPhases());
  region.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.dataset.action === 'create') create();
    else if (target.dataset.action === 'clear-filters') clearFilters();
  });

  loader.load();
  return () => {
    loader.dispose();
    scheduleSearch.cancel();
    disposeShell();
  };
}
