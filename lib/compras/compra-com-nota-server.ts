/**
 * EDITAR A COMPRA QUE TEM NOTA, como no Conta Azul: o que veio da nota (fornecedor, data, itens, valores e pagamento) fica
 * travado, e o resto se edita: categoria, centro de custo, código de referência, data prevista, comprador, motivo e
 * observação. O estoque não muda. A categoria e o centro trocados aqui vão para as contas a pagar da nota.
 * Empresa SEMPRE a da sessão (quem chama passa).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { LABELS_STATUS_CONTA_PAGAR } from "@/lib/financeiro-status";
import { comMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { desfazerNotaSozinha } from "@/lib/compras/excluir-compra-nota-server";
import { notasDisponiveis, type NotaDisponivel } from "@/lib/compras/notas-disponiveis-server";
import { ErroRecebimento } from "@/lib/compras/recebimento-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
type Opcao = { id: string; nome: string } | null;

/** O pagamento que a nota gerou, só para ver no formulário */
export interface ContaDaNota { id: string; numero: string; vencimento: string | null; valor: number; situacao: string }
/** O que a nota trouxe para a compra, além dos itens */
export interface DadosDaNota { categoria: Opcao; centroCusto: Opcao; contas: ContaDaNota[] }

const SELECT = {
  id: true, numero: true, categoriaId: true, centroCustoId: true,
  contasPagar: {
    where: { status: { not: "CANCELADO" } }, orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }],
    select: {
      id: true, numero: true, dataVencimento: true, valorTotal: true, status: true, categoriaId: true, centroCustoId: true,
      categoriaFinanceira: { select: { id: true, nome: true } }, centroCusto: { select: { id: true, nome: true } }, _count: { select: { rateios: true } },
    },
  },
} satisfies Prisma.NotaCompraSelect;
type Nota = Prisma.NotaCompraGetPayload<{ select: typeof SELECT }>;

/** As notas da compra: as ligadas por item e a ligada ao pedido inteiro */
export const daCompra = (pedidoId: string): Prisma.NotaCompraWhereInput => ({ OR: [{ pedidoCompraId: pedidoId }, { vinculosPedido: { some: { pedidoId } } }] });

function dadosDas(notas: readonly Nota[]): DadosDaNota {
  const contas = notas.flatMap((n) => n.contasPagar);
  return {
    categoria: contas.find((c) => c.categoriaFinanceira)?.categoriaFinanceira ?? null, centroCusto: contas.find((c) => c.centroCusto)?.centroCusto ?? null,
    contas: contas.map((c) => ({
      id: c.id, numero: c.numero, vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null, valor: Number(c.valorTotal), situacao: LABELS_STATUS_CONTA_PAGAR[c.status] ?? c.status,
    })),
  };
}

export async function dadosDaCompraComNota(empresaId: string, pedidoId: string): Promise<DadosDaNota> {
  return dadosDas(await prisma.notaCompra.findMany({ where: { empresaId, ...daCompra(pedidoId) }, orderBy: { dataEmissao: "asc" }, select: SELECT }));
}

/** A nota lançada sem pedido, para Editar e Clonar pela lista de Compras. Já em outra compra ou por lançar: null */
export async function notaSemPedido(empresaId: string, notaId: string): Promise<(NotaDisponivel & DadosDaNota & { fornecedorId: string }) | null> {
  const n = await prisma.notaCompra.findFirst({ where: { id: notaId, empresaId, status: "LANCADA", pedidoCompraId: null, vinculosPedido: { none: {} } }, select: { ...SELECT, fornecedorId: true } });
  const nota = n && (await notasDisponiveis(empresaId, n.fornecedorId, n.id))[0];
  return nota ? { ...nota, ...dadosDas([n]), fornecedorId: n.fornecedorId } : null;
}

/**
 * A categoria e o centro escolhidos na compra vão para as contas a pagar das notas dela. Ficam como estão a conta com
 * rateio (a divisão é dela) e a da nota que também atende outra compra. Mês fechado recusa.
 */
export async function classificarContasDaNota(tx: Tx, p: { empresaId: string; usuarioId: string; pedidoId: string; numero: string; categoriaId?: string | null; centroCustoId?: string | null }): Promise<void> {
  const data = { ...(p.categoriaId !== undefined && { categoriaId: p.categoriaId }), ...(p.centroCustoId !== undefined && { centroCustoId: p.centroCustoId }) };
  if (!Object.keys(data).length) return;
  const notas = await tx.notaCompra.findMany({ where: { empresaId: p.empresaId, AND: [daCompra(p.pedidoId)], vinculosPedido: { none: { pedidoId: { not: p.pedidoId } } } }, select: SELECT });
  const contas = notas.flatMap((n) => n.contasPagar).filter((c) => !c._count.rateios
    && ((p.categoriaId !== undefined && c.categoriaId !== p.categoriaId) || (p.centroCustoId !== undefined && c.centroCustoId !== p.centroCustoId)));
  if (!contas.length) return;
  const ids = contas.map((c) => c.id);
  await comMesAberto(tx, p.empresaId, { pagar: { id: { in: ids } } }, async () => {
    await tx.contaPagar.updateMany({ where: { empresaId: p.empresaId, id: { in: ids } }, data });
    for (const id of ids) await tx.contaPagarEvento.create({ data: { empresaId: p.empresaId, contaPagarId: id, tipo: "EDITADA", usuarioId: p.usuarioId, detalhe: `Classificação alterada na compra ${p.numero}` } });
  });
}

/**
 * Excluir, na lista de Compras, a compra que é só a nota lançada sem pedido: a entrada no estoque e as contas em aberto
 * saem, e a nota volta a ficar por lançar em Notas de compras.
 */
export async function excluirCompraDaNota(p: { empresaId: string; usuarioId: string; notaId: string }): Promise<void> {
  await recusaComo((m) => new ErroRecebimento(409, m), () => prisma.$transaction(async (tx) => {
    const { numero } = await desfazerNotaSozinha(tx, { ...p, motivo: (n) => `Compra da NF ${n} excluída` });
    await tx.empresaEvento.create({ data: { empresaId: p.empresaId, usuarioId: p.usuarioId, tipo: "REGISTRO_EXCLUIDO", detalhe: `compra da NF ${numero}`.slice(0, 200) } });
  }, { timeout: 30_000 }));
}
