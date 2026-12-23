/**
 * O nome do cliente que a lista mostra (o fantasia, ou a razão social quando não há) e a ordem por ele.
 * A coluna "Nome" mostra o fantasia: ordenar pela razão social punha "Edifício Atrium Office" (razão social
 * "Atrium Office Empreendimentos") antes de "Casa & Estilo".
 */
export interface NomesDoCliente {
  id: string;
  nome: string;
  nomeFantasia?: string | null;
}

/** Fantasia em branco ("") conta como sem fantasia: o cadastro antigo gravava "" e a lista ficava sem nome */
export const nomeExibido = (c: Pick<NomesDoCliente, "nome" | "nomeFantasia">) => c.nomeFantasia?.trim() || c.nome;

const COLACAO = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

/** Ordem alfabética pelo nome exibido (sem diferença de acento e maiúscula; "Loja 2" antes de "Loja 10"); empate pelo id */
export function ordenarPorNomeExibido<T extends NomesDoCliente>(linhas: readonly T[], direcao: "asc" | "desc"): T[] {
  const sinal = direcao === "asc" ? 1 : -1;
  return [...linhas].sort((a, b) => sinal * COLACAO.compare(nomeExibido(a), nomeExibido(b)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
