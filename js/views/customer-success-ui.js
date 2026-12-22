// Sucesso do Cliente (Fase 5): pedaços comuns da lista e da ficha (selo de saúde, bolinhas da fase, diálogos de
// cadastro e checkpoint). As regras ficam em web/shared/customer-success.js; o método (fases e selos) se edita nas
// Configurações (views/settings-customer-success.js).
import { listOf } from '../lib/commercial.js';
import { attrs, html } from '../lib/html.js';
import { formatDateOnly } from '../lib/format.js';
import { badge, field, selectField } from '../ui/components.js';
import { openTrackedFormDialog } from '../ui/form-dialog.js';
import { RENEWAL_OPTIONS, health, phaseIndexOf } from '../../shared/customer-success.js';

export const CS_BASE = '/api/v1/customer-success';
export const CS_EYEBROW = 'Sucesso do Cliente';
export const clientHref = (id) => `#/sucesso-do-cliente/${encodeURIComponent(id)}`;
/** Onde a aluna edita fases e selos. */
export const CS_SETTINGS_PATH = '/configuracoes/sucesso-do-cliente';

const HEALTH_TONE = { ok: 'good', warn: 'warn', risk: 'bad' };
/** "Encantada · 85" com a cor da faixa; o motivo vai no title. */
export function healthBadge(client, phases, today) {
  const h = health(client, phases, today);
  return html`<span${attrs({ class: 'cs-health', title: h.why.length ? h.why.join(', ') : 'tudo em dia' })}>${badge(`${h.label} · ${h.score}`, HEALTH_TONE[h.level])}</span>`;
}

/** Uma bolinha por fase do método (feita, atual, por vir). */
export function phaseDots(client, phases) {
  return html`<span class="cs-dots" role="img" aria-label="${`Fase ${client.phase + 1} de ${phases.length}`}">${phases.map(
    (_, i) => html`<i class="${i < client.phase ? 'is-done' : i === client.phase ? 'is-current' : ''}"></i>`,
  )}</span>`;
}

export const renewalLabel = (id) => RENEWAL_OPTIONS.find((o) => o.id === id)?.label ?? id;
const RENEWAL_TONE = { renewed: 'good', scheduled: 'accent', proposal: 'accent', not_renewed: 'neutral' };
/** Renovação na lista: o andamento, ou a data de fim quando ainda não começou. */
export function renewalCell(client, endText) {
  if (client.renewal !== 'not_started') return badge(renewalLabel(client.renewal), RENEWAL_TONE[client.renewal]);
  return html`<span class="muted">${endText ?? '—'}</span>`;
}

/** Selo (das fases: com o número; especial: estrela). */
export function sealMark(id) {
  const i = phaseIndexOf(id);
  return html`<span class="${`cs-seal-mark${i >= 0 ? ' is-phase' : ' is-special'}`}" aria-hidden="true">${i >= 0 ? String(i + 1) : '★'}</span>`;
}

const nameError = (v) => (!v.trim() ? 'Informe o nome da cliente.' : v.trim().length > 120 ? 'Nome muito longo (máximo 120).' : null);
const nicheError = (v) => (v.trim().length > 80 ? 'Nicho muito longo (máximo 80).' : null);
const dateError = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? null : 'Informe uma data válida.');
const intError = (min, max, message) => (v) => {
  const n = Number(v);
  return v.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? null : message;
};
const durationError = intError(4, 104, 'Use de 4 a 104 semanas.');

/** Os produtos ativos da aluna, para escolher o da cliente. Sem rede, a lista vem vazia (o diálogo segue funcionando). */
export async function loadProducts(api) {
  try {
    return listOf(await api.get('/api/v1/products?limit=100&archived=false'));
  } catch {
    return [];
  }
}

/** Opções do produto: "Sem produto", os ativos e, se a cliente está num produto arquivado, ele também (para não sumir). */
export function productOptions(products, client = null) {
  const options = [{ value: '', label: 'Sem produto' }, ...products.map((p) => ({ value: p.id, label: p.name }))];
  if (client?.productId && !products.some((p) => p.id === client.productId)) {
    options.push({ value: client.productId, label: `${client.productName ?? 'Produto'} (arquivado)` });
  }
  return options;
}

/**
 * Cadastrar (sem `client`) ou editar os dados da cliente. Quem veio de uma venda tem o nome do contato e começa com o
 * produto da venda. `products` = produtos ativos da aluna (loadProducts).
 */
