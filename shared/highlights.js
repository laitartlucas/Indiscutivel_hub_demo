// Aviso do dia (Fase 3): tipos de notificação da aluna que a mentora pode destacar. Compartilhado entre o front e a
// demonstração; mesma lista do servidor (server/src/domain/highlights.ts) e da migração 0041.
export const HIGHLIGHT_KINDS = [
  'challenge_published',
  'mentoring_session_scheduled',
  'weekly_checkin_open',
  'weekly_checkin_feedback',
  'checkin_feedback',
  'action_rejected',
  'action_validated',
  'phase_changed',
  'challenge_completed',
  'achievement_unlocked',
  'goal_reached',
  'revenue_milestone',
  'task_overdue',
];
export const DEFAULT_HIGHLIGHT_KINDS = ['challenge_published', 'mentoring_session_scheduled', 'weekly_checkin_open', 'checkin_feedback', 'weekly_checkin_feedback', 'action_rejected', 'phase_changed'];
