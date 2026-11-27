import { ApiError } from '../lib/api.js';
import { mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { instantDayMonthYear } from '../lib/growth.js';
import { prepareEvidence } from '../lib/evidence.js';
import { IMAGE_TYPES, PDF_TYPE, evidenceFileError, formatBytes, splitLinks } from '../lib/journey.js';
import {
  NOTE_MAX,
  SUBMISSION_FILES_MAX,
  SUBMISSION_LINKS_MAX,
  evidenceState,
  isFinalSubmission,
  filesLeft,
  mapSubmissionErrors,
  noteError,
  statusMeta,
  submissionErrorMessage,
  submissionLinksError,
  submissionStatus,
} from '../lib/submissions.js';
import { icon } from '../ih-icons.js';
import { openTrackedFormDialog } from '../ui/form-dialog.js';
import { filesBlock, linksList } from './journey-ui.js';

// Evidência das ações manuais de desafio (ajustes de 26/11, D3), lado da aluna: a situação do envio (Aguardando validação,
// Validada, Devolvida com o comentário), a leitura do que foi enviado e o diálogo "Enviar evidência" (texto, até 3 links e
// até 3 fotos/PDF). Nenhuma peça chama toast(): quem chama decide e recarrega o desafio.

/**
 * Arquivos da evidência prontos para desenhar: só os que têm endereço (o do servidor ou `urlFor(id)`), com o tipo
 * deduzido do formato quando não vier (foto = imagem; o resto é comprovante para baixar).
 */
export function evidenceFiles(files, urlFor = null) {
  return (Array.isArray(files) ? files : [])
    .filter((f) => f && typeof f === 'object')
    .map((f) => {
      const url = typeof f.url === 'string' && f.url ? f.url : typeof f.id === 'string' && urlFor ? urlFor(f.id) : null;
      const kind = f.kind === 'photo' || f.kind === 'receipt' ? f.kind : String(f.mime ?? '').startsWith('image/') ? 'photo' : 'receipt';
      return url ? { ...f, url, kind } : null;
    })
    .filter(Boolean);
}

/** Selo da situação: texto + ícone (nunca só a cor). */
export function submissionBadge(status) {
  const meta = statusMeta(status);
  if (!meta) return '';
  return html`<span${attrs({ class: `adj-status adj-status--${status}` })}>${icon(meta.icon, { size: 13, stroke: 2.2 })}<span>${meta.label}</span></span>`;
}

/** Bloco abaixo da ação: situação, comentário da equipe (se devolvida), evidência enviada e o botão. */
export function actionEvidenceBlock(challenge, action) {
  if (!action || action.automatic) return '';
  const submission = action.submission ?? null;
  // Desafio sem validação: o envio nasce "validado" sozinho; a tela mostra só a evidência, sem selo de validação.
  const raw = submissionStatus(submission);
  const status = raw === 'validated' && !isFinalSubmission(challenge, submission) && !submission?.reviewedByName ? null : raw;
  const state = evidenceState(challenge, action);
  if (!submission && !state.canSend) return '';
  const hasEvidence = submission && (submission.note || submission.links?.length || submission.files?.length);
  return html`<div class="adj-ev" data-ev="${action.id}">
    ${status ? html`<div class="adj-ev-head">${submissionBadge(status)}${submission.reviewedAt && status !== 'pending' ? html`<span class="adj-ev-when">${status === 'validated' ? 'Validada' : 'Devolvida'}${submission.reviewedByName ? ` por ${submission.reviewedByName}` : ''} em <time datetime="${submission.reviewedAt}">${instantDayMonthYear(submission.reviewedAt)}</time></span>` : ''}</div>` : ''}
    ${status === 'rejected' && submission.feedback ? html`<div class="jr-feedback adj-ev-feedback"><p class="jr-feedback-cap">O que corrigir</p><p class="jr-feedback-text">${submission.feedback}</p></div>` : ''}
    ${status === 'pending' && challenge.requiresValidation ? html`<p class="adj-ev-note">A equipe vai conferir a sua evidência. Os pontos desta ação entram quando ela for validada.</p>` : ''}
    ${hasEvidence
      ? html`<details class="adj-ev-sent"><summary>Ver a evidência enviada</summary><div class="adj-ev-body">
          ${submission.note ? html`<p class="jr-checkin-body">${submission.note}</p>` : ''}
          ${linksList(submission.links)}
          ${filesBlock(evidenceFiles(submission.files))}
        </div></details>`
      : ''}
    ${state.canSend ? html`<div class="adj-ev-actions"><button${attrs({ type: 'button', class: `btn ${status === 'rejected' ? 'btn-primary' : 'btn-ghost'} btn-sm`, 'data-action': 'evidence', 'data-action-id': action.id, 'aria-label': `${state.label}: ${action.title}` })}>${icon(status === 'rejected' ? 'refresh' : 'upload', { size: 15 })}<span>${state.label}</span></button></div>` : ''}
  </div>`;
}

function textareaField({ id, name, label, value = '', max, hint, rows = 4 }) {
  return html`<div class="field">
    <label class="field-label" for="${id}">${label}</label>
    <div class="field-control"><textarea${attrs({ id, name, class: 'field-input jr-textarea', rows: String(rows), maxlength: max ? String(max) : false, 'aria-describedby': `${id}-hint ${id}-error` })}>${value}</textarea></div>
    <p class="field-hint" id="${id}-hint">${hint}</p>
    <p class="field-error" id="${id}-error" role="alert"></p>
  </div>`;
}

const kindOf = (type) => (type === PDF_TYPE ? 'receipt' : 'photo');

/**
 * Diálogo "Enviar evidência" de uma ação manual. Os arquivos escolhidos são preparados na hora (fotos reduzidas) e vão
 * depois do texto e dos links, um por um; os já enviados podem ser marcados para remover. Resolve `{ saved, hadFailure }`.
 */
export async function openEvidenceDialog({ api, challenge, action, demo = false }) {
  const base = `/api/v1/challenges/${encodeURIComponent(challenge.id)}/actions/${encodeURIComponent(action.id)}/submission`;
  const submission = action.submission ?? null;
  const status = submissionStatus(submission);
  const existing = Array.isArray(submission?.files) ? submission.files : [];
  const removed = new Set();
  let queue = []; // { key, name, kind, dataUrl, bytes }
  let preparing = false;
  let keyCounter = 0;
  let dialogEl = null;
  let savedText = false;

  const remaining = () => filesLeft(existing.length - removed.size, queue.length);

  function paintFiles() {
    const host = dialogEl?.querySelector('#ev-files');
    if (!host) return;
    const kept = existing.map((f) => html`<li class="adj-file${removed.has(f.id) ? ' is-removed' : ''}">
      <span class="adj-file-icon" aria-hidden="true">${icon(f.mime === PDF_TYPE ? 'attach' : 'camera', { size: 15 })}</span>
      <span class="adj-file-text"><span class="adj-file-name">${f.name}</span><span class="adj-file-meta">${removed.has(f.id) ? 'Será removido ao salvar' : `Já enviado · ${formatBytes(f.sizeBytes)}`}</span></span>
      <button${attrs({ type: 'button', class: 'btn btn-ghost btn-sm', 'data-ev-remove': f.id, 'aria-label': `${removed.has(f.id) ? 'Manter' : 'Remover'} ${f.name}` })}>${removed.has(f.id) ? 'Manter' : 'Remover'}</button>
    </li>`);
    const fresh = queue.map((f) => html`<li class="adj-file is-new">
      <span class="adj-file-icon" aria-hidden="true">${icon(f.kind === 'receipt' ? 'attach' : 'camera', { size: 15 })}</span>
      <span class="adj-file-text"><span class="adj-file-name">${f.name}</span><span class="adj-file-meta">Novo · ${formatBytes(f.bytes)}</span></span>
      <button${attrs({ type: 'button', class: 'btn btn-ghost btn-sm', 'data-ev-unqueue': f.key, 'aria-label': `Tirar ${f.name}` })}>Tirar</button>
    </li>`);
    const left = remaining();
    mount(host, html`${kept.length || fresh.length ? html`<ul class="adj-files" aria-label="Arquivos da evidência">${kept}${fresh}</ul>` : html`<p class="muted adj-files-empty">Nenhum arquivo.</p>`}
      <div class="jr-upload-row"><button${attrs({ type: 'button', class: 'btn btn-ghost btn-sm', 'data-ev-pick': '', disabled: left === 0 || preparing, 'aria-describedby': 'ev-files-hint' })}>${icon('camera', { size: 16 })}<span>${demo ? 'Adicionar foto' : 'Adicionar foto ou PDF'}</span></button></div>
      <p class="field-hint" id="ev-files-hint">${left === 0 ? `Já são ${SUBMISSION_FILES_MAX} arquivos, o máximo. Remova um para adicionar outro.` : demo ? `Até ${SUBMISSION_FILES_MAX} fotos (na demonstração, só imagens). Fotos são reduzidas antes do envio.` : `Até ${SUBMISSION_FILES_MAX} arquivos: fotos (reduzidas antes do envio) ou PDF de até 3 MB. Usam o mesmo espaço das evidências dos check-ins.`}</p>`);
  }

  function setFileStatus(text, { error = false } = {}) {
    const status = dialogEl?.querySelector('#ev-file-status');
    const err = dialogEl?.querySelector('#ev-file-error');
    if (status) status.textContent = error ? '' : text;
    if (err) err.textContent = error ? text : '';
  }

  async function addFile(file) {
    if (preparing) return;
    const invalid = evidenceFileError(file, 'receipt', { demo });
    if (invalid) return setFileStatus(invalid, { error: true });
    if (remaining() === 0) return setFileStatus(`Já são ${SUBMISSION_FILES_MAX} arquivos, o máximo.`, { error: true });
    preparing = true;
    paintFiles();
    setFileStatus(file.type === PDF_TYPE ? 'Preparando o PDF…' : 'Reduzindo a imagem…');
    try {
      const prepared = await prepareEvidence(file, { demo });
      if (prepared.error) return setFileStatus(prepared.error, { error: true });
      queue = [...queue, { key: `q${++keyCounter}`, name: prepared.name, kind: kindOf(file.type), dataUrl: prepared.dataUrl, bytes: prepared.bytes }];
      setFileStatus(`${prepared.name} pronto para enviar (${formatBytes(prepared.bytes)}).`);
    } finally {
      preparing = false;
      paintFiles();
      dialogEl?.querySelector('[data-ev-pick]:not(:disabled)')?.focus();
    }
  }

  const ruleNote = challenge.requiresValidation
    ? 'A equipe confere a evidência e valida a ação. Os pontos entram depois da validação.'
    : 'A ação fica marcada como feita e a sua mentora pode ver a evidência.';

  return openTrackedFormDialog({
    title: status === 'rejected' ? 'Corrigir e reenviar evidência' : 'Enviar evidência',
    description: `${action.title}. ${ruleNote}`,
    submitLabel: status === 'rejected' ? 'Reenviar para validação' : challenge.requiresValidation ? 'Enviar para validação' : 'Salvar evidência',
    busyLabel: 'Enviando…',
    className: 'dialog-wide',
    body: html`${status === 'rejected' && submission?.feedback ? html`<div class="jr-feedback adj-ev-feedback"><p class="jr-feedback-cap">Comentário da equipe</p><p class="jr-feedback-text">${submission.feedback}</p></div>` : ''}
      ${textareaField({ id: 'ev-note', name: 'note', label: 'O que você fez', value: submission?.note ?? '', max: NOTE_MAX, hint: `Conte em poucas linhas. Até ${NOTE_MAX.toLocaleString('pt-BR')} caracteres.` })}
      ${textareaField({ id: 'ev-links', name: 'links', label: 'Links (opcional)', value: (submission?.links ?? []).join('\n'), rows: 3, hint: `Um por linha, até ${SUBMISSION_LINKS_MAX}, começando com https:// (post, vídeo, página).` })}
      <fieldset class="adj-fieldset"><legend class="field-label">Fotos ou comprovantes (opcional)</legend>
        <div id="ev-files"></div>
        <input${attrs({ type: 'file', id: 'ev-file', class: 'sr-only', accept: (demo ? IMAGE_TYPES : [...IMAGE_TYPES, PDF_TYPE]).join(','), tabindex: '-1', 'aria-hidden': 'true' })}>
        <p class="jr-upload-status" id="ev-file-status" role="status" aria-live="polite"></p>
        <p class="jr-upload-error" id="ev-file-error" role="alert"></p>
      </fieldset>`,
    validators: { note: noteError, links: submissionLinksError },
    onMount: (dialog) => {
      dialogEl = dialog;
      paintFiles();
      const input = dialog.querySelector('#ev-file');
      dialog.addEventListener('click', (event) => {
        const pick = event.target.closest('[data-ev-pick]');
        if (pick) return void input.click();
        const rem = event.target.closest('[data-ev-remove]');
        if (rem) {
          const id = rem.dataset.evRemove;
          if (removed.has(id)) removed.delete(id);
          else removed.add(id);
          paintFiles();
          dialog.querySelector(`[data-ev-remove="${CSS.escape(id)}"]`)?.focus();
          return;
        }
        const unq = event.target.closest('[data-ev-unqueue]');
        if (unq) {
          queue = queue.filter((f) => f.key !== unq.dataset.evUnqueue);
          paintFiles();
          setFileStatus('Arquivo retirado.');
          dialog.querySelector('[data-ev-pick]:not(:disabled)')?.focus();
        }
      });
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        input.value = '';
        if (file) addFile(file);
      });
    },
    onSubmit: async (values) => {
      if (preparing) throw new ApiError({ status: 400, code: 'preparing', detail: 'Espere o arquivo terminar de ser preparado.' });
      const note = values.note.trim();
      const links = splitLinks(values.links);
      try {
        // 1) texto e links (cria ou reenvia o envio); 2) arquivos removidos; 3) arquivos novos, um por um.
        if (!savedText) {
          await api.post(base, { note: note || null, links });
          savedText = true;
        }
        for (const id of [...removed]) {
          await api.delete(`${base}/files/${encodeURIComponent(id)}`);
          removed.delete(id);
          const at = existing.findIndex((f) => f.id === id);
          if (at !== -1) existing.splice(at, 1);
        }
        while (queue.length) {
          const f = queue[0];
          setFileStatus(`Enviando ${f.name} (${formatBytes(f.bytes)})…`);
          await api.post(`${base}/files`, { kind: f.kind, name: f.name, dataUrl: f.dataUrl });
          queue = queue.slice(1);
        }
      } catch (error) {
        paintFiles();
        setFileStatus('');
        const detail = savedText
          ? `O texto foi salvo, mas um arquivo não foi enviado: ${submissionErrorMessage(error)} Tente de novo: o que já foi enviado não se repete.`
          : submissionErrorMessage(error);
        // Na nova tentativa o texto vai de novo (pode ter mudado); os arquivos que já subiram saíram da fila.
        savedText = false;
        throw new ApiError({ status: error?.status >= 500 ? 400 : (error?.status ?? 400), code: error?.code ?? 'error', detail, errors: mapSubmissionErrors(error?.errors), requestId: error?.requestId ?? null });
      }
    },
  });
}

