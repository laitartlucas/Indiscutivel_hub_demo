// Check-in semanal respondido pela aluna (30/11/2026) na demonstração: as mesmas regras e formatos do servidor
// (server/src/services/weekly-checkin.ts) sobre o estado em memória. O exemplo (perguntas abertas e algumas respostas) é criado
// na primeira vez que alguém abre o check-in, também numa cópia salva de antes (nada do que a pessoa fez é apagado).
import { addDays, mondayOf, weekError } from './followup-data.js';
import { checkAnswers, DEFAULT_QUESTIONS, feedbackError, introError, normalizeQuestions, statusOf, STATUS_LABELS, WEEKLY_TZ } from './weekly-checkin-data.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const HISTORY = 8;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const FORM_CONFLICT = 'As perguntas foram alteradas em outra aba ou outro dispositivo. Recarregue e tente de novo.';
const ANSWER_CONFLICT = 'Este check-in foi alterado em outra aba ou outro dispositivo. Recarregue e tente de novo.';
const FEEDBACK_CONFLICT = 'O feedback deste check-in foi alterado por outra pessoa. Recarregue e tente de novo.';
const uid = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const dayLabel = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const weekText = (start) => `semana de ${dayLabel(start)} a ${dayLabel(addDays(start, 6))}`;
const clone = (v) => JSON.parse(JSON.stringify(v));

// Respostas do exemplo (texto por pergunta padrão).
const SAMPLES = [
  ['Fechei duas mentorias individuais pelo direct.', 'Atrasei os posts de quarta e sexta.', 'Gravar os 3 vídeos da série de autoridade.', ''],
  ['Fiz a primeira live com 40 pessoas ao vivo.', 'Fiquei sem tempo para responder os leads do fim de semana.', 'Organizar o funil e responder todos os leads em 24h.', 'Queria ajuda para precificar o pacote em grupo.'],
  ['Bati a meta de contatos da semana (25).', 'Nada travou, só o cansaço na quinta.', 'Converter 3 das propostas abertas.', ''],
  ['Lancei a página de vendas nova.', 'A taxa de resposta das propostas caiu.', 'Testar um roteiro novo de ligação.', 'Pode olhar o meu roteiro?'],
];
const FEEDBACKS = [
  'Que semana! Agora transforma essa vitória em depoimento e usa nos stories.',
  'Ótimo avanço. Para os leads, separa 20 minutos fixos no fim do dia: não deixa acumular.',
  'Parabéns pela constância. Na próxima, foca nas propostas mais antigas primeiro.',
];

