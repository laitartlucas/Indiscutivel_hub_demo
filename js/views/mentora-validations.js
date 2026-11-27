import { ApiError } from '../lib/api.js';
import { mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { instantDayMonthYear, xpText } from '../lib/growth.js';
import { can } from '../lib/permissions.js';
import { buildQuery, hashParam, pageInfo } from '../lib/query.js';
import { pageOffset } from '../lib/list-state.js';
import {
  REJECT_FEEDBACK_MAX,
  SUBMISSION_FILTERS,
  isSubmissionRow,
  rejectFeedbackError,
  statusFromHash,
  submissionErrorMessage,
  submissionNeedsReload,
  submissionStatus,
  validationsHash,
} from '../lib/submissions.js';
import { icon } from '../ih-icons.js';
import { renderShell } from '../shell.js';
import { alert, button, emptyState, selectField, skeleton } from '../ui/components.js';
import { confirmDialog } from '../ui/dialog.js';
import { openTrackedFormDialog } from '../ui/form-dialog.js';
import { pager } from '../ui/table.js';
import { toast } from '../ui/toast.js';
import { evidenceFiles, submissionBadge } from './action-evidence.js';
import { filesBlock, linksList, openPhotoViewer } from './journey-ui.js';

// Validações (mentora e equipe, #/gestao/validacoes; ajustes de 26/11, D3): as evidências que as alunas enviam nas ações
// manuais dos desafios. Leitura com students.view; Validar (o XP da ação entra) e Devolver (com comentário) pedem
// challenges.manage. Os filtros (desafio, aluna, situação) ficam no endereço, como na tela de Check-ins.

const LIMIT = 10;

/** Arquivos da evidência com endereço para abrir/baixar: o do servidor ou a rota de arquivos da mentora. */
const filesOf = (row) => evidenceFiles(row?.files, (id) => `/api/v1/mentora/submission-files/${encodeURIComponent(id)}`);

function statusSegments(current) {
  return html`<span class="segments-label" id="mvl-status-label">Situação</span><div class="segments" role="group" aria-labelledby="mvl-status-label">${SUBMISSION_FILTERS.map(
    (s) => html`<button${attrs({ type: 'button', class: 'segment', 'data-status': s.id, 'aria-pressed': String(s.id === current) })}>${s.label}</button>`,
  )}</div>`;
}

function optionsWith(list, current, allLabel, unknownLabel) {
  const options = [{ value: '', label: allLabel }, ...list];
  if (current && !list.some((o) => o.value === current)) options.splice(1, 0, { value: current, label: unknownLabel });
  return options;
}

/** Uma evidência para leitura, com Validar/Devolver quando está aguardando e a pessoa pode decidir. */
export function submissionArticle(row, { canReview = false } = {}) {
  const id = `mvl-${row.id}`;
  const status = submissionStatus(row);
  const xp = Number(row.actionXp ?? row.xp) || 0;
  const sentAt = row.submittedAt ?? row.updatedAt ?? row.createdAt ?? null;
  return html`<article${attrs({ class: 'jr-checkin adj-sub', 'aria-labelledby': id, 'data-submission': row.id })}>
    <header class="jr-checkin-head">
      <div class="jr-checkin-title-wrap">
        <p class="jr-checkin-context">${row.studentName ? html`<a class="jr-checkin-who" href="#/alunas/${encodeURIComponent(row.studentId ?? '')}">${row.studentName}</a>` : ''}${row.studentName && row.challengeTitle ? html`<span aria-hidden="true"> · </span>` : ''}${row.challengeTitle ? html`<span>${row.challengeTitle}</span>` : ''}</p>
        <h3 class="jr-checkin-title" id="${id}">${row.actionTitle ?? 'Ação do desafio'}</h3>
      </div>
      <div class="jr-checkin-badges">${submissionBadge(status)}${xp > 0 ? html`<span class="adj-xp">${xpText(xp)}</span>` : ''}</div>
    </header>
    ${row.note ? html`<p class="jr-checkin-body">${row.note}</p>` : html`<p class="muted jr-checkin-body-empty">Sem texto.</p>`}
    ${linksList(row.links)}
    ${filesBlock(filesOf(row))}
    ${status === 'rejected' && row.feedback ? html`<div class="jr-feedback"><p class="jr-feedback-cap">Devolvida${row.reviewedByName ? ` por ${row.reviewedByName}` : ''}${row.reviewedAt ? html` · <time datetime="${row.reviewedAt}">${instantDayMonthYear(row.reviewedAt)}</time>` : ''}</p><p class="jr-feedback-text">${row.feedback}</p></div>` : ''}
    ${status === 'validated' ? html`<p class="adj-ev-when">Validada${row.reviewedByName ? ` por ${row.reviewedByName}` : ''}${row.reviewedAt ? html` em <time datetime="${row.reviewedAt}">${instantDayMonthYear(row.reviewedAt)}</time>` : ''}.</p>` : ''}
    <p class="jr-checkin-stamp">${sentAt ? html`Enviada em <time datetime="${sentAt}">${instantDayMonthYear(sentAt)}</time>` : ''}${Number(row.resubmissions) > 0 ? ` · ${Number(row.resubmissions)}º reenvio` : ''}</p>
    ${canReview && status === 'pending'
      ? html`<div class="jr-checkin-actions">
          <button${attrs({ type: 'button', class: 'btn btn-primary btn-sm', 'data-action': 'validate', 'data-submission': row.id })}>${icon('check', { size: 15, stroke: 2.2 })}<span>Validar</span></button>
          <button${attrs({ type: 'button', class: 'btn btn-ghost btn-sm', 'data-action': 'reject', 'data-submission': row.id })}>${icon('refresh', { size: 15 })}<span>Devolver</span></button>
        </div>`
      : ''}
  </article>`;
}

function rejectBody(row) {
  return html`<div class="field">
    <label class="field-label" for="mvl-feedback">O que a aluna precisa corrigir</label>
    <div class="field-control"><textarea${attrs({ id: 'mvl-feedback', name: 'feedback', class: 'field-input jr-textarea', rows: '5', maxlength: String(REJECT_FEEDBACK_MAX), required: true, 'aria-required': 'true', 'aria-describedby': 'mvl-feedback-hint mvl-feedback-error' })}>${row.feedback ?? ''}</textarea></div>
    <p class="field-hint" id="mvl-feedback-hint">A aluna vê este comentário na ação e pode corrigir e reenviar. Até ${REJECT_FEEDBACK_MAX.toLocaleString('pt-BR')} caracteres.</p>
    <p class="field-error" id="mvl-feedback-error" role="alert"></p>
  </div>`;
}

export function renderMentoraValidations({ root, session, api, navigate }) {
  const user = session.state.user;
  const canReview = can(user, 'challenges.manage');
  let disposed = false;
  let seq = 0;
  let busy = false;
  let rows = [];
  let total = 0;
  let challenges = [];
  let students = [];
  let state = {
    challengeId: hashParam('desafio'),
    studentId: hashParam('aluna'),
    status: statusFromHash(hashParam('situacao')),
    offset: 0,
  };

  const dispose = renderShell({
    root,
    session,
    navigate,
    active: 'mg-validations',
    heading: 'Validações',
    eyebrow: 'Crescimento',
    subtitle: canReview
      ? 'Confira as evidências das ações dos desafios. Ao validar, os pontos da ação entram para a aluna; ao devolver, ela corrige e reenvia.'
      : 'As evidências que as alunas enviam nas ações dos desafios. Validar e devolver pedem a permissão de gerenciar desafios.',
    content: html`<div class="toolbar jr-toolbar">
        <div class="toolbar-actions jr-filters">
          <div id="mvl-challenge-host">${selectField({ id: 'mvl-challenge', label: 'Desafio', value: state.challengeId, options: optionsWith([], state.challengeId, 'Todos os desafios', 'Desafio selecionado') })}</div>
          <div id="mvl-student-host">${selectField({ id: 'mvl-student', label: 'Aluna', value: state.studentId, options: optionsWith([], state.studentId, 'Todas as alunas', 'Aluna selecionada') })}</div>
          ${button({ label: 'Limpar filtros', variant: 'ghost', id: 'mvl-clear', extra: { hidden: true } })}
        </div>
      </div>
      <div class="segments-row" id="mvl-status">${statusSegments(state.status)}</div>
      <p class="sr-only" id="mvl-live" role="status" aria-live="polite"></p>
      <div id="mvl-list" aria-busy="true">${skeleton(4)}</div>`,
  });

  const list = root.querySelector('#mvl-list');
  const challengeHost = root.querySelector('#mvl-challenge-host');
  const studentHost = root.querySelector('#mvl-student-host');
  const statusHost = root.querySelector('#mvl-status');
  const clearButton = root.querySelector('#mvl-clear');
  const live = root.querySelector('#mvl-live');
  const hasFilters = () => Boolean(state.challengeId || state.studentId || state.status !== 'pending');
  const say = (text) => {
    live.textContent = text;
  };

  function paintFilters() {
    const focus = document.activeElement?.id;
    mount(challengeHost, selectField({ id: 'mvl-challenge', label: 'Desafio', value: state.challengeId, options: optionsWith(challenges, state.challengeId, 'Todos os desafios', rows.find((r) => r.challengeId === state.challengeId)?.challengeTitle ?? 'Desafio selecionado') }));
    mount(studentHost, selectField({ id: 'mvl-student', label: 'Aluna', value: state.studentId, options: optionsWith(students, state.studentId, 'Todas as alunas', rows.find((r) => r.studentId === state.studentId)?.studentName ?? 'Aluna selecionada') }));
    const focusedStatus = statusHost.contains(document.activeElement) ? document.activeElement.dataset.status : null;
    mount(statusHost, statusSegments(state.status));
    if (focusedStatus !== null && focusedStatus !== undefined) statusHost.querySelector(`[data-status="${CSS.escape(focusedStatus)}"]`)?.focus();
    if (focus === 'mvl-challenge' || focus === 'mvl-student') root.querySelector(`#${focus}`)?.focus();
    clearButton.hidden = !hasFilters();
  }

  function syncAddress() {
    window.history.replaceState(null, '', validationsHash(state));
  }

  function paintList() {
    if (rows.length === 0) {
      const pendingOnly = state.status === 'pending' && !state.challengeId && !state.studentId;
      mount(list, pendingOnly
        ? emptyState({ iconName: 'desafios', title: 'Nenhuma evidência aguardando validação', message: 'Quando uma aluna enviar a evidência de uma ação de desafio, ela aparece aqui para a equipe conferir.' })
        : emptyState({ iconName: 'search', title: 'Nenhuma evidência com esses filtros', message: 'Troque o desafio, a aluna ou a situação, ou limpe os filtros.', action: button({ label: 'Limpar filtros', variant: 'ghost', extra: { 'data-action': 'clear' } }) }));
      return;
    }
    mount(list, html`<div class="jr-checkins" aria-label="Evidências">${rows.map((r) => submissionArticle(r, { canReview }))}</div>
      ${pager({ info: pageInfo({ limit: LIMIT, offset: state.offset, total }), total })}`);
  }

  async function load() {
    const mine = ++seq;
    list.setAttribute('aria-busy', 'true');
    try {
      const result = await api.get(`/api/v1/mentora/submissions${buildQuery({ challengeId: state.challengeId, studentId: state.studentId, status: state.status, limit: LIMIT, offset: state.offset })}`);
      if (disposed || mine !== seq) return;
      const raw = Array.isArray(result?.rows) ? result.rows : Array.isArray(result?.data) ? result.data : [];
      rows = raw.filter(isSubmissionRow);
      total = Number.isInteger(result?.total) ? result.total : Number.isInteger(result?.page?.total) ? result.page.total : rows.length;
      if (rows.length === 0 && state.offset > 0 && total > 0) {
        state = { ...state, offset: Math.floor((total - 1) / LIMIT) * LIMIT };
        return void load();
      }
      paintList();
      paintFilters();
    } catch (error) {
      if (disposed || mine !== seq) return;
      mount(list, html`<div class="stack">${alert({ tone: 'danger', title: 'Não foi possível carregar as evidências', message: submissionErrorMessage(error) })}<div class="row">${button({ label: 'Tentar de novo', variant: 'ghost', extra: { 'data-action': 'retry' } })}</div></div>`);
    }
    list.setAttribute('aria-busy', 'false');
  }

  /** Filtros: desafios publicados e alunas. Falhar aqui não impede de ler as evidências. */
  async function loadChoices() {
    const [chal, studs] = await Promise.allSettled([
      api.get('/api/v1/mentora/challenges'),
      (async () => {
        const all = [];
        for (let offset = 0; offset < 1000; offset += 100) {
          const page = await api.get(`/api/v1/mentora/students${buildQuery({ sort: 'name', order: 'asc', limit: 100, offset })}`);
          all.push(...(page?.data ?? []));
          if (!page?.page || all.length >= page.page.total || (page.data ?? []).length === 0) break;
        }
        return all;
      })(),
    ]);
    if (disposed) return;
    if (chal.status === 'fulfilled' && Array.isArray(chal.value?.data)) {
      challenges = chal.value.data.filter((c) => c.status !== 'draft').map((c) => ({ value: c.id, label: c.title }));
    }
    if (studs.status === 'fulfilled') students = studs.value.map((s) => ({ value: s.id, label: s.name }));
    paintFilters();
  }

  function setFilters(patch) {
    state = { ...state, ...patch, offset: 0 };
    syncAddress();
    paintFilters();
    load();
  }

  /** Depois de decidir: recarrega (no filtro "Aguardando" ela sai da lista) e leva o foco à próxima evidência. */
  async function afterReview(id, message) {
    toast(message, { tone: 'success' });
    say(message);
    await load();
    (list.querySelector(`[data-action="validate"][data-submission="${CSS.escape(id)}"]`) ?? list.querySelector('[data-action="validate"]') ?? root.querySelector('h1'))?.focus();
  }

  async function validate(id) {
    const row = rows.find((r) => r.id === id);
    if (!row || busy || !canReview) return;
    busy = true;
    try {
      const xp = Number(row.actionXp ?? row.xp) || 0;
      const ok = await confirmDialog({
        title: 'Validar esta ação?',
        message: `${xp > 0 ? `${row.studentName ?? 'A aluna'} recebe ${xpText(xp)} e a ação conta como feita.` : `A ação conta como feita para ${row.studentName ?? 'a aluna'}.`} Ela recebe um aviso. Depois de validada, a evidência fica só para leitura.`,
        confirmLabel: 'Validar',
      });
      if (!ok || disposed) return;
      try {
        const result = await api.post(`/api/v1/mentora/submissions/${encodeURIComponent(id)}/validate`, { version: row.version });
        if (disposed) return;
        const gained = Number(result?.xpAwarded) > 0 ? ` +${Number(result.xpAwarded)} XP para ${row.studentName ?? 'a aluna'}.` : '';
        await afterReview(id, `Ação validada.${gained} ${row.studentName ?? 'A aluna'} foi avisada.`);
      } catch (error) {
        if (disposed) return;
        toast(submissionErrorMessage(error), { tone: 'danger' });
        if (submissionNeedsReload(error)) await load();
      }
    } finally {
      busy = false;
    }
  }

  async function reject(id) {
    const row = rows.find((r) => r.id === id);
    if (!row || busy || !canReview) return;
    busy = true;
    try {
      const { saved, hadFailure } = await openTrackedFormDialog({
        title: 'Devolver para a aluna',
        description: `${row.studentName ? `${row.studentName} · ` : ''}${row.actionTitle ?? 'Ação do desafio'}. A ação fica sem pontos até ela corrigir e reenviar; ela recebe um aviso com o seu comentário.`,
        submitLabel: 'Devolver',
        busyLabel: 'Devolvendo…',
        body: rejectBody(row),
        validators: { feedback: rejectFeedbackError },
        onSubmit: async (values) => {
          try {
            await api.post(`/api/v1/mentora/submissions/${encodeURIComponent(id)}/reject`, { feedback: values.feedback.trim(), version: row.version });
          } catch (error) {
            if (!(error instanceof ApiError)) throw error;
            throw new ApiError({ status: error.status >= 500 ? 400 : error.status, code: error.code, detail: submissionErrorMessage(error), errors: error.errors, requestId: error.requestId });
          }
        },
      });
      if (disposed) return;
      if (saved) await afterReview(id, `Evidência devolvida. ${row.studentName ?? 'A aluna'} foi avisada.`);
      else if (hadFailure) await load();
    } finally {
      busy = false;
    }
  }

  challengeHost.addEventListener('change', (event) => {
    if (event.target.id === 'mvl-challenge') setFilters({ challengeId: event.target.value });
  });
  studentHost.addEventListener('change', (event) => {
    if (event.target.id === 'mvl-student') setFilters({ studentId: event.target.value });
  });
  statusHost.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-status]');
    if (!choice || choice.getAttribute('aria-pressed') === 'true') return;
    setFilters({ status: choice.dataset.status });
  });
  const clearAll = () => {
    setFilters({ challengeId: '', studentId: '', status: 'pending' });
    root.querySelector('#mvl-challenge')?.focus();
  };
  clearButton.addEventListener('click', clearAll);
  list.addEventListener('click', (event) => {
    const pageButton = event.target.closest('[data-page]');
    if (pageButton) {
      state = { ...state, offset: pageOffset(pageButton.dataset.page, state.offset, LIMIT) };
      load();
      root.querySelector('h1')?.scrollIntoView?.({ block: 'start' });
      return;
    }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const { action } = target.dataset;
    if (action === 'retry') load();
    else if (action === 'clear') clearAll();
    else if (action === 'validate') validate(target.dataset.submission);
    else if (action === 'reject') reject(target.dataset.submission);
    else if (action === 'view-photo') {
      const file = rows.flatMap(filesOf).find((f) => f.id === target.dataset.file);
      if (file) openPhotoViewer(file);
    }
  });

  clearButton.hidden = !hasFilters();
  load();
  loadChoices();

  return () => {
    disposed = true;
    dispose();
  };
}
