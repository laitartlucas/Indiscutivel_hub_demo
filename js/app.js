import { APP_NAME } from './config.js';
import { createApi, describeError } from './lib/api.js';
import { focusHeading, mount } from './lib/dom.js';
import { html } from './lib/html.js';
import { parsePath, redirectTarget, resolveRoute } from './lib/router-core.js';
import { createSession } from './lib/session.js';
import { loadAccount, primeAccount, resetAccount } from './lib/account.js';
import { loadFunnels, primeFunnels, resetFunnels } from './lib/pipeline-config.js';
import { loadSources, primeSources, resetSources } from './lib/sources.js';
import { configureTasksBadge, resetTasksBadge } from './lib/tasks-badge.js';
import { configureNotifications, resetNotifications } from './lib/notifications.js';
import { button } from './ui/components.js';
import { installMenus } from './ui/menu.js';
import { bindAreaCharts } from './ui/area-chart.js';
import { bindBarCharts } from './ui/bar-chart.js';
import { bindDonuts } from './ui/donut.js';
import { bindHeatCalendar } from './ui/heat-calendar.js';
import { configureTopbar } from './ui/topbar.js';
import { announceXp } from './lib/xp.js';
import { renderLoading } from './views/loading.js';
import { renderLogin } from './views/login.js';
import { renderNotFound } from './views/not-found.js';
import { DENIED_MESSAGE } from './lib/permissions.js';
import { toast } from './ui/toast.js';

installMenus();
// Gráficos interativos (área, barras, rosca): a dica ao passar o mouse/teclado vale para toda tela, ligada uma vez só.
bindAreaCharts(document);
bindBarCharts(document);
bindDonuts(document);
bindHeatCalendar(document);

const root = document.getElementById('app');
// `onXp`: toda resposta com o campo aditivo `xpAwarded` (tarefa concluída, oportunidade ganha, lead convertido, meta atingida, ação de desafio) vira o aviso "+N XP"; o campo `growth` vira "Conquista desbloqueada" / "Desafio concluído".
const api = createApi({
  onUnauthorized: () => session.expire(),
  onXp: announceXp,
  // O servidor exige o aceite de termos novos: relê a sessão (o roteador leva à tela de aceite). Falha de rede: fica como está.
  onTermsRequired: () => void session.refresh().catch(() => undefined),
});
/** Conta que ainda não pode usar o app: troca de senha obrigatória ou termos vigentes ainda não aceitos. */
const blockedUser = (user) => user.mustChangePassword === true || (Array.isArray(user.legalPending) && user.legalPending.length > 0);
// Antes da primeira tela autenticada: foto, preferências (fuso, página inicial) e, para a aluna, funis e origens.
const session = createSession(api, {
  beforeReady: (user, boot) => {
    if (blockedUser(user)) return undefined;
    preloadViewFor(user);
    // O que veio com /auth/me?boot=1 já vale como a leitura desta sessão (os load* abaixo devolvem na hora).
    if (boot) {
      primeAccount(boot.profile ?? null, boot.preferences ?? null);
      if (user.role === 'user') {
        if (boot.funnels) primeFunnels(boot.funnels.funnels);
        if (boot.sources) primeSources(boot.sources.sources);
      }
    }
    const jobs = [loadAccount(api)];
    if (user.role === 'user') jobs.push(loadFunnels(api), loadSources(api));
    return Promise.all(jobs);
  },
});
configureTasksBadge(api);
configureNotifications(api);
configureTopbar(api);
session.subscribe((state) => {
  if (state.status !== 'authenticated') {
    resetTasksBadge();
    resetNotifications();
    resetFunnels();
    resetSources();
    resetAccount();
  } else if (!blockedUser(state.user)) {
    // Normalmente já vieram antes da primeira tela (beforeReady); isto cobre a troca de senha obrigatória e falhas anteriores.
    loadAccount(api);
    if (state.user.role === 'user') {
      loadFunnels(api);
      loadSources(api);
    }
  }
});

/**
 * Telas carregadas sob demanda: o primeiro acesso baixa só o núcleo do app e a tela aberta (antes, as ~80 telas iam juntas
 * na primeira carga). Depois que a tela fica pronta, as telas do menu são buscadas em segundo plano (prefetchMenuViews),
 * então a troca de tela continua imediata. O módulo carregado fica guardado: a tela renderiza síncrona dali em diante.
 */
