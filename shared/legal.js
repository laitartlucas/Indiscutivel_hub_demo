// Versões vigentes dos documentos que a aluna aceita. Fonte única para o servidor (quem exige o aceite) e para as telas.
// Para publicar um texto novo: troque o texto em web/js/views/legal.js e a versão aqui. No próximo acesso, toda aluna
// vê a tela de aceite de novo, e o novo aceite fica registrado (versão, data, IP e navegador).

export const LEGAL_DOCS = Object.freeze({
  terms: Object.freeze({ title: 'Termos de uso', version: 'modelo-2026-12-20', label: 'Modelo de 20/12/2026', path: '/termos' }),
  privacy: Object.freeze({ title: 'Política de privacidade', version: 'modelo-2026-12-20', label: 'Modelo de 20/12/2026', path: '/privacidade' }),
});

/** Documentos que cada papel precisa ter aceitado na versão vigente. A equipe ganha o termo próprio quando o texto chegar. */
export const REQUIRED_BY_ROLE = Object.freeze({ user: Object.freeze(['terms', 'privacy']), admin: Object.freeze([]), staff: Object.freeze([]) });

/** Chave "documento@versão" de um aceite. */
export const acceptanceKey = (doc, version) => `${doc}@${version}`;

/** O que falta aceitar, dado o papel e as chaves já aceitas. Papel desconhecido: nada (quem decide o acesso é o servidor). */
export function pendingDocs(role, acceptedKeys) {
  const required = REQUIRED_BY_ROLE[role] ?? [];
  const have = new Set(acceptedKeys ?? []);
  return required.filter((doc) => !have.has(acceptanceKey(doc, LEGAL_DOCS[doc].version)));
}
