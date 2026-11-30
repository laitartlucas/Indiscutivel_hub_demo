import { describeError } from '../lib/api.js';
import { mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { answerError, statusInfo, weekSpan, whenText, WEEKLY_LIMITS } from '../lib/weekly-checkin.js';
import { renderShell } from '../shell.js';
import { alert, badge, button, emptyState, skeleton } from '../ui/components.js';
import { attachForm } from '../ui/form.js';
import { toast } from '../ui/toast.js';

// Check-in semanal da aluna (30/11/2026): responde as perguntas da mentora uma vez por semana, corrige até receber o
// feedback e lê o feedback e as semanas anteriores. Rota: #/check-in-semanal.

function answersRead(checkin) {
  return html`<ol class="wc-answers">${checkin.items.map(
    (item) => html`<li class="wc-answer">
      <p class="wc-question">${item.question}</p>
      ${item.answer ? html`<p class="wc-text">${item.answer}</p>` : html`<p class="wc-text mp-muted">Sem resposta.</p>`}
    </li>`,
  )}</ol>`;
}

function feedbackBlock(checkin) {
  if (!checkin.feedback) return '';
  return html`<div class="wc-feedback" role="group" aria-label="Feedback da mentoria">
    <p class="wc-feedback-label">Feedback${checkin.feedbackByName ? ` de ${checkin.feedbackByName}` : ''} · ${whenText(checkin.feedbackAt)}</p>
    <p class="wc-text">${checkin.feedback}</p>
  </div>`;
}

function answerForm(data) {
  const current = data.current;
  const byId = new Map((current?.items ?? []).map((i) => [i.id, i.answer]));
  return html`<form id="wc-form" class="wc-form" novalidate>
    <div class="form-banner" id="wc-banner"></div>
    ${data.questions.map((q, i) => {
      const id = `wc-a-${i}`;
      return html`<div class="field">
        <label class="field-label" for="${id}">${q.text}${q.required ? '' : html` <span class="mp-muted">(opcional)</span>`}</label>
        <div class="field-control"><textarea${attrs({ id, name: `answers.${i}`, class: 'field-input', rows: 3, maxlength: WEEKLY_LIMITS.answer, 'aria-required': q.required ? 'true' : false, 'aria-describedby': `${id}-error` })}>${byId.get(q.id) ?? ''}</textarea></div>
        <p class="field-error" id="${id}-error" role="alert"></p>
      </div>`;
    })}
    <div class="wc-form-actions">
      ${button({ label: current ? 'Salvar correção' : 'Enviar check-in', type: 'submit', busyLabel: 'Enviando…' })}
      ${current ? html`<span class="mp-muted">Você pode corrigir até receber o feedback.</span>` : ''}
    </div>
  </form>`;
}

function currentCard(data) {
  const info = statusInfo(data.status);
  const editable = data.status !== 'reviewed';
  return html`<section class="card wc-card" aria-labelledby="wc-title">
    <div class="wc-head">
      <div>
        <p class="eyebrow">Semana de ${weekSpan(data.week.start, data.week.end)}</p>
        <h2 class="wc-title" id="wc-title" tabindex="-1">Check-in da semana</h2>
      </div>
      ${badge(data.status === 'pending' ? 'Para responder' : info.label, data.status === 'pending' ? 'accent' : info.tone)}
    </div>
    ${data.intro ? html`<p class="wc-intro">${data.intro}</p>` : ''}
    ${data.current ? html`<p class="wc-meta">Enviado em ${whenText(data.current.submittedAt)}${data.current.updatedAt !== data.current.submittedAt ? ` · corrigido em ${whenText(data.current.updatedAt)}` : ''}</p>` : ''}
    ${editable ? answerForm(data) : html`${feedbackBlock(data.current)}${answersRead(data.current)}`}
  </section>`;
}

function historyCard(history) {
  if (!history.length) return '';
  return html`<section class="card wc-history" aria-labelledby="wc-history-title">
    <h2 class="wc-title" id="wc-history-title">Semanas anteriores</h2>
    <ul class="wc-history-list">${history.map((h) => {
      const info = statusInfo(h.status);
      return html`<li><details class="wc-week">
        <summary><span>Semana de ${weekSpan(h.weekStart, h.weekEnd)}</span>${badge(h.feedback ? 'Com feedback' : info.label, h.feedback ? 'good' : 'neutral')}</summary>
        ${feedbackBlock(h)}${answersRead(h)}
      </details></li>`;
    })}</ul>
  </section>`;
}

export function renderWeeklyCheckin({ root, session, api, navigate }) {
  let disposed = false;
  let data = null;
  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'weekly-checkin',
    heading: 'Check-in semanal',
    eyebrow: 'Mentoria',
    subtitle: 'Conte como foi a sua semana. A mentoria lê e responde com um feedback.',
    content: html`<div class="wc" id="wc-root">${skeleton(5)}</div>`,
  });
  const host = root.querySelector('#wc-root');

  function paint(focusTitle = false) {
    if (!data.enabled) {
      mount(host, html`${emptyState({ iconName: 'chat', title: 'O check-in semanal ainda não está aberto', message: 'Quando a mentoria abrir, você recebe um aviso e responde por aqui.' })}${historyCard(data.history)}`);
      return;
    }
    mount(host, html`${currentCard(data)}${historyCard(data.history)}`);
    const form = host.querySelector('#wc-form');
    if (form) bindForm(form);
    if (focusTitle) host.querySelector('#wc-title')?.focus();
  }

  function bindForm(form) {
    const validators = Object.fromEntries(data.questions.map((q, i) => [`answers.${i}`, (value) => answerError(value, q.required)]));
    const banner = form.querySelector('#wc-banner');
    attachForm(form, {
      validators,
      onSubmit: async (values, formApi) => {
        mount(banner, html``);
        const answers = data.questions.map((_, i) => values[`answers.${i}`] ?? '');
        if (answers.every((a) => a.trim() === '')) {
          mount(banner, alert({ tone: 'danger', message: 'Responda pelo menos uma pergunta.' }));
          return;
        }
        const wasNew = !data.current;
        try {
          await api.put(`/api/v1/journey/weekly-checkin/${data.week.start}`, { answers, version: data.current?.version ?? null });
        } catch (error) {
          const orphan = formApi.applyServerErrors(error?.errors);
          const message = orphan[0] ?? (error?.errors?.length ? null : describeError(error));
          if (message) mount(banner, alert({ tone: 'danger', message }));
          if (error?.status === 409) load();
          return;
        }
        toast(wasNew ? 'Check-in enviado. A mentoria vai ler e responder.' : 'Correção salva.', { tone: 'success' });
        await load(true);
      },
    });
  }

  async function load(focusTitle = false) {
    try {
      const next = await api.get('/api/v1/journey/weekly-checkin');
      if (disposed) return;
      data = next;
      paint(focusTitle);
    } catch (error) {
      if (disposed) return;
      mount(host, alert({ tone: 'danger', title: 'Não foi possível carregar o check-in', message: describeError(error) }));
    }
  }

  load();
  return () => {
    disposed = true;
    disposeShell();
  };
}
