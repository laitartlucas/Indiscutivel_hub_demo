export class ApiError extends Error {
  constructor({ status, code, detail, errors = [], requestId = null }) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.errors = errors;
    this.requestId = requestId;
  }
}

function sanitizeErrors(errors) {
  if (!Array.isArray(errors)) return [];
  return errors
    .filter((e) => e && typeof e === 'object' && typeof e.field === 'string' && typeof e.message === 'string')
    .map((e) => ({ field: e.field, message: e.message }));
}

/**
 * `onXp(pontos, { method, path })` (opcional) é chamado quando uma resposta bem-sucedida traz o campo ADITIVO
 * `xpAwarded` (inteiro positivo): é assim que a tela mostra o aviso "+10 XP" sem cada chamada saber da gamificação.
 */
/** Quanto tempo uma leitura antecipada (`prefetch`) espera quem a use. */
const PREFETCH_TTL = 15_000;

export function createApi({ fetchImpl = globalThis.fetch?.bind(globalThis), onUnauthorized = () => {}, onXp = null, onTermsRequired = null } = {}) {
  /**
   * Leituras idênticas ao mesmo tempo viram UMA ida ao servidor (ex.: o Painel e o selo da barra pedindo o mesmo resumo na
   * abertura da tela). Cada chamador recebe a SUA cópia dos dados (veio de JSON; a cópia por JSON é exata): ninguém altera o
   * objeto do outro. Só enquanto a primeira está em voo; terminou, a próxima leitura vai ao servidor de novo (nada de cache).
   */
  const inflight = new Map();
  const copy = (data) => (data !== null && typeof data === 'object' ? JSON.parse(JSON.stringify(data)) : data);
  /**
   * Leituras pedidas ANTES de a tela precisar delas (`prefetch`): a próxima leitura do mesmo endereço leva a resposta, uma
   * única vez. Serve para pedir tudo numa onda só quando um bloco só monta depois de outra resposta (ex.: as seções do perfil
   * da aluna, que esperam o perfil). Ninguém pediu em PREFETCH_TTL ms? A resposta é descartada (nada de cache duradouro).
   */
  const prefetched = new Map();

  function prefetch(path) {
    if (prefetched.has(path)) return;
    const promise = request('GET', path);
    promise.catch(() => {}); // quem consumir trata o erro; sem consumidor, ele não vira "rejeição não tratada"
    const timer = setTimeout(() => prefetched.delete(path), PREFETCH_TTL);
    prefetched.set(path, { promise, timer });
  }

  function request(method, path, body, options = {}) {
    if (method !== 'GET') return send(method, path, body, options);
    const early = options.allow401 ? null : prefetched.get(path);
    if (early) {
      prefetched.delete(path);
      clearTimeout(early.timer);
      return early.promise;
    }
    const key = `${options.allow401 ? 'allow401 ' : ''}${path}`;
    const pending = inflight.get(key);
    if (pending) return pending.then(copy);
    const promise = send(method, path, body, options);
    inflight.set(key, promise);
    promise.then(
      () => inflight.delete(key),
      () => inflight.delete(key),
    );
    return promise;
  }

  async function send(method, path, body, { allow401 = false } = {}) {
    const headers = { 'x-requested-with': 'crm', accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';

    let res;
    try {
      res = await fetchImpl(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
      });
    } catch {
      throw new ApiError({
        status: 0,
        code: 'network_error',
        detail: 'Sem conexão com o servidor. Verifique a sua internet e tente de novo.',
      });
    }

    if (res.status === 204) return null;

    let data = null;
    if ((res.headers.get('content-type') ?? '').includes('json')) {
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    }

    if (!res.ok) {
      const error = new ApiError({
        status: res.status,
        code: data?.code ?? 'http_error',
        detail: typeof data?.detail === 'string' ? data.detail : 'Algo deu errado. Tente de novo.',
        errors: sanitizeErrors(data?.errors),
        requestId: typeof data?.requestId === 'string' ? data.requestId : null,
      });
      if (res.status === 401 && !allow401) {
        try {
          onUnauthorized(error);
        } catch (handlerError) {
          console.error('onUnauthorized falhou', handlerError);
        }
      }
      // Termos ou política novos ainda não aceitos (o servidor recusa o resto): o app relê a sessão e mostra a tela de aceite.
      if (res.status === 403 && error.code === 'terms_acceptance_required' && onTermsRequired) {
        try {
          onTermsRequired(error);
        } catch (handlerError) {
          console.error('onTermsRequired falhou', handlerError);
        }
      }
      throw error;
    }
    const points = data && typeof data === 'object' ? data.xpAwarded : undefined;
    // `growth` (aditivo): conquistas desbloqueadas e desafios concluídos que esta resposta provocou.
    const growth = data && typeof data === 'object' && data.growth && typeof data.growth === 'object' ? data.growth : undefined;
    const hasPoints = Number.isInteger(points) && points > 0;
    if (onXp && (hasPoints || growth)) {
      try {
        onXp(hasPoints ? points : 0, growth ? { method, path, growth } : { method, path });
      } catch (handlerError) {
        console.error('onXp falhou', handlerError);
      }
    }
    return data;
  }

  return {
    get: (path, options) => request('GET', path, undefined, options),
    prefetch,
    post: (path, body, options) => request('POST', path, body, options),
    put: (path, body, options) => request('PUT', path, body, options),
    patch: (path, body, options) => request('PATCH', path, body, options),
    delete: (path, options) => request('DELETE', path, undefined, options),
  };
}

const FRIENDLY_CODES = new Set(['account_blocked', 'invite_used', 'invite_expired', 'invite_cancelled', 'invite_not_allowed', 'invalid_transition']);

/** Mensagem amigável em português para mostrar ao usuário (nunca detalhes internos). */
export function describeError(error) {
  if (!(error instanceof ApiError)) return 'Ocorreu um erro inesperado. Tente de novo.';
  if (error.code === 'network_error') return error.detail;
  if (error.code === 'invalid_response') return 'Resposta inesperada do servidor. Tente de novo em instantes.';
  if (error.code === 'rate_limited' || error.status === 429) {
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
  }
  if (error.code === 'invalid_credentials') {
    return 'E-mail ou senha incorretos. Confira os dados e tente de novo. Após várias tentativas, o acesso é bloqueado por alguns minutos.';
  }
  // O servidor já escreve estas mensagens em português claro, sem detalhe interno: mostra como vieram.
  if (FRIENDLY_CODES.has(error.code)) return error.detail || 'Algo deu errado. Tente de novo.';
  if (error.status >= 500) {
    const ref = error.requestId ? ` Informe o código ${error.requestId} ao suporte.` : '';
    return `Não foi possível concluir agora. Tente de novo em instantes.${ref}`;
  }
  if (error.status === 413) return 'O conteúdo enviado é grande demais.';
  return error.detail || 'Algo deu errado. Tente de novo.';
}
