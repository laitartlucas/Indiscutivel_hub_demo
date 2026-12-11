// Aviso de XP: o servidor devolve o campo ADITIVO `xpAwarded` na resposta de tarefa concluída, oportunidade ganha,
// lead convertido, meta atingida e ação de desafio. O campo, também aditivo, `growth` traz conquistas desbloqueadas e
// desafios concluídos. Esta camada (ligada ao cliente de API em app.js) mostra os toasts em um lugar só.
import { toast } from '../ui/toast.js';
import { celebrate } from '../ui/celebrate.js';
import { growthToasts } from './growth.js';

/** Título do aviso conforme a ação que pontuou (pelo endereço chamado). */
export function xpToastTitle(method, path) {
  const p = String(path ?? '').split('?')[0];
  if (/^\/api\/v1\/tasks\//.test(p)) return 'Tarefa concluída';
  if (/\/stage-transitions$/.test(p)) return 'Oportunidade ganha';
  if (/\/leads\/[^/]+\/convert$/.test(p)) return 'Lead convertido';
  if (/^\/api\/v1\/goals/.test(p)) return 'Meta atingida';
  if (/^\/api\/v1\/challenges\/[^/]+\/actions\//.test(p)) return 'Ação concluída';
  if (/^\/api\/v1\/challenges/.test(p)) return 'Desafio';
  return 'XP recebido';
}

/** Pontos válidos de uma resposta (inteiro positivo) ou 0. */
export function xpFrom(data) {
  const points = data && typeof data === 'object' ? data.xpAwarded : undefined;
  return Number.isInteger(points) && points > 0 ? points : 0;
}

/** Listeners de "XP concedido" (telas que mostram o ganho no lugar, como o +10 XP da tarefa). */
const listeners = new Set();
export function onXpAwarded(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Celebrações (confete + cartão) do que a resposta trouxe: cada desafio concluído, as conquistas (uma por vez; várias
 * juntas viram um cartão só) e a meta atingida. Devolve a lista (para teste).
 */
export function celebrationsFor(points, { method, path, growth } = {}) {
  const out = [];
  const xp = points > 0 ? `+${points} XP` : '';
  const challenges = Array.isArray(growth?.challenges) ? growth.challenges : [];
  const achievements = Array.isArray(growth?.achievements) ? growth.achievements : [];
  for (const c of challenges) out.push({ kind: 'challenge', title: c.title ?? '' });
  if (achievements.length === 1) out.push({ kind: 'achievement', title: achievements[0].title ?? '' });
  else if (achievements.length > 1) out.push({ kind: 'achievement', kicker: `${achievements.length} conquistas desbloqueadas`, title: achievements.map((a) => a.title).join(' · ') });
  if (out.length === 0 && points > 0 && xpToastTitle(method, path) === 'Meta atingida') out.push({ kind: 'goal', title: 'Você bateu a sua meta' });
  if (out.length && xp) out[out.length - 1].detail = xp;
  return out;
}

export function announceXp(points, { method, path, growth } = {}) {
  for (const item of celebrationsFor(points, { method, path, growth })) celebrate(item);
  const toasts = growthToasts(growth);
  // Consultar Conquistas/Desafios avalia e pode desbloquear: aí o aviso da conquista já leva o XP (sem toast em dobro).
  const readsGrowth = method === 'GET' && /^\/api\/v1\/(achievements|challenges)/.test(String(path ?? ''));
  if (readsGrowth && toasts.length > 0 && points > 0) {
    toasts[toasts.length - 1].detail += ` · +${points} XP`;
  } else if (points > 0) {
    toast(xpToastTitle(method, path), { tone: 'premium', detail: `+${points} XP · continue assim`, timeout: 4000 });
  }
  for (const item of toasts) toast(item.title, { tone: 'premium', detail: item.detail, timeout: 5000 });
  if (!(points > 0)) return;
  for (const listener of [...listeners]) {
    try {
      listener(points, { method, path });
    } catch (error) {
      console.error('Erro em ouvinte de XP', error);
    }
  }
}
