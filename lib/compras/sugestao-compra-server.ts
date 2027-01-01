/**
 * Sugestão do pedido de compra — o lado do banco das regras de lib/compras/sugestao-compra.ts.
 *
 * As consultas:
 *  - os produtos ativos que controlam estoque e estão no mínimo ou abaixo (mesma conta da tela de
 *    Estoque: situacaoEstoque, que já trata saldo negativo);
 *  - as compras desses produtos na janela (entrada por COMPRA com custo, e item de NF já vinculado),
 *    cada nota contando UMA vez — é ela o documento da compra. Sem NF, o documento é o recebimento do pedido.
 *  - o que falta chegar dos pedidos de reposição abertos (o pedido de uma OS, venda ou obra já tem destino; a cotação ainda
 *    não é compra).
 * Empresa sempre a da sessão (quem chama passa).
 */
import { prisma } from "@/lib/prisma";
import { precosPagos } from "@/lib/compras/preco-pago-server";
import { recebimentosDesfeitos } from "@/lib/compras/desfeitos-server";
import { STATUS_ENCERRADOS } from "@/lib/compras/pedido";
import { movimentoDoPedido } from "@/lib/compras/movimento";
import { aplicarMedidas } from "@/lib/compras/item-medida-server";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import { ORIGENS_ENTRADA_COM_PRECO, situacaoEstoque } from "@/lib/estoque/regras";
import {
  inicioDaJanela, MAX_PRODUTOS_COMPRAR, sugestoesDeCompra, type CompraDoHistorico, type ProdutoEmFalta, type ProdutoParaComprar, type SugestaoCompra,
} from "@/lib/compras/sugestao-compra";

/** Por produto, quanto falta chegar dos pedidos de reposição abertos */
export async function aCaminhoDoEstoque(empresaId: string, produtoIds: readonly string[]): Promise<Map<string, number>> {
  const saida = new Map<string, number>();
  if (!produtoIds.length) return saida;
  const itens = await aplicarMedidas(prisma, await prisma.pedidoCompraItem.findMany({
    where: {
      produtoId: { in: [...produtoIds] },
      pedido: { empresaId, status: { notIn: [...STATUS_ENCERRADOS] }, ordemServicoId: null, orcamentoId: null, projetoId: null },
    },
    select: {
      id: true, produtoId: true, quantidade: true, pedido: { select: { status: true, movimento: true } },
      vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } },
    },
  }));
  for (const i of itens) {
    if (movimentoDoPedido(i.pedido) !== "PEDIDO") continue;
    const falta = Math.max(0, Number(i.quantidade) - recebidoDoItem(i));
    if (falta > 0) saida.set(i.produtoId!, Math.round(((saida.get(i.produtoId!) ?? 0) + falta) * 1000) / 1000);
  }
  return saida;
}

