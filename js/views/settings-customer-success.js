// Configurações da aluna, categoria Sucesso do Cliente: o método dela. De 2 a 8 fases (nome, semanas, desafio e selo de
// cada uma) e os selos especiais (criar, renomear, remover). Pedido da Jéssica em 14/12/2026: cada aluna tem o seu método.
// As regras e os limites são os mesmos do servidor e da demonstração (web/shared/customer-success.js).
import { describeError } from '../lib/api.js';
import { mount } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { icon } from '../ih-icons.js';
import { renderShell } from '../shell.js';
import { alert, button, field, skeleton } from '../ui/components.js';
import { settingsNav } from '../ui/settings-nav.js';
import { toast } from '../ui/toast.js';
import {
  CONSISTENCY,
  CONSISTENCY_SEAL,
  DEFAULT_PHASES,
  DEFAULT_SEALS,
  PHASE_LIMITS,
  SEAL_LIMITS,
  newSealId,
  normalizePhases,
  normalizeSeals,
} from '../../shared/customer-success.js';
import { CS_BASE } from './customer-success-ui.js';

const PHASE_KEYS = ['name', 'weeks', 'challenge', 'challengeDays', 'challengeRule', 'seal', 'criteria'];
const SEAL_KEYS = ['name', 'msg'];
const clone = (v) => JSON.parse(JSON.stringify(v));
const blankPhase = (n) => ({ name: `Fase ${n}`, weeks: 4, challenge: '', challengeDays: 7, challengeRule: '', seal: '', criteria: '' });

/** "phases.2.weeks" / "seals.0.name" (servidor ou validação local) -> id do campo na tela. */
export function fieldIdOf(path) {
  const m = /^(phases|seals)\.(\d+)\.(\w+)$/.exec(String(path ?? ''));
  if (!m) return null;
  return `${m[1] === 'phases' ? 'ph' : 'sl'}-${m[2]}-${m[3]}`;
}

function phaseBlock(p, i) {
  const f = (key, label, opts = {}) => field({ id: `ph-${i}-${key}`, name: `ph-${i}-${key}`, label, value: String(p[key] ?? ''), required: true, ...opts });
  return html`<fieldset class="cs-phase-fields">
    <legend>${`Fase ${i + 1}`}</legend>
    <div class="form-grid form-grid-2">
      ${f('name', 'Nome da fase', { maxlength: PHASE_LIMITS.name })}
      ${f('weeks', 'Semanas', { type: 'number', inputmode: 'numeric', extra: { min: '1', max: String(PHASE_LIMITS.weeksMax) } })}
      ${f('challenge', 'Desafio', { maxlength: PHASE_LIMITS.challenge })}
      ${f('challengeDays', 'Dias do desafio', { type: 'number', inputmode: 'numeric', extra: { min: '1', max: String(PHASE_LIMITS.challengeDaysMax) } })}
    </div>
    ${f('challengeRule', 'Regra do desafio', { maxlength: PHASE_LIMITS.challengeRule })}
    <div class="form-grid form-grid-2">
      ${f('seal', 'Selo da fase', { maxlength: PHASE_LIMITS.seal })}
      ${f('criteria', 'Critério do selo', { maxlength: PHASE_LIMITS.criteria })}
    </div>
  </fieldset>`;
}

function sealRow(s, i) {
  const auto = s.id === CONSISTENCY_SEAL;
  return html`<li class="cs-seal-row">
    <div class="form-grid form-grid-2">
      ${field({ id: `sl-${i}-name`, name: `sl-${i}-name`, label: `Nome do selo ${i + 1}`, value: s.name, required: true, maxlength: SEAL_LIMITS.name })}
      ${field({ id: `sl-${i}-msg`, name: `sl-${i}-msg`, label: 'O que significa', value: s.msg, required: true, maxlength: SEAL_LIMITS.msg, hint: auto ? `Automático: sai sozinho quando a cliente tem ${CONSISTENCY.count} checkpoints em ${CONSISTENCY.days} dias.` : undefined })}
    </div>
    <div class="cs-seal-row-side">
      ${button({ label: 'Remover', variant: 'ghost', small: true, extra: { 'data-action': 'remove-seal', 'data-index': String(i), 'aria-label': `Remover o selo ${s.name || i + 1}` } })}
    </div>
  </li>`;
}

