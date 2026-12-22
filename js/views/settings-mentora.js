import { DEFAULT_HIGHLIGHT_KINDS, HIGHLIGHT_OPTIONS, normalizeKinds } from '../lib/daily-highlight.js';
import { ApiError, describeError } from '../lib/api.js';
import { mount } from '../lib/dom.js';
import { attrs, html } from '../lib/html.js';
import { renderShell } from '../shell.js';
import { alert, button, field, skeleton } from '../ui/components.js';
import { attachForm } from '../ui/form.js';
import { settingsNav } from '../ui/settings-nav.js';
import { toast } from '../ui/toast.js';

// Configurações da mentoria (kit M-Configuracoes): "Organização" (nome e boas-vindas mostrados às alunas, endereço de acesso)
// e "Padrões para novas alunas": listas de turmas, programas e planos sugeridas em "Nova aluna", cada uma com a opção
// marcada como padrão (vem preenchida no cadastro).
// A mentora não vê dado de negócio de aluna: aqui só há texto de configuração.

const INVALID_RESPONSE = 'Resposta inesperada do servidor. Tente de novo em instantes.';
const TEXT_FIELDS = ['name', 'welcomeMessage'];

/** As três listas de "Padrões para novas alunas". `max` = limite do campo correspondente da aluna. */
export const OPTION_LISTS = [
  { id: 'class', listKey: 'classOptions', defaultKey: 'defaultClassName', title: 'Turmas', newLabel: 'Nova turma', empty: 'Digite o nome da turma para adicionar.', max: 80 },
  { id: 'program', listKey: 'programOptions', defaultKey: 'defaultProgram', title: 'Programas', newLabel: 'Novo programa', empty: 'Digite o nome do programa para adicionar.', max: 120 },
  { id: 'plan', listKey: 'planOptions', defaultKey: 'defaultPlan', title: 'Planos', newLabel: 'Novo plano', empty: 'Digite o nome do plano para adicionar.', max: 80 },
];
export const MAX_OPTIONS = 30;

/** Acrescenta uma opção à lista: devolve `{ options }` com a lista nova ou `{ error }` (vazia, longa, repetida, cheia). */
export function addOption(options, raw, { empty, max }) {
  const value = String(raw ?? '').trim();
  if (!value) return { error: empty };
  if ([...value].length > max) return { error: `Nome longo demais (máximo ${max}).` };
  if (options.some((o) => o.toLowerCase() === value.toLowerCase())) return { error: `"${value}" já está na lista.` };
  if (options.length >= MAX_OPTIONS) return { error: `No máximo ${MAX_OPTIONS} opções.` };
  return { options: [...options, value] };
}

const maxError = (max, message) => (value) => ([...value.trim()].length > max ? message : null);

export const settingsValidators = {
  name: maxError(80, 'O nome é longo demais (máximo 80).'),
  welcomeMessage: maxError(500, 'A mensagem é longa demais (máximo 500).'),
};

/**
 * Valores do formulário + listas -> corpo da API. Texto em branco limpa o campo. `lists`: `{ class: { options, chosen } … }`;
 * o padrão só vai se ainda estiver na lista (senão vai null).
 */
export function settingsPayload(values, lists = {}) {
  const out = {};
  for (const key of TEXT_FIELDS) out[key] = (values[key] ?? '').trim() === '' ? null : values[key].trim();
  for (const list of OPTION_LISTS) {
    const state = lists[list.id];
    if (!state) continue;
    out[list.listKey] = [...state.options];
    out[list.defaultKey] = state.chosen && state.options.includes(state.chosen) ? state.chosen : null;
  }
  return out;
}

/** Estado inicial das listas a partir da resposta da API (um padrão fora da lista não é marcado). */
export function listsFromSettings(s) {
  const out = {};
  for (const list of OPTION_LISTS) {
    const options = Array.isArray(s?.[list.listKey]) ? s[list.listKey].filter((o) => typeof o === 'string') : [];
    const chosen = typeof s?.[list.defaultKey] === 'string' && options.includes(s[list.defaultKey]) ? s[list.defaultKey] : null;
    out[list.id] = { options, chosen };
  }
  return out;
}

