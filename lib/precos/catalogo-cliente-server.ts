import { prisma } from "@/lib/prisma";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { itemDisponivelParaCliente, MSG_ITEM_DE_OUTRA_TABELA } from "@/lib/precos/catalogo-cliente";

/**
 * ANOTAÇÕES 03/12 — o lado do servidor da regra "item exclusivo da tabela de outro cliente nunca entra"
 * (lib/precos/catalogo-cliente). As telas já não oferecem o item; aqui a rota que ADICIONA item de catálogo confere de
 * novo (orçamento novo/editado, item da OS, material avulso). Tudo da empresa da sessão.
 */

/** A tabela LIGADA ao cliente (ativa ou não); null = sem tabela, sem cliente ou cliente de outra empresa. */
export async function tabelaLigadaAoCliente(empresaId: string, clienteId: string | null | undefined): Promise<string | null> {
  if (!clienteId) return null;
  const c = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { tabelaPrecoId: true } });
  return c?.tabelaPrecoId ?? null;
}

/**
 * Confere (400, ErroRefEmpresa) que os serviços e produtos do catálogo podem ser usados para o cliente. `jaGravados`:
 * o que o registro JÁ tinha (editar um orçamento antigo não trava por causa de um item que já estava nele).
 */
export async function conferirCatalogoDoCliente(
  empresaId: string,
  clienteId: string | null | undefined,
  itens: { servicoIds?: readonly (string | null | undefined)[]; produtoIds?: readonly (string | null | undefined)[] },
  jaGravados: { servicoIds?: readonly (string | null | undefined)[]; produtoIds?: readonly (string | null | undefined)[] } = {},
): Promise<void> {
  const novos = (ids: readonly (string | null | undefined)[] = [], ja: readonly (string | null | undefined)[] = []) => {
    const antes = new Set(ja.filter(Boolean));
    return [...new Set(ids.filter((v): v is string => !!v && !antes.has(v)))];
  };
  const servicoIds = novos(itens.servicoIds, jaGravados.servicoIds);
  const produtoIds = novos(itens.produtoIds, jaGravados.produtoIds);
  if (!servicoIds.length && !produtoIds.length) return;
  const [servicos, produtos, tabelaId] = await Promise.all([
    servicoIds.length ? prisma.servico.findMany({ where: { id: { in: servicoIds }, empresaId, tabelaExclusivaId: { not: null } }, select: { tabelaExclusivaId: true } }) : [],
    produtoIds.length ? prisma.produto.findMany({ where: { id: { in: produtoIds }, empresaId, tabelaExclusivaId: { not: null } }, select: { tabelaExclusivaId: true } }) : [],
    tabelaLigadaAoCliente(empresaId, clienteId),
  ]);
  if ([...servicos, ...produtos].some((i) => !itemDisponivelParaCliente(i, tabelaId))) throw new ErroRefEmpresa(MSG_ITEM_DE_OUTRA_TABELA);
}