export function renderSettingsCustomerSuccess({ root, session, api, navigate }) {
  let disposed = false;
  let saving = false;
  let version = 0;
  let draft = null; // { phases, seals }

  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'settings',
    heading: 'Configurações',
    eyebrow: 'CONTA',
    subtitle: 'Monte o método que você usa com as suas clientes: as fases, os desafios e os selos que aparecem no Sucesso do Cliente.',
    content: html`<div class="st">${settingsNav('user', 'customer-success')}<div class="st-main cfg" id="cs-settings">${skeleton(5)}</div></div>`,
  });
  const page = root.querySelector('#cs-settings');

  function paint(banner = null) {
    const { phases, seals } = draft;
    mount(
      page,
      html`<form id="cs-method-form" novalidate class="stack">
        <div class="cfg-banner" id="cs-method-banner">${banner ?? ''}</div>
        <section class="cfg-card" aria-labelledby="cs-phases-title">
          <div class="cfg-card-head"><h2 id="cs-phases-title" class="cfg-card-title">Fases do método</h2>
            <p class="cfg-card-sub">${`De ${PHASE_LIMITS.min} a ${PHASE_LIMITS.max} fases. O tempo de cada uma é proporcional às semanas, dentro da duração de cada cliente. Entregar o selo de uma fase leva a cliente para a próxima.`}</p></div>
          <div class="cs-method-body">${phases.map(phaseBlock)}</div>
          <div class="cfg-actions cs-method-row">
            ${button({ label: 'Remover a última fase', variant: 'ghost', disabled: phases.length <= PHASE_LIMITS.min, extra: { 'data-action': 'remove-phase' } })}
            ${button({ label: 'Adicionar fase', variant: 'ghost', iconStart: icon('plus', { size: 16 }), disabled: phases.length >= PHASE_LIMITS.max, extra: { 'data-action': 'add-phase' } })}
          </div>
        </section>
        <section class="cfg-card" aria-labelledby="cs-seals-title">
          <div class="cfg-card-head"><h2 id="cs-seals-title" class="cfg-card-title">Selos especiais</h2>
            <p class="cfg-card-sub">${`Além do selo de cada fase, os marcos que você quer celebrar com as suas clientes (até ${SEAL_LIMITS.max}). O significado entra na mensagem pronta que você manda quando entrega o selo.`}</p></div>
          <div class="cs-method-body">
            ${seals.length ? html`<ul class="cs-seal-rows">${seals.map(sealRow)}</ul>` : html`<p class="muted">Nenhum selo especial. Só os selos das fases aparecem nas fichas.</p>`}
          </div>
          <div class="cfg-actions cs-method-row">
            ${button({ label: 'Adicionar selo', variant: 'ghost', iconStart: icon('plus', { size: 16 }), disabled: seals.length >= SEAL_LIMITS.max, extra: { 'data-action': 'add-seal' } })}
          </div>
        </section>
        <p class="muted cs-method-note">Ao salvar: quem estiver numa fase que você removeu passa para a última fase, e os selos removidos saem das fichas.</p>
        <div class="row cs-method-save">
          ${button({ label: 'Voltar ao modelo padrão', variant: 'ghost', extra: { 'data-action': 'reset' } })}
          ${button({ label: saving ? 'Salvando…' : 'Salvar fases e selos', type: 'submit', disabled: saving })}
        </div>
      </form>`,
    );
  }

  /** Copia o que está digitado para o rascunho (antes de redesenhar ou salvar). */
  function readForm() {
    const form = page.querySelector('#cs-method-form');
    if (!form || !draft) return;
    draft.phases.forEach((p, i) => {
      for (const key of PHASE_KEYS) {
        const input = form.elements.namedItem(`ph-${i}-${key}`);
        if (input) p[key] = key === 'weeks' || key === 'challengeDays' ? Number(input.value) : input.value;
      }
    });
    draft.seals.forEach((s, i) => {
      for (const key of SEAL_KEYS) {
        const input = form.elements.namedItem(`sl-${i}-${key}`);
        if (input) s[key] = input.value;
      }
    });
  }

  function showError(path, message) {
    paint(alert({ tone: 'danger', title: 'Confira o método', message }));
    const id = fieldIdOf(path);
    const input = id ? page.querySelector(`#${id}`) : null;
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    } else page.querySelector('#cs-method-banner')?.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    try {
      const m = await api.get(`${CS_BASE}/settings`);
      if (disposed) return;
      version = m.phasesVersion;
      draft = { phases: clone(m.phases), seals: clone(m.seals) };
      paint();
    } catch (error) {
      if (disposed) return;
      mount(page, html`<div class="stack">${alert({ tone: 'danger', title: 'Não foi possível carregar o método', message: describeError(error) })}<div class="row">${button({ label: 'Tentar de novo', variant: 'ghost', extra: { 'data-action': 'retry' } })}</div></div>`);
    }
  }

  async function save() {
    readForm();
    const phases = normalizePhases(draft.phases);
    if (!phases.ok) return showError(phases.field, phases.message);
    const seals = normalizeSeals(draft.seals);
    if (!seals.ok) return showError(seals.field, seals.message);
    saving = true;
    paint();
    try {
      const m = await api.put(`${CS_BASE}/settings`, { phases: phases.phases, seals: seals.seals, version });
      if (disposed) return;
      version = m.phasesVersion;
      draft = { phases: clone(m.phases), seals: clone(m.seals) };
      saving = false;
      paint();
      // A página foi remontada: o foco volta ao botão de salvar em vez de cair no início do documento.
      page.querySelector('button[type="submit"]')?.focus();
      toast('Fases e selos salvos.', { tone: 'success' });
    } catch (error) {
      if (disposed) return;
      saving = false;
      if (error?.status === 409) {
        toast('O método mudou em outra aba. Carregamos a versão mais recente: confira e salve de novo.', { tone: 'warn' });
        return void load();
      }
      const first = error?.errors?.[0];
      showError(first?.field, first?.message || describeError(error));
    }
  }

  const actions = {
    retry: () => load(),
    'add-phase': () => {
      readForm();
      if (draft.phases.length >= PHASE_LIMITS.max) return;
      draft.phases.push(blankPhase(draft.phases.length + 1));
      paint();
      page.querySelector(`#ph-${draft.phases.length - 1}-name`)?.focus();
    },
    'remove-phase': () => {
      readForm();
      if (draft.phases.length <= PHASE_LIMITS.min) return;
      draft.phases.pop();
      paint();
      page.querySelector('[data-action="add-phase"]')?.focus();
    },
    'add-seal': () => {
      readForm();
      if (draft.seals.length >= SEAL_LIMITS.max) return;
      draft.seals.push({ id: newSealId(), name: '', msg: '' });
      paint();
      page.querySelector(`#sl-${draft.seals.length - 1}-name`)?.focus();
    },
    'remove-seal': (target) => {
      readForm();
      draft.seals.splice(Number(target.dataset.index), 1);
      paint();
      page.querySelector('[data-action="add-seal"]')?.focus();
    },
    reset: () => {
      draft = { phases: clone(DEFAULT_PHASES), seals: clone(DEFAULT_SEALS) };
      paint(alert({ tone: 'info', message: 'O modelo padrão foi carregado. Ele só vale depois de salvar.' }));
    },
  };

  page.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target || saving || !Object.hasOwn(actions, target.dataset.action)) return;
    event.preventDefault();
    actions[target.dataset.action](target);
  });
  page.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!saving && draft) save();
  });
  page.addEventListener('input', (event) => event.target.removeAttribute?.('aria-invalid'));

  load();
  return () => {
    disposed = true;
    disposeShell();
  };
}