export async function openClientDialog({ api, client = null, today, products = [] }) {
  let result = null;
  const fromSale = Boolean(client?.personId);
  const outcome = await openTrackedFormDialog({
    title: client ? 'Editar dados' : 'Nova cliente',
    description: client
      ? 'O início e a duração definem a semana dela, a fase esperada e a data da renovação.'
      : 'Quem comprou pelo Comercial já entra sozinha. Aqui você cadastra quem veio de fora do sistema.',
    submitLabel: client ? 'Salvar' : 'Cadastrar',
    className: 'cs-dialog',
    body: html`${field({ id: 'cs-name', label: 'Nome', name: 'name', maxlength: 120, required: true, value: client?.name ?? '', hint: fromSale ? 'Vem do contato no Comercial: para mudar, edite o contato.' : undefined, extra: fromSale ? { readonly: true } : {} })}
      ${field({ id: 'cs-niche', label: 'Nicho ou profissão (opcional)', name: 'niche', maxlength: 80, value: client?.niche ?? '' })}
      ${selectField({ id: 'cs-client-product', label: 'Produto', name: 'productId', value: client?.productId ?? '', options: productOptions(products, client), hint: products.length ? 'O programa ou serviço que ela comprou, como o seu programa de aceleração.' : 'Cadastre seus programas e serviços em Produtos para escolher aqui.' })}
      <div class="form-grid form-grid-2">
        ${field({ id: 'cs-start', label: 'Início do acompanhamento', name: 'startsOn', type: 'date', required: true, value: client?.startsOn ?? today })}
        ${field({ id: 'cs-duration', label: 'Duração (semanas)', name: 'durationWeeks', type: 'number', inputmode: 'numeric', required: true, value: String(client?.durationWeeks ?? 26), extra: { min: '4', max: '104' } })}
      </div>`,
    validators: { name: nameError, niche: nicheError, startsOn: dateError, durationWeeks: durationError },
    onSubmit: async (values) => {
      const body = { niche: values.niche.trim() || null, productId: values.productId || null, startsOn: values.startsOn, durationWeeks: Number(values.durationWeeks) };
      if (!fromSale) body.name = values.name.trim();
      result = client
        ? await api.patch(`${CS_BASE}/clients/${encodeURIComponent(client.id)}`, { ...body, version: client.version })
        : await api.post(`${CS_BASE}/clients`, body);
    },
  });
  return { ...outcome, result };
}

function textareaField({ id, name, label, rows = 3, maxlength, required = false }) {
  return html`<div class="field">
    <label class="field-label" for="${id}">${label}</label>
    <div class="field-control"><textarea${attrs({ id, name, class: 'field-input', rows: String(rows), maxlength: String(maxlength), required, 'aria-required': required ? 'true' : false, 'aria-describedby': `${id}-error` })}></textarea></div>
    <p class="field-error" id="${id}-error" role="alert"></p>
  </div>`;
}

/** Registrar o checkpoint da semana. Resolve com `result` = `{ client, consistencyAwarded }`. */
export async function openCheckpointDialog({ api, client, today }) {
  let result = null;
  const scores = Array.from({ length: 11 }, (_, i) => ({ value: String(10 - i), label: String(10 - i) }));
  const outcome = await openTrackedFormDialog({
    title: `Checkpoint de ${client.name}`,
    description: 'As 3 perguntas de sempre: o que ela colocou em prática, onde travou e a nota de 0 a 10 da semana.',
    submitLabel: 'Registrar',
    className: 'cs-dialog',
    body: html`<div class="form-grid form-grid-2">
        ${field({ id: 'cp-date', label: 'Data', name: 'onDate', type: 'date', required: true, value: today, extra: { max: today } })}
        ${selectField({ id: 'cp-score', label: 'Nota da semana (0 a 10)', name: 'score', value: '9', options: scores })}
      </div>
      ${textareaField({ id: 'cp-done', name: 'done', label: 'O que ela implementou', maxlength: 1000, required: true })}
      ${field({ id: 'cp-stuck', label: 'Onde travou (opcional)', name: 'stuck', maxlength: 300 })}
      ${field({ id: 'cp-next', label: 'Próximo passo (opcional)', name: 'nextStep', maxlength: 300 })}`,
    validators: {
      onDate: (v) => dateError(v) ?? (v > today ? 'O checkpoint não pode ter data futura.' : null),
      done: (v) => (!v.trim() ? 'Conte o que ela implementou.' : null),
    },
    onSubmit: async (values) => {
      result = await api.post(`${CS_BASE}/clients/${encodeURIComponent(client.id)}/checkpoints`, {
        onDate: values.onDate,
        score: Number(values.score),
        done: values.done.trim(),
        stuck: values.stuck.trim() || null,
        nextStep: values.nextStep.trim() || null,
      });
    },
  });
  return { ...outcome, result };
}

/** Linha do histórico de checkpoints. */
export function checkpointItem(cp) {
  const tone = cp.score >= 9 ? 'good' : cp.score >= 7 ? 'warn' : 'bad';
  return html`<li class="cs-cp">
    <div class="cs-cp-head"><strong>${formatDateOnly(cp.onDate)}</strong>${badge(`nota ${cp.score}`, tone)}</div>
    <p class="cs-cp-text">${cp.done}</p>
    ${cp.stuck ? html`<p class="muted cs-cp-note">Travou: ${cp.stuck}</p>` : ''}
    ${cp.nextStep ? html`<p class="muted cs-cp-note">Próximo passo: ${cp.nextStep}</p>` : ''}
  </li>`;
}