function lazyView(path, name, loader) {
  // `loader` traz o import() com o caminho escrito por extenso: o empacotador (npm run build:web) só divide em pedaços o que
  // ele enxerga como texto fixo. Sem empacotador (desenvolvimento e demonstração) é o mesmo import(path).
  const entry = {
    lazy: true,
    ready: null,
    pending: null,
    load() {
      if (!entry.pending) preloadModuleDeps(path);
      entry.pending ??= (loader ? loader() : import(path)).then(
        (module) => (entry.ready = module[name]),
        (error) => {
          entry.pending = null; // tenta de novo na próxima vez (rede instável)
          throw error;
        },
      );
      return entry.pending;
    },
  };
  return entry;
}

/**
 * O servidor descreve, para cada tela, os módulos que ela traz além do núcleo (bloco #module-deps, índices das chaves do import
 * map). Ao abrir a tela, todos são pedidos de uma vez (modulepreload), em vez de um nível de import por vez. Sem o bloco (a
 * versão de demonstração, estática), nada muda.
 */
let moduleDeps;
const preloadedDeps = new Set();
function preloadModuleDeps(path) {
  try {
    if (moduleDeps === undefined) {
      const map = JSON.parse(document.querySelector('script[type="importmap"]')?.textContent || 'null');
      const deps = JSON.parse(document.getElementById('module-deps')?.textContent || 'null');
      moduleDeps = map?.imports && deps?.views ? { urls: Object.values(map.imports), views: deps.views } : null;
    }
    if (!moduleDeps) return;
    for (const index of moduleDeps.views[new URL(path, import.meta.url).pathname] ?? []) {
      const href = moduleDeps.urls[index];
      if (!href || preloadedDeps.has(href)) continue;
      preloadedDeps.add(href);
      const link = document.createElement('link');
      link.rel = 'modulepreload';
      link.href = href;
      document.head.append(link);
    }
  } catch {
    // só uma antecipação: o import() abaixo busca o que faltar
  }
}

