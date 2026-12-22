// Sucesso do Cliente (Fase 5): a ficha de uma cliente. Próxima ação, tempo de acompanhamento, fase com o desafio,
// selos (entregar celebra e traz a mensagem pronta), indicações e renovação, e o histórico de checkpoints.
import { describeError } from '../lib/api.js';
import { copyText } from '../lib/clipboard.js';
import { mount } from '../lib/dom.js';
import { formatDateOnly } from '../lib/format.js';
import { attrs, html } from '../lib/html.js';
import { applySizes } from '../lib/widths.js';
import { icon } from '../ih-icons.js';
import { renderShell } from '../shell.js';
import { celebrate } from '../ui/celebrate.js';
import { alert, badge, button, emptyState, skeleton } from '../ui/components.js';
import { confirmDialog } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { CONSISTENCY_SEAL, RENEWAL_OPTIONS, endDate, health, nextAction, phaseIndexOf, sealIds, sealMessage, sealName, toggleSeal, weekOf } from '../../shared/customer-success.js';
import { CS_BASE, CS_EYEBROW, checkpointItem, healthBadge, loadProducts, openCheckpointDialog, openClientDialog, sealMark } from './customer-success-ui.js';

function hero(c, phases, today) {
  const h = health(c, phases, today);
  const sub = [c.niche, c.saleClosedOn ? `comprou em ${formatDateOnly(c.saleClosedOn)}` : null].filter(Boolean).join(' · ');
  return html`<section class="od-hero cs-hero" aria-label="Resumo da cliente">
    <div class="od-hero-main">
      <div class="lead-badges">${c.productName ? html`<span class="cs-product" title="Produto">${badge(c.productName, 'accent')}</span>` : ''}${healthBadge(c, phases, today)}<span class="muted">${h.why.length ? h.why.join(' · ') : 'tudo em dia'}</span></div>
      <p class="muted">${sub || (c.personId ? 'Venda no Comercial' : 'Cadastro manual')} · semana ${weekOf(c, today)} de ${c.durationWeeks}</p>
    </div>
    <div class="od-actions">
      ${button({ label: 'Registrar checkpoint', iconStart: icon('plus', { size: 16 }), extra: { 'data-action': 'checkpoint' } })}
      ${button({ label: 'Editar dados', variant: 'ghost', extra: { 'data-action': 'edit' } })}
      ${button({ label: 'Remover cliente', variant: 'ghost', extra: { 'data-action': 'dismiss' } })}
    </div>
  </section>`;
}

function nextCard(c, phases, today) {
  const n = nextAction(c, phases, today);
  return html`<section class="cs-next" aria-labelledby="cs-next-title">
    <span class="cs-next-icon" aria-hidden="true">${icon('bulb', { size: 20 })}</span>
    <div><h2 id="cs-next-title" class="cs-next-title">Próxima ação: ${n.title}</h2><p class="cs-next-detail">${n.detail}</p></div>
  </section>`;
}

function timeCard(c, today) {
  const pct = Math.min(100, Math.round((weekOf(c, today) / c.durationWeeks) * 100));
  return html`<section class="lead-card" aria-labelledby="cs-time-title">
    <div class="od-card-head cs-card-head"><h2 id="cs-time-title" class="lead-card-title">Tempo de acompanhamento</h2><span class="muted">${pct}% · termina em ${formatDateOnly(endDate(c))}</span></div>
    <div class="cs-bar" role="progressbar" aria-label="Tempo de acompanhamento" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${String(pct)}"><i data-w="${String(pct)}"></i></div>
  </section>`;
}

