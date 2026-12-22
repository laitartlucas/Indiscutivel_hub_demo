// Sucesso do Cliente (Fase 5): as regras da ficha de cada cliente da aluna depois da venda, iguais às do "Painel
// Indiscutível" (aba Minhas alunas). Compartilhado entre a tela, a demonstração e o servidor (validação das fases).
// Datas sempre como AAAA-MM-DD; `today` vem de quem chama (o dia local da aluna).

/**
 * As 4 fases do Modelo IMS: o ponto de partida. Nas Configurações a aluna monta o método dela (de 2 a 8 fases) e troca
 * nomes, semanas, desafio e selo de cada uma.
 */
export const DEFAULT_PHASES = [
  {
    name: 'Método validado',
    weeks: 6,
    challenge: 'Desafio da Frase de Ouro',
    challengeDays: 7,
    challengeRule: 'Publicar 7 conteúdos testando a nova frase de posicionamento e registrar as reações.',
    seal: 'Método Nomeado',
    criteria: 'Frase de posicionamento aprovada e oferta escrita.',
  },
  {
    name: 'Autoridade',
    weeks: 6,
    challenge: 'Desafio 21 Dias de Presença',
    challengeDays: 21,
    challengeRule: '21 dias seguidos de stories com bastidor, prova e convite.',
    seal: 'Voz de Autoridade',
    criteria: '21 dias de presença e o primeiro depoimento publicado.',
  },
  {
    name: 'Escala',
    weeks: 7,
    challenge: 'Desafio das 10 Conversas',
    challengeDays: 14,
    challengeRule: '10 conversas de venda em 14 dias, com áudio e follow-up marcado.',
    seal: 'Funil Ativo',
    criteria: '10 conversas feitas e a primeira venda pelo funil novo.',
  },
  {
    name: 'Gestão',
    weeks: 7,
    challenge: 'Desafio da Agenda Sustentável',
    challengeDays: 14,
    challengeRule: 'Documentar 3 processos e cumprir a agenda planejada por 2 semanas.',
    seal: 'Empresária',
    criteria: 'Processos documentados e plano do próximo ciclo pronto.',
  },
];

/** Campos de cada fase e os limites (mesmos no servidor e na tela). `min`/`max` = quantas fases o método pode ter. */
export const PHASE_LIMITS = { name: 40, challenge: 80, challengeRule: 300, seal: 40, criteria: 300, weeksMax: 52, challengeDaysMax: 90, min: 2, max: 8 };

/**
 * Selos especiais (além do selo de cada fase): o ponto de partida. A aluna cria, renomeia e remove os dela nas
 * Configurações. O de id `consistency` sai sozinho com 4 checkpoints em 35 dias enquanto estiver na lista.
 */
