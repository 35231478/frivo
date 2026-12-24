/**
 * O contato responsável pelo local (ficha do local), como sai nos documentos: "Marina Prado · Gerente". Puro.
 * Só o nome e o cargo: o telefone pessoal do contato não vai para um documento com link público. Contato inativo não sai.
 */
export const SELECT_RESPONSAVEL_LOCAL = { select: { nome: true, cargo: true, ativo: true } } as const;

export type ContatoDoLocal = { nome: string; cargo?: string | null; ativo?: boolean } | null | undefined;

export function responsavelDoLocal(contato: ContatoDoLocal): string | null {
  const nome = (contato?.nome ?? "").trim();
  if (!nome || contato?.ativo === false) return null;
  const cargo = (contato?.cargo ?? "").trim();
  return cargo ? `${nome} · ${cargo}` : nome;
}
