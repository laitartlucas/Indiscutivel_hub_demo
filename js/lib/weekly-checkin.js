// Check-in semanal (30/11/2026): textos e conferências do lado do navegador. O servidor confere de novo
// (server/src/domain/weekly-checkin.ts); aqui é só para avisar antes de enviar.

export const WEEKLY_LIMITS = { questions: 8, questionText: 300, intro: 500, answer: 2000, feedback: 2000 };

export const STATUS_INFO = {
  pending: { label: 'Não respondeu', tone: 'neutral' },
  answered: { label: 'Aguardando feedback', tone: 'warn' },
  reviewed: { label: 'Feedback enviado', tone: 'good' },
};
export const statusInfo = (status) => (Object.hasOwn(STATUS_INFO, status) ? STATUS_INFO[status] : STATUS_INFO.pending);

export function questionError(value) {
  const text = String(value ?? '').trim();
  if (text === '') return 'Escreva a pergunta.';
  if (text.length > WEEKLY_LIMITS.questionText) return `A pergunta é longa demais (máximo ${WEEKLY_LIMITS.questionText} caracteres).`;
  return null;
}

export function answerError(value, required) {
  const text = String(value ?? '').trim();
  if (text === '' && required) return 'Responda esta pergunta.';
  if (text.length > WEEKLY_LIMITS.answer) return `A resposta é longa demais (máximo ${WEEKLY_LIMITS.answer} caracteres).`;
  return null;
}

export function feedbackError(value) {
  const text = String(value ?? '').trim();
  if (text === '') return 'Escreva o feedback.';
  if (text.length > WEEKLY_LIMITS.feedback) return `O feedback é longo demais (máximo ${WEEKLY_LIMITS.feedback} caracteres).`;
  return null;
}

const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** "30/11 a 06/12". */
export const weekSpan = (start, end) => `${dm(start)} a ${dm(end)}`;

const timeFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** "30/11, 14:25" no fuso do navegador. */
export const whenText = (iso) => (iso ? timeFmt.format(new Date(iso)) : '');
