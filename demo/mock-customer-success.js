// Sucesso do Cliente (Fase 5) na demonstração: as mesmas regras e formatos do servidor
// (server/src/routes/customer-success.ts e server/src/repositories/customer-success.ts) sobre o estado em memória.
// Cada venda ativa vira uma ficha sozinha; o exemplo (algumas clientes cadastradas à mão, com checkpoints) é criado na
// primeira vez que a aluna demo abre a tela, também numa cópia salva de antes (nada do que a pessoa fez é apagado).
import {
  CONSISTENCY,
  DEFAULT_PHASES,
  RENEWAL_IDS,
  SEAL_IDS,
  addDays,
  normalizePhases,
} from '../shared/customer-success.js';

const uid = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const fixed = (prefix, n) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const brasiliaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (s) => {
  if (typeof s !== 'string' || !ISO_DAY.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const CONFLICT = 'Esta ficha mudou em outra tela. Recarregue para ver a versão atual.';
const clone = (v) => JSON.parse(JSON.stringify(v));

// Exemplo da aluna demo: [id, nome, nicho, início (dias atrás), fase, selos, indicações, renovação, checkpoints [dias atrás, nota, texto], produto].
// O produto é procurado pelo nome nos Produtos da aluna demo (demo/seed.js); sem ele, a ficha fica sem produto.
const INDIVIDUAL = 'Mentoria Individual · 3 meses';
const GROUP = 'Mentoria em Grupo · 6 semanas';
const EXAMPLE = [
  [1, 'Beatriz Nunes', 'psicóloga', 35, 0, [], 0, 'not_started', [[16, 6, 'Travada na frase de posicionamento.']], GROUP],
  [2, 'Carla Mendes', 'advogada', 70, 1, ['phase_1'], 1, 'not_started', [[23, 8, 'Revisou a oferta.'], [9, 8, 'Bio ajustada, começou os 21 dias.']], INDIVIDUAL],
  [3, 'Daniela Prado', 'fisioterapeuta', 154, 3, ['phase_1', 'phase_2', 'phase_3', 'first_sale', 'consistency'], 2, 'scheduled', [[19, 9, 'Fechou 2 pacotes pelo funil novo.'], [12, 9, 'Organizou a agenda da semana.'], [5, 9, 'Documentou o onboarding das clientes.']], INDIVIDUAL],
  [4, 'Elisa Rocha', 'arquiteta', 21, 0, [], 0, 'not_started', [[2, 9, 'Formulário respondido, plano entregue.']], GROUP],
];

export function createCustomerSuccessDemo(d) {
  const db = () => d.getDb();
  const { Errors } = d;
  const table = (name) => (db()[name] ??= []);
  const today = () => brasiliaDay.format(d.clock());
  const fieldError = (field, message) => Errors.validation([{ field, message }]);

  const productOf = (u, id) => (id ? table('products').find((p) => p.id === id && p.ownerId === u.id) ?? null : null);
  const productIdByName = (ownerId, name) => table('products').find((p) => p.ownerId === ownerId && p.name === name)?.id ?? null;

  function seedIfMissing() {
    const state = db();
    if (state.csSeeded) return;
    state.csSeeded = true;
    const owner = d.findUser(uid(2));
    if (!owner || owner.role !== 'user') return;
    const t = today();
    const clients = table('csClients');
    const checkpoints = table('csCheckpoints');
    EXAMPLE.forEach(([n, name, niche, startAgo, phase, seals, referrals, renewal, cps, productName]) => {
      const id = fixed('c5000000', n);
      if (clients.some((c) => c.id === id)) return;
      clients.push({ id, ownerId: owner.id, personId: null, productId: productIdByName(owner.id, productName), name, niche, startsOn: addDays(t, -startAgo), durationWeeks: 26, phase, seals: [...seals], referrals, renewal, dismissedAt: null, version: 1, createdAt: d.stamp() });
      cps.forEach(([ago, score, done], k) => {
        checkpoints.push({ id: fixed('c6000000', n * 10 + k), ownerId: owner.id, clientId: id, onDate: addDays(t, -ago), score, done, stuck: null, nextStep: null, createdAt: d.stamp() });
      });
    });
  }

  /** Mesma sincronização do servidor: um contato com venda ativa ganha a ficha (uma só; quem foi removida não volta). */
  function latestSales(u) {
    const latest = new Map();
    for (const s of table('sales')) {
      if (s.ownerId !== u.id || s.status !== 'active') continue;
      const cur = latest.get(s.personId);
      if (!cur || s.closedOn > cur.closedOn || (s.closedOn === cur.closedOn && s.createdAt > cur.createdAt)) latest.set(s.personId, s);
    }
    return latest;
  }
  function sync(u) {
    seedIfMissing();
    const clients = table('csClients');
    const sales = latestSales(u);
    // Fichas de uma cópia salva de antes do produto (como a migração 0043): o produto da venda, ou o do exemplo.
    for (const c of clients) {
      if (c.ownerId !== u.id || c.productId !== undefined) continue;
      const example = EXAMPLE.find(([n]) => fixed('c5000000', n) === c.id);
      c.productId = (c.personId ? sales.get(c.personId)?.productId : example ? productIdByName(u.id, example[9]) : null) ?? null;
    }
    for (const [personId, sale] of sales) {
      if (clients.some((c) => c.ownerId === u.id && c.personId === personId)) continue;
      const person = db().people.find((p) => p.id === personId && p.ownerId === u.id);
      if (!person) continue;
      clients.push({ id: d.newId(), ownerId: u.id, personId, productId: productOf(u, sale.productId)?.id ?? null, name: person.name, niche: null, startsOn: sale.closedOn, durationWeeks: 26, phase: 0, seals: [], referrals: 0, renewal: 'not_started', dismissedAt: null, version: 1, createdAt: d.stamp() });
    }
  }

  function dto(u, c, sales = latestSales(u)) {
    const person = c.personId ? db().people.find((p) => p.id === c.personId && p.ownerId === u.id) : null;
    const sale = c.personId ? sales.get(c.personId) : null;
    const product = productOf(u, c.productId);
    const cps = table('csCheckpoints')
      .filter((cp) => cp.ownerId === u.id && cp.clientId === c.id)
      .sort((a, b) => b.onDate.localeCompare(a.onDate) || b.createdAt.localeCompare(a.createdAt))
      .map(({ id, onDate, score, done, stuck, nextStep }) => ({ id, onDate, score, done, stuck, nextStep }));
    return {
      id: c.id, personId: c.personId, name: person?.name ?? c.name, niche: c.niche, startsOn: c.startsOn, durationWeeks: c.durationWeeks, phase: c.phase,
      seals: [...c.seals], referrals: c.referrals, renewal: c.renewal, productId: product ? c.productId : null, productName: product?.name ?? null, saleClosedOn: sale?.closedOn ?? null,
      lastCheckpointOn: cps[0]?.onDate ?? null, lastScore: cps[0]?.score ?? null, checkpoints: cps, version: c.version,
    };
  }

  const settingsOf = (u) => table('csSettings').find((s) => s.ownerId === u.id) ?? null;
  const phasesOf = (u) => settingsOf(u)?.phases ?? clone(DEFAULT_PHASES);

  function find(u, id) {
    const row = d.UUID.test(id) ? table('csClients').find((c) => c.id === id && c.ownerId === u.id && !c.dismissedAt) : null;
    if (!row) throw Errors.notFound('Cliente não encontrada.');
    return row;
  }

  // ---- leitura de campos (mesmas mensagens do servidor)
  function readName(v, issues) {
    if (typeof v !== 'string' || !v.trim()) return void issues.add('name', 'Informe o nome da cliente.');
    if (v.trim().length > 120 || d.CONTROL_CHARS.test(v)) return void issues.add('name', 'Nome muito longo (máximo 120).');
    return v.trim();
  }
  function readNiche(v, issues) {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'string' || v.trim().length > 80) return void issues.add('niche', 'Nicho muito longo (máximo 80).');
    return v.trim() || null;
  }
  function readDate(v, field, issues) {
    if (!validDay(v)) return void issues.add(field, 'Informe uma data válida.');
    return v;
  }
  function readInt(v, field, min, max, message, issues) {
    if (!Number.isInteger(v) || v < min || v > max) return void issues.add(field, message);
    return v;
  }

  /** Produto da ficha: um dos Produtos da própria aluna (mesma mensagem do servidor), ou null. */
  function readProduct(u, v, issues) {
    if (v === null || v === '') return null;
    if (typeof v !== 'string' || !d.UUID.test(v) || !productOf(u, v)) return void issues.add('productId', 'Produto não encontrado.');
    return v;
  }

  function list() {
    const u = d.requireStudent();
    sync(u);
    const sales = latestSales(u);
    const s = settingsOf(u);
    return { status: 200, body: {
      clients: table('csClients').filter((c) => c.ownerId === u.id && !c.dismissedAt).map((c) => dto(u, c, sales)),
      phases: phasesOf(u), phasesVersion: s?.version ?? 0, phasesCustom: Boolean(s), today: today(),
    } };
  }

  function create(body) {
    const u = d.requireStudent();
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['name', 'niche', 'startsOn', 'durationWeeks', 'productId'], issues);
    const row = {
      name: readName(b.name, issues), niche: readNiche(b.niche, issues), startsOn: readDate(b.startsOn, 'startsOn', issues),
      durationWeeks: readInt(b.durationWeeks, 'durationWeeks', 4, 104, 'Use de 4 a 104 semanas.', issues),
      productId: b.productId === undefined ? null : readProduct(u, b.productId, issues),
    };
    if (issues.list.length) throw Errors.validation(issues.list);
    seedIfMissing();
    const c = { id: d.newId(), ownerId: u.id, personId: null, ...row, phase: 0, seals: [], referrals: 0, renewal: 'not_started', dismissedAt: null, version: 1, createdAt: d.stamp() };
    table('csClients').push(c);
    return { status: 201, body: dto(u, c) };
  }

  function get(id) {
    const u = d.requireStudent();
    sync(u);
    return { status: 200, body: dto(u, find(u, id)) };
  }

  function patch(id, body) {
    const u = d.requireStudent();
    const b = d.requireBody(body);
    const issues = d.createIssues();
    const keys = ['name', 'niche', 'startsOn', 'durationWeeks', 'phase', 'seals', 'referrals', 'renewal', 'productId'];
    d.onlyKeys(b, [...keys, 'version'], issues);
    const version = d.readVersion(b.version, issues);
    if (!keys.some((k) => b[k] !== undefined)) issues.add('', 'Informe ao menos um campo para alterar.');
    const next = {};
    if (b.name !== undefined) next.name = readName(b.name, issues);
    if (b.niche !== undefined) next.niche = readNiche(b.niche, issues);
    if (b.startsOn !== undefined) next.startsOn = readDate(b.startsOn, 'startsOn', issues);
    if (b.durationWeeks !== undefined) next.durationWeeks = readInt(b.durationWeeks, 'durationWeeks', 4, 104, 'Use de 4 a 104 semanas.', issues);
    if (b.productId !== undefined) next.productId = readProduct(u, b.productId, issues);
    if (b.phase !== undefined) next.phase = readInt(b.phase, 'phase', 0, 3, 'Fase inválida.', issues);
    if (b.referrals !== undefined) next.referrals = readInt(b.referrals, 'referrals', 0, 999, 'Use 0 ou mais.', issues);
    if (b.renewal !== undefined) {
      if (!RENEWAL_IDS.includes(b.renewal)) issues.add('renewal', 'Situação da renovação inválida.');
      else next.renewal = b.renewal;
    }
    if (b.seals !== undefined) {
      if (!Array.isArray(b.seals) || b.seals.some((s) => !SEAL_IDS.includes(s))) issues.add('seals', 'Selo inválido.');
      else next.seals = SEAL_IDS.filter((s) => b.seals.includes(s));
    }
    if (issues.list.length) throw Errors.validation(issues.list);
    const row = find(u, id);
    if (row.version !== version) throw Errors.conflict('version_conflict', CONFLICT);
    Object.assign(row, next, { version: row.version + 1 });
    return { status: 200, body: dto(u, row) };
  }

  function dismiss(id, body) {
    const u = d.requireStudent();
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['version'], issues);
    const version = d.readVersion(b.version, issues);
    if (issues.list.length) throw Errors.validation(issues.list);
    const row = find(u, id);
    if (row.version !== version) throw Errors.conflict('version_conflict', CONFLICT);
    Object.assign(row, { dismissedAt: d.stamp(), version: row.version + 1 });
    return { status: 204 };
  }

  function addCheckpoint(id, body) {
    const u = d.requireStudent();
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['onDate', 'score', 'done', 'stuck', 'nextStep'], issues);
    const t = today();
    const onDate = readDate(b.onDate, 'onDate', issues);
    const score = readInt(b.score, 'score', 0, 10, 'A nota vai de 0 a 10.', issues);
    const done = typeof b.done === 'string' ? b.done.trim() : '';
    if (!done) issues.add('done', 'Conte o que ela implementou.');
    else if (done.length > 1000) issues.add('done', 'Texto muito longo (máximo 1000).');
    const opt = (v, field) => {
      if (v === undefined || v === null) return null;
      if (typeof v !== 'string' || v.trim().length > 300) return void issues.add(field, 'Texto muito longo (máximo 300).');
      return v.trim() || null;
    };
    const stuck = opt(b.stuck, 'stuck');
    const nextStep = opt(b.nextStep, 'nextStep');
    if (issues.list.length) throw Errors.validation(issues.list);
    if (onDate > t) throw fieldError('onDate', 'O checkpoint não pode ter data futura.');
    const row = find(u, id);
    table('csCheckpoints').push({ id: d.newId(), ownerId: u.id, clientId: row.id, onDate, score, done, stuck: stuck ?? null, nextStep: nextStep ?? null, createdAt: d.stamp() });
    let consistencyAwarded = false;
    if (!row.seals.includes('consistency')) {
      const from = addDays(t, -CONSISTENCY.days);
      const n = table('csCheckpoints').filter((cp) => cp.clientId === row.id && cp.onDate > from && cp.onDate <= t).length;
      if (n >= CONSISTENCY.count) {
        row.seals = SEAL_IDS.filter((s) => s === 'consistency' || row.seals.includes(s));
        consistencyAwarded = true;
      }
    }
    row.version += 1;
    return { status: 201, body: { client: dto(u, row), consistencyAwarded } };
  }

  function putPhases(body) {
    const u = d.requireStudent();
    const b = d.requireBody(body);
    const issues = d.createIssues();
    d.onlyKeys(b, ['phases', 'version'], issues);
    if (!Number.isInteger(b.version) || b.version < 0) issues.add('version', 'Informe a versão do registro.');
    if (issues.list.length) throw Errors.validation(issues.list);
    const normalized = normalizePhases(b.phases);
    if (!normalized.ok) throw fieldError(normalized.field, normalized.message);
    const current = settingsOf(u);
    if ((current?.version ?? 0) !== b.version) throw Errors.conflict('version_conflict', 'As fases mudaram em outra tela. Recarregue para ver a versão atual.');
    if (current) Object.assign(current, { phases: normalized.phases, version: current.version + 1 });
    else table('csSettings').push({ ownerId: u.id, phases: normalized.phases, version: 1 });
    const s = settingsOf(u);
    return { status: 200, body: { phases: s.phases, phasesVersion: s.version, phasesCustom: true } };
  }

  const SEG = '([^/]+)';
  return {
    routes: [
      ['GET', /^customer-success\/?$/, () => list()],
      ['POST', /^customer-success\/clients$/, (_m, _q, body) => create(body)],
      ['GET', new RegExp(`^customer-success/clients/${SEG}$`), (m) => get(m[1])],
      ['PATCH', new RegExp(`^customer-success/clients/${SEG}$`), (m, _q, body) => patch(m[1], body)],
      ['POST', new RegExp(`^customer-success/clients/${SEG}/dismiss$`), (m, _q, body) => dismiss(m[1], body)],
      ['POST', new RegExp(`^customer-success/clients/${SEG}/checkpoints$`), (m, _q, body) => addCheckpoint(m[1], body)],
      ['PUT', /^customer-success\/phases$/, (_m, _q, body) => putPhases(body)],
    ],
  };
}
