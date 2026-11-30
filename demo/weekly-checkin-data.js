// Regras puras do check-in SEMANAL na demonstração: ESPELHO de server/src/domain/weekly-checkin.ts (o teste
// server/test/unit/weekly-checkin-domain.test.ts confere que continuam iguais).

export const WEEKLY_TZ = 180;
export const WEEKLY_LIMITS = { questions: 8, questionText: 300, intro: 500, answer: 2000, feedback: 2000 };

export const DEFAULT_QUESTIONS = [
  { id: 'q1', text: 'Qual foi a sua maior vitória desta semana?', required: true },
  { id: 'q2', text: 'O que travou você ou ficou para trás?', required: true },
  { id: 'q3', text: 'Qual é o seu foco para a próxima semana?', required: true },
  { id: 'q4', text: 'Precisa de ajuda com alguma coisa?', required: false },
];

const CONTROL = /[\u0000-\u001f\u007f]/;
const MULTILINE_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export function normalizeQuestions(input) {
  if (!Array.isArray(input)) return { issues: [{ field: 'questions', message: 'Envie a lista de perguntas.' }] };
  if (input.length > WEEKLY_LIMITS.questions) return { issues: [{ field: 'questions', message: `No máximo ${WEEKLY_LIMITS.questions} perguntas.` }] };
  const issues = [];
  const questions = [];
  input.forEach((raw, i) => {
    const q = raw && typeof raw === 'object' ? raw : {};
    const text = typeof q.text === 'string' ? q.text.trim() : '';
    const field = `questions.${i}.text`;
    if (text === '') issues.push({ field, message: 'Escreva a pergunta.' });
    else if (text.length > WEEKLY_LIMITS.questionText) issues.push({ field, message: `A pergunta é longa demais (máximo ${WEEKLY_LIMITS.questionText} caracteres).` });
    else if (CONTROL.test(text)) issues.push({ field, message: 'A pergunta contém caracteres inválidos.' });
    if (q.required !== undefined && typeof q.required !== 'boolean') issues.push({ field: `questions.${i}.required`, message: 'Dados inválidos.' });
    questions.push({ id: `q${i + 1}`, text, required: q.required !== false });
  });
  return issues.length ? { issues } : { questions };
}

export function introError(intro) {
  if (intro === null) return null;
  if (intro.length > WEEKLY_LIMITS.intro) return `O texto de abertura é longo demais (máximo ${WEEKLY_LIMITS.intro} caracteres).`;
  if (MULTILINE_CONTROL.test(intro)) return 'O texto de abertura contém caracteres inválidos.';
  return null;
}

export function checkAnswers(questions, input) {
  if (!Array.isArray(input) || input.length !== questions.length) return { issues: [{ field: 'answers', message: 'Responda as perguntas do check-in.' }] };
  const issues = [];
  const answers = [];
  questions.forEach((q, i) => {
    const raw = input[i];
    const field = `answers.${i}`;
    if (raw !== null && raw !== undefined && typeof raw !== 'string') {
      issues.push({ field, message: 'Dados inválidos.' });
      return;
    }
    const text = (raw ?? '').trim();
    if (text === '' && q.required) issues.push({ field, message: 'Responda esta pergunta.' });
    else if (text.length > WEEKLY_LIMITS.answer) issues.push({ field, message: `A resposta é longa demais (máximo ${WEEKLY_LIMITS.answer} caracteres).` });
    else if (MULTILINE_CONTROL.test(text)) issues.push({ field, message: 'A resposta contém caracteres inválidos.' });
    answers.push({ id: q.id, text });
  });
  if (issues.length === 0 && answers.every((a) => a.text === '')) issues.push({ field: 'answers.0', message: 'Responda pelo menos uma pergunta.' });
  return issues.length ? { issues } : { answers };
}

export function feedbackError(feedback) {
  if (feedback === '') return 'Escreva o feedback.';
  if (feedback.length > WEEKLY_LIMITS.feedback) return `O feedback é longo demais (máximo ${WEEKLY_LIMITS.feedback} caracteres).`;
  if (MULTILINE_CONTROL.test(feedback)) return 'O feedback contém caracteres inválidos.';
  return null;
}

export function statusOf(row) {
  if (!row) return 'pending';
  return row.feedback ? 'reviewed' : 'answered';
}

export const STATUS_LABELS = {
  pending: 'Não respondeu',
  answered: 'Aguardando feedback',
  reviewed: 'Feedback enviado',
};
