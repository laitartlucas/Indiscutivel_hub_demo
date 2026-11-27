// Evidência e validação das ações de desafio na demonstração (ajuste D3, 26/11/2026). Mesmo contrato do servidor
// (server/src/routes/submissions.ts, services/submissions.ts e submission-dto.ts; tabelas challenge_action_submissions e
// action_submission_files da migração 0035) sobre o estado em memória:
//  - desafio com `requiresValidation`: marcar a ação (ou enviar evidência) cria um envio AGUARDANDO, sem XP. A equipe com
//    `challenges.manage` VALIDA (XP da ação uma vez só, ação feita, reavalia desafio e conquistas) ou DEVOLVE com comentário (a
//    aluna corrige e reenvia: volta a aguardar, com nova versão). Validado = definitivo (409 submission_final);
//  - desafio sem validação: igual a antes (marca feito e dá o XP na hora) e a evidência, opcional, fica "validada" na hora, sem
//    avaliadora;
//  - ação automática nunca passa por aqui (409 action_automatic).
// Prompt 6 (27/11/2026, D6; migração 0036):
//  - desafio com `evidenceRequired`: mandar a ação (POST …/submission e o atalho POST …/done) exige texto, link ou arquivo já
//    anexado (400 no campo `evidence`), com ou sem validação, no reenvio também;
//  - arquivo primeiro: POST …/submission/files sem envio cria um RASCUNHO (`draft`): só a aluna vê (fora da fila, das contagens e
//    das leituras da mentora, que dão 404), sem aviso, sem XP, sem contar a ação; POST …/submission depois o promove.
// Arquivos: as mesmas regras das evidências de check-in na demonstração (só imagens, 400 KB cada), até 3 por envio, e o MESMO
// espaço de 3 MB por aluna (check-ins + envios). O `url` de cada arquivo é a data URL (como nos check-ins); as rotas de download
// (GET /submission-files/:id e /mentora/submission-files/:id) também existem, com os cabeçalhos do servidor.
import { checkinWindow, isValidLink, SUBMISSION_LIMITS, CHECKIN_LIMITS } from './journey-data.js';
import { phaseOf as challengePhaseOf } from './growth-data.js';

const STATUSES = ['pending', 'validated', 'rejected'];
const KINDS = ['photo', 'receipt'];
const FINAL = 'Esta ação já foi validada pela equipe.';
const VERSION_CONFLICT = 'Este envio foi alterado depois que você abriu. Recarregue e tente de novo.';
const MENTORA_LINK = '#/gestao/validacoes';
const EVIDENCE_REQUIRED_MESSAGE = 'Este desafio pede uma evidência: escreva um texto, coloque um link ou anexe uma foto ou PDF.';