function phaseCard(c, phases) {
  const p = phases[c.phase];
  return html`<section class="lead-card" aria-labelledby="cs-phase-title">
    <h2 id="cs-phase-title" class="lead-card-title">Fase atual</h2>
    <div class="cs-stepper" role="group" aria-label="Mudar a fase">
      ${phases.map(
        (f, i) =>
          html`<button${attrs({ type: 'button', class: `cs-step${i < c.phase ? ' is-done' : i === c.phase ? ' is-current' : ''}`, 'data-action': 'phase', 'data-phase': String(i), 'aria-pressed': String(i === c.phase) })}>${`${i + 1}. ${f.name}`}</button>`,
      )}
    </div>
    <div class="cs-challenge">
      <p class="cs-kicker">Desafio da fase · ${p.challengeDays} dias</p>
      <strong>${p.challenge}</strong>
      <p>${p.challengeRule}</p>
      <p class="muted">Critério do selo ${p.seal}: ${p.criteria}</p>
    </div>
  </section>`;
}

function sealsCard(c, phases, seals) {
  const all = sealIds(phases, seals);
  return html`<section class="lead-card" aria-labelledby="cs-seals-title">
    <div class="od-card-head cs-card-head"><h2 id="cs-seals-title" class="lead-card-title">Selos</h2><span class="muted">Toque para entregar ou retirar</span></div>
    <div class="cs-seal-grid">
      ${all.map((id) => {
        const on = c.seals.includes(id);
        return html`<button${attrs({ type: 'button', class: `cs-seal${on ? ' is-on' : ''}`, 'data-action': 'seal', 'data-seal': id, 'aria-pressed': String(on) })}>${sealMark(id)}<span>${sealName(id, phases, seals)}</span></button>`;
      })}
    </div>
    <div id="cs-message"></div>
    <p class="muted cs-method-link"><a href="#/configuracoes/sucesso-do-cliente">Editar fases e selos nas Configurações</a></p>
  </section>`;
}

function relationCard(c) {
  return html`<section class="lead-card" aria-labelledby="cs-rel-title">
    <h2 id="cs-rel-title" class="lead-card-title">Indicações e renovação</h2>
    <form class="cs-rel" id="cs-rel-form" novalidate>
      <div class="form-grid form-grid-2">
        <div class="field"><label class="field-label" for="cs-referrals">Indicações feitas</label><div class="field-control"><input${attrs({ id: 'cs-referrals', name: 'referrals', class: 'field-input', type: 'number', inputmode: 'numeric', min: '0', max: '999', value: String(c.referrals) })}></div></div>
        <div class="field"><label class="field-label" for="cs-renewal">Renovação</label><div class="field-control"><select id="cs-renewal" name="renewal" class="field-input">${RENEWAL_OPTIONS.map((o) => html`<option${attrs({ value: o.id, selected: o.id === c.renewal })}>${o.label}</option>`)}</select></div></div>
      </div>
      <div class="row">${button({ label: 'Salvar', type: 'submit', variant: 'ghost' })}</div>
    </form>
  </section>`;
}

function checkpointsCard(c) {
  return html`<section class="lead-card" aria-labelledby="cs-cps-title">
    <div class="od-card-head cs-card-head"><h2 id="cs-cps-title" class="lead-card-title">Checkpoints</h2>${button({ label: 'Registrar checkpoint', variant: 'ghost', small: true, extra: { 'data-action': 'checkpoint' } })}</div>
    ${c.checkpoints.length ? html`<ol class="cs-cps">${c.checkpoints.map(checkpointItem)}</ol>` : html`<p class="muted od-none">Nenhum checkpoint ainda. O primeiro é na semana 1.</p>`}
  </section>`;
}

