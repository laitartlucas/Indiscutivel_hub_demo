// Regras puras (sem DOM) da evidência das ações de desafio e da validação pela equipe (ajustes de 26/11, D3), testadas
// em web/test/client-adjustments.test.js. O servidor decide a situação, o XP e a conclusão; aqui só há rótulos, limites
// do formulário, mensagens amigáveis e o endereço da tela "Validações".

import { ApiError, describeError } from './api.js';
import { closingDay, linkError, splitLinks, todayInBrasilia } from './journey.js';

export const NOTE_MAX = 1000;
export const SUBMISSION_LINKS_MAX = 3;
export const SUBMISSION_FILES_MAX = 3;
export const REJECT_FEEDBACK_MAX = 1000;

/** Situações de um envio: texto + ícone + tom (nunca só a cor). */
export const SUBMISSION_STATUS = Object.freeze({
  pending: { label: 'Aguardando validação', short: 'Aguardando', icon: 'clock', tone: 'warn' },
  validated: { label: 'Validada', short: 'Validada', icon: 'check', tone: 'good' },
  rejected: { label: 'Devolvida', short: 'Devolvida', icon: 'alert', tone: 'bad' },
});

/**
 * Rascunho (Prompt 6, D6): arquivos anexados antes de mandar a ação. Só a aluna vê; não entra na fila da equipe nem nos
 * filtros de Validações (por isso fica fora de SUBMISSION_STATUS).
 */
export const DRAFT_STATUS = Object.freeze({ label: 'Rascunho — ainda não enviado', short: 'Rascunho', icon: 'edit', tone: 'muted' });

const STATUS_ALIASES = { approved: 'validated', valid: 'validated', returned: 'rejected', denied: 'rejected' };

/** Situação conhecida ('pending' | 'validated' | 'rejected' | 'draft') ou null. */
export function submissionStatus(submission) {
  const raw = typeof submission?.status === 'string' ? submission.status : '';
  if (raw === 'draft') return 'draft';
  const key = Object.hasOwn(STATUS_ALIASES, raw) ? STATUS_ALIASES[raw] : raw;
  return Object.hasOwn(SUBMISSION_STATUS, key) ? key : null;
}

export const statusMeta = (status) => (status === 'draft' ? DRAFT_STATUS : (SUBMISSION_STATUS[status] ?? null));

// ---------------------------------------------------------------- evidência obrigatória (D6)

/** Mensagem do servidor (400, campo `evidence`) quando o desafio pede evidência e nada foi preenchido nem anexado. */
export const EVIDENCE_REQUIRED_MESSAGE = 'Este desafio pede uma evidência: escreva um texto, coloque um link ou anexe uma foto ou PDF.';
/** Aviso no diálogo da aluna. */
export const EVIDENCE_REQUIRED_NOTICE = 'Este desafio pede pelo menos um texto, link ou arquivo.';

export const evidenceRequired = (challenge) => challenge?.evidenceRequired === true;

/** Há alguma evidência? Texto (sem espaços), pelo menos um link (texto do campo ou lista) ou pelo menos um arquivo. */
export function hasEvidence({ note = '', links = [], files = 0 } = {}) {
  const linkList = Array.isArray(links) ? links.filter((l) => typeof l === 'string' && l.trim()) : splitLinks(links);
  return String(note ?? '').trim().length > 0 || linkList.length > 0 || (Number(files) || 0) > 0;
}

/** Erro do envio quando o desafio pede evidência e não há nada (como o servidor); null quando pode mandar. */
export const evidenceError = (challenge, content) => (evidenceRequired(challenge) && !hasEvidence(content) ? EVIDENCE_REQUIRED_MESSAGE : null);

export function noteError(value) {
  const text = String(value ?? '').trim();
  return [...text].length > NOTE_MAX ? `O texto é longo demais (máximo ${NOTE_MAX.toLocaleString('pt-BR')} caracteres).` : null;
}

