import { LOGOUT_FAILED } from '../config.js';
import { describeError } from '../lib/api.js';
import { mount } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { LEGAL_DOCS } from '../../shared/legal.js';
import { alert, authScreen, button, checkboxField } from '../ui/components.js';
import { attachForm } from '../ui/form.js';
import { toast } from '../ui/toast.js';

const TERMS_ERROR = 'Marque a caixa para aceitar e continuar.';

/** Links dos documentos pendentes, com a versão de cada um (abrem em nova aba; a aluna lê antes de aceitar). */
function docsList(pending) {
  return html`<ul class="legal-accept-list">
    ${pending.map((doc) => {
      const d = LEGAL_DOCS[doc];
      return html`<li><a href="#${d.path}" target="_blank" rel="noopener noreferrer">${d.title}<span class="sr-only"> (abre em nova aba)</span></a> <span class="legal-accept-version">${d.label}</span></li>`;
    })}
  </ul>`;
}

function screen(pending, firstTime) {
  return authScreen({
    eyebrow: 'SEUS DADOS',
    headline: 'Transparência sobre como cuidamos do seu espaço.',
    sub: 'Antes de continuar, leia os documentos abaixo. O seu aceite fica registrado com a data e a versão de cada um.',
    labelledBy: 'legal-accept-title',
    body: html`<div class="auth-heading">
      <p class="auth-eyebrow auth-eyebrow--dark">${firstTime ? 'TERMOS E PRIVACIDADE' : 'DOCUMENTOS ATUALIZADOS'}</p>
      <h1 id="legal-accept-title">${firstTime ? 'Aceite os termos para continuar' : 'Atualizamos os documentos'}</h1>
      <p class="lead">${firstTime
        ? 'Para usar o Indiscutível Hub, leia e aceite os documentos abaixo.'
        : 'Os documentos abaixo mudaram desde o seu último aceite. Leia a versão nova e aceite para continuar.'}</p>
    </div>
    <div id="legal-accept-banner"></div>
    ${docsList(pending)}
    <form id="legal-accept-form" class="auth-stack auth-stack--24" novalidate>
      ${checkboxField({
        id: 'legal-accept-terms',
        name: 'terms',
        summaryLabel: 'Aceite',
        required: true,
        label: 'Li e aceito os documentos acima.',
      })}
      ${button({ label: 'Aceitar e continuar', type: 'submit', block: true, busyLabel: 'Registrando…' })}
    </form>
    <div class="auth-exit">${button({ label: 'Sair', variant: 'ghost', id: 'legal-accept-logout', block: true })}</div>`,
  });
}

export function renderLegalAccept({ root, session, navigate }) {
  let leaving = false;
  let disposed = false;
  const pending = (session.state.user?.legalPending ?? []).filter((doc) => LEGAL_DOCS[doc]);
  // Primeira vez (nenhum dos documentos aceito antes) ou versão nova: muda só o texto do topo. O servidor decide o que falta.
  const firstTime = pending.length === Object.keys(LEGAL_DOCS).length;

  mount(root, screen(pending, firstTime));
  const bannerEl = root.querySelector('#legal-accept-banner');
  const formEl = root.querySelector('#legal-accept-form');
  const logoutButton = root.querySelector('#legal-accept-logout');
  const logoutSpinner = logoutButton.querySelector('.spinner');

  attachForm(formEl, {
    validators: {
      terms: () => (formEl.elements.namedItem('terms').checked ? null : TERMS_ERROR),
    },
    onSubmit: async () => {
      bannerEl.replaceChildren();
      try {
        await session.acceptLegal();
        if (disposed) return;
        toast('Aceite registrado. Bom trabalho!', { tone: 'success' });
        navigate('/');
      } catch (error) {
        if (disposed) return;
        mount(bannerEl, alert({ tone: 'danger', message: describeError(error) }));
      }
    },
  });

  logoutButton.addEventListener('click', async () => {
    if (leaving) return;
    leaving = true;
    logoutButton.disabled = true;
    logoutButton.setAttribute('aria-busy', 'true');
    if (logoutSpinner) logoutSpinner.hidden = false;
    const confirmed = await session.logout();
    if (!confirmed) toast(LOGOUT_FAILED, { tone: 'danger' });
    if (disposed) return;
    navigate('/entrar');
  });

  return () => {
    disposed = true;
  };
}