export function createSubmissionsDemo(d) {
  const { Errors, createIssues, requireBody, onlyKeys, readQuery, UUID, MULTILINE_CONTROL_CHARS } = d;
  const db = () => d.getDb();
  const table = (name) => (db()[name] ??= []);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const userName = (id) => (id ? (db().users.find((u) => u.id === id)?.name ?? null) : null);
  const mentora = () => db().users.find((u) => u.role === 'admin');
  const fieldError = (field, message) => Errors.validation([{ field, message }]);
  const parseId = (raw, message) => {
    if (typeof raw !== 'string' || !UUID.test(raw)) throw Errors.notFound(message);
    return raw;
  };

  // ---------------------------------------------------------------- leitura dos campos (mesmas mensagens do servidor)

  /** undefined = não mexe; null ou vazio = null. */
  function readNote(value, issues) {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value !== 'string') return void issues.add('note', 'Texto inválido.');
    const s = value.trim();
    if (s.length > SUBMISSION_LIMITS.noteChars) return void issues.add('note', 'O texto é longo demais (máximo 1.000 caracteres).');
    if (MULTILINE_CONTROL_CHARS.test(s)) return void issues.add('note', 'O texto contém caracteres inválidos.');
    return s === '' ? null : s;
  }

  function readLinks(value, issues) {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) return void issues.add('links', 'Dados inválidos.');
    if (value.length > SUBMISSION_LIMITS.links) return void issues.add('links', `No máximo ${SUBMISSION_LIMITS.links} links.`);
    const out = [];
    value.forEach((item, i) => {
      if (typeof item !== 'string') return void issues.add(`links.${i}`, 'Link inválido.');
      const s = item.trim();
      if (s.length > CHECKIN_LIMITS.linkChars) return void issues.add(`links.${i}`, `Link longo demais (máximo ${CHECKIN_LIMITS.linkChars} caracteres).`);
      if (!isValidLink(s)) return void issues.add(`links.${i}`, 'Use um link que comece com https:// ou http://.');
      out.push(s);
    });
    return out;
  }

  function readVersionField(b, issues) {
    if (typeof b.version !== 'number' || !Number.isInteger(b.version) || b.version < 1) issues.add('version', 'Informe a versão.');
    return b.version;
  }

  // ---------------------------------------------------------------- estado e DTOs

  const submissions = () => table('actionSubmissions');
  const files = () => table('submissionFiles');
  const findSubmission = (studentId, actionId) => submissions().find((s) => s.studentId === studentId && s.actionId === actionId) ?? null;
  const filesOf = (submissionId) => files().filter((f) => f.submissionId === submissionId).sort((a, b) => cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id));
  const fileDto = (f) => ({ id: f.id, kind: f.kind, mime: f.mime, name: f.name, sizeBytes: f.sizeBytes, url: f.dataUrl, createdAt: f.createdAt });

  /** Envio (aluna e mentora). Validado SEM `reviewedByName` = validação automática (desafio sem validação da equipe). */
  function submissionDto(s) {
    return {
      id: s.id, status: s.status, note: s.note, links: [...s.links], files: filesOf(s.id).map(fileDto), feedback: s.feedback,
      reviewedByName: s.status === 'pending' || s.status === 'draft' ? null : userName(s.reviewedBy), reviewedAt: s.reviewedAt, resubmissions: s.resubmissions ?? 0, version: s.version, createdAt: s.createdAt, updatedAt: s.updatedAt,
    };
  }

  /** Envio da aluna para a ação (null se ainda não enviou). Usado pelo detalhe do desafio (mock-growth.js). */
  const submissionFor = (studentId, actionId) => {
    const s = findSubmission(studentId, actionId);
    return s ? submissionDto(s) : null;
  };

  /** Validado num desafio que exige validação (o validado automático de um desafio sem validação ainda pode mudar). */
  const isFinal = (row, c) => Boolean(row) && row.status === 'validated' && Boolean(c.requiresValidation);
  const isDone = (u, action) => db().challengeProgress.some((p) => p.userId === u.id && p.actionId === action.id);
  const enrollmentOf = (u, c) => db().challengeEnrollments.find((e) => e.userId === u.id && e.challengeId === c.id) ?? null;

  /** Primeiro envio ou reenvio (o comentário de uma devolução anterior fica; a revisão é limpa). */
  function upsert(u, c, action, existing, fields) {
    const at = d.stamp();
    const reviewedAt = fields.status === 'validated' ? at : null;
    // Promover um rascunho (draft → pending/validated) não conta como reenvio.
    if (!existing) {
      const row = {
        id: d.newId(), studentId: u.id, challengeId: c.id, actionId: action.id, note: fields.note, links: fields.links, status: fields.status, feedback: null,
        reviewedBy: null, reviewedAt, resubmissions: 0, version: 1, createdAt: at, updatedAt: at,
      };
      submissions().push(row);
      return row;
    }
    // Reenvio depois de uma devolução (como no servidor: a versão sobe também com anexos e edições).
    const resubmissions = (existing.resubmissions ?? 0) + (existing.status === 'rejected' && fields.status === 'pending' ? 1 : 0);
    Object.assign(existing, { note: fields.note, links: fields.links, status: fields.status, reviewedAt, reviewedBy: null, resubmissions, version: existing.version + 1, updatedAt: at });
    return existing;
  }

  /** Aviso para a mentora dona: um por envio e versão em que ele (re)entrou na fila. */
  function notifySubmitted(u, c, action, row) {
    const owner = db().users.find((x) => x.id === c.mentoraId) ?? mentora();
    if (!owner) return;
    d.addNotification(owner, {
      kind: 'action_submitted', title: 'Ação aguardando validação', body: `${u.name} · ${c.title} · ${action.title}`, link: MENTORA_LINK,
      dedupeKey: `action-submitted:${row.id}:${row.version}`, createdAt: row.updatedAt,
    });
  }

  // ---------------------------------------------------------------- aluna

  /** Desafio visível (404), ação existente (404) e manual (409 action_automatic). */
  function manualAction(u, challengeId, actionId) {
    const c = d.growth().visible(u, challengeId);
    if (typeof actionId !== 'string' || !UUID.test(actionId)) throw Errors.notFound('Ação não encontrada.');
    const action = c.actions.find((a) => a.id === actionId);
    if (!action) throw Errors.notFound('Ação não encontrada.');
    if (action.kind !== 'manual') throw Errors.conflict('action_automatic', 'Esta ação é calculada sozinha, a partir do que você registra no Hub.');
    return { c, action };
  }

  /**
   * Pode mexer na evidência agora? Sem validação: só no período. Com validação: um envio NOVO só no período; corrigir um envio que
   * já existe (aguardando ou devolvido) até o prazo dos check-ins (fim + 7 dias).
   */
  function assertEditable(u, c, existing) {
    if (!enrollmentOf(u, c)) throw Errors.conflict('not_enrolled', 'Participe do desafio para enviar a evidência.');
    const today = d.today();
    const phase = challengePhaseOf(today, c.startsOn, c.endsOn);
    if (phase === 'upcoming') throw Errors.conflict('challenge_not_started', 'Este desafio ainda não começou.');
    if (phase === 'active') return;
    // Rascunho conta como envio NOVO (ainda não foi mandado): só no período.
    const grace = Boolean(c.requiresValidation) && Boolean(existing) && existing.status !== 'draft' && !checkinWindow(c, today).closed;
    if (!grace) throw Errors.conflict('challenge_ended', 'Este desafio já terminou.');
  }

  const detail = (u, c, extra = {}) => ({ status: 200, body: { ...d.growth().challengeDetail(u, c), ...extra } });

  /** Grava a ação validada como feita (XP uma vez) e reavalia o desafio e as conquistas. Devolve o XP total desta validação. */
  function applyValidated(student, c, action, at) {
    const growth = d.growth();
    const xp = growth.grantAction(student, action, at);
    const more = growth.settleAfterValidation(student, c, at);
    return xp + more.xp;
  }

  /** Cria ou reenvia a evidência (o que não veio no corpo não muda) e devolve o DETALHE do desafio (como marcar a ação). */
  function submitCore(u, c, action, input) {
    const existing = findSubmission(u.id, action.id);
    const done = isDone(u, action);
    if (isFinal(existing, c)) {
      // Validado é definitivo. Exceção: a aluna saiu e voltou ao desafio (o progresso sumiu) — a ação volta a contar, sem XP repetido.
      if (enrollmentOf(u, c) && !done) {
        applyValidated(u, c, action, d.stamp());
        return detail(u, c);
      }
      throw Errors.conflict('submission_final', FINAL);
    }
    assertEditable(u, c, existing);
    const note = input.note !== undefined ? input.note : (existing?.note ?? null);
    const links = input.links !== undefined ? input.links : (existing?.links ?? []);
    // D6: evidência obrigatória = pelo menos um texto, um link ou um arquivo já anexado ao envio.
    if (c.evidenceRequired && !note && links.length === 0 && (existing ? filesOf(existing.id).length : 0) === 0) {
      throw fieldError('evidence', EVIDENCE_REQUIRED_MESSAGE);
    }
    // Ação já feita (marcada antes de a mentora ligar a validação) ou desafio sem validação: evidência validada na hora.
    if (!c.requiresValidation || done) {
      upsert(u, c, action, existing, { note, links, status: 'validated' });
      if (done) return detail(u, c);
      return d.growth().markManualDone(u, c, action);
    }
    const entered = existing?.status !== 'pending';
    const row = upsert(u, c, action, existing, { note, links, status: 'pending' });
    if (entered) notifySubmitted(u, c, action, row);
    return detail(u, c);
  }

  function submit(challengeId, actionId, body) {
    const u = d.requireStudent();
    const b = requireBody(body ?? {});
    const issues = createIssues();
    onlyKeys(b, ['note', 'links'], issues);
    const note = readNote(b.note, issues);
    const links = readLinks(b.links, issues);
    issues.throwIfAny();
    const { c, action } = manualAction(u, challengeId, actionId);
    return submitCore(u, c, action, { note, links });
  }

  /**
   * "Marcar como feita" com a ação ainda não feita, num desafio COM validação, com evidência obrigatória ou com rascunho (chamado
   * por mock-growth.js): vira o envio (aguardando, ou feito na hora sem validação). Já aguardando: nada muda. Devolvido: marcar de
   * novo reenvia a mesma evidência. Rascunho: manda. Evidência obrigatória sem nada: 400 `evidence`.
   */
  function markViaDone(u, c, action) {
    if (findSubmission(u.id, action.id)?.status === 'pending') return detail(u, c);
    return submitCore(u, c, action, {});
  }

  /** A aluna tem um rascunho (só arquivos, ainda não mandado) para esta ação? */
  const hasDraft = (u, action) => findSubmission(u.id, action.id)?.status === 'draft';

  /** Desmarcar: ação validada pela equipe é definitiva. */
  function assertNotFinal(u, c, action) {
    if (isFinal(findSubmission(u.id, action.id), c)) throw Errors.conflict('submission_final', FINAL);
  }

  function addFile(challengeId, actionId, body) {
    const u = d.requireStudent();
    const b = requireBody(body);
    const issues = createIssues();
    onlyKeys(b, ['kind', 'name', 'dataUrl'], issues);
    if (!KINDS.includes(b.kind)) issues.add('kind', 'Tipo de arquivo inválido.');
    const name = d.journey().readFileName(b.name, issues);
    if (typeof b.dataUrl !== 'string') issues.add('dataUrl', 'Envie o arquivo.');
    issues.throwIfAny();
    const image = d.journey().checkImage(b.kind, b.dataUrl);
    if (image.error) throw fieldError('dataUrl', image.error);
    const { c, action } = manualAction(u, challengeId, actionId);
    const existing = findSubmission(u.id, action.id);
    if (isFinal(existing, c)) throw Errors.conflict('submission_final', FINAL);
    assertEditable(u, c, existing);
    if (existing && filesOf(existing.id).length >= SUBMISSION_LIMITS.files) throw Errors.conflict('file_limit', `Cada envio aceita até ${SUBMISSION_LIMITS.files} arquivos.`);
    const journey = d.journey();
    if (journey.usedBytes(u.id) + image.sizeBytes > journey.storageLimit) {
      throw Errors.conflict('storage_full', 'O espaço da demonstração (3 MB, só neste navegador) acabou. Remova arquivos para enviar novos.');
    }
    // D6: sem envio ainda, o primeiro arquivo cria um RASCUNHO (só a aluna vê; sem aviso, sem XP, sem contar a ação).
    const row = existing ?? upsert(u, c, action, null, { note: null, links: [], status: 'draft' });
    const at = d.stamp();
    files().push({ id: d.newId(), submissionId: row.id, studentId: u.id, kind: b.kind, mime: image.mime, name, sizeBytes: image.sizeBytes, dataUrl: b.dataUrl, createdAt: at });
    // Conteúdo mudou: nova versão (a avaliação da equipe não vale sobre o que ela não viu). Rascunho recém-criado fica na 1.
    if (existing) Object.assign(row, { version: row.version + 1, updatedAt: at });
    return { status: 201, body: submissionDto(row) };
  }

  function removeFile(challengeId, actionId, rawFileId) {
    const u = d.requireStudent();
    const fileId = parseId(rawFileId, 'Arquivo não encontrado.');
    const { c, action } = manualAction(u, challengeId, actionId);
    const row = findSubmission(u.id, action.id);
    if (!row) throw Errors.notFound('Arquivo não encontrado.');
    if (isFinal(row, c)) throw Errors.conflict('submission_final', FINAL);
    assertEditable(u, c, row);
    const file = files().find((f) => f.id === fileId && f.submissionId === row.id && f.studentId === u.id);
    if (!file) throw Errors.notFound('Arquivo não encontrado.');
    db().submissionFiles = files().filter((f) => f.id !== file.id);
    Object.assign(row, { version: row.version + 1, updatedAt: d.stamp() });
    return { status: 200, body: submissionDto(row) };
  }

  function downloadOwn(rawFileId, searchParams) {
    const u = d.requireStudent();
    const fileId = parseId(rawFileId, 'Arquivo não encontrado.');
    readQuery(searchParams, {}, {});
    const file = files().find((f) => f.id === fileId && f.studentId === u.id);
    if (!file) throw Errors.notFound('Arquivo não encontrado.');
    return d.journey().fileResponse(file);
  }

  // ---------------------------------------------------------------- mentora (a dona; a equipe age como ela)

  const ownedChallenges = () => new Map(db().challenges.filter((c) => c.mentoraId === mentora()?.id).map((c) => [c.id, c]));
  const isStudent = (id) => db().users.some((u) => u.id === id && u.role === 'user');
  /** Envio que a mentora/equipe enxerga: de uma aluna e já mandado (rascunho nunca aparece: fila, contagens, leitura, arquivos). */
  const reviewable = (s) => s.status !== 'draft' && isStudent(s.studentId);

  function mentoraRowDto(s, c) {
    const action = c.actions.find((a) => a.id === s.actionId);
    return {
      ...submissionDto(s), studentId: s.studentId, studentName: userName(s.studentId), challengeId: c.id, challengeTitle: c.title, actionId: s.actionId,
      actionTitle: action?.title ?? null, actionXp: action?.xp ?? 0, requiresValidation: Boolean(c.requiresValidation),
    };
  }

  function listForMentora(searchParams) {
    d.requireAuth('admin');
    const query = readQuery(searchParams, { challengeId: 'uuid', studentId: 'uuid', status: { enum: STATUSES, message: 'Situação inválida.' }, ...d.PAGING }, { ...d.PAGING_DEFAULTS });
    const owned = ownedChallenges();
    const rows = submissions()
      .filter((s) => owned.has(s.challengeId) && reviewable(s))
      .filter((s) => !query.challengeId || s.challengeId === query.challengeId)
      .filter((s) => !query.studentId || s.studentId === query.studentId)
      .filter((s) => !query.status || s.status === query.status)
      // Aguardando primeiro; depois, os mais recentes primeiro (como o servidor).
      .sort((a, b) => Number(a.status !== 'pending') - Number(b.status !== 'pending') || cmp(b.updatedAt, a.updatedAt) || cmp(a.id, b.id));
    return {
      status: 200,
      body: { rows: rows.slice(query.offset, query.offset + query.limit).map((s) => mentoraRowDto(s, owned.get(s.challengeId))), total: rows.length },
    };
  }

  function ownedSubmission(rawId) {
    const id = parseId(rawId, 'Envio não encontrado.');
    const owned = ownedChallenges();
    const row = submissions().find((s) => s.id === id && owned.has(s.challengeId) && reviewable(s));
    if (!row) throw Errors.notFound('Envio não encontrado.');
    return { row, c: owned.get(row.challengeId) };
  }

  function getForMentora(rawId, searchParams) {
    d.requireAuth('admin');
    readQuery(searchParams, {}, {});
    const { row, c } = ownedSubmission(rawId);
    return { status: 200, body: mentoraRowDto(row, c) };
  }

  /** A equipe com "Gerenciar desafios" e sem "Ver alunas" avalia, mas a resposta não traz a evidência nem a aluna. */
  function reviewResponse(row, c, extra = {}) {
    const who = d.actor();
    if (who?.role === 'staff' && !d.permissionsOf(who).includes('students.view')) {
      return { status: 200, body: { id: row.id, status: row.status, feedback: row.feedback, reviewedAt: row.reviewedAt, reviewedByName: userName(row.reviewedBy), version: row.version, ...extra } };
    }
    return { status: 200, body: { ...mentoraRowDto(row, c), ...extra } };
  }

  /** Valida um envio AGUARDANDO na versão que a tela tem: o XP entra uma vez só; validar de novo = 409 submission_reviewed. */
  function validate(rawId, body) {
    d.requireAuth('admin');
    const b = requireBody(body ?? {});
    const issues = createIssues();
    onlyKeys(b, ['version'], issues);
    const version = readVersionField(b, issues);
    issues.throwIfAny();
    const { row, c } = ownedSubmission(rawId);
    if (row.status !== 'pending') throw Errors.conflict('submission_reviewed', 'Este envio já foi avaliado.');
    if (row.version !== version) throw Errors.conflict('version_conflict', VERSION_CONFLICT);
    const student = db().users.find((u) => u.id === row.studentId);
    const action = c.actions.find((a) => a.id === row.actionId && a.kind === 'manual');
    if (!action) throw Errors.notFound('Ação não encontrada.');
    if (!enrollmentOf(student, c)) throw Errors.conflict('not_enrolled', 'A aluna não participa mais deste desafio.');
    const at = d.stamp();
    const xp = applyValidated(student, c, action, at);
    Object.assign(row, { status: 'validated', feedback: null, reviewedBy: d.actor().id, reviewedAt: at, version: row.version + 1, updatedAt: at });
    d.addNotification(student, {
      kind: 'action_validated', title: 'Ação validada', body: `${c.title} · ${action.title}${xp > 0 ? ` · +${xp} XP` : ''}`, link: `#/desafios/${c.id}`,
      dedupeKey: `action-validated:${row.id}`, createdAt: at,
    });
    return reviewResponse(row, c, { xpAwarded: xp });
  }

  /** Devolve um envio AGUARDANDO com comentário (obrigatório): a aluna corrige e reenvia. Sem XP. */
  function reject(rawId, body) {
    d.requireAuth('admin');
    const b = requireBody(body ?? {});
    const issues = createIssues();
    onlyKeys(b, ['feedback', 'version'], issues);
    let feedback;
    if (typeof b.feedback !== 'string' || b.feedback.trim() === '') issues.add('feedback', 'Escreva o comentário para a aluna.');
    else if (b.feedback.trim().length > 1000) issues.add('feedback', 'O comentário é longo demais (máximo 1.000 caracteres).');
    else if (MULTILINE_CONTROL_CHARS.test(b.feedback.trim())) issues.add('feedback', 'O comentário contém caracteres inválidos.');
    else feedback = b.feedback.trim();
    const version = readVersionField(b, issues);
    issues.throwIfAny();
    const { row, c } = ownedSubmission(rawId);
    if (row.status !== 'pending') throw Errors.conflict('submission_reviewed', 'Este envio já foi avaliado.');
    if (row.version !== version) throw Errors.conflict('version_conflict', VERSION_CONFLICT);
    const at = d.stamp();
    Object.assign(row, { status: 'rejected', feedback, reviewedBy: d.actor().id, reviewedAt: at, version: row.version + 1, updatedAt: at });
    const student = db().users.find((u) => u.id === row.studentId);
    const action = c.actions.find((a) => a.id === row.actionId);
    d.addNotification(student, {
      kind: 'action_rejected', title: 'Ação devolvida para correção', body: `${c.title} · ${action?.title ?? ''}`, link: `#/desafios/${c.id}`,
      dedupeKey: `action-rejected:${row.id}:${row.version}`, createdAt: at,
    });
    return reviewResponse(row, c);
  }

  function downloadMentora(rawFileId, searchParams) {
    d.requireAuth('admin');
    const fileId = parseId(rawFileId, 'Arquivo não encontrado.');
    readQuery(searchParams, {}, {});
    const owned = ownedChallenges();
    const file = files().find((f) => f.id === fileId && isStudent(f.studentId));
    const row = file ? submissions().find((s) => s.id === file.submissionId) : null;
    if (!file || !row || !owned.has(row.challengeId) || row.status === 'draft') throw Errors.notFound('Arquivo não encontrado.');
    return d.journey().fileResponse(file);
  }

  /** Envios aguardando validação por desafio da mentora. */
  const pendingByChallenge = () => {
    const map = new Map();
    for (const s of submissions()) if (s.status === 'pending' && isStudent(s.studentId)) map.set(s.challengeId, (map.get(s.challengeId) ?? 0) + 1);
    return map;
  };

  const SEG = '([^/]+)';
  const routes = [
    ['POST', new RegExp(`^challenges/${SEG}/actions/${SEG}/submission$`), (m, _q, body) => submit(m[1], m[2], body)],
    ['POST', new RegExp(`^challenges/${SEG}/actions/${SEG}/submission/files$`), (m, _q, body) => addFile(m[1], m[2], body)],
    ['DELETE', new RegExp(`^challenges/${SEG}/actions/${SEG}/submission/files/${SEG}$`), (m) => removeFile(m[1], m[2], m[3])],
    ['GET', new RegExp(`^submission-files/${SEG}$`), (m, q) => downloadOwn(m[1], q)],

    ['GET', /^mentora\/submissions$/, (_m, q) => listForMentora(q)],
    ['GET', new RegExp(`^mentora/submissions/${SEG}$`), (m, q) => getForMentora(m[1], q)],
    ['POST', new RegExp(`^mentora/submissions/${SEG}/validate$`), (m, _q, body) => validate(m[1], body)],
    ['POST', new RegExp(`^mentora/submissions/${SEG}/reject$`), (m, _q, body) => reject(m[1], body)],
    ['GET', new RegExp(`^mentora/submission-files/${SEG}$`), (m, q) => downloadMentora(m[1], q)],
  ];

  return { routes, submissionFor, markViaDone, hasDraft, assertNotFinal, pendingByChallenge };
}
