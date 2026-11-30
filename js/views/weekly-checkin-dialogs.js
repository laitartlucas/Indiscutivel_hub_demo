import { mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { feedbackError, questionError, weekSpan, whenText, WEEKLY_LIMITS } from '../lib/weekly-checkin.js';
import { icon } from '../ih-icons.js';
import { openFormDialog, openTrackedFormDialog } from '../ui/form-dialog.js';

// Diálogos do check-in semanal da mentora: editar as perguntas e ler/responder uma resposta. Não chamam toast() nem
// recarregam: devolvem o resultado (ver openTrackedFormDialog) e quem chama decide a mensagem e o que recarregar.

function questionRow(q, i) {
  const id = `wq-${i}`;
  return html`<li class="wq-row" data-row="${i}">
    <div class="field">
      <label class="field-label" for="${id}">Pergunta ${i + 1}</label>
      <div class="field-control"><textarea${attrs({ id, name: `questions.${i}.text`, class: 'field-input', rows: 2, maxlength: WEEKLY_LIMITS.questionText, 'aria-describedby': `${id}-error` })}>${q.text}</textarea></div>
      <p class="field-error" id="${id}-error" role="alert"></p>
    </div>
    <div class="wq-row-foot">
      <label class="check-row wq-required" for="${id}-req"><input${attrs({ type: 'checkbox', id: `${id}-req`, class: 'check-input', 'data-required': String(i), checked: q.required !== false })}><span>Obrigatória</span></label>
      <button${attrs({ type: 'button', class: 'btn btn-ghost btn-sm', 'data-remove': String(i), 'aria-label': `Remover a pergunta ${i + 1}` })}>${icon('trash', { size: 15, stroke: 2 })}<span>Remover</span></button>
    </div>
  </li>`;
}

function questionsBody(form) {
  return html`<div class="wq">
    <div class="field field-check">
      <label class="check-row" for="wq-enabled"><input${attrs({ type: 'checkbox', id: 'wq-enabled', class: 'check-input', checked: form.configured ? form.enabled : true })}><span>Check-in semanal aberto para as alunas</span></label>
      <p class="field-hint">Desligado, as alunas não veem nem recebem o aviso. As respostas antigas continuam guardadas.</p>
    </div>
    <div class="field">
      <label class="field-label" for="wq-intro">Mensagem para as alunas (opcional)</label>
      <div class="field-control"><textarea${attrs({ id: 'wq-intro', name: 'intro', class: 'field-input', rows: 2, maxlength: WEEKLY_LIMITS.intro, placeholder: 'Ex.: Oi! Conta pra gente como foi a sua semana.', 'aria-describedby': 'wq-intro-error' })}>${form.intro ?? ''}</textarea></div>
      <p class="field-hint">Aparece no topo do check-in e no aviso que a aluna recebe toda segunda-feira.</p>
      <p class="field-error" id="wq-intro-error" role="alert"></p>
    </div>
    <p class="wq-title">Perguntas <span class="mp-muted">(até ${WEEKLY_LIMITS.questions})</span></p>
    <ol class="wq-list" id="wq-list">${form.questions.map(questionRow)}</ol>
    <button${attrs({ type: 'button', class: 'btn btn-ghost', id: 'wq-add' })}>${icon('plus', { size: 16, stroke: 2 })}<span>Adicionar pergunta</span></button>
    <p class="field-hint">Mudar as perguntas não altera o que já foi respondido: cada resposta guarda as perguntas da semana dela.</p>
  </div>`;
}

/** Lê as linhas atuais (texto e obrigatória) na ordem da tela. */
function readRows(dialog) {
  return [...dialog.querySelectorAll('.wq-row')].map((row) => ({ text: row.querySelector('textarea').value, required: row.querySelector('[data-required]').checked }));
}

/** Editar as perguntas do check-in semanal. `form` = GET /mentora/weekly-checkin/form. */
export function openQuestionsDialog({ api, form }) {
  let dialogEl = null;
  const repaint = (rows, focusIndex = null) => {
    const list = dialogEl.querySelector('#wq-list');
    mount(list, html`${rows.map(questionRow)}`);
    dialogEl.querySelector('#wq-add').disabled = rows.length >= WEEKLY_LIMITS.questions;
    if (focusIndex !== null) (list.querySelector(`#wq-${focusIndex}`) ?? dialogEl.querySelector('#wq-add'))?.focus();
  };
  const validators = Object.fromEntries(
    Array.from({ length: WEEKLY_LIMITS.questions }, (_, i) => [`questions.${i}.text`, (value, all) => (`questions.${i}.text` in all ? questionError(value) : null)]),
  );
  return openTrackedFormDialog({
    title: 'Perguntas do check-in semanal',
    description: 'A aluna responde uma vez por semana, de segunda a domingo, e vocês dão o feedback.',
    submitLabel: 'Salvar perguntas',
    busyLabel: 'Salvando…',
    className: 'wq-dialog',
    body: questionsBody(form),
    validators,
    onMount: (dialog) => {
      dialogEl = dialog;
      dialog.querySelector('#wq-add').disabled = form.questions.length >= WEEKLY_LIMITS.questions;
      dialog.addEventListener('click', (event) => {
        if (event.target.closest('#wq-add')) {
          const rows = readRows(dialog);
          if (rows.length >= WEEKLY_LIMITS.questions) return;
          repaint([...rows, { text: '', required: true }], rows.length);
          return;
        }
        const remove = event.target.closest('[data-remove]');
        if (remove) {
          const index = Number(remove.dataset.remove);
          const rows = readRows(dialog).filter((_, i) => i !== index);
          repaint(rows, Math.min(index, rows.length - 1));
        }
      });
    },
    onSubmit: async (values) => {
      const enabled = dialogEl.querySelector('#wq-enabled').checked;
      const questions = readRows(dialogEl).map((q) => ({ text: q.text.trim(), required: q.required }));
      if (enabled && questions.length === 0) {
        const message = 'Escreva pelo menos uma pergunta para abrir o check-in.';
        dialogEl.querySelector('#wq-add')?.focus();
        throw Object.assign(new Error(message), { errors: [{ field: 'questions', message }] });
      }
      await api.put('/api/v1/mentora/weekly-checkin/form', { enabled, intro: values.intro.trim() || null, questions, version: form.version });
    },
  });
}

function answersList(checkin) {
  return html`<ol class="wc-answers">${checkin.items.map(
    (item) => html`<li class="wc-answer">
      <p class="wc-question">${item.question}${item.required ? '' : html` <span class="mp-muted">(opcional)</span>`}</p>
      ${item.answer ? html`<p class="wc-text">${item.answer}</p>` : html`<p class="wc-text mp-muted">Sem resposta.</p>`}
    </li>`,
  )}</ol>`;
}

function feedbackBlock(checkin) {
  if (!checkin.feedback) return '';
  return html`<div class="wc-feedback" role="group" aria-label="Feedback enviado">
    <p class="wc-feedback-label">Feedback${checkin.feedbackByName ? ` de ${checkin.feedbackByName}` : ''} · ${whenText(checkin.feedbackAt)}</p>
    <p class="wc-text">${checkin.feedback}</p>
  </div>`;
}

/** Ler a resposta de uma aluna e (com followup.manage) escrever ou editar o feedback. `checkin` = GET /mentora/weekly-checkins/:id. */
export function openAnswerDialog({ api, checkin, canManage }) {
  const head = html`<p class="wc-meta">Semana de ${weekSpan(checkin.weekStart, checkin.weekEnd)} · enviado em ${whenText(checkin.submittedAt)}${checkin.updatedAt !== checkin.submittedAt && !checkin.feedback ? ' (corrigido depois)' : ''}</p>${answersList(checkin)}`;
  const title = `Check-in de ${checkin.student.name}`;
  if (!canManage) {
    return openFormDialog({ title, submitLabel: 'Fechar', body: html`${head}${feedbackBlock(checkin)}`, onSubmit: async () => {} });
  }
  return openTrackedFormDialog({
    title,
    submitLabel: checkin.feedback ? 'Atualizar feedback' : 'Enviar feedback',
    busyLabel: 'Enviando…',
    className: 'wc-dialog',
    body: html`${head}
      <div class="field">
        <label class="field-label" for="wc-feedback">${checkin.feedback ? 'Feedback (a aluna vê a versão nova)' : 'Seu feedback'}</label>
        <div class="field-control"><textarea${attrs({ id: 'wc-feedback', name: 'feedback', class: 'field-input', rows: 5, maxlength: WEEKLY_LIMITS.feedback, 'aria-describedby': 'wc-feedback-hint wc-feedback-error' })}>${checkin.feedback ?? ''}</textarea></div>
        <p class="field-hint" id="wc-feedback-hint">A aluna recebe um aviso e lê o feedback na tela de check-in dela.${checkin.feedback ? '' : ' Depois do feedback, ela não altera mais as respostas desta semana.'}</p>
        <p class="field-error" id="wc-feedback-error" role="alert"></p>
      </div>`,
    validators: { feedback: (value) => feedbackError(value) },
    onSubmit: async (values) => {
      await api.post(`/api/v1/mentora/weekly-checkins/${encodeURIComponent(checkin.id)}/feedback`, { feedback: values.feedback.trim(), version: checkin.version });
    },
  });
}
