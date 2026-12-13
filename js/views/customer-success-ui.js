// Sucesso do Cliente (Fase 5): pedaços comuns da lista e da ficha (selo de saúde, bolinhas da fase, diálogos de
// cadastro, checkpoint e fases). As regras ficam em web/shared/customer-success.js.
import { listOf } from '../lib/commercial.js';
import { attrs, html } from '../lib/html.js';
import { formatDateOnly } from '../lib/format.js';
import { badge, field, selectField } from '../ui/components.js';
import { openTrackedFormDialog } from '../ui/form-dialog.js';
import { PHASE_LIMITS, PHASE_SEAL_IDS, RENEWAL_OPTIONS, health } from '../../shared/customer-success.js';

export const CS_BASE = '/api/v1/customer-success';
export const CS_EYEBROW = 'Sucesso do Cliente';
export const clientHref = (id) => `#/sucesso-do-cliente/${encodeURIComponent(id)}`;

const HEALTH_TONE = { ok: 'good', warn: 'warn', risk: 'bad' };
/** "Encantada · 85" com a cor da faixa; o motivo vai no title. */
export function healthBadge(client, phases, today) {
  const h = health(client, phases, today);
  return html`<span${attrs({ class: 'cs-health', title: h.why.length ? h.why.join(', ') : 'tudo em dia' })}>${badge(`${h.label} · ${h.score}`, HEALTH_TONE[h.level])}</span>`;
}

/** As 4 bolinhas da fase (feita, atual, por vir). */
export function phaseDots(client) {
  return html`<span class="cs-dots" role="img" aria-label="${`Fase ${client.phase + 1} de 4`}">${[0, 1, 2, 3].map(
    (i) => html`<i class="${i < client.phase ? 'is-done' : i === client.phase ? 'is-current' : ''}"></i>`,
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
  const i = PHASE_SEAL_IDS.indexOf(id);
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

function textareaField({ id, name, label, rows = 3, maxlength }) {
  return html`<div class="field">
    <label class="field-label" for="${id}">${label}</label>
    <div class="field-control"><textarea${attrs({ id, name, class: 'field-input', rows: String(rows), maxlength: String(maxlength), 'aria-describedby': `${id}-error` })}></textarea></div>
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
      ${textareaField({ id: 'cp-done', name: 'done', label: 'O que ela implementou', maxlength: 1000 })}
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

/** As 4 fases do método (nome, semanas, desafio e selo). */
export async function openPhasesDialog({ api, phases, version }) {
  let result = null;
  const block = (p, i) => html`<fieldset class="cs-phase-fields">
      <legend>${`Fase ${i + 1}`}</legend>
      <div class="form-grid form-grid-2">
        ${field({ id: `ph-${i}-name`, label: 'Nome da fase', name: `name${i}`, maxlength: PHASE_LIMITS.name, required: true, value: p.name })}
        ${field({ id: `ph-${i}-weeks`, label: 'Semanas', name: `weeks${i}`, type: 'number', inputmode: 'numeric', required: true, value: String(p.weeks), extra: { min: '1', max: String(PHASE_LIMITS.weeksMax) } })}
        ${field({ id: `ph-${i}-challenge`, label: 'Desafio', name: `challenge${i}`, maxlength: PHASE_LIMITS.challenge, required: true, value: p.challenge })}
        ${field({ id: `ph-${i}-days`, label: 'Dias do desafio', name: `challengeDays${i}`, type: 'number', inputmode: 'numeric', required: true, value: String(p.challengeDays), extra: { min: '1', max: String(PHASE_LIMITS.challengeDaysMax) } })}
      </div>
      ${field({ id: `ph-${i}-rule`, label: 'Regra do desafio', name: `challengeRule${i}`, maxlength: PHASE_LIMITS.challengeRule, required: true, value: p.challengeRule })}
      <div class="form-grid form-grid-2">
        ${field({ id: `ph-${i}-seal`, label: 'Selo', name: `seal${i}`, maxlength: PHASE_LIMITS.seal, required: true, value: p.seal })}
        ${field({ id: `ph-${i}-criteria`, label: 'Critério do selo', name: `criteria${i}`, maxlength: PHASE_LIMITS.criteria, required: true, value: p.criteria })}
      </div>
    </fieldset>`;
  const required = (label) => (v) => (!v.trim() ? `Informe ${label}.` : null);
  const validators = {};
  for (let i = 0; i < 4; i++) {
    Object.assign(validators, {
      [`name${i}`]: required('o nome da fase'),
      [`weeks${i}`]: intError(1, PHASE_LIMITS.weeksMax, `Use de 1 a ${PHASE_LIMITS.weeksMax} semanas.`),
      [`challenge${i}`]: required('o desafio'),
      [`challengeDays${i}`]: intError(1, PHASE_LIMITS.challengeDaysMax, `Use de 1 a ${PHASE_LIMITS.challengeDaysMax} dias.`),
      [`challengeRule${i}`]: required('a regra do desafio'),
      [`seal${i}`]: required('o nome do selo'),
      [`criteria${i}`]: required('o critério do selo'),
    });
  }
  const outcome = await openTrackedFormDialog({
    title: 'As 4 fases do seu método',
    description: 'Cada cliente passa pelas 4 fases. O tempo de cada uma é proporcional às semanas, dentro da duração de cada cliente.',
    submitLabel: 'Salvar fases',
    className: 'dialog-drawer cs-dialog',
    body: html`${phases.map(block)}`,
    validators,
    onSubmit: async (values) => {
      const next = [0, 1, 2, 3].map((i) => ({
        name: values[`name${i}`],
        weeks: Number(values[`weeks${i}`]),
        challenge: values[`challenge${i}`],
        challengeDays: Number(values[`challengeDays${i}`]),
        challengeRule: values[`challengeRule${i}`],
        seal: values[`seal${i}`],
        criteria: values[`criteria${i}`],
      }));
      result = await api.put(`${CS_BASE}/phases`, { phases: next, version });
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