/** Itens da lista: um rádio por opção (o padrão), "Sem padrão" e o botão de remover. */
function optionItems(list, state) {
  const radio = (value, label, checked) =>
    html`<label class="cfg-opt-choice"><input${attrs({ type: 'radio', name: `default-${list.id}`, value, checked, 'data-list': list.id })}><span>${label}</span></label>`;
  return html`${state.options.map(
      (option) => html`<li class="cfg-opt">
        ${radio(option, option, state.chosen === option)}
        ${state.chosen === option ? html`<span class="cfg-opt-badge">Padrão</span>` : ''}
        <button type="button" class="btn btn-ghost btn-sm cfg-opt-remove" data-action="remove-option" data-list="${list.id}" data-value="${option}" aria-label="Remover ${option}">Remover</button>
      </li>`,
    )}
    <li class="cfg-opt cfg-opt-none">${radio('', state.options.length ? 'Sem padrão (o campo vem em branco)' : 'Nenhuma opção ainda', state.chosen === null)}</li>`;
}

function optionsEditor(list, state) {
  const inputId = `m-${list.id}-new`;
  return html`<fieldset class="cfg-opts" data-list="${list.id}">
    <legend class="cfg-opts-title">${list.title}</legend>
    <ul class="cfg-opts-list" id="m-${list.id}-list" aria-label="${list.title} cadastradas">${optionItems(list, state)}</ul>
    <div class="cfg-opts-add">
      ${field({ id: inputId, label: list.newLabel, name: `new-${list.id}`, maxlength: list.max, autocomplete: 'off', extra: { 'data-add-input': list.id } })}
      ${button({ label: 'Adicionar', variant: 'ghost', small: true, extra: { 'data-action': 'add-option', 'data-list': list.id } })}
    </div>
  </fieldset>`;
}

function isSettings(value) {
  return !!value && typeof value === 'object' && typeof value.accessUrl === 'string';
}

function form(s, lists, kinds) {
  const v = (key) => s[key] ?? '';
  return html`<form id="mentoria-form" class="st-main" novalidate aria-label="Configurações da mentoria">
    <section class="cfg-card" aria-labelledby="org-title">
      <div class="cfg-card-head"><h2 id="org-title" class="cfg-card-title">Organização</h2><p class="cfg-card-sub">Como a sua mentoria aparece para as alunas.</p></div>
      <div class="cfg-banner" id="mentoria-banner"></div>
      <div class="st-pad">
        <div class="st-fields">
          ${field({ id: 'm-name', label: 'Nome da mentoria', name: 'name', maxlength: 80, value: v('name'), hint: 'Aparece para as alunas no Painel e na tela de acesso ativado.' })}
          <div class="field">
            <p class="field-label" id="m-url-label">Endereço de acesso</p>
            <p class="field-static" aria-labelledby="m-url-label" id="m-url">${s.accessUrl}</p>
            <p class="field-hint">Definido na instalação; só leitura.</p>
          </div>
          <div class="field st-span">
            <label class="field-label" for="m-welcome">Mensagem de boas-vindas</label>
            <div class="field-control"><textarea id="m-welcome" name="welcomeMessage" class="field-input" rows="3" maxlength="500" aria-describedby="m-welcome-hint m-welcome-error">${v('welcomeMessage')}</textarea></div>
            <p class="field-hint" id="m-welcome-hint">Mostrada às alunas na tela de acesso ativado e no Painel. Deixe em branco para não mostrar.</p>
            <p class="field-error" id="m-welcome-error" role="alert"></p>
          </div>
        </div>
      </div>
    </section>
    <section class="cfg-card" aria-labelledby="defaults-title">
      <div class="cfg-card-head"><h2 id="defaults-title" class="cfg-card-title">Padrões para novas alunas</h2><p class="cfg-card-sub">As opções aparecem como sugestões em Nova aluna, e a marcada como padrão já vem preenchida. Ainda dá para digitar outro valor a cada cadastro; as alunas não veem estas listas.</p></div>
      <div class="st-pad">
        <div class="cfg-opts-grid">${OPTION_LISTS.map((list) => optionsEditor(list, lists[list.id]))}</div>
      </div>
    </section>
    <section class="cfg-card" aria-labelledby="daily-title-cfg">
      <div class="cfg-card-head"><h2 id="daily-title-cfg" class="cfg-card-title">Aviso do dia para as alunas</h2><p class="cfg-card-sub">No primeiro acesso do dia, o Painel da aluna abre um aviso animado com as notificações marcadas aqui (dos últimos 7 dias). Desmarque tudo para não mostrar o aviso.</p></div>
      <div class="st-pad">
        <fieldset class="cfg-kinds-set"><legend class="sr-only">Notificações que aparecem no aviso do dia</legend>
          <ul class="cfg-kinds">${HIGHLIGHT_OPTIONS.map(
            (o) => html`<li><label class="cfg-kind"><input${attrs({ type: 'checkbox', value: o.kind, checked: kinds.has(o.kind), 'data-highlight-kind': '' })}><span class="cfg-kind-text"><span>${o.label}</span><span class="cfg-kind-hint">${o.hint}</span></span></label></li>`,
          )}</ul>
        </fieldset>
      </div>
    </section>
    <div class="st-footer">
      <button type="submit" class="btn btn-primary" data-busy-label="Salvando…"><span class="spinner" aria-hidden="true" hidden></span><span>Salvar alterações</span></button>
    </div>
  </form>`;
}

