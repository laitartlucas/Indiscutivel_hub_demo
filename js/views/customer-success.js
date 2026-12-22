// Sucesso do Cliente (Fase 5): "Minhas clientes" da aluna, a partir da aba "Minhas alunas" do Painel Indiscutível.
// A ficha de cada cliente depois da venda: saúde (calculada), fase, semana, último checkpoint, nota, selos, indicações e
// renovação. Quem precisa de mais atenção aparece primeiro.
import { debounce } from '../lib/debounce.js';
import { mount } from '../lib/dom.js';
import { formatDateOnly } from '../lib/format.js';
import { html } from '../lib/html.js';
import { todayInBrasilia } from '../lib/journey.js';
import { icon } from '../ih-icons.js';
import { renderShell } from '../shell.js';
import { button, emptyState, searchField, selectField } from '../ui/components.js';
import { createListLoader } from '../ui/list-view.js';
import { dataTable } from '../ui/table.js';
import { daysBetween, daysText, endDate, endText, health, lastContact, sealName, weekOf } from '../../shared/customer-success.js';
import { CS_BASE, CS_EYEBROW, CS_SETTINGS_PATH, clientHref, healthBadge, loadProducts, openClientDialog, phaseDots, renewalCell, sealMark } from './customer-success-ui.js';

const HEALTH_FILTER = [
  { value: '', label: 'Todas' },
  { value: 'ok', label: 'Encantadas' },
  { value: 'warn', label: 'Atenção' },
  { value: 'risk', label: 'Risco' },
];

const NO_PRODUCT = 'none';
/** Filtro de produto: os produtos que aparecem nas fichas (em ordem alfabética) e "Sem produto". */
function productFilterOptions(clients) {
  const byId = new Map();
  for (const c of clients) if (c.productId) byId.set(c.productId, c.productName ?? 'Produto');
  const named = [...byId].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([value, label]) => ({ value, label }));
  return [{ value: '', label: 'Todos' }, ...named, ...(clients.some((c) => !c.productId) ? [{ value: NO_PRODUCT, label: 'Sem produto' }] : [])];
}
const matchesProduct = (c, product) => !product || (product === NO_PRODUCT ? !c.productId : c.productId === product);

const sinceText = (n) => (n <= 0 ? 'hoje' : `há ${daysText(n)}`);

function columns(phases, seals, today) {
  return [
    {
      key: 'name',
      label: 'Cliente',
      render: (c) => html`<a class="lead-cell" href="${clientHref(c.id)}"><span class="lead-cell-text"><span class="lead-cell-name">${c.name}</span><span class="lead-cell-sub">${c.niche || (c.personId ? 'Venda no Comercial' : 'Cadastro manual')}</span></span></a>`,
    },
    { key: 'product', label: 'Produto', render: (c) => (c.productName ? c.productName : html`<span class="muted">sem produto</span>`) },
    { key: 'health', label: 'Saúde', nowrap: true, render: (c) => healthBadge(c, phases, today) },
    { key: 'phase', label: 'Fase', render: (c) => html`<span class="cs-phase-cell">${phaseDots(c, phases)}<span class="muted">${phases[c.phase].name}</span></span>` },
    { key: 'week', label: 'Semana', align: 'end', nowrap: true, render: (c) => `${weekOf(c, today)}/${c.durationWeeks}` },
    {
      key: 'last',
      label: 'Último checkpoint',
      nowrap: true,
      optional: true,
      render: (c) =>
        c.lastCheckpointOn
          ? html`${formatDateOnly(c.lastCheckpointOn)}<span class="cs-sub muted">${sinceText(daysBetween(c.lastCheckpointOn, today))}</span>`
          : html`<span class="muted">nenhum ainda</span><span class="cs-sub muted">desde ${formatDateOnly(lastContact(c))}</span>`,
    },
    { key: 'score', label: 'Nota', align: 'end', nowrap: true, render: (c) => (c.lastScore == null ? '—' : String(c.lastScore)) },
    {
      key: 'seals',
      label: 'Selos',
      optional: true,
      render: (c) =>
        c.seals.length
          ? html`<span class="cs-seals" role="img" aria-label="${`Selos: ${c.seals.map((s) => sealName(s, phases, seals)).join(', ')}`}">${c.seals.map((s) => sealMark(s))}</span>`
          : html`<span class="muted">nenhum ainda</span>`,
    },
    { key: 'referrals', label: 'Indicações', align: 'end', nowrap: true, optional: true, render: (c) => String(c.referrals) },
    { key: 'renewal', label: 'Renovação', nowrap: true, render: (c) => renewalCell(c, endText(c, today) ?? formatDateOnly(endDate(c))) },
  ];
}

