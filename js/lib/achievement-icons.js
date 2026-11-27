// Ícones das conquistas escolhidos pela mentora (ajustes de 26/11, D4): lista fixa de ícones do próprio app (sem upload),
// para manter a identidade visual. Regras puras, testadas em web/test/client-adjustments.test.js.
//
// `key` é o valor guardado em `achievements.icon` (a mesma lista de ACHIEVEMENT_ICONS do servidor e da demonstração: o nome
// do desenho em ih-icons.js); `glyph` é o desenho usado na tela. Sem ícone escolhido (ou com uma chave desconhecida), vale o ícone da categoria, como antes.

import { ICONS } from '../ih-icons.js';
import { categoryIcon } from './growth.js';

export const ACHIEVEMENT_ICONS = Object.freeze([
  { key: 'trophy', label: 'Troféu', glyph: 'trophy' },
  { key: 'star', label: 'Estrela', glyph: 'star' },
  { key: 'rocket', label: 'Foguete', glyph: 'rocket' },
  { key: 'heart', label: 'Coração', glyph: 'heart' },
  { key: 'gem', label: 'Diamante', glyph: 'gem' },
  { key: 'crown', label: 'Coroa', glyph: 'crown' },
  { key: 'leads', label: 'Alvo', glyph: 'leads' },
  { key: 'bolt', label: 'Raio', glyph: 'bolt' },
  { key: 'conquistas', label: 'Medalha', glyph: 'conquistas' },
  { key: 'book', label: 'Livro', glyph: 'book' },
  { key: 'mic', label: 'Microfone', glyph: 'mic' },
  { key: 'camera', label: 'Câmera', glyph: 'camera' },
  { key: 'megafone', label: 'Megafone', glyph: 'megafone' },
  { key: 'relatorios', label: 'Gráfico', glyph: 'relatorios' },
  { key: 'dollar', label: 'Cifrão', glyph: 'dollar' },
  { key: 'calendar', label: 'Calendário', glyph: 'calendar' },
  { key: 'equipe', label: 'Equipe', glyph: 'equipe' },
  { key: 'flame', label: 'Chama', glyph: 'flame' },
  { key: 'check', label: 'Check', glyph: 'check' },
  { key: 'gift', label: 'Presente', glyph: 'gift' },
  { key: 'map', label: 'Mapa', glyph: 'map' },
  { key: 'bulb', label: 'Lâmpada', glyph: 'bulb' },
  { key: 'handshake', label: 'Aperto de mãos', glyph: 'handshake' },
  { key: 'flower', label: 'Flor', glyph: 'flower' },
]);

/**
 * Outros nomes possíveis para a mesma chave (português, sinônimos em inglês): o servidor e a demonstração validam a lista
 * deles; a tela desenha qualquer um destes com o mesmo ícone.
 */
const ALIASES = {
  trofeu: 'trophy', cup: 'trophy',
  estrela: 'star',
  foguete: 'rocket',
  coracao: 'heart',
  diamante: 'gem', diamond: 'gem',
  coroa: 'crown',
  alvo: 'leads', target: 'leads', goal: 'leads',
  raio: 'bolt', lightning: 'bolt', zap: 'bolt',
  medalha: 'conquistas', medal: 'conquistas', award: 'conquistas',
  livro: 'book',
  microfone: 'mic', microphone: 'mic',
  'camera-photo': 'camera',
  megaphone: 'megafone',
  grafico: 'relatorios', chart: 'relatorios', 'bar-chart': 'relatorios',
  cifrao: 'dollar', money: 'dollar', 'dollar-sign': 'dollar',
  calendario: 'calendar',
  team: 'equipe', users: 'equipe', people: 'equipe',
  chama: 'flame', fire: 'flame',
  'check-circle': 'check', certo: 'check',
  presente: 'gift',
  mapa: 'map',
  lampada: 'bulb', lightbulb: 'bulb', idea: 'bulb',
  'aperto-de-maos': 'handshake', aperto: 'handshake',
  flor: 'flower',
};

const BY_KEY = new Map(ACHIEVEMENT_ICONS.map((i) => [i.key, i]));

/** Item da lista para uma chave (ou apelido); null quando não é um ícone de conquista conhecido. */
export function iconEntry(key) {
  if (typeof key !== 'string' || !key) return null;
  const k = key.trim().toLowerCase();
  return BY_KEY.get(k) ?? BY_KEY.get(ALIASES[k]) ?? null;
}

/** Nome do desenho (ih-icons) de uma chave escolhida; null para chave vazia ou desconhecida. */
export function iconGlyph(key) {
  const entry = iconEntry(key);
  return entry && Object.hasOwn(ICONS, entry.glyph) ? entry.glyph : null;
}

/** Desenho a usar para a conquista: o ícone escolhido pela mentora ou, sem ele, o da categoria (como antes). */
export const achievementGlyph = (achievement) => iconGlyph(achievement?.icon) ?? categoryIcon(achievement?.category);

/**
 * Lista oferecida no seletor: a do servidor (GET /mentora/achievements/icons), quando vier e tiver ícones que a tela sabe
 * desenhar, na ordem dele e com o rótulo dele; senão, a lista fixa local. Aceita `{ data: [...] }`, `{ icons: [...] }` ou
 * a lista direta, com itens `'chave'` ou `{ key | id, label }`.
 */
export function normalizeIconList(result) {
  const list = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : Array.isArray(result?.icons) ? result.icons : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const key = typeof item === 'string' ? item : typeof item?.key === 'string' ? item.key : typeof item?.id === 'string' ? item.id : '';
    const entry = iconEntry(key);
    if (!entry || seen.has(key)) continue;
    seen.add(key);
    const label = typeof item === 'object' && typeof item.label === 'string' && item.label.trim() ? item.label.trim() : entry.label;
    out.push({ key, label, glyph: entry.glyph });
  }
  return out.length ? out : ACHIEVEMENT_ICONS.map((i) => ({ ...i }));
}

/** Rótulo do ícone escolhido ('Troféu') ou o texto de quando vale o ícone da categoria. */
export const iconLabel = (key) => iconEntry(key)?.label ?? 'Ícone da categoria';
