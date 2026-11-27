// Ajustes pedidos pela cliente (26/11/2026) no exemplo da demonstração:
//  - D3: a "Semana da Autoridade" (em andamento) com "pontos só depois da validação da equipe" ligado; envios de evidência de
//    alunas diferentes aguardando validação (um com foto), um devolvido com comentário (da aluna demo) e um já validado;
//  - D4: algumas conquistas com ícone escolhido pela mentora (as outras usam o ícone da categoria);
//  - D5: a mesma "Semana da Autoridade" com pergunta de check-in personalizada e texto obrigatório.
// Os outros desafios ficam como estavam (sem validação, sem pergunta). A mesma função serve no exemplo novo e na migração da
// cópia salva da versão 20 (só acrescenta: nada do que a pessoa já fez é apagado). Sem avisos de exemplo.
import { SAMPLE_PNG } from './seed-journey.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const SAMPLE_PNG_BYTES = 204;

const fixedId = (kind, n) => `${kind}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const uid = (n) => fixedId('10000000', n);
const WEEK_ID = fixedId('f1000000', 1);
const achievementId = (n) => fixedId('f0000000', n);

/** Pergunta e obrigatórios do check-in da "Semana da Autoridade". */
export const WEEK_CHECKIN = { checkinPrompt: 'Qual ação da semana você fez hoje e qual foi o resultado?', checkinRequires: ['text'] };

/** Ícones escolhidos no exemplo (número fixo da conquista -> ícone). */
const ICONS = { 1: 'trophy', 6: 'flame', 11: 'crown', 12: 'rocket', 13: 'mic' };

/**
 * @param {{ now: Date, users: any[], challenges: any[], enrollments: any[], progress: any[], achievements: any[] }} input
 * @returns {{ challenges: any[], achievements: any[], actionSubmissions: any[], submissionFiles: any[] }}
 */
export function buildAdjustmentsSeed({ now, users, challenges, enrollments, progress, achievements }) {
  const t = now.getTime();
  const iso = (ms) => new Date(Math.min(ms, t - MIN)).toISOString();
  const mentora = users.find((u) => u.role === 'admin');

  // Desafios: os antigos sem validação (como antes); a "Semana da Autoridade" com validação e check-in personalizado.
  const nextChallenges = challenges.map((c) => {
    if (c.requiresValidation !== undefined) return c; // já migrado
    const base = { ...c, requiresValidation: false, checkinPrompt: null, checkinRequires: [] };
    return c.id === WEEK_ID && c.mentoraId === mentora?.id ? { ...base, requiresValidation: true, ...WEEK_CHECKIN, checkinRequires: [...WEEK_CHECKIN.checkinRequires] } : base;
  });

  const nextAchievements = achievements.map((a) => {
    if (a.icon !== undefined) return a;
    const n = Object.entries(ICONS).find(([k]) => achievementId(Number(k)) === a.id);
    return { ...a, icon: n ? n[1] : null };
  });

  // Envios de evidência na "Semana da Autoridade".
  const actionSubmissions = [];
  const submissionFiles = [];
  const week = nextChallenges.find((c) => c.id === WEEK_ID && c.mentoraId === mentora?.id && c.status === 'published');
  const manual = week ? week.actions.filter((a) => a.kind === 'manual') : [];
  const isDone = (studentId, actionId) => progress.some((p) => p.userId === studentId && p.actionId === actionId);
  const submit = (studentN, index, f) => {
    const studentId = uid(studentN);
    const action = manual[index];
    const enrollment = enrollments.find((e) => e.userId === studentId && e.challengeId === WEEK_ID);
    if (!week || !action || !enrollment || !users.some((u) => u.id === studentId && u.role === 'user')) return;
    if ((f.status === 'validated') !== isDone(studentId, action.id)) return; // validado = feito; aguardando/devolvido = ainda não conta
    const joined = Date.parse(enrollment.joinedAt);
    const createdAt = iso(Math.max(joined + 30 * MIN, t - f.hoursAgo * HOUR));
    const reviewedAt = f.status === 'pending' ? null : iso(Math.max(Date.parse(createdAt) + MIN, t - f.reviewedHoursAgo * HOUR));
    const row = {
      id: fixedId('c6000000', actionSubmissions.length + 1), studentId, challengeId: WEEK_ID, actionId: action.id, note: f.note ?? null, links: f.links ?? [],
      status: f.status, feedback: f.feedback ?? null, reviewedBy: reviewedAt ? (mentora?.id ?? null) : null, reviewedAt, version: f.status === 'pending' ? 1 : 2,
      createdAt, updatedAt: reviewedAt ?? createdAt,
    };
    actionSubmissions.push(row);
    if (f.photo) {
      submissionFiles.push({ id: fixedId('c7000000', submissionFiles.length + 1), submissionId: row.id, studentId, kind: 'photo', mime: 'image/png', name: f.photo, sizeBytes: SAMPLE_PNG_BYTES, dataUrl: SAMPLE_PNG, createdAt });
    }
  };

  // Camila (aluna demo): o case validado, o convite da live devolvido com comentário e o agendamento aguardando validação.
  submit(2, 0, { status: 'validated', hoursAgo: 70, reviewedHoursAgo: 66, note: 'Case da cliente da clínica publicado e fixado no perfil.', links: ['https://www.instagram.com/p/exemplo-case/'] });
  submit(2, 9, {
    status: 'rejected', hoursAgo: 30, reviewedHoursAgo: 26, note: 'Convidei as clientes pelo WhatsApp.',
    feedback: 'Faltou o comprovante: anexe o print das conversas com os três convites e reenvie.',
  });
  submit(2, 11, { status: 'pending', hoursAgo: 5, note: 'Duas conversas marcadas com as indicações da Ana para quinta e sexta.', photo: 'agenda-indicacoes.png' });
  // Outras alunas aguardando validação.
  submit(3, 12, { status: 'pending', hoursAgo: 9, note: 'Depoimento em vídeo da cliente Paula publicado nos stories e no feed.', links: ['https://www.instagram.com/p/exemplo-depoimento/'] });
  submit(4, 6, { status: 'pending', hoursAgo: 20, note: 'Respondi os 48 comentários da semana, inclusive os antigos.' });
  submit(6, 9, { status: 'pending', hoursAgo: 14, note: 'Três clientes confirmaram presença na live.', photo: 'convites-live.png' });

  return { challenges: nextChallenges, achievements: nextAchievements, actionSubmissions, submissionFiles };
}

/** Migração da cópia salva da versão 20: mantém tudo e só acrescenta os campos e exemplos dos ajustes de 26/11. */
export function migrateAdjustments(saved, now, schema) {
  const extra = buildAdjustmentsSeed({
    now, users: saved.users ?? [], challenges: saved.challenges ?? [], enrollments: saved.challengeEnrollments ?? [], progress: saved.challengeProgress ?? [],
    achievements: saved.achievements ?? [],
  });
  return {
    ...saved,
    schema,
    challenges: extra.challenges,
    achievements: extra.achievements,
    actionSubmissions: saved.actionSubmissions ?? extra.actionSubmissions,
    submissionFiles: saved.submissionFiles ?? extra.submissionFiles,
  };
}