export function renderCustomerSuccess({ root, session, api, navigate }) {
  const state = { q: '', level: '', product: '' };
  let data = null;

  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'customer-success',
    heading: 'Minhas clientes',
    eyebrow: CS_EYEBROW,
    subtitle: 'A ficha de cada cliente depois da venda: fase, checkpoints, nota, selos, indicações e renovação. A saúde é calculada sozinha. Abra uma cliente para registrar o checkpoint, entregar selos e ver a próxima ação.',
    actions: html`${button({ label: 'Fases e selos', variant: 'ghost', id: 'cs-phases', iconStart: icon('map') })}${button({ label: 'Nova cliente', id: 'cs-new', iconStart: icon('plus') })}`,
    content: html`<div class="toolbar">
        <div class="toolbar-search">${searchField({ id: 'cs-search', label: 'Buscar cliente', placeholder: 'Buscar por nome, nicho ou produto…' })}</div>
        <div class="toolbar-actions"><div id="cs-product-slot" class="cs-product-slot"></div>${selectField({ id: 'cs-level', label: 'Saúde', value: '', options: HEALTH_FILTER })}</div>
      </div>
      <div id="list-region" aria-live="off"></div>
      <p class="muted cs-rule">Como a saúde é calculada: começa em 100. Checkpoint com mais de 7 dias tira 15 pontos, e com mais de 14 dias tira 35. Nota 7 ou 8 tira 10, e nota abaixo de 7 tira 25. Fase atrasada em relação à semana tira 20. De 80 a 100 é encantada, de 50 a 79 pede atenção e abaixo de 50 é risco.</p>`,
  });

  const region = root.querySelector('#list-region');
  const searchInput = root.querySelector('#cs-search');
  const levelSelect = root.querySelector('#cs-level');
  const productSlot = root.querySelector('#cs-product-slot');

  /** O filtro de produto muda com as fichas; se o produto escolhido sumiu da lista, volta para "Todos". */
  // Só refaz o campo quando as opções mudam (refazer a cada filtro tiraria o foco de quem está usando o teclado).
  let productKey = null;
  function paintProductFilter(clients) {
    const options = productFilterOptions(clients);
    if (!options.some((o) => o.value === state.product)) state.product = '';
    const key = JSON.stringify(options);
    if (key === productKey) return;
    productKey = key;
    // Aparece quando alguma ficha tem produto (com uma só opção, o filtro não ajudaria).
    mount(productSlot, options.some((o) => o.value && o.value !== NO_PRODUCT) ? selectField({ id: 'cs-product', label: 'Produto', value: state.product, options }) : html``);
  }

  function paint() {
    if (!data) return;
    const { clients, phases, seals, today } = data;
    paintProductFilter(clients);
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
      .filter(
        ({ c, h }) =>
          (!q || [c.name, c.niche, c.productName].filter(Boolean).join(' ').toLowerCase().includes(q)) &&
          (!state.level || h.level === state.level) &&
          matchesProduct(c, state.product),
      )
      .sort((x, y) => x.h.score - y.h.score || x.c.name.localeCompare(y.c.name, 'pt-BR'))
      .map(({ c }) => c);
    if (rows.length === 0) {
      mount(region, emptyState({ iconName: 'search', title: 'Nenhuma cliente encontrada', message: 'Tente outro nome, produto ou faixa de saúde.', action: button({ label: 'Limpar filtros', variant: 'ghost', extra: { 'data-action': 'clear-filters' } }) }));
      return;
    }
    mount(
      region,
      html`${dataTable({ caption: 'Clientes, da que mais precisa de atenção para a mais encantada', columns: columns(phases, seals, today), rows })}<p class="pager-count muted" role="status">${rows.length === clients.length ? (clients.length === 1 ? '1 cliente' : `${clients.length} clientes`) : `${rows.length} de ${clients.length} clientes`}</p>`,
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

  // Trava contra clique duplo: o diálogo só abre depois de buscar os produtos.
  let creating = false;
  async function create() {
    if (creating) return;
    creating = true;
    try {
      const products = await loadProducts(api);
      if (loader.disposed) return;
      const outcome = await openClientDialog({ api, today: data?.today ?? todayInBrasilia(), products });
      if (loader.disposed) return;
      if (outcome.saved && outcome.result?.id) return void navigate(`/sucesso-do-cliente/${encodeURIComponent(outcome.result.id)}`);
      await loader.settle(outcome, 'Cliente cadastrada.');
    } finally {
      creating = false;
    }
  }

  function clearFilters() {
    scheduleSearch.cancel();
    searchInput.value = '';
    levelSelect.value = '';
    const productSelect = productSlot.querySelector('#cs-product');
    if (productSelect) productSelect.value = '';
    Object.assign(state, { q: '', level: '', product: '' });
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
  productSlot.addEventListener('change', (event) => {
    if (event.target.id !== 'cs-product') return;
    state.product = event.target.value;
    paint();
  });
  root.querySelector('#cs-new').addEventListener('click', () => create());
  // Fases e selos do método moram nas Configurações.
  root.querySelector('#cs-phases').addEventListener('click', () => navigate(CS_SETTINGS_PATH));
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
