// "Alunas ativas (clientes)" automático (ajustes de 26/11, D1): o número deixou de ser digitado e passou a ser a
// quantidade de clientes da aluna (contatos com oportunidade ganha ou venda ativa, a mesma regra do Comercial). A variação
// do mês é quantas viraram clientes desde o dia 1º (Brasília). Textos puros, testados em web/test/client-adjustments.test.js.

import { ApiError, describeError } from './api.js';

export const AUTOMATIC_TITLE = 'Alunas ativas (clientes)';
export const AUTOMATIC_NOTE = 'Calculado a partir dos seus clientes: contatos com oportunidade ganha ou venda ativa. Atualiza sozinho.';
export const MENTORA_AUTOMATIC_NOTE = 'Calculado a partir dos clientes dela no Hub. Por privacidade, você vê só o número, nunca os clientes nem os valores.';
export const AUTOMATIC_MESSAGE = 'Este número agora é automático: ele vem dos seus clientes no Comercial e não precisa mais ser digitado.';
export const CLIENTS_HREF = '#/comercial/contatos?status=client';

/** '+3 este mês', 'Nenhuma nova este mês'; vazio sem número. */
export function monthGainText(delta) {
  if (!Number.isInteger(delta)) return '';
  if (delta <= 0) return delta === 0 ? 'Nenhuma nova este mês' : `${delta} este mês`;
  return `+${delta} este mês`;
}

/** A mesma variação em palavras (leitor de tela). */
export function monthGainSpoken(delta) {
  if (!Number.isInteger(delta)) return '';
  if (delta === 0) return 'nenhuma cliente nova desde o dia 1º deste mês';
  if (delta < 0) return `${Math.abs(delta)} a menos desde o dia 1º deste mês`;
  return `${delta} ${delta === 1 ? 'cliente nova' : 'clientes novas'} desde o dia 1º deste mês`;
}

/** Tom do selo: 'up' (cresceu), 'flat' (igual) ou 'down'. */
export const monthGainTone = (delta) => (!Number.isInteger(delta) ? '' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat');

/** Mensagem amigável para a gravação manual recusada (410 active_students_automatic) e os demais erros. */
export function activeErrorMessage(error) {
  if (error instanceof ApiError && (error.code === 'active_students_automatic' || error.status === 410)) return AUTOMATIC_MESSAGE;
  return describeError(error);
}
