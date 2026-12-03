/**
 * ANOTAÇÕES 03/12 (Orçamento e tabelas de preço) — O QUE CADA CLIENTE VÊ NOS SELETORES DE ITEM.
 *
 * Regra única, usada por todo seletor de serviço/produto/material que tem um cliente por trás (orçamento, OS, contrato,
 * medição) e pelas rotas que adicionam item de catálogo (que recusam o item de outra tabela):
 *  - cliente SEM tabela de preço → só o catálogo GERAL (itens "Disponível para: todos os clientes");
 *  - cliente COM tabela → primeiro os itens DA TABELA DELE (os que estão na tabela, com o preço da tabela, e os
 *    "exclusivos da tabela" dele), depois o catálogo geral;
 *  - item "exclusivo" da tabela de OUTRO cliente → nunca aparece.
 *
 * "Exclusivo" é o campo do cadastro (`tabelaExclusivaId`, "Disponível para: só a tabela X"). Um item do catálogo geral
 * que também está numa tabela (ex.: Limpeza com preço de contrato) continua aparecendo para todo mundo: estar numa
 * tabela dá PREÇO, não exclusividade.
 *
 * A tabela que conta é a LIGADA ao cliente, ativa ou não (a inativa não dá preço — valem os preços padrão —, mas os
 * itens exclusivos dela continuam sendo daquele cliente).
 */

export interface ItemComDisponibilidade {
  id: string;
  /** "Disponível para": vazio = todos os clientes; preenchido (id da tabela) = só os clientes desta tabela */
  tabelaExclusivaId?: unknown;
}

/** A tabela de que o item é exclusivo (null = disponível para todos) */
const exclusivaDe = (item: Pick<ItemComDisponibilidade, "tabelaExclusivaId">): string | null =>
  (typeof item.tabelaExclusivaId === "string" && item.tabelaExclusivaId ? item.tabelaExclusivaId : null);

/** O item pode ser oferecido a este cliente? `tabelaDoClienteId` = a tabela ligada ao cliente (null = sem tabela). */
export function itemDisponivelParaCliente(item: Pick<ItemComDisponibilidade, "tabelaExclusivaId">, tabelaDoClienteId: string | null | undefined): boolean {
  const ex = exclusivaDe(item);
  return !ex || ex === (tabelaDoClienteId || null);
}

/** O item é "da tabela do cliente": está na tabela (tem preço nela) ou é exclusivo dela. */
export function itemDaTabelaDoCliente(
  item: ItemComDisponibilidade,
  tabelaDoClienteId: string | null | undefined,
  precosDaTabela?: Readonly<Record<string, unknown>> | null,
): boolean {
  if (!tabelaDoClienteId) return false;
  return exclusivaDe(item) === tabelaDoClienteId || !!precosDaTabela?.[item.id];
}

/**
 * O catálogo como o cliente o vê: sem os itens de outras tabelas, com os da tabela dele primeiro (cada grupo mantém a
 * ordem que veio — alfabética nas telas). `manter`: ids que ficam mesmo fora da regra (o valor JÁ gravado no registro,
 * para editar um registro antigo sem o campo esvaziar).
 */
export function catalogoDoCliente<T extends ItemComDisponibilidade>(
  catalogo: readonly T[],
  tabelaDoClienteId: string | null | undefined,
  precosDaTabela?: Readonly<Record<string, unknown>> | null,
  manter: readonly (string | null | undefined)[] = [],
): { daTabela: T[]; geral: T[]; todos: T[] } {
  const fica = new Set(manter.filter((v): v is string => !!v));
  const daTabela: T[] = [];
  const geral: T[] = [];
  for (const c of catalogo) {
    if (!itemDisponivelParaCliente(c, tabelaDoClienteId) && !fica.has(c.id)) continue;
    (itemDaTabelaDoCliente(c, tabelaDoClienteId, precosDaTabela) ? daTabela : geral).push(c);
  }
  return { daTabela, geral, todos: [...daTabela, ...geral] };
}

/** O mesmo, no formato do `filtrar` do SeletorCadastro (mantém o valor atual do registro) */
export const filtroDoCliente = (tabelaDoClienteId: string | null | undefined, precosDaTabela?: Readonly<Record<string, unknown>> | null) =>
  <T extends ItemComDisponibilidade>(itens: T[], valorAtual?: string | null): T[] => catalogoDoCliente(itens, tabelaDoClienteId, precosDaTabela, [valorAtual]).todos;

/** A mensagem da rota que recusa um item de catálogo de outra tabela (400) */
export const MSG_ITEM_DE_OUTRA_TABELA = "Este item é exclusivo da tabela de preço de outro cliente e não pode ser usado aqui.";