const VIEWS = {
  loading: { render: renderLoading, title: 'Carregando' },
  login: { render: renderLogin, title: 'Entrar' },
  loginMentora: { render: (ctx) => renderLogin({ ...ctx, variant: 'mentora' }), title: 'Entrar — mentoria' },
  firstAccess: { render: lazyView('./views/first-access.js', 'renderFirstAccess', () => import('./views/first-access.js')), title: 'Primeiro acesso' },
  recover: { render: lazyView('./views/recover.js', 'renderRecover', () => import('./views/recover.js')), title: 'Esqueci minha senha' },
  reset: { render: lazyView('./views/reset.js', 'renderReset', () => import('./views/reset.js')), title: 'Redefinir senha' },
  terms: { render: lazyView('./views/legal.js', 'renderTerms', () => import('./views/legal.js')), title: 'Termos de uso' },
  privacy: { render: lazyView('./views/legal.js', 'renderPrivacy', () => import('./views/legal.js')), title: 'Política de privacidade' },
  activated: { render: lazyView('./views/activated.js', 'renderActivated', () => import('./views/activated.js')), title: 'Acesso ativado' },
  changePassword: { render: lazyView('./views/change-password.js', 'renderChangePassword', () => import('./views/change-password.js')), title: 'Defina uma nova senha' },
  legalAccept: { render: lazyView('./views/legal-accept.js', 'renderLegalAccept', () => import('./views/legal-accept.js')), title: 'Termos atualizados' },
  activate: { render: lazyView('./views/activate.js', 'renderActivate', () => import('./views/activate.js')), title: 'Ativar conta' },
  home: { render: lazyView('./views/home.js', 'renderHome', () => import('./views/home.js')), title: 'Painel' },
  mentoraHome: { render: lazyView('./views/mentora-home.js', 'renderMentoraHome', () => import('./views/mentora-home.js')), title: 'Painel' },
  students: { render: lazyView('./views/students.js', 'renderStudents', () => import('./views/students.js')), title: 'Minhas alunas' },
  studentProfile: { render: lazyView('./views/student-profile.js', 'renderStudentProfile', () => import('./views/student-profile.js')), title: 'Aluna' },
  profile: { render: lazyView('./views/profile.js', 'renderProfile', () => import('./views/profile.js')), title: 'Meu perfil' },
  products: { render: lazyView('./views/products.js', 'renderProducts', () => import('./views/products.js')), title: 'Produtos' },
  commercialOverview: { render: lazyView('./views/commercial-overview.js', 'renderCommercialOverview', () => import('./views/commercial-overview.js')), title: 'Comercial' },
  contacts: { render: lazyView('./views/contacts.js', 'renderContacts', () => import('./views/contacts.js')), title: 'Contatos' },
  contactDetail: { render: lazyView('./views/contact-detail.js', 'renderContactDetail', () => import('./views/contact-detail.js')), title: 'Contato' },
  pipeline: { render: lazyView('./views/pipeline.js', 'renderPipeline', () => import('./views/pipeline.js')), title: 'Pipeline' },
  opportunityDetail: { render: lazyView('./views/opportunity-detail.js', 'renderOpportunityDetail', () => import('./views/opportunity-detail.js')), title: 'Oportunidade' },
  activities: { render: lazyView('./views/commercial-activities.js', 'renderCommercialActivities', () => import('./views/commercial-activities.js')), title: 'Atividades' },
  sales: { render: lazyView('./views/sales.js', 'renderSales', () => import('./views/sales.js')), title: 'Vendas' },
  saleDetail: { render: lazyView('./views/sale-detail.js', 'renderSaleDetail', () => import('./views/sale-detail.js')), title: 'Venda' },
  receivables: { render: lazyView('./views/receivables.js', 'renderReceivables', () => import('./views/receivables.js')), title: 'A receber' },
  marketingOverview: { render: lazyView('./views/marketing-overview.js', 'renderMarketingOverview', () => import('./views/marketing-overview.js')), title: 'Marketing' },
  campaigns: { render: lazyView('./views/campaigns.js', 'renderCampaigns', () => import('./views/campaigns.js')), title: 'Campanhas' },
  campaignDetail: { render: lazyView('./views/campaign-detail.js', 'renderCampaignDetail', () => import('./views/campaign-detail.js')), title: 'Campanha' },
  customerSuccess: { render: lazyView('./views/customer-success.js', 'renderCustomerSuccess', () => import('./views/customer-success.js')), title: 'Sucesso do Cliente' },
  customerSuccessDetail: { render: lazyView('./views/customer-success-detail.js', 'renderCustomerSuccessDetail', () => import('./views/customer-success-detail.js')), title: 'Cliente' },
  marketingSpend: { render: lazyView('./views/marketing-spend.js', 'renderMarketingSpend', () => import('./views/marketing-spend.js')), title: 'Investimentos' },
  instagram: { render: lazyView('./views/instagram.js', 'renderInstagram', () => import('./views/instagram.js')), title: 'Instagram' },
  settings: { render: lazyView('./views/settings.js', 'renderSettings', () => import('./views/settings.js')), title: 'Configurações' },
  settingsCustomerSuccess: { render: lazyView('./views/settings-customer-success.js', 'renderSettingsCustomerSuccess', () => import('./views/settings-customer-success.js')), title: 'Configurações' },
  settingsMentora: { render: lazyView('./views/settings-mentora.js', 'renderSettingsMentora', () => import('./views/settings-mentora.js')), title: 'Configurações' },
  accountPassword: { render: lazyView('./views/account-password.js', 'renderAccountPassword', () => import('./views/account-password.js')), title: 'Alterar senha' },
  tasks: { render: lazyView('./views/tasks.js', 'renderTasks', () => import('./views/tasks.js')), title: 'Tarefas' },
  help: { render: lazyView('./views/help.js', 'renderHelp', () => import('./views/help.js')), title: 'Central de ajuda' },
  notifications: { render: lazyView('./views/notifications.js', 'renderNotifications', () => import('./views/notifications.js')), title: 'Notificações' },
  calendar: { render: lazyView('./views/calendar.js', 'renderCalendar', () => import('./views/calendar.js')), title: 'Calendário' },
  goals: { render: lazyView('./views/goals.js', 'renderGoals', () => import('./views/goals.js')), title: 'Metas' },
  revenue: { render: lazyView('./views/revenue.js', 'renderRevenue', () => import('./views/revenue.js')), title: 'Meu faturamento' },
  progress: { render: lazyView('./views/progress.js', 'renderProgress', () => import('./views/progress.js')), title: 'Meu progresso' },
  ranking: { render: lazyView('./views/ranking.js', 'renderRanking', () => import('./views/ranking.js')), title: 'Evolução da comunidade' },
  reports: { render: lazyView('./views/reports.js', 'renderReports', () => import('./views/reports.js')), title: 'Relatórios' },
  achievements: { render: lazyView('./views/achievements.js', 'renderAchievements', () => import('./views/achievements.js')), title: 'Conquistas' },
  challenges: { render: lazyView('./views/challenges.js', 'renderChallenges', () => import('./views/challenges.js')), title: 'Desafios' },
  challengeDetail: { render: lazyView('./views/challenge-detail.js', 'renderChallengeDetail', () => import('./views/challenge-detail.js')), title: 'Desafio' },
  mentoraAchievements: { render: lazyView('./views/mentora-achievements.js', 'renderMentoraAchievements', () => import('./views/mentora-achievements.js')), title: 'Conquistas' },
  mentoraChallenges: { render: lazyView('./views/mentora-challenges.js', 'renderMentoraChallenges', () => import('./views/mentora-challenges.js')), title: 'Desafios' },
  mentoraChallengeDetail: { render: lazyView('./views/mentora-challenge-detail.js', 'renderMentoraChallengeDetail', () => import('./views/mentora-challenge-detail.js')), title: 'Desafio' },
  mentoraCheckins: { render: lazyView('./views/mentora-checkins.js', 'renderMentoraCheckins', () => import('./views/mentora-checkins.js')), title: 'Check-ins' },
  mentoraValidations: { render: lazyView('./views/mentora-validations.js', 'renderMentoraValidations', () => import('./views/mentora-validations.js')), title: 'Validações' },
  followup: { render: lazyView('./views/followup.js', 'renderFollowup', () => import('./views/followup.js')), title: 'Acompanhamento' },
  mentoraWeeklyCheckin: { render: lazyView('./views/mentora-weekly-checkin.js', 'renderMentoraWeeklyCheckin', () => import('./views/mentora-weekly-checkin.js')), title: 'Check-in semanal' },
  weeklyCheckin: { render: lazyView('./views/weekly-checkin.js', 'renderWeeklyCheckin', () => import('./views/weekly-checkin.js')), title: 'Check-in semanal' },
  mentoraRevenue: { render: lazyView('./views/mentora-revenue.js', 'renderMentoraRevenue', () => import('./views/mentora-revenue.js')), title: 'Faturamento das alunas' },
  mentoraReports: { render: lazyView('./views/mentora-reports.js', 'renderMentoraReports', () => import('./views/mentora-reports.js')), title: 'Relatórios da mentoria' },
  team: { render: lazyView('./views/team.js', 'renderTeam', () => import('./views/team.js')), title: 'Equipe' },
  permissions: { render: lazyView('./views/permissions.js', 'renderPermissions', () => import('./views/permissions.js')), title: 'Permissões' },
  styleguide: { render: lazyView('./views/styleguide.js', 'renderStyleguide', () => import('./views/styleguide.js')), title: 'Guia de componentes' },
  notFound: { render: renderNotFound, title: 'Página não encontrada' },
};

