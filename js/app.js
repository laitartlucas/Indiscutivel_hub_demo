import { APP_NAME } from './config.js';
import { createApi, describeError } from './lib/api.js';
import { focusHeading, mount } from './lib/dom.js';
import { html } from './lib/html.js';
import { parsePath, redirectTarget, resolveRoute } from './lib/router-core.js';
import { createSession } from './lib/session.js';
import { loadAccount, resetAccount } from './lib/account.js';
import { loadFunnels, resetFunnels } from './lib/pipeline-config.js';
import { loadSources, resetSources } from './lib/sources.js';
import { configureTasksBadge, resetTasksBadge } from './lib/tasks-badge.js';
import { configureNotifications, resetNotifications } from './lib/notifications.js';
import { button } from './ui/components.js';
import { installMenus } from './ui/menu.js';
import { configureTopbar } from './ui/topbar.js';
import { announceXp } from './lib/xp.js';
import { renderLoading } from './views/loading.js';
import { renderLogin } from './views/login.js';
import { renderNotFound } from './views/not-found.js';
import { DENIED_MESSAGE } from './lib/permissions.js';
import { toast } from './ui/toast.js';

installMenus();

const root = document.getElementById('app');
// `onXp`: toda resposta com o campo aditivo `xpAwarded` (tarefa concluída, oportunidade ganha, lead convertido, meta atingida, ação de desafio) vira o aviso "+N XP"; o campo `growth` vira "Conquista desbloqueada" / "Desafio concluído".
const api = createApi({ onUnauthorized: () => session.expire(), onXp: announceXp });
// Antes da primeira tela autenticada: foto, preferências (fuso, página inicial) e, para a aluna, funis e origens.
const session = createSession(api, {
  beforeReady: (user) => {
    if (user.mustChangePassword) return undefined;
    preloadViewFor(user);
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
  } else if (!state.user.mustChangePassword) {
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
function lazyView(path, name) {
  const entry = {
    lazy: true,
    ready: null,
    pending: null,
    load() {
      if (!entry.pending) preloadModuleDeps(path);
      entry.pending ??= import(path).then(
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
  firstAccess: { render: lazyView('./views/first-access.js', 'renderFirstAccess'), title: 'Primeiro acesso' },
  recover: { render: lazyView('./views/recover.js', 'renderRecover'), title: 'Esqueci minha senha' },
  reset: { render: lazyView('./views/reset.js', 'renderReset'), title: 'Redefinir senha' },
  terms: { render: lazyView('./views/legal.js', 'renderTerms'), title: 'Termos de uso' },
  privacy: { render: lazyView('./views/legal.js', 'renderPrivacy'), title: 'Política de privacidade' },
  activated: { render: lazyView('./views/activated.js', 'renderActivated'), title: 'Acesso ativado' },
  changePassword: { render: lazyView('./views/change-password.js', 'renderChangePassword'), title: 'Defina uma nova senha' },
  activate: { render: lazyView('./views/activate.js', 'renderActivate'), title: 'Ativar conta' },
  home: { render: lazyView('./views/home.js', 'renderHome'), title: 'Painel' },
  mentoraHome: { render: lazyView('./views/mentora-home.js', 'renderMentoraHome'), title: 'Painel' },
  students: { render: lazyView('./views/students.js', 'renderStudents'), title: 'Minhas alunas' },
  studentProfile: { render: lazyView('./views/student-profile.js', 'renderStudentProfile'), title: 'Aluna' },
  profile: { render: lazyView('./views/profile.js', 'renderProfile'), title: 'Meu perfil' },
  products: { render: lazyView('./views/products.js', 'renderProducts'), title: 'Produtos' },
  commercialOverview: { render: lazyView('./views/commercial-overview.js', 'renderCommercialOverview'), title: 'Comercial' },
  contacts: { render: lazyView('./views/contacts.js', 'renderContacts'), title: 'Contatos' },
  contactDetail: { render: lazyView('./views/contact-detail.js', 'renderContactDetail'), title: 'Contato' },
  pipeline: { render: lazyView('./views/pipeline.js', 'renderPipeline'), title: 'Pipeline' },
  opportunityDetail: { render: lazyView('./views/opportunity-detail.js', 'renderOpportunityDetail'), title: 'Oportunidade' },
  activities: { render: lazyView('./views/commercial-activities.js', 'renderCommercialActivities'), title: 'Atividades' },
  sales: { render: lazyView('./views/sales.js', 'renderSales'), title: 'Vendas' },
  saleDetail: { render: lazyView('./views/sale-detail.js', 'renderSaleDetail'), title: 'Venda' },
  receivables: { render: lazyView('./views/receivables.js', 'renderReceivables'), title: 'A receber' },
  marketingOverview: { render: lazyView('./views/marketing-overview.js', 'renderMarketingOverview'), title: 'Marketing' },
  campaigns: { render: lazyView('./views/campaigns.js', 'renderCampaigns'), title: 'Campanhas' },
  campaignDetail: { render: lazyView('./views/campaign-detail.js', 'renderCampaignDetail'), title: 'Campanha' },
  marketingSpend: { render: lazyView('./views/marketing-spend.js', 'renderMarketingSpend'), title: 'Investimentos' },
  instagram: { render: lazyView('./views/instagram.js', 'renderInstagram'), title: 'Instagram' },
  settings: { render: lazyView('./views/settings.js', 'renderSettings'), title: 'Configurações' },
  settingsMentora: { render: lazyView('./views/settings-mentora.js', 'renderSettingsMentora'), title: 'Configurações' },
  accountPassword: { render: lazyView('./views/account-password.js', 'renderAccountPassword'), title: 'Alterar senha' },
  tasks: { render: lazyView('./views/tasks.js', 'renderTasks'), title: 'Tarefas' },
  help: { render: lazyView('./views/help.js', 'renderHelp'), title: 'Central de ajuda' },
  notifications: { render: lazyView('./views/notifications.js', 'renderNotifications'), title: 'Notificações' },
  calendar: { render: lazyView('./views/calendar.js', 'renderCalendar'), title: 'Calendário' },
  goals: { render: lazyView('./views/goals.js', 'renderGoals'), title: 'Metas' },
  revenue: { render: lazyView('./views/revenue.js', 'renderRevenue'), title: 'Meu faturamento' },
  progress: { render: lazyView('./views/progress.js', 'renderProgress'), title: 'Meu progresso' },
  ranking: { render: lazyView('./views/ranking.js', 'renderRanking'), title: 'Evolução da comunidade' },
  reports: { render: lazyView('./views/reports.js', 'renderReports'), title: 'Relatórios' },
  achievements: { render: lazyView('./views/achievements.js', 'renderAchievements'), title: 'Conquistas' },
  challenges: { render: lazyView('./views/challenges.js', 'renderChallenges'), title: 'Desafios' },
  challengeDetail: { render: lazyView('./views/challenge-detail.js', 'renderChallengeDetail'), title: 'Desafio' },
  mentoraAchievements: { render: lazyView('./views/mentora-achievements.js', 'renderMentoraAchievements'), title: 'Conquistas' },
  mentoraChallenges: { render: lazyView('./views/mentora-challenges.js', 'renderMentoraChallenges'), title: 'Desafios' },
  mentoraChallengeDetail: { render: lazyView('./views/mentora-challenge-detail.js', 'renderMentoraChallengeDetail'), title: 'Desafio' },
  mentoraCheckins: { render: lazyView('./views/mentora-checkins.js', 'renderMentoraCheckins'), title: 'Check-ins' },
  mentoraValidations: { render: lazyView('./views/mentora-validations.js', 'renderMentoraValidations'), title: 'Validações' },
  followup: { render: lazyView('./views/followup.js', 'renderFollowup'), title: 'Acompanhamento' },
  mentoraRevenue: { render: lazyView('./views/mentora-revenue.js', 'renderMentoraRevenue'), title: 'Faturamento das alunas' },
  mentoraReports: { render: lazyView('./views/mentora-reports.js', 'renderMentoraReports'), title: 'Relatórios da mentoria' },
  team: { render: lazyView('./views/team.js', 'renderTeam'), title: 'Equipe' },
  permissions: { render: lazyView('./views/permissions.js', 'renderPermissions'), title: 'Permissões' },
  styleguide: { render: lazyView('./views/styleguide.js', 'renderStyleguide'), title: 'Guia de componentes' },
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
    const key = `${route.view}|${JSON.stringify(route.params ?? {})}|${session.state.status}|${session.state.user?.id ?? ''}|${session.state.user?.mustChangePassword ?? ''}|${session.state.user?.name ?? ''}|${(session.state.user?.permissions ?? []).join(',')}|${session.state.user?.teamRole ?? ''}|${session.state.reason ?? ''}|${location.hash.split('?')[1] ?? ''}`;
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
