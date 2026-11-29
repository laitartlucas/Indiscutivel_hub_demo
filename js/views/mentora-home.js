import { arcs, icon } from '../ih-icons.js';
import { describeError } from '../lib/api.js';
import { initials, mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { eyebrowDate, greeting, pack } from '../lib/dashboard.js';
import {
  activitySummary,
  attentionCountText,
  barHeights,
  dayLabel,
  evolutionNote,
  evolutionText,
  levelText,
  linePoints,
  pathOf,
  REASON_LABELS,
  ringDash,
} from '../lib/mentora.js';
import { applySizes } from '../lib/widths.js';
import { renderShell } from '../shell.js';
import { alert, avatarContent, button, emptyState, skeleton, statCard } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { copyLinkDialog } from './student-forms.js';
import { can } from '../lib/permissions.js';
import { renderTeamHome } from './team-home.js';
import { formatAverage, formatCount } from '../../shared/active-students.js';
import { mountRevenueHighlights } from './revenue-ui.js';
import { buildQuery } from '../lib/query.js';
import { achievementKindLabel, commercialItems, financeItems, isBusinessPeriod, marketingItems, phaseBars } from '../lib/business.js';
import { formatCount as countText } from '../lib/marketing.js';
import { money } from '../lib/finance.js';
import { dataTable } from '../ui/table.js';
import { bindDonuts, donut } from '../ui/donut.js';
import { rankList } from '../ui/rank.js';
import { timeline } from '../ui/timeline.js';
import { bindFilter, filterBar, kpiGroup, readSaved, retryBlock, saveChoice } from './business-ui.js';

// Quem está vendo (a proprietária pode tudo; a equipe só o que o papel permite). O servidor confere de novo em cada rota.
let viewer = null;
const allowed = (key) => can(viewer, key);
// Ação do cartão "Precisa da sua atenção" -> permissão que ela exige.
const ACTION_PERMISSION = { resend_invite: 'students.manage', schedule: 'sessions.manage' };
const actionAllowed = (key) => !Object.hasOwn(ACTION_PERMISSION, key) || allowed(ACTION_PERMISSION[key]);

const SUBTITLE = 'Acompanhe quem já ativou o acesso e quem ainda precisa de um convite.';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Cartões de número do resumo (/mentora/summary), na ordem em que aparecem: [campo, rótulo, ícone].
const STATS = [
  ['totalStudents', 'Total de alunas', 'alunas'],
  ['activeStudents', 'Alunas ativas', 'check'],
  ['pendingInvites', 'Convites pendentes', 'mail'],
  ['expiredInvites', 'Convites expirados', 'clock'],
  ['neverAccessed', 'Nunca acessaram', 'eye'],
  ['accessedLast24h', 'Acessos nas últimas 24 h', 'acompanhamento'],
];
// Os dois cartões que vêm do painel (/mentora/overview).
const EXTRA_STATS = [
  ['atRisk', 'Em risco', 'alert', 'sem atividade há 7 dias ou desafio parado'],
  ['sessionsThisWeek', 'Sessões na semana', 'calendar', 'de segunda a domingo'],
];

/** Resposta do resumo com os seis números esperados; qualquer outra coisa não vira cartão. */
function isSummary(value) {
  return !!value && typeof value === 'object' && STATS.every(([key]) => Number.isInteger(value[key]) && value[key] >= 0);
}

function isOverview(value) {
  return !!value && typeof value === 'object' && !!value.hero && Array.isArray(value.evolution) && Array.isArray(value.activity) && !!value.attention && Array.isArray(value.attention.items) && !!value.kpis;
}

/** Mesmo padrão do Painel da aluna: alerta de erro com um botão "Tentar de novo" (`data-action="retry"`). */
function retryAlert(message = 'Não foi possível carregar agora. Tente de novo em instantes.', which = 'overview', label = '') {
  return html`<div class="stack">
    ${alert({ tone: 'danger', message })}
    <div class="row">${button({ label: 'Tentar de novo', variant: 'ghost', extra: { 'data-action': 'retry', 'data-which': which, ...(label ? { 'aria-label': `Tentar de novo: ${label}` } : {}) } })}</div>
  </div>`;
}

function renderEmpty() {
  return html`<section class="dash-card mentora-empty" aria-label="Sua turma">${emptyState({
    iconName: 'alunas',
    title: 'Nenhuma aluna ainda',
    message: 'Quando você cadastrar suas alunas, o acompanhamento aparece aqui.',
    action: allowed('students.manage') ? html`<a class="btn btn-primary" href="#/alunas">Cadastrar a primeira aluna</a>` : undefined,
  })}</section>`;
}

// ---------------------------------------------------------------- cartão verde
function renderHero(overview) {
  const { hero } = overview;
  const gold = hero.evolutionPct !== null && hero.evolutionPct > 0;
  return html`<section class="dash-premium mp-green" aria-labelledby="mentora-hero-title">
    ${arcs()}
    <div class="dash-premium-main">
      <span class="eyebrow">Autoridade indiscutível</span>
      <h2 id="mentora-hero-title" class="sr-only">Você acompanha ${plural(hero.students, 'aluna', 'alunas')}.</h2>
      <div class="mp-numbers">
        <p class="mp-number"><span class="mp-number-value">${hero.students}</span><span class="mp-number-label">alunas</span></p>
        <p class="mp-number"><span class="mp-number-value">${hero.active}</span><span class="mp-number-label">ativas · acesso ativado</span></p>
        <p class="mp-number"><span${attrs({ class: `mp-number-value${gold ? ' is-gold' : ''}` })}>${evolutionText(hero.evolutionPct)}</span><span class="mp-number-label">${evolutionNote(hero.evolutionPct)}</span></p>
      </div>
      <a class="dash-cta" href="#/alunas">Ver minhas alunas${icon('arrowRight')}</a>
    </div>
    <div class="mp-ring" role="img" aria-label="Progresso médio até o próximo nível: ${hero.progressAvg}%">
      <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true"><circle class="mp-ring-track" cx="60" cy="60" r="50"></circle><circle${attrs({ class: 'mp-ring-fill', cx: '60', cy: '60', r: '50', 'stroke-dasharray': ringDash(hero.progressAvg), transform: 'rotate(-90 60 60)' })}></circle></svg>
      <span class="mp-ring-value" aria-hidden="true">${hero.progressAvg}%</span>
      <span class="mp-ring-label" aria-hidden="true">progresso médio</span>
    </div>
  </section>`;
}

// ---------------------------------------------------------------- precisa da sua atenção
const REASON_ICONS = { invite_expired: 'mail', never_accessed: 'eye', inactive: 'clock', stalled_challenge: 'desafios', blocked: 'lock' };
const REASON_TONES = { invite_expired: 'warn', never_accessed: 'warn', inactive: 'bad', stalled_challenge: 'warn', blocked: 'bad' };

function attentionRow(item) {
  const permitted = item.actions.filter((a) => a.key === 'view' || actionAllowed(a.key));
  const primary = permitted[0] ?? item.actions.find((a) => a.key === 'view') ?? item.actions[0];
  const secondary = permitted.slice(1);
  const primaryButton =
    primary.key === 'view'
      ? html`<a class="btn btn-ghost btn-sm" href="${item.link}" aria-label="Ver aluna: ${item.name}">${primary.label}</a>`
      : button({ label: primary.label, variant: 'ghost', small: true, extra: { 'data-action': primary.key, 'data-id': item.id, 'aria-label': `${primary.label}: ${item.name}` } });
  return html`<li class="mp-attn-row">
    <span${attrs({ class: `mp-attn-icon is-${REASON_TONES[item.reason] ?? 'warn'}`, 'aria-hidden': 'true' })}>${icon(REASON_ICONS[item.reason] ?? 'alert', { size: 17 })}</span>
    <span class="mp-attn-text">
      <a class="mp-attn-name" href="${item.link}">${item.name}</a>
      <span class="mp-attn-reason"><span class="sr-only">${REASON_LABELS[item.reason] ?? ''}: </span>${item.text}</span>
    </span>
    <span class="mp-attn-actions">${primaryButton}${secondary.filter((a) => a.key !== 'view').map((a) => button({ label: a.label, variant: 'ghost', small: true, extra: { 'data-action': a.key, 'data-id': item.id, 'aria-label': `${a.label}: ${item.name}` } }))}</span>
  </li>`;
}

function renderAttention(overview) {
  const { total, items } = overview.attention;
  return html`<div class="dash-card-head"><h2 id="mp-attention-title">Precisa da sua atenção</h2><span class="mp-count">${attentionCountText(total)}</span></div>
    ${items.length === 0
      ? emptyState({ title: 'Tudo em dia por aqui.', message: 'Nenhuma aluna precisa de atenção agora.' })
      : html`<ul class="mp-attn" aria-labelledby="mp-attention-title">${items.map(attentionRow)}</ul>
        ${total > items.length ? html`<p class="mp-more">Mostrando ${items.length} de ${total}. <a href="#/alunas">Ver todas as alunas</a></p>` : ''}`}`;
}

// ---------------------------------------------------------------- KPIs
function renderKpis(summary, overview, overviewFailed) {
  const extras = EXTRA_STATS.map(([key, label, iconName, note]) => {
    if (overview) return statCard({ label, value: String(overview.kpis[key]), iconName, note });
    return statCard({ label, value: '—', iconName, note: overviewFailed ? 'indisponível agora' : 'carregando…' });
  });
  // Alunas ativas das alunas: só os dois números agregados, calculados dos clientes de cada aluna (nunca nomes, nunca valor por aluna).
  const net = overview?.network;
  const network = net && Number.isInteger(net.total)
    ? [
        statCard({ label: 'Alunas ativas das alunas', value: formatCount(net.total), iconName: 'alunas', note: `soma dos clientes de ${net.students} ${net.students === 1 ? 'aluna' : 'alunas'}` }),
        statCard({ label: 'Média por aluna', value: formatAverage(net.average), iconName: 'progresso', note: net.average === null ? 'nenhuma aluna com clientes ainda' : 'clientes por aluna' }),
      ]
    : [];
  return html`${summary.totalStudents === 0 ? renderEmpty() : ''}
    <div class="stat-cards mp-kpis">${STATS.map(([key, label, iconName]) => statCard({ label, value: String(summary[key]), iconName }))}${extras}${network}</div>`;
}

// ---------------------------------------------------------------- evolução
function renderEvolution(overview) {
  const evo = overview.evolution;
  const xp = evo.map((p) => p.avgXp);
  const goals = evo.map((p) => p.goalsReached);
  const empty = xp.every((v) => v === 0) && goals.every((v) => v === 0);
  const xpPts = linePoints(xp, Math.max(...xp));
  const goalPts = linePoints(goals, Math.max(...goals));
  const lastXp = xp[xp.length - 1];
  const lastGoals = goals[goals.length - 1];
  return html`<div class="dash-card-head"><h2 id="mp-evolution-title">Evolução das alunas</h2>
      <span class="mp-legend"><span class="mp-legend-item"><span class="mp-swatch is-green"></span>XP médio por aluna</span><span class="mp-legend-item"><span class="mp-swatch is-gold"></span>Metas atingidas</span></span></div>
    ${empty
      ? emptyState({ title: 'Ainda sem evolução para mostrar.', message: 'Quando as alunas usarem o Hub, o XP e as metas aparecem mês a mês.' })
      : html`<svg class="mp-chart" viewBox="0 0 600 200" preserveAspectRatio="none" role="img" aria-label="Evolução mensal do XP médio e das metas atingidas. Último mês: XP médio ${lastXp}, ${plural(lastGoals, 'meta atingida', 'metas atingidas')}.">
          <g class="mp-grid">${[20, 80, 140, 190].map((y) => html`<line x1="0" y1="${y}" x2="600" y2="${y}"></line>`)}</g>
          <path class="mp-area" d="${pathOf(xpPts)} L${xpPts[xpPts.length - 1].x} 190 L${xpPts[0].x} 190 Z"></path>
          <path class="mp-line is-green" d="${pathOf(xpPts)}"></path>
          <path class="mp-line is-gold" d="${pathOf(goalPts)}"></path>
          <circle class="mp-dot is-green" cx="${xpPts[xpPts.length - 1].x}" cy="${xpPts[xpPts.length - 1].y}" r="5"></circle>
          <circle class="mp-dot is-gold" cx="${goalPts[goalPts.length - 1].x}" cy="${goalPts[goalPts.length - 1].y}" r="5"></circle>
        </svg>
        <ul class="mp-months" aria-hidden="true">${evo.map((p, i) => html`<li${attrs({ class: i === evo.length - 1 ? 'is-current' : '' })}>${p.label}</li>`)}</ul>
        <table class="sr-only"><caption>Evolução mensal</caption><thead><tr><th scope="col">Mês</th><th scope="col">XP médio por aluna</th><th scope="col">Metas atingidas</th></tr></thead><tbody>${evo.map((p) => html`<tr><th scope="row">${p.label}</th><td>${p.avgXp}</td><td>${p.goalsReached}</td></tr>`)}</tbody></table>`}
    ${allowed('reports.view') ? html`<p class="mp-more"><a href="#/relatorios-mentoria">Ver relatórios</a></p>` : ''}`;
}

// ---------------------------------------------------------------- por turma
function renderClasses(overview) {
  const rows = overview.byClass;
  return html`<h2 id="mp-classes-title">Progresso por turma</h2>
    ${rows.length === 0
      ? emptyState({ title: 'Nenhuma turma ainda.', message: 'Quando as alunas tiverem turma, o progresso de cada uma aparece aqui.' })
      : html`<ul class="mp-classes" aria-labelledby="mp-classes-title">${rows.map(
          (c) => html`<li class="mp-class">
            <p class="mp-class-head"><span><strong>${c.className}</strong> <span class="mp-muted">· ${plural(c.students, 'aluna', 'alunas')}</span></span><span class="mp-class-pct">${c.avgProgressPct}%</span></p>
            <div class="mp-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.avgProgressPct}" aria-label="Progresso médio de ${c.className}"><div class="mp-fill" data-w="${c.avgProgressPct}"></div></div>
          </li>`,
        )}</ul>`}`;
}

// ---------------------------------------------------------------- atividade
function renderActivity(overview) {
  const days = overview.activity;
  const heights = barHeights(days);
  const total = days.reduce((sum, d) => sum + d.events, 0);
  return html`<div class="dash-card-head"><h2 id="mp-activity-title">Atividade da plataforma</h2><span class="mp-muted">Ações registradas · últimos 14 dias</span></div>
    ${total === 0
      ? emptyState({ title: 'Nenhuma ação registrada ainda.', message: 'Cada tarefa concluída, lead ou meta atingida das alunas conta aqui, sem mostrar o que foi feito.' })
      : html`<div class="mp-bars" role="img" aria-label="${activitySummary(days)}">${days.map(
            (d, i) => html`<span${attrs({ class: `mp-bar${i === days.length - 1 ? ' is-today' : ''}${isWeekend(d.day) ? ' is-weekend' : ''}`, title: `${dayLabel(d.day)}: ${plural(d.events, 'ação', 'ações')}`, 'data-h': String(heights[i]) })}></span>`,
          )}</div>
        <p class="mp-bars-axis" aria-hidden="true"><span>${dayLabel(days[0].day)}</span><span>Hoje</span></p>
        <p class="sr-only">${activitySummary(days)}</p>`}`;
}

function isWeekend(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

// ---------------------------------------------------------------- destaques
function renderHighlights(overview) {
  const rows = overview.highlights;
  return html`<div class="dash-card-head"><h2 id="mp-highlights-title">Destaques da semana</h2><a href="#/alunas">Ver alunas</a></div>
    ${rows.length === 0
      ? emptyState({ title: 'Sem destaques ainda.', message: 'Quem mais evoluir nesta semana aparece aqui.' })
      : rankList({
          label: 'Destaques da semana',
          rows: rows.map((h) => ({
            href: `#/alunas/${encodeURIComponent(h.id)}`,
            name: h.name,
            avatar: html`${h.avatarUrl ? avatarContent(h.name, h.avatarUrl) : initials(h.name)}`,
            sub: `${levelText(h.level.n)} · ${h.level.name} · ${h.label}`,
            value: h.weekXp,
            valueText: `+${h.weekXp.toLocaleString('pt-BR')} XP`,
            valueSr: 'na semana',
          })),
        })}`;
}

// ---------------------------------------------------------------- Entrega 7: jornada do período (students.view)
const ALUNAS_PERIOD_KEY = 'ih:mentora-alunas-period';
const BUSINESS_PERIOD_KEY = 'ih:mentora-business-period';

/** Resposta de GET /mentora/overview?period com os campos da jornada (fases, desafios, check-ins, conquistas). */
function isJourneyOverview(value) {
  return !!value && typeof value === 'object' && Array.isArray(value.phases) && !!value.challenges && !!value.checkins;
}

function miniStat(label, value, note, href) {
  return html`<div class="fin-kpi biz-kpi" role="group" aria-label="${label}"><span class="lead-kpi-label">${label}</span><span class="fin-kpi-value">${value}</span><span class="lead-kpi-note">${href ? html`<a href="${href}">${note}</a>` : note}</span></div>`;
}

function renderJourneyPeriod(data) {
  const bars = phaseBars(data.phases);
  const achievements = Array.isArray(data.recentAchievements) ? data.recentAchievements : [];
  const total = bars.reduce((n, b) => n + b.count, 0);
  return html`<div class="mp-alunas-grid">
    <div class="stack">
      <h3 class="fin-mini-title">Alunas por fase</h3>
      ${total === 0
        ? html`<p class="muted od-none">Nenhuma aluna ativa com fase registrada.</p>`
        : donut({ id: 'mp-phases', unit: 'alunas', caption: 'Alunas ativas por fase da jornada', items: bars.map((b) => ({ label: `${String(b.phase).padStart(2, '0')} · ${b.label}`, value: b.count })) })}
      <div class="mp-mini-stats">
        ${miniStat('Desafios concluídos', countText(data.challenges.completedInPeriod ?? 0), 'conclusões no período')}
        ${miniStat('Desafios ativos', countText(data.challenges.active ?? 0), 'em andamento hoje')}
        ${miniStat('Check-ins aguardando retorno', countText(data.checkins.pendingFeedback ?? 0), 'Ver check-ins', '#/gestao/checkins')}
      </div>
    </div>
    <div class="stack">
      <h3 class="fin-mini-title">Conquistas recentes</h3>
      ${achievements.length === 0
        ? html`<p class="muted od-none">Nenhuma conquista desbloqueada no período.</p>`
        : timeline({
            label: 'Conquistas recentes',
            items: achievements.map((a) => ({
              at: a.at,
              tone: a.kind === 'milestone' ? 'gold' : 'green',
              title: html`<a class="mp-achv-name" href="#/alunas/${encodeURIComponent(a.studentId)}">${a.studentName}</a>`,
              sub: `${achievementKindLabel(a.kind)}: ${a.title}`,
            })),
          })}
    </div>
  </div>`;
}

/** Bloco "Jornada no período" do Painel: período próprio, carrega sozinho e tenta de novo sozinho. */
function mountJourneyPeriod({ host, api, isDisposed }) {
  let period = readSaved(ALUNAS_PERIOD_KEY, isBusinessPeriod, 'month');
  let seq = 0;
  const filterHost = host.querySelector('#mp-period-filter');
  const body = host.querySelector('#mp-period-body');
  async function load() {
    const mine = ++seq;
    host.setAttribute('aria-busy', 'true');
    mount(body, skeleton(3));
    try {
      const data = await api.get(`/api/v1/mentora/overview${buildQuery({ period })}`);
      if (isDisposed() || mine !== seq) return;
      mount(body, isJourneyOverview(data) ? renderJourneyPeriod(data) : retryBlock('Os números da jornada no período não estão disponíveis agora.', 'journey', 'Jornada no período'));
      applySizes(body);
    } catch (error) {
      if (isDisposed() || mine !== seq) return;
      mount(body, retryBlock(error, 'journey', 'Jornada no período'));
    }
    host.setAttribute('aria-busy', 'false');
  }
  const paint = (focusSelector) => {
    mount(filterHost, filterBar({ prefix: 'mp-period', filter: { period, month: '' }, label: 'Período da jornada' }));
    if (focusSelector) filterHost.querySelector(focusSelector)?.focus();
  };
  bindFilter(filterHost, () => ({ period, month: '' }), (next, focusSelector) => {
    period = next.period;
    saveChoice(ALUNAS_PERIOD_KEY, period);
    paint(focusSelector);
    load();
  });
  body.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="retry"][data-which="journey"]')) load();
  });
  paint();
  load();
}

// ---------------------------------------------------------------- Entrega 7: negócio das alunas (business.view)

const TOP_COLUMNS = [
  { key: 'name', label: 'Aluna', render: (r) => html`<a class="cc-funnel-link" href="#/alunas/${encodeURIComponent(r.studentId)}">${r.studentName}</a>` },
  { key: 'won', label: 'Vendas ganhas', align: 'end', nowrap: true, render: (r) => countText(r.commercial?.won?.count ?? 0) },
  { key: 'wonTotal', label: 'Valor ganho', align: 'end', nowrap: true, render: (r) => money(r.commercial?.won?.total ?? '0.00') },
  { key: 'received', label: 'Recebido', align: 'end', nowrap: true, optional: true, render: (r) => money(r.finance?.received ?? '0.00') },
];

function renderBusiness(data) {
  const totals = data?.totals ?? {};
  const rows = Array.isArray(data?.rows) ? data.rows.slice(0, 5) : [];
  return html`<div class="biz-groups">
      ${kpiGroup({ id: 'mpb-c', title: 'Comercial', items: commercialItems(totals.commercial) })}
      ${kpiGroup({ id: 'mpb-f', title: 'Financeiro', items: financeItems(totals.finance) })}
      ${kpiGroup({ id: 'mpb-m', title: 'Marketing', items: marketingItems(totals.marketing) })}
    </div>
    <section class="lead-card cc-funnels-card" aria-labelledby="mpb-top-title">
      <div class="od-card-head"><h3 id="mpb-top-title" class="lead-card-title">Alunas com mais vendas no período</h3>${allowed('reports.view') ? html`<a class="od-link-btn" href="#/relatorios-mentoria?aba=negocio">Ver todas</a>` : ''}</div>
      ${rows.length === 0
        ? emptyState({ title: 'Nenhuma venda das alunas no período.', message: 'Quando as alunas ganharem oportunidades, as cinco que mais venderam aparecem aqui.' })
        : dataTable({ caption: 'As cinco alunas com maior valor de vendas ganhas no período', columns: TOP_COLUMNS, rows, rowKey: (r) => r.studentId })}
    </section>`;
}

function mountBusiness({ host, api, isDisposed }) {
  let period = readSaved(BUSINESS_PERIOD_KEY, isBusinessPeriod, 'month');
  let seq = 0;
  const filterHost = host.querySelector('#mpb-filter');
  const body = host.querySelector('#mpb-body');
  async function load() {
    const mine = ++seq;
    body.setAttribute('aria-busy', 'true');
    mount(body, skeleton(4));
    try {
      const data = await api.get(`/api/v1/mentora/business${buildQuery({ period, limit: 5, offset: 0 })}`);
      if (isDisposed() || mine !== seq) return;
      mount(body, renderBusiness(data));
    } catch (error) {
      if (isDisposed() || mine !== seq) return;
      mount(body, retryBlock(error, 'business', 'Negócio das alunas'));
    }
    body.setAttribute('aria-busy', 'false');
  }
  const paint = (focusSelector) => {
    mount(filterHost, filterBar({ prefix: 'mpb', filter: { period, month: '' }, label: 'Período do negócio das alunas' }));
    if (focusSelector) filterHost.querySelector(focusSelector)?.focus();
  };
  bindFilter(filterHost, () => ({ period, month: '' }), (next, focusSelector) => {
    period = next.period;
    saveChoice(BUSINESS_PERIOD_KEY, period);
    paint(focusSelector);
    load();
  });
  body.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="retry"][data-which="business"]')) load();
  });
  paint();
  load();
}

function sectionHead(id, title, note, extra = '') {
  return html`<div class="mp-section-head"><div><h2 id="${id}">${title}</h2>${note ? html`<p class="mp-section-note">${note}</p>` : ''}</div>${extra}</div>`;
}

export function renderMentoraHome({ root, session, api, navigate }) {
  viewer = session.state.user;
  const canStudents = allowed('students.view');
  const canRevenue = allowed('revenue.view');
  const canBusiness = allowed('business.view');
  // Equipe sem nenhuma das três seções: o Painel é só um ponto de partida para o que o papel libera.
  if (!canStudents && !canRevenue && !canBusiness) return renderTeamHome({ root, session, navigate });
  if (!canStudents) return renderSectionsOnly({ root, session, api, navigate, canRevenue, canBusiness });
  const first = String(session.state.user?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const now = new Date();
  let disposed = false;
  let summary = null;
  let summaryFailed = false;
  let overview = null;
  let overviewFailed = false;
  let overviewSeq = 0;

  const dispose = renderShell({
    root,
    session,
    navigate,
    active: 'home',
    heading: first ? `${greeting(now)}, ${first}.` : `${greeting(now)}.`,
    eyebrow: eyebrowDate(now),
    subtitle: SUBTITLE,
    large: true,
    actions: allowed('students.manage') ? html`<a class="btn btn-primary" href="#/alunas?nova=1" id="mp-new-student">${icon('plus', { size: 16, stroke: 2 })}Nova aluna</a>` : '',
    content: html`<div class="dash mp">
      <section class="mp-section" aria-labelledby="mp-sec-alunas">
        ${sectionHead('mp-sec-alunas', 'Alunas', 'Contas, convites, jornada, desafios e conquistas. Nenhum dado de negócio aqui.')}
        <div class="mp-hero">
          <div id="mp-green">${skeleton(3)}</div>
          <section class="dash-card" id="mp-attention" aria-labelledby="mp-attention-title" aria-busy="true">${skeleton(3)}</section>
        </div>
        <div id="mentora-summary" aria-live="off">${skeleton(3)}</div>
        ${journeyCard()}
        <div class="dash-split mp-split">
          <section class="dash-card" id="mp-evolution" aria-labelledby="mp-evolution-title" aria-busy="true">${skeleton(3)}</section>
          <section class="dash-card" id="mp-classes" aria-labelledby="mp-classes-title" aria-busy="true">${skeleton(3)}</section>
        </div>
        <div class="dash-split mp-split">
          <section class="dash-card" id="mp-activity" aria-labelledby="mp-activity-title" aria-busy="true">${skeleton(3)}</section>
          <section class="dash-card" id="mp-highlights" aria-labelledby="mp-highlights-title" aria-busy="true">${skeleton(3)}</section>
        </div>
      </section>
      ${canRevenue ? revenueSection() : ''}
      ${canBusiness ? businessSection() : ''}
    </div>`,
  });

  const unbindDonuts = bindDonuts(root);
  const el = {
    green: root.querySelector('#mp-green'),
    attention: root.querySelector('#mp-attention'),
    summary: root.querySelector('#mentora-summary'),
    evolution: root.querySelector('#mp-evolution'),
    classes: root.querySelector('#mp-classes'),
    activity: root.querySelector('#mp-activity'),
    highlights: root.querySelector('#mp-highlights'),
  };
  const cards = [
    [el.evolution, renderEvolution, 'Evolução das alunas', 'mp-evolution-title'],
    [el.classes, renderClasses, 'Progresso por turma', 'mp-classes-title'],
    [el.activity, renderActivity, 'Atividade da plataforma', 'mp-activity-title'],
    [el.highlights, renderHighlights, 'Destaques da semana', 'mp-highlights-title'],
  ];

  function paintKpis() {
    if (summaryFailed) {
      mount(el.summary, retryAlert('Não foi possível carregar agora. Tente de novo em instantes.', 'summary'));
      return;
    }
    if (!summary) return;
    mount(el.summary, renderKpis(summary, overview, overviewFailed));
  }

  function paintOverview() {
    if (overviewFailed) {
      mount(el.green, retryAlert('Não foi possível carregar o resumo da mentoria agora.', 'overview', 'resumo da mentoria'));
      mount(el.attention, html`<h2 id="mp-attention-title">Precisa da sua atenção</h2>${retryAlert('Não foi possível carregar este cartão.', 'overview', 'Precisa da sua atenção')}`);
      for (const [target, , label, titleId] of cards) {
        mount(target, html`<h2 id="${titleId}">${label}</h2>${retryAlert('Não foi possível carregar este cartão.', 'overview', label)}`);
        target.setAttribute('aria-busy', 'false');
      }
      el.attention.setAttribute('aria-busy', 'false');
      paintKpis();
      return;
    }
    if (!overview) return;
    mount(el.green, overview.hero.students === 0 ? html`` : renderHero(overview));
    mount(el.attention, renderAttention(overview));
    el.attention.setAttribute('aria-busy', 'false');
    for (const [target, render] of cards) {
      mount(target, render(overview));
      target.setAttribute('aria-busy', 'false');
    }
    applySizes(root);
    // Colunas do gráfico de atividade: altura vem de dados (CSP não aceita style inline).
    paintKpis();
  }

  function loadOverview() {
    const mine = ++overviewSeq;
    overview = null;
    overviewFailed = false;
    mount(el.green, skeleton(3));
    mount(el.attention, skeleton(3));
    for (const [target] of cards) mount(target, skeleton(3));
    // Mesmo endereço que o bloco "Jornada no período" pede ao abrir (o período salvo): o api.js junta as duas leituras numa só.
    const journeyPeriod = readSaved(ALUNAS_PERIOD_KEY, isBusinessPeriod, 'month');
    pack(api.get(`/api/v1/mentora/overview${buildQuery({ period: journeyPeriod })}`)).then((packed) => {
      if (disposed || mine !== overviewSeq) return;
      if (packed.status === 'ok' && isOverview(packed.value)) overview = packed.value;
      else overviewFailed = true;
      paintOverview();
    });
  }

  function loadSummary() {
    summary = null;
    summaryFailed = false;
    mount(el.summary, skeleton(3));
    pack(api.get('/api/v1/mentora/summary')).then((packed) => {
      if (disposed) return;
      if (packed.status === 'ok' && isSummary(packed.value)) summary = packed.value;
      else summaryFailed = true;
      paintKpis();
    });
  }

  /** "Reenviar convite" direto do painel: gera o novo link (o anterior deixa de valer) e mostra para copiar. */
  async function resendInvite(button_, id) {
    button_.disabled = true;
    try {
      const result = await api.post(`/api/v1/students/${encodeURIComponent(id)}/invites`, {});
      if (disposed) return;
      toast('Novo link de acesso gerado.', { tone: 'success' });
      if (result?.invite?.acceptUrl) await copyLinkDialog({ student: result.student, acceptUrl: result.invite.acceptUrl });
    } catch (error) {
      if (!disposed) toast(describeError(error), { tone: 'danger' });
    }
    if (disposed) return;
    loadOverview();
    loadSummary();
  }

  // Os ouvintes ficam na raiz da tela (recriada por `renderShell` a cada visita), então somem junto com ela.
  root.querySelector('.dash').addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const { action, id, which } = target.dataset;
    if (action === 'retry') {
      if (which === 'summary') loadSummary();
      else loadOverview();
    } else if (action === 'resend_invite') resendInvite(target, id);
    else if (action === 'schedule') navigate(`/alunas/${id}?sessao=1`);
  });

  loadSummary();
  loadOverview();
  const revenueHost = root.querySelector('#mp-revenue');
  const disposeRevenue = revenueHost ? mountRevenueHighlights({ host: revenueHost, api, title: 'PAD GOLD e marcos' }) : () => {};
  mountJourneyPeriod({ host: root.querySelector('#mp-period'), api, isDisposed: () => disposed });
  const businessHost = root.querySelector('#mp-business');
  if (businessHost) mountBusiness({ host: businessHost, api, isDisposed: () => disposed });

  return () => {
    disposed = true;
    unbindDonuts();
    disposeRevenue();
    dispose();
  };
}

// ---------------------------------------------------------------- seções (cada uma pede a própria permissão)

function journeyCard() {
  return html`<section class="dash-card" id="mp-period" aria-labelledby="mp-period-title" aria-busy="true">
    <div class="dash-card-head biz-toolbar"><h2 id="mp-period-title">Jornada no período</h2><div id="mp-period-filter"></div></div>
    <div id="mp-period-body">${skeleton(3)}</div>
  </section>`;
}

function revenueSection() {
  return html`<section class="mp-section" aria-labelledby="mp-sec-revenue">
    ${sectionHead('mp-sec-revenue', 'Faturamento das alunas', 'Valores declarados pelas próprias alunas. É outra medida: não se soma às vendas do Comercial.')}
    <div id="mp-revenue"></div>
  </section>`;
}

function businessSection() {
  return html`<section class="mp-section" id="mp-business" aria-labelledby="mp-sec-business">
    ${sectionHead('mp-sec-business', 'Negócio das alunas', 'Somas dos números do Comercial, do Financeiro e do Marketing das suas alunas, cada natureza no seu grupo. Nunca nomes de clientes nem de campanhas.', html`<div id="mpb-filter"></div>`)}
    <div id="mpb-body" aria-busy="true">${skeleton(4)}</div>
  </section>`;
}

/** Equipe sem `students.view`, mas com faturamento e/ou negócio: só as seções que o papel libera. */
function renderSectionsOnly({ root, session, api, navigate, canRevenue, canBusiness }) {
  const first = String(session.state.user?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const now = new Date();
  let disposed = false;
  const dispose = renderShell({
    root,
    session,
    navigate,
    active: 'home',
    heading: first ? `${greeting(now)}, ${first}.` : `${greeting(now)}.`,
    eyebrow: eyebrowDate(now),
    subtitle: session.state.user?.teamRole ? `Seu papel na equipe: ${session.state.user.teamRole}.` : 'Você faz parte da equipe da mentoria.',
    large: true,
    content: html`<div class="dash mp">${canRevenue ? revenueSection() : ''}${canBusiness ? businessSection() : ''}</div>`,
  });
  const revenueHost = root.querySelector('#mp-revenue');
  const disposeRevenue = revenueHost ? mountRevenueHighlights({ host: revenueHost, api, title: 'PAD GOLD e marcos' }) : () => {};
  const businessHost = root.querySelector('#mp-business');
  if (businessHost) mountBusiness({ host: businessHost, api, isDisposed: () => disposed });
  return () => {
    disposed = true;
    disposeRevenue();
    dispose();
  };
}
