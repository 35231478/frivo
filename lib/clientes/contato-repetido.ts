/**
 * QA-27: o MESMO contato duas vezes no mesmo cliente (mesmo nome e mesmo e-mail, ou mesmo nome e mesmo telefone) não
 * é gravado de novo. A aba Portal passava a oferecer acesso para os dois, com o mesmo e-mail de login.
 *
 * Dois contatos com o mesmo e-mail e NOMES diferentes continuam permitidos (a caixa compartilhada, "compras@…", usada
 * por duas pessoas); o acesso ao portal por e-mail já é único por conta própria (lib/portal).
 *
 * Função pura: a rota busca os contatos do cliente e pergunta aqui.
 */

export interface DadosContato { nome?: string | null; email?: string | null; telefone?: string | null; whatsapp?: string | null }
export interface ContatoExistente extends DadosContato { id: string; ativo?: boolean | null }

const nomeChave = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const emailChave = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
/** Os 8 últimos dígitos: o mesmo número com ou sem DDI/DDD e com ou sem o 9 da frente continua igual */
const foneChave = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").slice(-8);
const fones = (c: DadosContato) => [c.telefone, c.whatsapp].map(foneChave).filter((f) => f.length === 8);

/** O que repete: "e-mail", "telefone" ou nada. */
export function repeteContato(novo: DadosContato, existente: DadosContato): "e-mail" | "telefone" | null {
  const nome = nomeChave(novo.nome);
  if (!nome || nome !== nomeChave(existente.nome)) return null;
  const email = emailChave(novo.email);
  if (email && email === emailChave(existente.email)) return "e-mail";
  const meus = fones(novo);
  if (meus.length && fones(existente).some((f) => meus.includes(f))) return "telefone";
  return null;
}

/** O contato já cadastrado que este repete (o ativo antes do inativo), ou null. `excetoId`: o próprio, na edição. */
export function contatoRepetido(novo: DadosContato, existentes: ContatoExistente[], excetoId?: string | null): { contato: ContatoExistente; campo: "e-mail" | "telefone" } | null {
  const candidatos = existentes.filter((c) => c.id !== excetoId).sort((a, b) => Number(b.ativo !== false) - Number(a.ativo !== false));
  for (const c of candidatos) {
    const campo = repeteContato(novo, c);
    if (campo) return { contato: c, campo };
  }
  return null;
}

/** A frase da recusa: diz qual contato já existe e, se ele está inativo, que é só reativar. */
export function mensagemContatoRepetido(r: { contato: ContatoExistente; campo: "e-mail" | "telefone" }): string {
  const base = `Este cliente já tem o contato ${r.contato.nome?.trim() || "com este nome"} com este ${r.campo}.`;
  return r.contato.ativo === false ? `${base} Ele está inativo: reative em "Inativos", no fim da lista de contatos, em vez de cadastrar de novo.` : `${base} Edite o contato que já existe.`;
}