export function renderSettingsMentora({ root, session, api, navigate }) {
  let disposed = false;
  let seq = 0;

  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'settings',
    heading: 'Configurações',
    eyebrow: 'ADMINISTRAÇÃO',
    subtitle: 'Nome, boas-vindas e padrões da sua mentoria.',
    content: html`<div class="st">${settingsNav('admin', 'organization')}<div id="settings-page" aria-live="off">${skeleton(4)}</div></div>`,
  });
  const page = root.querySelector('#settings-page');

  let lists = listsFromSettings(null);
  let kinds = new Set(DEFAULT_HIGHLIGHT_KINDS);

  function repaintList(id) {
    const list = OPTION_LISTS.find((l) => l.id === id);
    const host = page.querySelector(`#m-${id}-list`);
    if (list && host) mount(host, optionItems(list, lists[id]));
  }

  function setAddError(id, message) {
    const input = page.querySelector(`#m-${id}-new`);
    const error = page.querySelector(`#m-${id}-new-error`);
    if (!input || !error) return;
    error.textContent = message ?? '';
    input.closest('.field')?.classList.toggle('has-error', Boolean(message));
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function addFrom(id) {
    const list = OPTION_LISTS.find((l) => l.id === id);
    const input = page.querySelector(`#m-${id}-new`);
    if (!list || !input) return;
    const result = addOption(lists[id].options, input.value, list);
    if (result.error) {
      setAddError(id, result.error);
      input.focus();
      return;
    }
    lists[id] = { ...lists[id], options: result.options };
    setAddError(id, null);
    input.value = '';
    repaintList(id);
    input.focus();
  }

  function removeOption(id, value) {
    const state = lists[id];
    if (!state) return;
    lists[id] = { options: state.options.filter((o) => o !== value), chosen: state.chosen === value ? null : state.chosen };
    repaintList(id);
    page.querySelector(`#m-${id}-new`)?.focus();
  }

  function wire() {
    const formEl = page.querySelector('#mentoria-form');
    attachForm(formEl, {
      validators: settingsValidators,
      async onSubmit(values, formApi) {
        mount(page.querySelector('#mentoria-banner'), html``);
        // Texto digitado em "Nova turma/programa…" sem clicar em Adicionar entra na lista antes de salvar,
        // para não se perder em silêncio. Se já estiver na lista, não há o que perder e é ignorado. Se não for aceito
        // por outro motivo (muito longo, lista cheia), o erro aparece no campo e nada é salvo.
        for (const list of OPTION_LISTS) {
          const input = page.querySelector(`#m-${list.id}-new`);
          const typed = input?.value.trim().toLowerCase();
          if (!typed || lists[list.id].options.some((o) => o.toLowerCase() === typed)) continue;
          addFrom(list.id);
          if (input.value.trim()) return;
        }
        try {
          const saved = await api.patch('/api/v1/mentora/settings', { ...settingsPayload(values, lists), highlightKinds: normalizeKinds([...kinds]) });
          if (disposed) return;
          if (isSettings(saved)) {
            lists = listsFromSettings(saved);
            for (const list of OPTION_LISTS) repaintList(list.id);
          }
          toast('Configurações da mentoria salvas.', { tone: 'success' });
        } catch (error) {
          if (disposed) return;
          const orphan = formApi.applyServerErrors(error?.errors);
          const matched = (error?.errors ?? []).some((e) => TEXT_FIELDS.includes(e.field));
          if (!matched) mount(page.querySelector('#mentoria-banner'), alert({ tone: 'danger', message: orphan.length ? orphan.join(' ') : describeError(error) }));
        }
      },
    });
    formEl.addEventListener('click', (event) => {
      const add = event.target.closest('[data-action="add-option"]');
      if (add) return void addFrom(add.dataset.list);
      const remove = event.target.closest('[data-action="remove-option"]');
      if (remove) removeOption(remove.dataset.list, remove.dataset.value);
    });
    formEl.addEventListener('change', (event) => {
      const kind = event.target.closest('input[data-highlight-kind]');
      if (kind) {
        if (kind.checked) kinds.add(kind.value);
        else kinds.delete(kind.value);
        return;
      }
      const radio = event.target.closest('input[type="radio"][data-list]');
      if (!radio) return;
      lists[radio.dataset.list] = { ...lists[radio.dataset.list], chosen: radio.value || null };
      repaintList(radio.dataset.list);
      page.querySelector(`input[type="radio"][data-list="${radio.dataset.list}"][value="${CSS.escape(radio.value)}"]`)?.focus();
    });
    // Enter no campo "Nova turma/programa/plano" adiciona à lista em vez de enviar o formulário.
    formEl.addEventListener('keydown', (event) => {
      const input = event.target.closest('[data-add-input]');
      if (!input || event.key !== 'Enter') return;
      event.preventDefault();
      addFrom(input.dataset.addInput);
    });
    formEl.addEventListener('input', (event) => {
      const input = event.target.closest('[data-add-input]');
      if (input) setAddError(input.dataset.addInput, null);
    });
  }

  async function load() {
    const mine = ++seq;
    mount(page, skeleton(4));
    let data = null;
    let failure = null;
    try {
      data = await api.get('/api/v1/mentora/settings');
      if (!isSettings(data)) {
        data = null;
        failure = new ApiError({ status: 0, code: 'invalid_response', detail: INVALID_RESPONSE });
      }
    } catch (error) {
      failure = error;
    }
    if (disposed || mine !== seq) return;
    if (data) {
      lists = listsFromSettings(data);
      kinds = new Set(Array.isArray(data.highlightKinds) ? data.highlightKinds : DEFAULT_HIGHLIGHT_KINDS);
      mount(page, form(data, lists, kinds));
      wire();
    } else {
      mount(page, html`<div class="stack">${alert({ tone: 'danger', title: 'Não foi possível carregar as configurações', message: describeError(failure) })}<div class="row">${button({ label: 'Tentar de novo', variant: 'ghost', extra: { 'data-action': 'retry' } })}</div></div>`);
    }
  }

  page.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="retry"]')) load();
  });
  load();

  return () => {
    disposed = true;
    disposeShell();
  };
}
