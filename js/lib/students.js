// Lógica pura (sem DOM) sobre o estado das alunas, usada pelas telas da mentora.

export const STATUS_LABELS = {
  active: 'Ativa',
  invite_pending: 'Convite pendente',
  invite_expired: 'Convite expirado',
  no_invite: 'Sem convite enviado',
  blocked: 'Bloqueada',
  inactive: 'Inativa',
};

const TONES = {
  active: 'good',
  invite_pending: 'warn',
  invite_expired: 'bad',
  no_invite: 'neutral',
  blocked: 'bad',
  inactive: 'neutral',
};

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/** Tom do selo (badge) para o estado; estado desconhecido é neutro. */
export function statusTone(status) {
  return has(TONES, status) ? TONES[status] : 'neutral';
}

export const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Todos os estados' },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

const ACTIONS = {
  active: ['block', 'deactivate'],
  invite_pending: ['block', 'deactivate'],
  invite_expired: ['block', 'deactivate'],
  no_invite: ['block', 'deactivate'],
  blocked: ['unblock', 'deactivate'],
  inactive: ['reactivate'],
};

/** Ações de ciclo de vida válidas para o estado da aluna (a lista é nova a cada chamada). */
export function availableActions(student) {
  // Exclusão pedida: nenhuma ação de ciclo de vida; a conta só volta pelo "Cancelar exclusão".
  if (student?.deletion) return [];
  const status = student?.status;
  return has(ACTIONS, status) ? [...ACTIONS[status]] : [];
}

const RESEND = new Set(['no_invite', 'invite_pending', 'invite_expired', 'active']);

/**
 * Aluna ativa (não bloqueada nem inativa) pode receber um link: antes de entrar é o convite de acesso; depois
 * de entrar é o link de redefinição de senha.
 */
export function canResend(student, user) {
  if (!RESEND.has(student?.status)) return false;
  // Redefinir a senha de quem já entrou (link entregue a quem pede) é só da proprietária: o servidor devolve 403 para a equipe.
  if (student.status === 'active' && user !== undefined && user?.role !== 'admin') return false;
  return true;
}

/** Rótulo do botão que gera o link: quem já ativou a conta recebe um link para redefinir a senha. */
export function resendLabel(student) {
  return student?.status === 'active' ? 'Gerar link de redefinição de senha' : 'Gerar novo link de acesso';
}

/** Aviso de sucesso depois de gerar o link (mesmo critério do rótulo). */
export function resendSuccessMessage(student) {
  return student?.status === 'active' ? 'Link de redefinição gerado.' : 'Novo link de acesso gerado.';
}

/** Rótulo do papel para a topbar: `admin` é a mentora, `user` é a aluna. */
export function roleLabel(role) {
  if (role === 'admin') return 'Mentora';
  if (role === 'staff') return 'Equipe';
  if (role === 'user') return 'Aluna';
  return '';
}

/** Data (dd/mm/aaaa, horário de Brasília) em que a exclusão pedida acontece. */
export function deletionDateLabel(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(at);
}

/**
 * Frase do aviso de exclusão pedida na página da aluna (ou '' sem pedido). `owner`: quem vê é a mentora (só ela
 * cancela, suspende ou reativa); para a equipe, a frase diz quem pode agir.
 */
export function deletionNotice(student, { owner = true } = {}) {
  const d = student?.deletion;
  if (!d) return '';
  const who = d.requestedBy === 'self' ? 'A aluna pediu a exclusão da conta' : 'A exclusão desta conta foi agendada';
  return `${who} em ${deletionDateLabel(d.requestedAt)}. A conta e todos os dados dela serão apagados em ${deletionDateLabel(d.dueAt)}. ${owner ? 'Até lá, você pode cancelar.' : 'Até lá, a mentora pode cancelar.'}`;
}

export const RETENTION_HOLD_LABELS = { exportacao: 'Exportação pedida', guarda: 'Guarda por outro motivo' };

/**
 * Aviso do prazo de guarda de uma aluna encerrada na página dela (ou null sem prazo): título, frase e tom.
 * Com suspensão, a exclusão automática fica parada até a mentora retirar a suspensão.
 */
export function retentionNotice(student, { owner = true } = {}) {
  const r = student?.retention;
  if (!r || student?.deletion) return null;
  const ended = deletionDateLabel(r.endedAt);
  const due = deletionDateLabel(r.dueAt);
  if (r.hold) {
    const kind = RETENTION_HOLD_LABELS[r.hold.kind] ?? 'Suspensão';
    return {
      tone: 'info',
      title: 'Exclusão automática suspensa',
      message: `Aluna encerrada em ${ended}. A exclusão automática dos dados (prevista para ${due}) está suspensa desde ${deletionDateLabel(r.hold.at)}: ${kind.toLowerCase()} (${r.hold.reason}). ${owner ? 'Retire a suspensão quando o motivo acabar.' : 'Só a mentora pode retirar a suspensão.'}`,
    };
  }
  return {
    tone: 'warn',
    title: 'Prazo de guarda dos dados',
    message: `Aluna encerrada em ${ended}. Pela Política de Privacidade, a conta e todos os dados dela serão excluídos automaticamente em ${due}. ${owner ? 'Para manter, reative a conta ou suspenda a exclusão (por exemplo, se ela pediu a exportação dos dados).' : 'Para manter, fale com a mentora: só ela pode reativar a conta ou suspender a exclusão.'}`,
  };
}