let cleanup = null;
let lastKey = null;
/** Cada render() reserva um número: só o mais recente pode concluir uma tela que estava baixando. */
let renderSeq = 0;
let fatal = false;

/** A tela que vai abrir começa a baixar junto com as leituras do beforeReady (e não só depois delas). Nunca falha a entrada. */
function preloadViewFor(user) {
  try {
    const route = resolveRoute(parsePath(location.hash), { status: 'authenticated', user, reason: null });
    const view = route.view ? VIEWS[route.view] : null;
    if (view?.render?.lazy) view.render.load().catch(() => {});
  } catch {
    // só uma antecipação
  }
}

/**
 * Depois da primeira tela pronta, em segundo plano: baixa as telas que o menu oferece a quem entrou (o mesmo roteador decide
 * para onde cada link leva). Uma vez por sessão. Espera a tela terminar de carregar os dados (nada de esqueleto nem
 * aria-busy no <main>, até ~10 s) para não disputar a rede do celular com ela; sem requestIdleCallback (Safari), um atraso.
 */
let prefetched = false;
function whenSettled(fn, tries = 20) {
  const busy = root.querySelector('main .skeleton, main [aria-busy="true"]:not(button)');
  if (busy && tries > 0) {
    setTimeout(() => whenSettled(fn, tries - 1), 500);
    return;
  }
  (globalThis.requestIdleCallback ?? ((cb) => setTimeout(cb, 300)))(fn);
}
function prefetchMenuViews() {
  if (prefetched) return;
  prefetched = true;
  whenSettled(() => {
    const keys = new Set();
    for (const link of document.querySelectorAll('a[href^="#/"]')) {
      const route = resolveRoute(parsePath(link.getAttribute('href')), session.state);
      if (route.view && VIEWS[route.view]?.render?.lazy) keys.add(route.view);
    }
    for (const key of keys) VIEWS[key].render.load().catch(() => {});
  });
}

function navigate(path) {
  // Vai direto ao destino final (sem entrada extra no histórico quando a rota redireciona).
  const route = resolveRoute(parsePath(`#${path}`), session.state);
  const target = redirectTarget(route, `#${path}`) ?? path;
  if (location.hash === `#${target}`) render();
  else location.hash = target;
}

