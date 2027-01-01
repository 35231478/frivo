/**
 * VINCULAR A NOTA NUMA COMPRA JÁ LANÇADA, como no Conta Azul: a mercadoria e as contas a pagar são as que a compra já
 * lançou, e a nota só documenta (`lancadaPelaCompra`). Nada entra de novo no estoque nem em contas a pagar.
 *  - nota por lançar: fica lançada pela compra;
 *  - nota já lançada sozinha: a entrada e as contas em aberto dela saem antes (senão tudo estaria dobrado).
 * O vínculo é só pelo cabeçalho: o vínculo por item contaria o recebido duas vezes. Empresa SEMPRE a da sessão.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { desfazerNotaSozinha } from "@/lib/compras/excluir-compra-nota-server";
import { temRecebimentoValendo } from "@/lib/compras/pedido-server";
import { ErroRecebimento } from "@/lib/compras/recebimento-server";
import type { CompraRecebidaTela } from "@/lib/compras/conciliacao";
import { arred } from "@/lib/estoque/regras";

type Tx = Prisma.TransactionClient;
type Ator = { empresaId: string; usuarioId: string | null };

/** A nota que a compra já lançada pode receber; `sozinha` = foi lançada sem compra, e o lançamento dela sai */
export interface NotaParaCompraLancada { id: string; numero: string; serie: string; dataEmissao: string; valorTotal: number; sozinha: boolean }

const LIVRE = { lancadaPelaCompra: false, pedidoCompraId: null, vinculosPedido: { none: {} } } satisfies Prisma.NotaCompraWhereInput;

/** As notas do fornecedor sem compra, lançadas ou não (a cancelada pelo emitente fica fora) */
export async function notasParaCompraLancada(empresaId: string, fornecedorId: string): Promise<NotaParaCompraLancada[]> {
  const notas = await prisma.notaCompra.findMany({
    where: { empresaId, fornecedorId, ...LIVRE, notasRecebidas: { none: { situacaoFiscal: "CANCELADA" } } },
    orderBy: { dataEmissao: "desc" }, select: { id: true, numero: true, serie: true, dataEmissao: true, valorTotal: true, status: true },
  });
  return notas.map(({ status, ...n }) => ({ ...n, dataEmissao: chaveDiaCivil(n.dataEmissao), valorTotal: Number(n.valorTotal), sozinha: status === "LANCADA" }));
}

/** A compra já recebida sem nota: é nela que a nota só documenta. Em aberto, vale o vínculo por item de sempre */
export async function compraJaLancada(empresaId: string, pedidoId: string): Promise<boolean> {
  const p = await prisma.pedidoCompraInterno.findFirst({ where: { id: pedidoId, empresaId }, select: { status: true, itens: { select: { recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } } } });
  return !!p && ["CONCLUIDO", "ENTREGUE"].includes(p.status) && temRecebimentoValendo(p as never);
}

const DIAS_DE_DIFERENCA = 60;

/**
 * As compras do fornecedor da nota que já entraram sem NF e parecem ser a mercadoria dela: um produto em comum ou o mesmo
 * valor, recebidas até 60 dias antes ou depois da emissão. Vazio para a nota lançada, cancelada ou já ligada a uma compra.
 * `produtos` = os escolhidos na tela da nota e ainda não salvos.
 */
export async function comprasRecebidasSemNota(empresaId: string, notaId: string, produtos: readonly string[] = []): Promise<CompraRecebidaTela[]> {
  const nota = await prisma.notaCompra.findFirst({
    where: { id: notaId, empresaId, ...LIVRE, status: { not: "LANCADA" }, notasRecebidas: { none: { situacaoFiscal: "CANCELADA" } } },
    select: { fornecedorId: true, dataEmissao: true, valorTotal: true, itens: { select: { produtoId: true } } },
  });
  if (!nota) return [];
  const daNota = new Set([...produtos, ...nota.itens.flatMap((i) => (i.produtoId ? [i.produtoId] : []))]);
  const folga = DIAS_DE_DIFERENCA * 86_400_000, emissao = nota.dataEmissao.getTime();
  const pedidos = await prisma.pedidoCompraInterno.findMany({
    where: {
      empresaId, fornecedorId: nota.fornecedorId, status: { not: "CANCELADO" }, vinculos: { none: {} }, notasCompra: { none: {} },
      recebimentos: { some: { data: { gte: new Date(emissao - folga), lte: new Date(emissao + folga) } } },
    },
    orderBy: { criadoEm: "desc" },
    select: {
      id: true, numero: true, status: true, recebimentos: { select: { valorTotal: true } },
      itens: { orderBy: { id: "asc" }, select: { produtoId: true, descricao: true, unidade: true, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } },
    },
  });
  return pedidos.flatMap((p): CompraRecebidaTela[] => {
    const entrou = p.itens.map((i) => ({ ...i, recebido: arred(i.recebimentos.reduce((s, r) => s + Number(r.quantidade) - Number(r.quantidadeDevolvida), 0)) })).filter((i) => i.recebido > 0);
    const valor = p.recebimentos.reduce((s, r) => s + Number(r.valorTotal), 0);
    const mesmoValor = Math.abs(valor - Number(nota.valorTotal)) < 0.005;
    if (!entrou.length || !(mesmoValor || entrou.some((i) => i.produtoId && daNota.has(i.produtoId)))) return [];
    return [{
      pedidoId: p.id, numero: p.numero, completa: ["CONCLUIDO", "ENTREGUE"].includes(p.status), valor,
      itens: entrou.map((i) => `${i.descricao}: ${i.recebido.toLocaleString("pt-BR")} ${i.unidade}`),
    }];
  }).slice(0, 3);
}