/** Campo "Links" do envio: até 3, um por linha, http(s). */
export function submissionLinksError(text) {
  const links = splitLinks(text);
  if (links.length > SUBMISSION_LINKS_MAX) return `Informe no máximo ${SUBMISSION_LINKS_MAX} links (você colocou ${links.length}).`;
  for (let i = 0; i < links.length; i += 1) {
    const problem = linkError(links[i]);
    if (problem) return links.length === 1 ? problem : `Link ${i + 1}: ${problem}`;
  }
  return null;
}

export function rejectFeedbackError(value) {
  const text = String(value ?? '').trim();
  if (!text) return 'Escreva o que a aluna precisa corrigir.';
  return [...text].length > REJECT_FEEDBACK_MAX ? `O comentário é longo demais (máximo ${REJECT_FEEDBACK_MAX.toLocaleString('pt-BR')} caracteres).` : null;
}

/** Quantos arquivos ainda cabem neste envio (os já enviados mais os escolhidos agora). */
export const filesLeft = (existing, queued = 0) => Math.max(0, SUBMISSION_FILES_MAX - (Number(existing) || 0) - (Number(queued) || 0));

/** Validada pela equipe (definitiva). Num desafio sem validação, o envio já nasce "validado" sozinho (sem quem validou). */
export const isFinalSubmission = (challenge, submission) => submissionStatus(submission) === 'validated' && Boolean(challenge?.requiresValidation);

/**
 * O que a aluna pode fazer com a evidência desta ação: `canSend` (abre o formulário), `label` do botão e `locked`
 * (validada pela equipe: só leitura). Ações automáticas nunca têm evidência. Como no servidor: no período do desafio; com
 * validação, um envio que já existe (aguardando ou devolvido) ainda pode ser corrigido até 7 dias depois do fim.
 */
export function evidenceState(challenge, action, today = todayInBrasilia()) {
  const closed = { canSend: false, label: '', locked: true };
  if (!action || action.automatic || !challenge?.enrolled) return closed;
  const submission = action.submission ?? null;
  const status = submissionStatus(submission);
  if (isFinalSubmission(challenge, submission)) return closed;
  const inPeriod = challenge.phase === 'active' && !challenge.completedAt;
  const grace = Boolean(challenge.requiresValidation) && (status === 'pending' || status === 'rejected') && challenge.phase === 'ended' && typeof challenge.endsOn === 'string' && today <= closingDay(challenge.endsOn);
  if (!inPeriod && !grace) return closed;
  // Ação já contada antes da validação existir (ou marcada num desafio sem validação): nada a validar.
  if (action.done && !status) return challenge.requiresValidation ? closed : { canSend: true, label: 'Anexar evidência', locked: false };
  if (status === 'draft') return { canSend: true, label: 'Continuar envio', locked: false };
  if (status === 'rejected') return { canSend: true, label: 'Corrigir e reenviar', locked: false };
  if (status === 'pending' || status === 'validated') return { canSend: true, label: 'Editar evidência', locked: false };
  if (challenge.requiresValidation) return { canSend: true, label: 'Enviar para validação', locked: false };
  return { canSend: true, label: action.done ? 'Anexar evidência' : 'Enviar evidência', locked: false };
}

/** Frase curta que explica a regra do desafio para a aluna. */
export function validationRuleText(challenge) {
  const required = evidenceRequired(challenge);
  if (challenge?.requiresValidation) {
    return required
      ? 'Neste desafio, cada ação pede uma evidência (pelo menos um texto, link ou arquivo) e os pontos entram depois que a equipe validar.'
      : 'Neste desafio, os pontos de cada ação entram depois que a equipe validar a evidência que você enviar.';
  }
  return required
    ? 'Neste desafio, cada ação conta quando você envia uma evidência: pelo menos um texto, link ou arquivo.'
    : 'Marque as ações que fizer. Se quiser, envie uma evidência (texto, links ou fotos) para a sua mentora ver.';
}

/** A ação manual tem caixa "Marcar como feita" direta? Não quando passa por validação ou pede evidência. */
export const directCheckbox = (challenge, action) => !!action && !action.automatic && !challenge?.requiresValidation && !evidenceRequired(challenge);

// ---------------------------------------------------------------- tela "Validações" (mentora)