function render() {
  if (fatal) return; // a tela de erro só sai pelo botão "Tentar de novo"
  try {
    const route = resolveRoute(parsePath(location.hash), session.state);
    if (route.redirect) {
      // Equipe sem permissão para a tela pedida: vai ao Painel e diz por quê (o servidor já barraria as chamadas).
      if (route.denied) toast(DENIED_MESSAGE, { tone: 'warn' });
      location.replace(`#${redirectTarget(route, location.hash)}`);
      return;
    }
    // Evita renderizar duas vezes a mesma tela com o mesmo estado (hashchange + mudança de sessão).
    const key = `${route.view}|${JSON.stringify(route.params ?? {})}|${session.state.status}|${session.state.user?.id ?? ''}|${session.state.user?.mustChangePassword ?? ''}|${(session.state.user?.legalPending ?? []).join(',')}|${session.state.user?.name ?? ''}|${(session.state.user?.permissions ?? []).join(',')}|${session.state.user?.teamRole ?? ''}|${session.state.reason ?? ''}|${location.hash.split('?')[1] ?? ''}`;
    if (key === lastKey && route.view !== 'loading') return;

    // Rota apontando para uma tela não registrada nunca derruba o app: cai em "não encontrada".
    const view = VIEWS[route.view] ?? VIEWS.notFound;
    const renderView = typeof view.render === 'function' ? view.render : view.render.ready;
    const mine = ++renderSeq;
    if (!renderView) {
      // Primeira visita a esta tela: busca o módulo e renderiza quando chegar (se a usuária não tiver ido para outra tela).
      // Enquanto isso, a tela atual fica como está; sem tela nenhuma ainda (abertura do app), mostra o carregamento.
      if (!cleanup) {
        cleanup = VIEWS.loading.render({ root, session, api, navigate, params: {} }) ?? null;
        lastKey = null;
      }
      view.render.load().then(
        () => {
          if (mine === renderSeq) render();
        },
        (error) => {
          if (mine === renderSeq) renderFatal(error);
        },
      );
      return;
    }
    cleanup?.();
    cleanup = null;
    document.title = `${view.title} — ${APP_NAME}`;
    cleanup = renderView({ root, session, api, navigate, params: route.params ?? {} }) ?? null;
    lastKey = key;
    if (session.state.status === 'authenticated') prefetchMenuViews();
    // O foco no <h1> já é o anúncio da nova tela (sem duplicar com a região viva). O carregamento é silencioso.
    if (route.view !== 'loading') focusHeading(root);
  } catch (error) {
    console.error('Falha ao renderizar a tela', error);
    renderFatal(error);
  }
}

function renderFatal(error) {
  fatal = true;
  lastKey = null;
  try {
    cleanup?.();
  } catch (cleanupError) {
    console.error('Falha ao limpar a tela', cleanupError);
  }
  cleanup = null;
  document.title = `Não foi possível carregar — ${APP_NAME}`;
  mount(root, html`<main id="main" class="center-page"><div class="stack"><h1>Não foi possível carregar</h1><p class="muted">${describeError(error)}</p>${button({ label: 'Tentar de novo', id: 'retry' })}</div></main>`);
  root.querySelector('#retry').addEventListener('click', start);
  focusHeading(root);
}

/**
 * Na abertura, antes de saber quem entrou: se o endereço só existe para UM papel (ex.: #/comercial é só da aluna), a tela já
 * começa a baixar junto com a conferência da sessão. Endereços de mais de um papel (como "/") esperam a sessão.
 */
function preloadViewForAddress() {
  try {
    const views = new Set();
    for (const role of ['user', 'admin']) {
      const route = resolveRoute(parsePath(location.hash), { status: 'authenticated', user: { id: '', role, mustChangePassword: false, permissions: [] }, reason: null });
      if (route.view && VIEWS[route.view]?.render?.lazy) views.add(route.view);
    }
    if (views.size === 1) VIEWS[[...views][0]].render.load().catch(() => {});
  } catch {
    // só uma antecipação
  }
}

async function start() {
  fatal = false;
  lastKey = null;
  render();
  if (fatal) return;
  preloadViewForAddress();
  try {
    await session.restore();
  } catch (error) {
    renderFatal(error);
  }
}

// Equipe: a cada troca de tela relê as permissões (se a mentora mudou o papel, o menu e a tela acompanham sem recarregar).
window.addEventListener('hashchange', () => {
  // O endereço de fato mudou: telas que gravam filtros com replaceState (sem hashchange) deixam a chave antiga igual à nova
  // quando se volta ao endereço de antes, e a tela não seria refeita.
  lastKey = null;
  render();
  session.syncPermissions();
});
session.subscribe(render);
start();