const evento = (tx: Tx, p: Ator & { pedidoId: string }, tipo: "NF_VINCULADA" | "NF_DESVINCULADA", detalhe: string) =>
  tx.pedidoCompraEvento.create({ data: { empresaId: p.empresaId, pedidoId: p.pedidoId, tipo, usuarioId: p.usuarioId, detalhe } });

export async function vincularNaCompraLancada(p: { empresaId: string; usuarioId: string; notaId: string; pedidoId: string }): Promise<{ pedidoId: string; numero: string; criados: number; desfeita: boolean }> {
  const { empresaId, usuarioId, notaId, pedidoId } = p;
  return recusaComo((m) => new ErroRecebimento(409, m), () => prisma.$transaction(async (tx) => {
    // A nota e o pedido, nesta ordem, como no vínculo por item
    await tx.$queryRaw`SELECT id FROM notas_compra WHERE id = ${notaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${pedidoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const nota = await tx.notaCompra.findFirst({
      where: { id: notaId, empresaId },
      select: { numero: true, serie: true, status: true, fornecedorId: true, lancadaPelaCompra: true, pedidoCompraId: true, pedidoCompra: { select: { numero: true } }, vinculosPedido: { select: { pedido: { select: { numero: true } } }, take: 1 }, notasRecebidas: { where: { situacaoFiscal: "CANCELADA" }, select: { id: true }, take: 1 } },
    });
    if (!nota) throw new ErroRecebimento(404, "Nota não encontrada. Atualize a página.");
    const pedido = await tx.pedidoCompraInterno.findFirst({
      where: { id: pedidoId, empresaId },
      select: { numero: true, status: true, fornecedorId: true, itens: { select: { recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } }, vinculos: { select: { id: true }, take: 1 }, notasCompra: { where: { id: { not: notaId } }, select: { numero: true }, take: 1 } },
    });
    if (!pedido) throw new ErroRecebimento(404, "Pedido de compra não encontrado. Atualize a página.");
    if (nota.lancadaPelaCompra && nota.pedidoCompraId === pedidoId) return { pedidoId, numero: pedido.numero, criados: 0, desfeita: false };
    const outra = nota.pedidoCompra?.numero ?? nota.vinculosPedido[0]?.pedido.numero;
    if (outra) throw new ErroRecebimento(409, `A NF ${nota.numero} já está na compra ${outra}. Desvincule a nota antes.`);
    if (!["CONCLUIDO", "ENTREGUE"].includes(pedido.status) || !temRecebimentoValendo(pedido as never)) throw new ErroRecebimento(409, "A compra mudou enquanto a tela estava aberta. Atualize a página.");
    if (pedido.vinculos.length || pedido.notasCompra.length) throw new ErroRecebimento(409, "Esta compra já tem nota. Desvincule a nota antes.");
    if (nota.fornecedorId !== pedido.fornecedorId) throw new ErroRecebimento(409, "A nota é de outro fornecedor. Escolha uma nota do fornecedor da compra.");
    if (nota.notasRecebidas.length) throw new ErroRecebimento(409, "A NF foi cancelada pelo emitente. Escolha outra nota.");
    const desfeita = nota.status === "LANCADA";
    if (desfeita) await desfazerNotaSozinha(tx, { empresaId, usuarioId, notaId, motivo: (n) => `NF ${n} vinculada à compra ${pedido.numero}, já lançada` });
    await tx.notaCompra.update({ where: { id: notaId }, data: { status: "LANCADA", lancadaEm: new Date(), lancadaPelaCompra: true, pedidoCompraId: pedidoId } });
    await evento(tx, p, "NF_VINCULADA", `NF ${nota.numero}/${nota.serie} vinculada à compra já lançada${desfeita ? ". A entrada e as contas que a nota tinha lançado sozinha saíram" : ""}.`);
    return { pedidoId, numero: pedido.numero, criados: 1, desfeita };
  }, { timeout: 30_000 }));
}

/** Solta as notas que só documentam a compra: voltam a ficar por lançar. O estoque e as contas, que são da compra, ficam */
export async function soltarNotasDaCompraLancada(tx: Tx, p: Ator & { pedidoId: string; notaId?: string }): Promise<string[]> {
  const notas = await tx.notaCompra.findMany({ where: { empresaId: p.empresaId, pedidoCompraId: p.pedidoId, lancadaPelaCompra: true, ...(p.notaId && { id: p.notaId }) }, select: { id: true, numero: true, serie: true } });
  for (const n of notas) {
    await tx.notaCompra.update({ where: { id: n.id, empresaId: p.empresaId }, data: { status: "CONCILIADA", lancadaEm: null, lancadaPelaCompra: false, pedidoCompraId: null } });
    await evento(tx, p, "NF_DESVINCULADA", `NF ${n.numero}/${n.serie} desvinculada: volta a ficar por lançar.`);
  }
  return notas.map((n) => n.numero);
}