export const DEFAULT_SEALS = [
  { id: 'first_sale', name: 'Primeira venda', msg: 'a primeira venda depois que entrou na mentoria' },
  { id: 'testimonial', name: 'Depoimento gravado', msg: 'o primeiro depoimento de uma cliente dela' },
  { id: 'consistency', name: '4 checkpoints em dia', msg: 'um mês inteiro de checkpoints em dia' },
  { id: 'first_referral', name: 'Primeira indicação', msg: 'indicar uma amiga para a mentoria' },
];
export const SEAL_LIMITS = { name: 40, msg: 200, max: 12 };
/** Id do selo que sai sozinho com os checkpoints em dia. */
export const CONSISTENCY_SEAL = 'consistency';
/** Selo de cada fase: phase_1 ... phase_8 (o número da fase, a partir de 1). */
export const phaseSealId = (i) => `phase_${i + 1}`;
const PHASE_SEAL = /^phase_([1-8])$/;
/** Índice da fase de um selo de fase (0 a 7), ou -1 para selo especial. */
export function phaseIndexOf(id) {
  const m = PHASE_SEAL.exec(String(id));
  return m ? Number(m[1]) - 1 : -1;
}
/** Todos os selos válidos do método, na ordem de exibição: os das fases e depois os especiais. */
export function sealIds(phases, seals) {
  return [...phases.map((_, i) => phaseSealId(i)), ...seals.map((s) => s.id)];
}
/** Formato do id de um selo especial criado pela aluna (a tela gera; servidor e demo conferem). `phase_*` é das fases. */
export const CUSTOM_SEAL_ID = /^[a-z][a-z0-9_]{2,39}$/;
/** Id novo para um selo criado na tela. */
export function newSealId() {
  return `seal_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Andamento da renovação, na ordem do seletor. */
export const RENEWAL_OPTIONS = [
  { id: 'not_started', label: 'Não iniciada' },
  { id: 'scheduled', label: 'Conversa marcada' },
  { id: 'proposal', label: 'Proposta enviada' },
  { id: 'renewed', label: 'Renovou' },
  { id: 'not_renewed', label: 'Não renovou' },
];
export const RENEWAL_IDS = RENEWAL_OPTIONS.map((o) => o.id);

/** Saúde: faixas e rótulos. */
export const HEALTH_LEVELS = [
  { id: 'ok', label: 'Encantada' },
  { id: 'warn', label: 'Atenção' },
  { id: 'risk', label: 'Risco' },
];

/** Checkpoints que dão o selo "4 checkpoints em dia": 4 nos últimos 35 dias. */
export const CONSISTENCY = { count: 4, days: 35 };

const DAY = 86_400_000;
const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);
/** Dias corridos de `from` até `to` (AAAA-MM-DD). */
export function daysBetween(from, to) {
  return Math.round((toTime(to) - toTime(from)) / DAY);
}
export function addDays(iso, days) {
  return new Date(toTime(iso) + days * DAY).toISOString().slice(0, 10);
}

/** Semana atual da cliente (1 na semana do início). */
export function weekOf(client, today) {
  return Math.max(1, Math.floor(daysBetween(client.startsOn, today) / 7) + 1);
}
/** Onde cada fase começa e termina, em semanas, proporcional ao tempo de cada fase e à duração da cliente. */
export function phaseBounds(client, phases) {
  const total = phases.reduce((t, p) => t + (Number(p.weeks) || 1), 0);
  const scale = client.durationWeeks / total;
  let acc = 0;
  return phases.map((p) => {
    const start = acc;
    acc += (Number(p.weeks) || 1) * scale;
    return [start, acc];
  });
}
/** Fase em que a cliente deveria estar na semana de hoje. */
export function expectedPhase(client, phases, today) {
  const w = weekOf(client, today) - 1;
  const bounds = phaseBounds(client, phases);
  for (let i = 0; i < phases.length; i++) if (w < bounds[i][1]) return i;
  return phases.length - 1;
}
/** Fim do acompanhamento (início + duração). */
export function endDate(client) {
  return addDays(client.startsOn, client.durationWeeks * 7);
}
export function daysToEnd(client, today) {
  return daysBetween(today, endDate(client));
}
/** Dia que vale como "último checkpoint": o registrado ou, sem nenhum, o início. */
export function lastContact(client) {
  return client.lastCheckpointOn ?? client.startsOn;
}

/**
 * Saúde da cliente: começa em 100. Checkpoint com mais de 7 dias tira 15, e com mais de 14 dias tira 35. Nota 7 ou 8
 * tira 10, e abaixo de 7 tira 25 (sem nota ainda, não tira). Fase atrasada para a semana tira 20.
 * 80 a 100 = encantada, 50 a 79 = atenção, abaixo de 50 = risco.
 */
export function health(client, phases, today) {
  let score = 100;
  const why = [];
  const since = daysBetween(lastContact(client), today);
  if (since > 14) {
    score -= 35;
    why.push(`${since} dias sem checkpoint`);
  } else if (since > 7) {
    score -= 15;
    why.push(`checkpoint atrasado (${since} dias)`);
  }
  if (client.lastScore != null) {
    if (client.lastScore < 7) {
      score -= 25;
      why.push(`nota ${client.lastScore}`);
    } else if (client.lastScore < 9) {
      score -= 10;
      why.push(`nota ${client.lastScore}`);
    }
  }
  if (client.phase < expectedPhase(client, phases, today)) {
    score -= 20;
    why.push(`fase atrasada para a semana ${weekOf(client, today)}`);
  }
  score = Math.max(0, score);
  const level = score >= 80 ? 'ok' : score >= 50 ? 'warn' : 'risk';
  return { score, level, label: HEALTH_LEVELS.find((h) => h.id === level).label, why };
}

/** A próxima ação sugerida para a aluna, na ordem do painel: risco, checkpoint, renovação, indicação, desafio, celebrar. */
export function nextAction(client, phases, today) {
  const h = health(client, phases, today);
  const toEnd = daysToEnd(client, today);
  const since = daysBetween(lastContact(client), today);
  if (h.level === 'risk') {
    return { title: 'Mandar um áudio de cuidado hoje', detail: 'Nada de cobrança por texto. Pergunte como ela está e marque um encontro curto ainda esta semana.' };
  }
  if (since > 7) {
    return { title: 'Fazer o checkpoint da semana', detail: `O último foi há ${since} dias. Use as 3 perguntas e peça a nota de 0 a 10.` };
  }
  if (toEnd <= 60 && toEnd >= 0 && client.renewal === 'not_started') {
    return { title: 'Marcar a sessão de retrospectiva', detail: `${toEnd === 0 ? 'O acompanhamento termina hoje' : `${toEnd === 1 ? 'Falta' : 'Faltam'} ${daysText(toEnd)} para o fim`}. A renovação começa agora, com o mapa da evolução dela.` };
  }
  if ((client.lastScore ?? 0) >= 9 && client.referrals === 0 && client.seals.includes(phaseSealId(1))) {
    return { title: 'Momento de pedir indicação', detail: `Nota ${client.lastScore} e selo ${phases[1].seal} conquistado. Ela está no pico: faça o convite para indicar.` };
  }
  if (!client.seals.includes(phaseSealId(client.phase))) {
    const p = phases[client.phase];
    return { title: `Puxar o desafio da fase ${client.phase + 1}`, detail: `${p.challenge}: ${p.challengeRule}` };
  }
  return { title: 'Celebrar e manter o ritmo', detail: 'Ela está encantada. Reconheça uma conquista dela no grupo esta semana.' };
}

/** Nome de um selo (os das fases vêm das fases da aluna; os especiais, da lista dela). */
export function sealName(id, phases, seals) {
  const i = phaseIndexOf(id);
  if (i >= 0) return phases[i]?.seal ?? id;
  return seals.find((s) => s.id === id)?.name ?? id;
}

/**
 * Entregar ou retirar um selo: devolve os selos e a fase novos. Entregar o selo da fase atual avança para a próxima
 * (até a última), como no painel.
 */
export function toggleSeal(client, id, phases, seals) {
  const had = client.seals.includes(id);
  const next = had ? client.seals.filter((s) => s !== id) : [...client.seals, id];
  const i = phaseIndexOf(id);
  const phase = !had && i === client.phase && client.phase < phases.length - 1 ? client.phase + 1 : client.phase;
  return { seals: sealIds(phases, seals).filter((s) => next.includes(s)), phase, awarded: !had };
}

/** Mensagem pronta para a aluna mandar quando a cliente ganha um selo. */
export function sealMessage(clientName, id, phases, seals) {
  const name = sealName(id, phases, seals);
  const i = phaseIndexOf(id);
  const meaning = i >= 0 ? phases[i]?.criteria ?? '' : seals.find((s) => s.id === id)?.msg ?? '';
  const next = i >= 0 && i < phases.length - 1 ? `\nAgora começa a fase ${i + 2}: ${phases[i + 1].name}. O seu desafio é o ${phases[i + 1].challenge}.` : '';
  const first = String(clientName).trim().split(/\s+/)[0] || clientName;
  return `${first}, você acabou de conquistar o selo ${name}!\nIsso significa: ${String(meaning).replace(/\.$/, '').toLowerCase()}.\nEu vi cada passo seu até aqui e estou muito orgulhosa.${next}\nBora celebrar!`;
}

/** "1 dia" / "12 dias". */
export function daysText(n) {
  return `${n} ${n === 1 ? 'dia' : 'dias'}`;
}

/** Texto curto do fim do acompanhamento para a lista. */
export function endText(client, today) {
  const d = daysToEnd(client, today);
  if (d < 0) return 'terminou';
  if (d === 0) return 'termina hoje';
  if (d <= 90) return `termina em ${daysText(d)}`;
  return null;
}

/** Valida e normaliza as fases (2 a 8; servidor e tela). Devolve `{ ok, phases }` ou `{ ok: false, field, message }`. */
export function normalizePhases(input) {
  if (!Array.isArray(input) || input.length < PHASE_LIMITS.min || input.length > PHASE_LIMITS.max) {
    return { ok: false, field: 'phases', message: `O método precisa ter de ${PHASE_LIMITS.min} a ${PHASE_LIMITS.max} fases.` };
  }
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const p = input[i] ?? {};
    const text = (key, max, label, required = true) => {
      const v = typeof p[key] === 'string' ? p[key].trim().replace(/\s+/g, ' ') : '';
      if (!v && required) return { error: `Informe ${label} da fase ${i + 1}.` };
      if (v.length > max) return { error: `${label[0].toUpperCase()}${label.slice(1)} da fase ${i + 1} passou de ${max} caracteres.` };
      return { value: v };
    };
    const int = (key, max, label) => {
      const n = Number(p[key]);
      if (!Number.isInteger(n) || n < 1 || n > max) return { error: `${label} da fase ${i + 1}: use um número de 1 a ${max}.` };
      return { value: n };
    };
    const fields = {
      name: text('name', PHASE_LIMITS.name, 'o nome'),
      weeks: int('weeks', PHASE_LIMITS.weeksMax, 'Semanas'),
      challenge: text('challenge', PHASE_LIMITS.challenge, 'o desafio'),
      challengeDays: int('challengeDays', PHASE_LIMITS.challengeDaysMax, 'Dias do desafio'),
      challengeRule: text('challengeRule', PHASE_LIMITS.challengeRule, 'a regra do desafio'),
      seal: text('seal', PHASE_LIMITS.seal, 'o selo'),
      criteria: text('criteria', PHASE_LIMITS.criteria, 'o critério do selo'),
    };
    const phase = {};
    for (const [key, r] of Object.entries(fields)) {
      if (r.error) return { ok: false, field: `phases.${i}.${key}`, message: r.error };
      phase[key] = r.value;
    }
    out.push(phase);
  }
  return { ok: true, phases: out };
}

/**
 * Valida e normaliza os selos especiais (0 a 12; servidor e tela): id no formato de CUSTOM_SEAL_ID e sem repetir,
 * nome (até 40) e significado (até 200). Devolve `{ ok, seals }` ou `{ ok: false, field, message }`.
 */
export function normalizeSeals(input) {
  if (!Array.isArray(input) || input.length > SEAL_LIMITS.max) return { ok: false, field: 'seals', message: `Use no máximo ${SEAL_LIMITS.max} selos especiais.` };
  const out = [];
  const seen = new Set();
  for (let i = 0; i < input.length; i++) {
    const s = input[i] ?? {};
    const id = typeof s.id === 'string' ? s.id : '';
    if (!CUSTOM_SEAL_ID.test(id) || id.startsWith('phase_') || seen.has(id)) return { ok: false, field: `seals.${i}.id`, message: `Selo ${i + 1} inválido. Recarregue a página e tente de novo.` };
    seen.add(id);
    const text = (key, max, label) => {
      const v = typeof s[key] === 'string' ? s[key].trim().replace(/\s+/g, ' ') : '';
      if (!v) return { error: `Informe ${label} do selo ${i + 1}.` };
      if (v.length > max) return { error: `${label[0].toUpperCase()}${label.slice(1)} do selo ${i + 1} passou de ${max} caracteres.` };
      return { value: v };
    };
    const name = text('name', SEAL_LIMITS.name, 'o nome');
    if (name.error) return { ok: false, field: `seals.${i}.name`, message: name.error };
    const msg = text('msg', SEAL_LIMITS.msg, 'o significado');
    if (msg.error) return { ok: false, field: `seals.${i}.msg`, message: msg.error };
    out.push({ id, name: name.value, msg: msg.value });
  }
  return { ok: true, seals: out };
}
