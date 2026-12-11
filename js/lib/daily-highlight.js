// Aviso do dia (Fase 3, ajustes pós-reunião): os tipos de notificação da aluna que a mentora pode destacar no aviso animado
// do primeiro acesso do dia. Mesma lista do servidor (server/src/domain/highlights.ts) e da migração 0041.
import { DEFAULT_HIGHLIGHT_KINDS, HIGHLIGHT_KINDS } from '../../shared/highlights.js';

/** Na ordem em que aparecem nas Configurações. `icon`: ícone do item no aviso. */
export const HIGHLIGHT_OPTIONS = [
  { kind: 'challenge_published', label: 'Desafio novo publicado', hint: 'Quando você publica um desafio para a turma dela.', icon: 'desafios' },
  { kind: 'mentoring_session_scheduled', label: 'Sessão de mentoria marcada', hint: 'Data e horário da próxima sessão.', icon: 'calendar' },
  { kind: 'weekly_checkin_open', label: 'Check-in semanal aberto', hint: 'Lembrete de responder o check-in da semana.', icon: 'acompanhamento' },
  { kind: 'weekly_checkin_feedback', label: 'Retorno do check-in semanal', hint: 'Quando você comenta o check-in dela.', icon: 'chat' },
  { kind: 'checkin_feedback', label: 'Retorno do check-in do desafio', hint: 'Seu comentário sobre o check-in de um desafio.', icon: 'chat' },
  { kind: 'action_rejected', label: 'Ação devolvida para ajuste', hint: 'Uma evidência que precisa ser refeita.', icon: 'alert' },
  { kind: 'action_validated', label: 'Ação validada', hint: 'Quando você aprova a evidência de uma ação.', icon: 'check' },
  { kind: 'phase_changed', label: 'Mudança de fase na jornada', hint: 'Quando ela avança de fase.', icon: 'map' },
  { kind: 'challenge_completed', label: 'Desafio concluído', hint: 'Quando ela conclui um desafio.', icon: 'flame' },
  { kind: 'achievement_unlocked', label: 'Conquista desbloqueada', hint: 'Quando ela desbloqueia uma conquista.', icon: 'trophy' },
  { kind: 'goal_reached', label: 'Meta atingida', hint: 'Quando ela bate uma meta.', icon: 'metas' },
  { kind: 'revenue_milestone', label: 'Marco de faturamento', hint: 'Quando ela alcança um marco (10k, 30k…).', icon: 'gem' },
  { kind: 'task_overdue', label: 'Tarefas atrasadas', hint: 'Resumo das tarefas vencidas.', icon: 'tarefas' },
];
export { DEFAULT_HIGHLIGHT_KINDS, HIGHLIGHT_KINDS };

export const highlightIcon = (kind) => HIGHLIGHT_OPTIONS.find((o) => o.kind === kind)?.icon ?? 'bell';

/** Só os tipos conhecidos, sem repetir, na ordem da lista (o que vai para a API). */
export function normalizeKinds(kinds) {
  const set = new Set(Array.isArray(kinds) ? kinds : []);
  return HIGHLIGHT_KINDS.filter((k) => set.has(k));
}

/** Título do aviso conforme o que há nele. */
export function dailyTitle(items) {
  const n = Array.isArray(items) ? items.length : 0;
  if (n === 0) return 'Tudo em dia';
  if (items.every((i) => i.kind === 'challenge_published')) return n === 1 ? 'Tem desafio novo para você' : `${n} desafios novos para você`;
  return n === 1 ? 'Um destaque para hoje' : `${n} destaques para hoje`;
}