/** Todos os produtos no mínimo ou abaixo, do mais crítico para o menos — com o último fornecedor e preço de quem tem histórico. */
export async function sugestoesDoEstoque(empresaId: string, agora: Date = new Date()): Promise<SugestaoCompra[]> {
  const candidatos = await prisma.produto.findMany({
    where: { empresaId, ativo: true, controlaEstoque: true, OR: [{ estoqueMinimo: { not: null } }, { saldo: { lt: 0 } }] },
    select: { id: true, nome: true, unidade: true, saldo: true, estoqueMinimo: true, estoqueMaximo: true },
  });
  const emFalta: ProdutoEmFalta[] = candidatos
    .filter((p) => situacaoEstoque(Number(p.saldo), p.estoqueMinimo) !== "ok")
    .map((p) => ({
      produtoId: p.id, nome: p.nome, unidade: p.unidade,
      saldo: Number(p.saldo), estoqueMinimo: p.estoqueMinimo ?? 0, estoqueMaximo: p.estoqueMaximo,
    }));
  if (!emFalta.length) return [];

  const ids = emFalta.map((p) => p.produtoId);
  const desde = inicioDaJanela(agora);
  const [movs, itensNf, aCaminho, desfeitos] = await Promise.all([
    prisma.movimentacaoEstoque.findMany({
      where: { empresaId, produtoId: { in: ids }, tipo: "ENTRADA", origem: { in: [...ORIGENS_ENTRADA_COM_PRECO] }, custoUnitario: { gt: 0 }, data: { gte: desde } },
      select: { id: true, produtoId: true, custoUnitario: true, data: true, refId: true },
    }),
    prisma.notaCompraItem.findMany({
      where: { produtoId: { in: ids }, valorUnitario: { gt: 0 }, nota: { empresaId, dataEmissao: { gte: desde } } },
      select: {
        notaId: true, produtoId: true, valorUnitario: true, fatorConversao: true,
        nota: { select: { dataEmissao: true, emitenteNome: true, fornecedor: { select: { nome: true } } } },
      },
    }),
    aCaminhoDoEstoque(empresaId, ids),
    recebimentosDesfeitos(empresaId, ids),
  ]);
  // A compra alterada, cancelada ou excluída não é compra
  const naoValem = new Set(desfeitos);

  // O fornecedor e a data da entrada vêm da nota que a originou, quando existe
  const notaIds = movs.map((m) => m.refId).filter((x): x is string => !!x);
  const notas = notaIds.length
    ? await prisma.notaCompra.findMany({
        where: { empresaId, id: { in: notaIds } },
        select: { id: true, dataEmissao: true, emitenteNome: true, fornecedor: { select: { nome: true } } },
      })
    : [];
  const notaPorId = new Map(notas.map((n) => [n.id, n]));
  // A compra recebida sem NF: a referência é o recebimento
  const recebimentos = notaIds.length
    ? await prisma.pedidoCompraRecebimento.findMany({
        where: { empresaId, id: { in: notaIds } },
        select: { id: true, pedido: { select: { fornecedor: { select: { nome: true } } } } },
      })
    : [];
  const recebimentoPorId = new Map(recebimentos.map((r) => [r.id, r]));

  const precoDe = await precosPagos(empresaId, movs);

  const compras: CompraDoHistorico[] = [];
  for (const m of movs) {
    const nota = m.refId ? notaPorId.get(m.refId) : undefined;
    const recebimento = m.refId ? recebimentoPorId.get(m.refId) : undefined;
    if (m.refId && naoValem.has(m.refId)) continue;
    compras.push({
      produtoId: m.produtoId,
      // A nota é o documento da compra: a entrada e o item da MESMA nota são uma compra só
      compraId: m.refId ?? `mov:${m.id}`,
      fornecedor: nota ? nota.fornecedor?.nome ?? nota.emitenteNome : recebimento?.pedido.fornecedor?.nome ?? null,
      valorUnitario: precoDe(m),
      data: nota?.dataEmissao ?? m.data,
    });
  }
  for (const i of itensNf) {
    const fator = Number(i.fatorConversao) > 0 ? Number(i.fatorConversao) : 1;
    compras.push({
      produtoId: i.produtoId!,
      compraId: i.notaId,
      fornecedor: i.nota.fornecedor?.nome ?? i.nota.emitenteNome,
      valorUnitario: Number(i.valorUnitario) / fator,
      data: i.nota.dataEmissao,
    });
  }
  return sugestoesDeCompra(emFalta.map((p) => ({ ...p, aCaminho: aCaminho.get(p.produtoId) ?? 0 })), compras, { maximo: emFalta.length });
}

/**
 * Os produtos escolhidos na Situação do estoque como itens da compra nova, na ordem da escolha: a quantidade que falta
 * (sem falta, 1) e o preço sugerido. Só produto ativo da empresa.
 */
export async function itensParaComprar(empresaId: string, produtoIds: readonly string[]): Promise<ProdutoParaComprar[]> {
  const ids = [...new Set(produtoIds.filter(Boolean))].slice(0, MAX_PRODUTOS_COMPRAR);
  if (!ids.length) return [];
  const [produtos, sugestoes] = await Promise.all([
    prisma.produto.findMany({ where: { empresaId, id: { in: ids }, ativo: true }, select: { id: true, nome: true, unidade: true } }),
    sugestoesDoEstoque(empresaId),
  ]);
  const porId = new Map(produtos.map((p) => [p.id, p])), falta = new Map(sugestoes.map((s) => [s.produtoId, s]));
  return ids.flatMap((id) => {
    const p = porId.get(id), s = falta.get(id);
    return p ? [{ produtoId: id, descricao: p.nome, unidade: p.unidade || "un", quantidade: s?.faltam || 1, valor: s?.valorUnitario ?? null }] : [];
  });
}