export const SUBMISSION_FILTERS = Object.freeze([
  { id: 'pending', label: 'Aguardando validação' },
  { id: 'rejected', label: 'Devolvidas' },
  { id: 'validated', label: 'Validadas' },
  { id: '', label: 'Todas' },
]);

/** Valor do endereço (`situacao`) -> filtro. Sem valor = aguardando (a fila do dia); 'todas' = sem filtro. */
export function statusFromHash(value) {
  if (value === 'todas') return '';
  return Object.hasOwn(SUBMISSION_STATUS, value) ? value : 'pending';
}

/** '#/gestao/validacoes?desafio=..&aluna=..&situacao=..' (aguardando é o padrão e não entra no endereço). */
export function validationsHash({ challengeId = '', studentId = '', status = 'pending' } = {}) {
  const query = new URLSearchParams();
  if (challengeId) query.set('desafio', challengeId);
  if (studentId) query.set('aluna', studentId);
  if (status === '') query.set('situacao', 'todas');
  else if (status !== 'pending' && Object.hasOwn(SUBMISSION_STATUS, status)) query.set('situacao', status);
  const text = query.toString();
  return `#/gestao/validacoes${text ? `?${text}` : ''}`;
}

/** Linha da lista com o mínimo para desenhar (id e situação conhecida); o resto cai em textos vazios. */
export const isSubmissionRow = (row) => {
  const status = !!row && typeof row === 'object' && typeof row.id === 'string' ? submissionStatus(row) : null;
  // Rascunho nunca aparece para a equipe (o servidor já não manda; aqui é só defesa).
  return status !== null && status !== 'draft';
};

// ---------------------------------------------------------------- erros amigáveis

const FRIENDLY = {
  version_conflict: 'Este envio mudou em outra aba ou aparelho. Recarregamos a versão mais recente: confira e tente de novo.',
  submission_reviewed: 'Esta evidência já foi avaliada por outra pessoa da equipe. Recarregamos a lista.',
  submission_final: 'Esta ação já foi validada pela equipe: a evidência fica só para leitura.',
  challenge_ended: 'Este desafio já terminou: a evidência não pode mais ser enviada ou alterada.',
  challenge_not_started: 'Este desafio ainda não começou. A evidência pode ser enviada a partir do primeiro dia.',
  no_submission: 'Envie a evidência (texto ou link) antes de anexar arquivos.',
  not_enrolled: 'Participe do desafio para enviar evidências.',
  file_limit: `Esta ação já tem ${SUBMISSION_FILES_MAX} arquivos, o máximo. Remova um para adicionar outro.`,
  storage_full: 'Seu espaço para evidências acabou. Remova arquivos antigos que não precisa mais para liberar espaço.',
};

export function submissionErrorMessage(error) {
  if (error instanceof ApiError) {
    if (Object.hasOwn(FRIENDLY, error.code)) return FRIENDLY[error.code];
    if (error.status === 413) return 'O arquivo é grande demais para enviar.';
    const fileProblem = error.errors?.find((e) => e.field === 'dataUrl')?.message;
    if (error.status === 400 && fileProblem) return fileProblem;
    const evidenceProblem = error.errors?.find((e) => e.field === 'evidence')?.message;
    if (error.status === 400 && evidenceProblem) return evidenceProblem;
  }
  return describeError(error);
}

/** O erro pede recarregar (envio mudou, já revisado ou sumiu)? */
export const submissionNeedsReload = (error) =>
  error instanceof ApiError && (error.status === 404 || ['version_conflict', 'submission_reviewed', 'submission_final', 'challenge_ended'].includes(error.code));

/** Erros por link (`links.0`) viram erro do campo "Links" que diz qual linha corrigir; `note` continua `note`. */
export function mapSubmissionErrors(errors) {
  return (Array.isArray(errors) ? errors : []).map((e) => {
    const m = /^links\.(\d+)$/.exec(e?.field ?? '');
    return m ? { field: 'links', message: `Link ${Number(m[1]) + 1}: ${e.message}` } : e;
  });
}
