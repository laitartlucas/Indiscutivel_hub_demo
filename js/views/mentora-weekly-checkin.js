import { describeError } from '../lib/api.js';
import { initials, mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { NO_CLASS } from '../lib/mentora.js';
import { can } from '../lib/permissions.js';
import { buildQuery, hashParam } from '../lib/query.js';
import { statusInfo, weekSpan, whenText } from '../lib/weekly-checkin.js';
import { icon } from '../ih-icons.js';
import { renderShell } from '../shell.js';
import { avatarContent, badge, button, emptyState, selectField } from '../ui/components.js';
import { createListLoader } from '../ui/list-view.js';
import { toast } from '../ui/toast.js';
import { openAnswerDialog, openQuestionsDialog } from './weekly-checkin-dialogs.js';

// Check-in semanal (30/11/2026): a mentora escreve as perguntas, vê quem respondeu na semana e dá o feedback.
// Rota: #/acompanhamento/check-in (e #/acompanhamento/check-in/:id, que abre uma resposta: link do aviso).

const SEG_MAX = 4;

function studentAvatar(s) {
  return html`<span class="mp-avatar" aria-hidden="true">${s.avatarUrl ? avatarContent(s.name, s.avatarUrl) : initials(s.name)}</span>`;
}

function turmaControl(classNames, current) {
  const options = [{ value: '', label: 'Todas' }, ...classNames.map((name) => ({ value: name, label: name })), { value: NO_CLASS, label: 'Sem turma' }];
  if (current && !options.some((o) => o.value === current)) options.splice(1, 0, { value: current, label: current });
  if (classNames.length <= SEG_MAX) {
    return html`<div class="seg" role="group" aria-label="Filtrar por turma">${options.map(
      (o) => html`<button${attrs({ type: 'button', class: `seg-btn${o.value === current ? ' is-on' : ''}`, 'data-turma': o.value, 'aria-pressed': String(o.value === current) })}>${o.label}</button>`,
    )}</div>`;
  }
  return selectField({ id: 'wk-turma-select', label: 'Turma', value: current, options: options.map((o) => ({ value: o.value, label: o.value === '' ? 'Todas as turmas' : o.label })) });
}

function weekControl(week) {
  return html`<div class="fu-week-nav" role="group" aria-label="Semana do check-in">
    <button${attrs({ type: 'button', class: 'btn btn-ghost fu-icon-btn', 'data-week': 'prev', disabled: !week.previous, 'aria-label': 'Semana anterior' })}>${icon('chevronLeft', { size: 18, stroke: 2 })}</button>
    <span class="fu-week-label" role="status"><strong>Semana de ${weekSpan(week.start, week.end)}</strong>${week.current ? html` <span class="mp-muted">· atual</span>` : ''}</span>
    <button${attrs({ type: 'button', class: 'btn btn-ghost fu-icon-btn', 'data-week': 'next', disabled: !week.next, 'aria-label': 'Semana seguinte' })}>${icon('chevronRight', { size: 18, stroke: 2 })}</button>
    ${week.current ? '' : button({ label: 'Semana atual', variant: 'ghost', small: true, extra: { 'data-week': 'now' } })}
  </div>`;
}

function summaryCards(result) {
  const s = result.summary;
  return html`<div class="fu-summary">
    <div class="fu-card" role="group" aria-label="Responderam">
      <span class="fu-card-text"><span class="fu-card-label">Responderam</span><span class="fu-card-note">semana de ${weekSpan(result.week.start, result.week.end)}</span></span>
      <span class="fu-card-value">${s.answered}/${s.students}</span>
    </div>
    <div${attrs({ class: `fu-card${s.waiting > 0 ? ' is-risk' : ''}`, role: 'group', 'aria-label': 'Aguardando feedback' })}>
      <span class="fu-card-text"><span class="fu-card-label">Aguardando feedback</span><span class="fu-card-note">responderam e esperam vocês</span></span>
      <span class="fu-card-value">${s.waiting}</span>
    </div>
    <div class="fu-card" role="group" aria-label="Feedback enviado">
      <span class="fu-card-text"><span class="fu-card-label">Feedback enviado</span><span class="fu-card-note">nesta semana</span></span>
      <span class="fu-card-value">${s.reviewed}</span>
    </div>
  </div>`;
}

function formCard(form, canManage) {
  const state = !form
    ? html`<span class="mp-muted">Carregando…</span>`
    : form.configured && form.enabled
      ? html`${badge('Aberto', 'good')} <span>${form.questions.length} ${form.questions.length === 1 ? 'pergunta' : 'perguntas'}</span>`
      : form.configured
        ? html`${badge('Desligado', 'neutral')} <span class="mp-muted">As alunas não veem o check-in.</span>`
        : html`${badge('Ainda não configurado', 'warn')} <span class="mp-muted">Escreva as perguntas para abrir o check-in.</span>`;
  const list = form?.questions?.length
    ? html`<ol class="wk-questions">${form.questions.map((q) => html`<li>${q.text}${q.required ? '' : html` <span class="mp-muted">(opcional)</span>`}</li>`)}</ol>`
    : '';
  return html`<section class="card wk-form" aria-labelledby="wk-form-title">
    <div class="wk-form-head">
      <div>
        <h2 class="wk-title" id="wk-form-title">Perguntas da semana</h2>
        <p class="wk-form-state">${state}</p>
      </div>
      ${canManage ? button({ label: form?.configured ? 'Editar perguntas' : 'Escrever perguntas', variant: form?.configured ? 'ghost' : 'primary', small: true, disabled: !form, iconStart: icon('edit', { size: 15, stroke: 2 }), extra: { 'data-action': 'edit-form' } }) : ''}
    </div>
    ${form?.configured && form.intro ? html`<p class="wk-intro">“${form.intro}”</p>` : ''}
    ${form?.configured ? list : form ? html`<p class="mp-muted wk-suggest">Sugestão para começar:</p>${list}` : ''}
  </section>`;
}

function rowsTable(result) {
  const rows = result.data.map((item) => {
    const info = statusInfo(item.status);
    const action = item.checkinId
      ? button({ label: item.status === 'answered' ? 'Ler e responder' : 'Ver check-in', variant: item.status === 'answered' ? 'primary' : 'ghost', small: true, extra: { 'data-action': 'open', 'data-id': item.checkinId, 'aria-label': `Abrir o check-in de ${item.name}` } })
      : html`<span class="mp-muted">—</span>`;
    return html`<tr${attrs({ role: 'row', 'data-row': item.id })}>
      <td${attrs({ role: 'cell', class: 'cell-primary', 'data-label': 'Aluna' })}><a class="mp-student" href="#/alunas/${item.id}">${studentAvatar(item)}<span class="mp-student-text"><span class="mp-student-name">${item.name}</span><span class="mp-student-sub">${item.className ?? 'Sem turma'}</span></span></a></td>
      <td${attrs({ role: 'cell', class: 'cell-nowrap', 'data-label': 'Situação' })}>${badge(info.label, info.tone)}</td>
      <td${attrs({ role: 'cell', class: 'cell-nowrap', 'data-label': 'Enviado em' })}>${item.submittedAt ? whenText(item.submittedAt) : html`<span class="mp-muted">—</span>`}</td>
      <td${attrs({ role: 'cell', class: 'cell-nowrap cell-actions', 'data-label': 'Check-in' })}>${action}</td>
    </tr>`;
  });
  return html`<div class="table-wrap"${attrs({ role: 'region', 'aria-label': 'Check-ins da semana', tabindex: '0' })}>
    <table class="data-table data-table--dense wk-table" role="table">
      <caption class="sr-only">Situação do check-in semanal de cada aluna</caption>
      <thead role="rowgroup"><tr role="row">
        <th scope="col" role="columnheader">Aluna</th>
        <th scope="col" role="columnheader">Situação</th>
        <th scope="col" role="columnheader">Enviado em</th>
        <th scope="col" role="columnheader"><span class="sr-only">Ações</span></th>
      </tr></thead>
      <tbody role="rowgroup">${rows}</tbody>
    </table>
  </div>`;
}

export function renderMentoraWeeklyCheckin({ root, session, api, navigate, params }) {
  const canManage = can(session.state.user, 'followup.manage');
  const initialWeek = hashParam('week');
  let state = { turma: hashParam('turma'), week: /^\d{4}-\d{2}-\d{2}$/.test(initialWeek) ? initialWeek : '' };
  let form = null;
  let lastResult = null;
  let pendingOpen = params?.id ?? null;
  let disposed = false;

  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'weekly-checkin',
    heading: 'Check-in semanal',
    eyebrow: 'Mentoria',
    subtitle: 'As perguntas que as alunas respondem toda semana, as respostas e o feedback de vocês.',
    content: html`<div class="fu wk">
      <div id="wk-form"></div>
      <div class="fu-toolbar">
        <div id="wk-turma-host"></div>
        <div class="fu-toolbar-end"><div id="wk-week-host"></div></div>
      </div>
      <div id="wk-summary"></div>
      <div id="list-region" aria-live="off"></div>
    </div>`,
  });

  const region = root.querySelector('#list-region');
  const formHost = root.querySelector('#wk-form');
  const turmaHost = root.querySelector('#wk-turma-host');
  const weekHost = root.querySelector('#wk-week-host');
  const summaryHost = root.querySelector('#wk-summary');
  mount(formHost, formCard(null, canManage));

  async function loadForm() {
    try {
      form = await api.get('/api/v1/mentora/weekly-checkin/form');
      if (!disposed) mount(formHost, formCard(form, canManage));
    } catch (error) {
      if (!disposed) mount(formHost, html`<div class="alert alert-danger">${describeError(error)}</div>`);
    }
  }

  function syncHash() {
    window.history.replaceState(null, '', `#/acompanhamento/check-in${buildQuery({ week: state.week, turma: state.turma })}`);
  }

  const loader = createListLoader({
    region,
    errorTitle: 'Não foi possível carregar os check-ins',
    fallback: () => formHost.querySelector('button') ?? region,
    fetchData: () => api.get(`/api/v1/mentora/weekly-checkins${buildQuery({ week: state.week, turma: state.turma })}`),
    paint: (result) => {
      lastResult = result;
      state = { ...state, week: result.week.current ? '' : result.week.start };
      syncHash();
      mount(turmaHost, turmaControl(result.classNames, state.turma));
      mount(weekHost, weekControl(result.week));
      mount(summaryHost, summaryCards(result));
      if (result.data.length === 0) {
        mount(
          region,
          state.turma
            ? emptyState({ iconName: 'search', title: 'Nenhuma aluna nesta turma', message: 'Escolha outra turma.', action: button({ label: 'Ver todas as turmas', variant: 'ghost', extra: { 'data-action': 'clear-turma' } }) })
            : emptyState({ iconName: 'alunas', title: 'Nenhuma aluna ativa ainda', message: 'Os check-ins aparecem quando suas alunas ativarem o acesso.' }),
        );
      } else mount(region, rowsTable(result));
      if (pendingOpen) {
        const id = pendingOpen;
        pendingOpen = null;
        openCheckin(id);
      }
    },
  });

  async function openCheckin(id) {
    let checkin;
    try {
      checkin = await api.get(`/api/v1/mentora/weekly-checkins/${encodeURIComponent(id)}`);
    } catch (error) {
      toast(describeError(error), { tone: 'danger' });
      return;
    }
    if (disposed) return;
    const result = await openAnswerDialog({ api, checkin, canManage });
    if (typeof result === 'object') await loader.settle(result, checkin.feedback ? 'Feedback atualizado.' : `Feedback enviado para ${checkin.student.name}.`);
  }

  async function editForm() {
    if (!form) return;
    const result = await openQuestionsDialog({ api, form });
    if (result.saved || result.hadFailure) await loadForm();
    await loader.settle(result, 'Perguntas do check-in salvas.');
  }

  root.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (target) {
      const { action } = target.dataset;
      if (action === 'edit-form') return void loader.runLocked('form', editForm);
      if (action === 'open') return void loader.runLocked(`open:${target.dataset.id}`, () => openCheckin(target.dataset.id));
      if (action === 'clear-turma') {
        state = { ...state, turma: '' };
        return void loader.load();
      }
    }
    const turma = event.target.closest('[data-turma]');
    if (turma && turma.getAttribute('aria-pressed') !== 'true') {
      state = { ...state, turma: turma.dataset.turma };
      return void loader.load();
    }
    const week = event.target.closest('[data-week]');
    if (week && lastResult) {
      const w = lastResult.week;
      const next = week.dataset.week === 'prev' ? w.previous : week.dataset.week === 'next' ? w.next : '';
      if (week.dataset.week !== 'now' && !next) return;
      state = { ...state, week: next };
      loader.load();
    }
  });
  turmaHost.addEventListener('change', (event) => {
    if (event.target.id !== 'wk-turma-select') return;
    state = { ...state, turma: event.target.value };
    loader.load();
  });

  loadForm();
  loader.load();

  return () => {
    disposed = true;
    loader.dispose();
    disposeShell();
  };
}