export function createWeeklyCheckinDemo(d) {
  const db = () => d.getDb();
  const { Errors } = d;
  const localDay = (ms) => new Date(ms - WEEKLY_TZ * MINUTE).toISOString().slice(0, 10);
  const currentWeek = () => mondayOf(localDay(d.clock().getTime()));
  const mentora = () => db().users.find((u) => u.role === 'admin');
  const nameOf = (id) => d.findUser(id)?.name ?? null;

  function seedIfMissing() {
    const state = db();
    if (state.weeklyCheckinForms && state.weeklyCheckins) return;
    const owner = mentora();
    const now = d.clock().getTime();
    const at = (ms) => new Date(Math.min(ms, now - 5 * MINUTE)).toISOString();
    const week = currentWeek();
    const weekMs = (start, days, hours) => Date.parse(`${start}T03:00:00Z`) + days * DAY + hours * HOUR;
    state.weeklyCheckinForms ??= owner
      ? [{ mentoraId: owner.id, enabled: true, intro: 'Oi! Conta pra gente como foi a sua semana. Leva só 3 minutos.', questions: clone(DEFAULT_QUESTIONS), version: 1, updatedAt: at(now - 20 * DAY) }]
      : [];
    if (state.weeklyCheckins) return;
    const rows = [];
    const row = (n, start, sample, feedback, dayOffset) => {
      const student = d.findUser(uid(n));
      if (!owner || !student || student.role !== 'user') return;
      const submitted = at(weekMs(start, dayOffset, 10));
      rows.push({
        // Ids fixos: o exemplo é recriado igual se a cópia salva ainda não o tiver (os links dos avisos continuam valendo).
        id: `f5000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`, mentoraId: owner.id, studentId: student.id, weekStart: start, questions: clone(DEFAULT_QUESTIONS),
        answers: DEFAULT_QUESTIONS.map((q, i) => ({ id: q.id, text: SAMPLES[sample][i] })), submittedAt: submitted, updatedAt: submitted,
        feedback: feedback === null ? null : FEEDBACKS[feedback], feedbackAt: feedback === null ? null : at(Date.parse(submitted) + 5 * HOUR), feedbackBy: feedback === null ? null : owner.id,
        version: feedback === null ? 1 : 2,
      });
    };
    const last = addDays(week, -7);
    // Semana passada: a aluna demo (com feedback) e outras três; esta semana: duas esperando feedback e uma já respondida.
    row(2, last, 0, 0, 1);
    row(3, last, 1, 1, 2);
    row(4, last, 2, 2, 0);
    row(5, last, 3, null, 3);
    row(3, week, 1, null, 0);
    row(4, week, 3, null, 0);
    row(5, week, 2, 2, 0);
    state.weeklyCheckins = rows;
  }

  const forms = () => (seedIfMissing(), db().weeklyCheckinForms);
  const rows = () => (seedIfMissing(), db().weeklyCheckins);
  const formOf = (mentoraId) => forms().find((f) => f.mentoraId === mentoraId) ?? null;

  function formDto(form) {
    if (!form) return { configured: false, enabled: false, intro: null, questions: clone(DEFAULT_QUESTIONS), version: null, updatedAt: null };
    return { configured: true, enabled: form.enabled, intro: form.intro, questions: clone(form.questions), version: form.version, updatedAt: form.updatedAt };
  }
  function rowDto(row) {
    const byId = new Map(row.answers.map((a) => [a.id, a.text]));
    return {
      id: row.id,
      weekStart: row.weekStart,
      weekEnd: addDays(row.weekStart, 6),
      status: statusOf(row),
      items: row.questions.map((q) => ({ id: q.id, question: q.text, required: q.required, answer: byId.get(q.id) ?? '' })),
      submittedAt: row.submittedAt,
      updatedAt: row.updatedAt,
      feedback: row.feedback,
      feedbackAt: row.feedbackAt,
      feedbackByName: row.feedback ? nameOf(row.feedbackBy) : null,
      version: row.version,
    };
  }

  // ---------------------------------------------------------------- aluna
  function current(searchParams) {
    const u = d.requireStudent();
    d.readQuery(searchParams, {}, {});
    const week = currentWeek();
    const owner = mentora();
    const form = owner ? formOf(owner.id) : null;
    const mine = rows().filter((r) => r.studentId === u.id).sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1));
    const row = mine.find((r) => r.weekStart === week) ?? null;
    const open = !!form && form.enabled && form.questions.length > 0;
    return {
      status: 200,
      body: {
        enabled: open || !!row,
        week: { start: week, end: addDays(week, 6) },
        intro: form?.intro ?? null,
        questions: clone(row ? row.questions : open ? form.questions : []),
        status: statusOf(row),
        current: row ? rowDto(row) : null,
        history: mine.filter((r) => r.weekStart !== week).slice(0, HISTORY).map(rowDto),
      },
    };
  }

  function submit(weekStart, body) {
    const u = d.requireStudent();
    if (!ISO_DAY.test(weekStart)) throw Errors.validation([{ field: 'weekStart', message: 'Informe uma data válida (AAAA-MM-DD).' }]);
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['answers', 'version'], issues);
    if (!Array.isArray(b.answers) || b.answers.length > 8 || b.answers.some((a) => a !== null && typeof a !== 'string')) issues.add('answers', 'Dados inválidos.');
    let version = null;
    if (b.version !== undefined && b.version !== null) version = d.readVersion(b.version, issues);
    issues.throwIfAny();
    const week = currentWeek();
    if (weekStart !== week) throw Errors.validation([{ field: 'weekStart', message: 'Só dá para responder o check-in da semana atual.' }]);
    const existing = rows().find((r) => r.studentId === u.id && r.weekStart === week);
    if (existing) {
      if (existing.feedback) throw Errors.conflict('checkin_reviewed', 'Este check-in já recebeu feedback e não pode mais ser alterado.');
      if (version === null || version !== existing.version) throw Errors.conflict('version_conflict', ANSWER_CONFLICT);
      const checked = checkAnswers(existing.questions, b.answers);
      if (checked.issues) throw Errors.validation(checked.issues);
      Object.assign(existing, { answers: checked.answers, version: existing.version + 1, updatedAt: d.stamp() });
      return { status: 200, body: rowDto(existing) };
    }
    const owner = mentora();
    const form = owner ? formOf(owner.id) : null;
    if (!owner || !form || !form.enabled || form.questions.length === 0) throw Errors.conflict('checkin_closed', 'O check-in semanal não está aberto agora.');
    const checked = checkAnswers(form.questions, b.answers);
    if (checked.issues) throw Errors.validation(checked.issues);
    const now = d.stamp();
    const row = { id: d.newId(), mentoraId: owner.id, studentId: u.id, weekStart: week, questions: clone(form.questions), answers: checked.answers, submittedAt: now, updatedAt: now, feedback: null, feedbackAt: null, feedbackBy: null, version: 1 };
    rows().push(row);
    d.addNotification(owner, {
      kind: 'weekly_checkin_received', title: 'Check-in semanal respondido', body: `${u.name} · ${weekText(week)}`,
      link: `#/acompanhamento/check-in/${row.id}`, dedupeKey: `weekly-checkin:${row.id}`, createdAt: now,
    });
    return { status: 201, body: rowDto(row) };
  }

  // ---------------------------------------------------------------- mentora e equipe
  function getForm(searchParams) {
    const owner = d.requireAuth('admin');
    d.readQuery(searchParams, {}, {});
    return { status: 200, body: formDto(formOf(owner.id)) };
  }

  function saveForm(body) {
    const owner = d.requireAuth('admin');
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['enabled', 'intro', 'questions', 'version'], issues);
    if (typeof b.enabled !== 'boolean') issues.add('enabled', 'Dados inválidos.');
    if (b.intro !== undefined && b.intro !== null && typeof b.intro !== 'string') issues.add('intro', 'Dados inválidos.');
    let version = null;
    if (b.version !== undefined && b.version !== null) version = d.readVersion(b.version, issues);
    issues.throwIfAny();
    const normalized = normalizeQuestions(b.questions);
    const problems = normalized.issues ? [...normalized.issues] : [];
    const intro = typeof b.intro === 'string' && b.intro.trim() !== '' ? b.intro.trim() : null;
    const introIssue = introError(intro);
    if (introIssue) problems.push({ field: 'intro', message: introIssue });
    const questions = normalized.questions ?? [];
    if (problems.length === 0 && b.enabled && questions.length === 0) problems.push({ field: 'questions', message: 'Escreva pelo menos uma pergunta para abrir o check-in.' });
    if (problems.length) throw Errors.validation(problems);
    const existing = formOf(owner.id);
    if (version === null) {
      if (existing) throw Errors.conflict('version_conflict', FORM_CONFLICT);
      const form = { mentoraId: owner.id, enabled: b.enabled, intro, questions, version: 1, updatedAt: d.stamp() };
      forms().push(form);
      return { status: 200, body: formDto(form) };
    }
    if (!existing || existing.version !== version) throw Errors.conflict('version_conflict', FORM_CONFLICT);
    Object.assign(existing, { enabled: b.enabled, intro, questions, version: existing.version + 1, updatedAt: d.stamp() });
    return { status: 200, body: formDto(existing) };
  }

  const WEEK_QUERY = { week: { pattern: ISO_DAY, message: 'Informe uma data válida (AAAA-MM-DD).' }, turma: 'text' };

  function week(searchParams) {
    const owner = d.requireAuth('admin');
    const query = d.readQuery(searchParams, WEEK_QUERY, {});
    const turma = query.turma === undefined ? undefined : query.turma === '__none__' ? '' : query.turma;
    const today = localDay(d.clock().getTime());
    const currentStart = mondayOf(today);
    const start = query.week ?? currentStart;
    const error = weekError(start, today);
    if (error) throw Errors.validation([{ field: 'week', message: error }]);
    const active = db().users.filter((u) => u.role === 'user').map((u) => ({ u, dto: d.studentDto(u) })).filter(({ dto }) => dto.status === 'active');
    const key = turma === undefined ? undefined : turma.trim().toLowerCase();
    const list = active.filter(({ dto }) => key === undefined || (key === '' ? !dto.className?.trim() : dto.className?.trim().toLowerCase() === key));
    const classNames = [...new Set(active.map(({ dto }) => dto.className?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const form = formOf(owner.id);
    const order = { answered: 0, pending: 1, reviewed: 2 };
    const items = list
      .map(({ u, dto }) => {
        const row = rows().find((r) => r.mentoraId === owner.id && r.studentId === u.id && r.weekStart === start);
        const status = statusOf(row);
        return { id: u.id, name: u.name, avatarUrl: dto.avatarUrl, className: dto.className, status, statusLabel: STATUS_LABELS[status], checkinId: row?.id ?? null, submittedAt: row?.submittedAt ?? null, feedbackAt: row?.feedbackAt ?? null };
      })
      .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, 'pt-BR'));
    return {
      status: 200,
      body: {
        week: { start, end: addDays(start, 6), current: start === currentStart, previous: start > addDays(currentStart, -7 * 51) ? addDays(start, -7) : null, next: start < currentStart ? addDays(start, 7) : null },
        form: { configured: !!form, enabled: !!form?.enabled && (form?.questions.length ?? 0) > 0, questions: form?.questions.length ?? 0 },
        classNames,
        summary: {
          students: items.length,
          answered: items.filter((i) => i.status !== 'pending').length,
          waiting: items.filter((i) => i.status === 'answered').length,
          reviewed: items.filter((i) => i.status === 'reviewed').length,
        },
        data: items,
      },
    };
  }

  function rowForMentora(ownerId, id) {
    const row = d.UUID.test(String(id)) ? rows().find((r) => r.id === id && r.mentoraId === ownerId) : null;
    const student = row ? d.findUser(row.studentId) : null;
    if (!row || !student || student.role !== 'user') throw Errors.notFound('Check-in não encontrado.');
    return { row, student };
  }

  function detail(id, searchParams) {
    const owner = d.requireAuth('admin');
    d.readQuery(searchParams, {}, {});
    const { row, student } = rowForMentora(owner.id, id);
    return { status: 200, body: { ...rowDto(row), student: { id: student.id, name: student.name } } };
  }

  function giveFeedback(id, body) {
    const owner = d.requireAuth('admin');
    const { row, student } = rowForMentora(owner.id, id);
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['feedback', 'version'], issues);
    if (typeof b.feedback !== 'string') issues.add('feedback', 'Escreva o feedback.');
    const version = d.readVersion(b.version, issues);
    issues.throwIfAny();
    const feedback = b.feedback.trim();
    const problem = feedbackError(feedback);
    if (problem) throw Errors.validation([{ field: 'feedback', message: problem }]);
    if (row.version !== version) throw Errors.conflict('version_conflict', FEEDBACK_CONFLICT);
    const by = d.actor() ?? owner;
    Object.assign(row, { feedback, feedbackAt: d.stamp(), feedbackBy: by.id, version: row.version + 1, updatedAt: d.stamp() });
    d.addNotification(student, {
      kind: 'weekly_checkin_feedback', title: 'Feedback no seu check-in semanal', body: `${weekText(row.weekStart)}: ${feedback}`,
      link: '#/check-in-semanal', dedupeKey: `weekly-checkin-feedback:${row.id}:${row.version}`, createdAt: d.stamp(),
    });
    return { status: 200, body: { ...rowDto(row), student: { id: student.id, name: student.name } } };
  }

  /** Aviso "check-in da semana" para a aluna (um por semana, só aberto e sem resposta). Chamado ao materializar os avisos. */
  function remind(u) {
    if (u.role !== 'user') return;
    const owner = mentora();
    const form = owner ? formOf(owner.id) : null;
    const week = currentWeek();
    if (!form || !form.enabled || form.questions.length === 0) return;
    if (rows().some((r) => r.studentId === u.id && r.weekStart === week)) return;
    d.addNotification(u, {
      kind: 'weekly_checkin_open', title: 'Check-in da semana', body: form.intro ?? `Responda o check-in da ${weekText(week)}.`,
      link: '#/check-in-semanal', dedupeKey: `weekly-checkin-open:${week}`, createdAt: d.stamp(),
    });
  }

  const SEG = '([^/]+)';
  return {
    remind,
    routes: [
      ['GET', /^journey\/weekly-checkin$/, (_m, q) => current(q)],
      ['PUT', new RegExp(`^journey/weekly-checkin/${SEG}$`), (m, _q, body) => submit(m[1], body)],
      ['GET', /^mentora\/weekly-checkin\/form$/, (_m, q) => getForm(q)],
      ['PUT', /^mentora\/weekly-checkin\/form$/, (_m, _q, body) => saveForm(body)],
      ['GET', /^mentora\/weekly-checkins$/, (_m, q) => week(q)],
      ['GET', new RegExp(`^mentora/weekly-checkins/${SEG}$`), (m, q) => detail(m[1], q)],
      ['POST', new RegExp(`^mentora/weekly-checkins/${SEG}/feedback$`), (m, _q, body) => giveFeedback(m[1], body)],
    ],
  };
}