export function renderCustomerSuccessDetail({ root, session, api, navigate, params }) {
  const url = `${CS_BASE}/clients/${encodeURIComponent(params.id)}`;
  let disposed = false;
  let seq = 0;
  let client = null;
  let phases = null;
  let seals = null;
  let today = null;
  let busy = false;
  let message = null; // { id, text }: a mensagem pronta do último selo entregue

  const disposeShell = renderShell({
    root,
    session,
    navigate,
    active: 'customer-success',
    heading: 'Cliente',
    eyebrow: html`${CS_EYEBROW} · <a class="back-link" href="#/sucesso-do-cliente">← Minhas clientes</a>`,
    content: html`<div id="cs-page" aria-live="off">${skeleton(5)}</div>`,
  });
  const page = root.querySelector('#cs-page');
  const heading = root.querySelector('h1');

  /** Seletor do botão com foco (ação + fase/selo), para devolver o foco a ele depois de remontar a página. */
  function focusedSelector() {
    const active = document.activeElement;
    if (!active || !page.contains(active) || !active.dataset?.action) return null;
    const parts = [`[data-action="${CSS.escape(active.dataset.action)}"]`];
    for (const key of ['phase', 'seal']) {
      if (active.dataset[key] !== undefined) parts.push(`[data-${key}="${CSS.escape(active.dataset[key])}"]`);
    }
    return parts.join('');
  }

  function paint() {
    const refocus = focusedSelector();
    heading.textContent = client.name;
    mount(
      page,
      html`${hero(client, phases, today)}${nextCard(client, phases, today)}
        <div class="lead-grid">
          <div class="lead-side">${phaseCard(client, phases)}${sealsCard(client, phases, seals)}</div>
          <div class="lead-side">${timeCard(client, today)}${relationCard(client)}${checkpointsCard(client)}</div>
        </div>`,
    );
    applySizes(page);
    if (message) paintMessage();
    if (refocus) page.querySelector(refocus)?.focus();
  }

  function paintMessage() {
    const region = page.querySelector('#cs-message');
    if (!region) return;
    mount(
      region,
      html`<div class="cs-message" role="status">
        <p class="cs-kicker">Mensagem pronta para ${client.name.split(/\s+/)[0]}</p>
        <pre class="cs-message-text">${message.text}</pre>
        <div class="row">${button({ label: 'Copiar mensagem', variant: 'ghost', small: true, iconStart: icon('copy', { size: 16 }), extra: { 'data-action': 'copy' } })}${button({ label: 'Fechar', variant: 'ghost', small: true, extra: { 'data-action': 'close-message' } })}</div>
      </div>`,
    );
  }

  async function load() {
    const mine = ++seq;
    try {
      const [fresh, list] = await Promise.all([api.get(url), phases ? null : api.get(`${CS_BASE}/`)]);
      if (disposed || mine !== seq) return;
      if (list) ({ phases, seals, today } = list);
      client = fresh;
      paint();
    } catch (error) {
      if (disposed || mine !== seq) return;
      client = null;
      heading.textContent = 'Cliente';
      mount(
        page,
        error?.status === 404
          ? html`<section class="lead-card">${emptyState({ iconName: 'heart', title: 'Cliente não encontrada', message: 'Ela pode ter sido removida, ou o endereço está incorreto.', action: html`<a class="btn btn-primary" href="#/sucesso-do-cliente">Voltar para Minhas clientes</a>` })}</section>`
          : html`<div class="stack">${alert({ tone: 'danger', title: 'Não foi possível carregar a cliente', message: describeError(error) })}<div class="row">${button({ label: 'Tentar de novo', variant: 'ghost', extra: { 'data-action': 'retry' } })}</div></div>`,
      );
    }
  }

  /** PATCH com a versão atual; em conflito ou erro, avisa e recarrega. */
  async function save(patch, success) {
    try {
      client = await api.patch(url, { ...patch, version: client.version });
      if (disposed) return false;
      if (success) toast(success, { tone: 'success' });
      paint();
      return true;
    } catch (error) {
      if (!disposed) toast(describeError(error), { tone: 'danger' });
      await load();
      return false;
    }
  }

  const actions = {
    checkpoint: async () => {
      const outcome = await openCheckpointDialog({ api, client, today });
      if (disposed) return;
      if (outcome.saved && outcome.result?.client) {
        client = outcome.result.client;
        if (outcome.result.consistencyAwarded) {
          const name = sealName(CONSISTENCY_SEAL, phases, seals);
          message = { id: CONSISTENCY_SEAL, text: sealMessage(client.name, CONSISTENCY_SEAL, phases, seals) };
          celebrate({ kind: 'achievement', kicker: 'Selo conquistado', title: `${client.name} conquistou o selo ${name}`, detail: 'Um mês inteiro de checkpoints em dia.' });
          toast(`Checkpoint registrado. Ela ganhou o selo ${name}!`, { tone: 'success' });
        } else toast('Checkpoint registrado.', { tone: 'success' });
        paint();
      } else if (outcome.hadFailure) await load();
    },
    edit: async () => {
      const products = await loadProducts(api);
      if (disposed) return;
      const outcome = await openClientDialog({ api, client, today, products });
      if (disposed) return;
      if (outcome.saved && outcome.result) {
        client = outcome.result;
        toast('Dados atualizados.', { tone: 'success' });
        paint();
      } else if (outcome.hadFailure) await load();
    },
    dismiss: async () => {
      const ok = await confirmDialog({
        title: `Remover ${client.name}?`,
        message: client.personId
          ? 'A ficha, os checkpoints e os selos dela saem do Sucesso do Cliente. O contato e as vendas continuam no Comercial, e a ficha não volta sozinha.'
          : 'A ficha, os checkpoints e os selos dela saem do Sucesso do Cliente.',
        confirmLabel: 'Remover',
        tone: 'danger',
      });
      if (!ok || disposed) return;
      try {
        await api.post(`${url}/dismiss`, { version: client.version });
        if (disposed) return;
        toast('Cliente removida.', { tone: 'success' });
        navigate('/sucesso-do-cliente');
      } catch (error) {
        if (!disposed) toast(describeError(error), { tone: 'danger' });
        await load();
      }
    },
    phase: async (target) => {
      const phase = Number(target.dataset.phase);
      if (phase === client.phase) return;
      await save({ phase }, `Fase atualizada: ${phases[phase].name}.`);
    },
    seal: async (target) => {
      const id = target.dataset.seal;
      const next = toggleSeal(client, id, phases, seals);
      const name = sealName(id, phases, seals);
      const ok = await save({ seals: next.seals, phase: next.phase }, next.awarded ? null : 'Selo retirado.');
      if (!ok || disposed) return;
      if (next.awarded) {
        const i = phaseIndexOf(id);
        message = { id, text: sealMessage(client.name, id, phases, seals) };
        celebrate({
          kind: 'achievement',
          kicker: 'Selo conquistado',
          title: `${client.name} conquistou o selo ${name}`,
          detail: i >= 0 ? (i < phases.length - 1 ? `Fase ${i + 1} concluída. Próxima parada: ${phases[i + 1].name}.` : 'Ela chegou ao fim da jornada.') : 'Um marco que merece ser lembrado.',
        });
        toast(`Selo ${name} entregue.`, { tone: 'success' });
        paintMessage();
      } else if (message?.id === id) {
        message = null;
        paint();
      }
    },
    copy: async () => {
      const done = await copyText(message?.text ?? '');
      toast(done ? 'Mensagem copiada.' : 'Não deu para copiar. Selecione o texto e copie.', { tone: done ? 'success' : 'warn' });
    },
    'close-message': async () => {
      message = null;
      mount(page.querySelector('#cs-message'), html``);
    },
  };

  page.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.dataset.action === 'retry') return void load();
    if (busy || !client || !Object.hasOwn(actions, target.dataset.action)) return;
    busy = true;
    try {
      await actions[target.dataset.action](target);
    } finally {
      busy = false;
    }
  });
  page.addEventListener('submit', async (event) => {
    if (event.target.id !== 'cs-rel-form') return;
    event.preventDefault();
    if (busy || !client) return;
    const form = event.target;
    const raw = form.referrals.value.trim();
    const referrals = Number(raw);
    if (raw === '' || !Number.isInteger(referrals) || referrals < 0 || referrals > 999) {
      toast('Indicações: use um número de 0 a 999.', { tone: 'warn' });
      form.referrals.focus();
      return;
    }
    busy = true;
    try {
      await save({ referrals, renewal: form.renewal.value }, 'Indicações e renovação salvas.');
    } finally {
      busy = false;
    }
  });

  load();
  return () => {
    disposed = true;
    disposeShell();
  };
}
