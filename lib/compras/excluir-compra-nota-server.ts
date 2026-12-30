/**
 * Excluir a COMPRA QUE TEM NOTA, como no Conta Azul: a entrada no estoque e as contas a pagar em aberto da nota saem com a
 * compra, e a nota volta a ficar por lançar, solta da compra. Nada muda se houver conta paga, em parte paga ou conciliada,
 * mercadoria já devolvida, mês fechado ou nota que também atende outra compra: a exclusão diz o motivo.
 * Chamado por lib/exclusao/servidor, dentro da transação dela e com o pedido trancado.
 */
import type { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { CANCELAVEL } from "@/lib/cadastros/regras-arquivar";
import { desvincularNota } from "@/lib/compras/conciliacao-server";
import { ErroRecebimento } from "@/lib/compras/recebimento-server";
import { bloqueiaSaidaSemEstoque } from "@/lib/estoque/bloqueio";
import { ErroEstoque, movimentar } from "@/lib/estoque/servidor";
import { contasConciliadas } from "@/lib/financeiro/conciliacao-guarda";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
const quatro = (n: number) => Math.round(n * 10_000) / 10_000;

const selecao = (outrasAlemDe?: string) => ({
  id: true, empresaId: true, numero: true, itens: { select: { produtoId: true } },
  vinculosPedido: { ...(outrasAlemDe && { where: { pedidoId: { not: outrasAlemDe } } }), select: { pedido: { select: { numero: true } } }, take: 1 },
  contasPagar: { where: { status: { not: "CANCELADO" } }, orderBy: { numero: "asc" }, select: { id: true, numero: true, status: true, valorPago: true } },
} satisfies Prisma.NotaCompraSelect);

/** As notas lançadas desta compra (a cancelada não tem: a nota ligada a ela segue valendo) */
export async function notasLancadasDaCompra(db: Db, pedidoId: string) {
  return db.notaCompra.findMany({
    where: { status: "LANCADA", vinculosPedido: { some: { pedidoId, pedido: { status: { not: "CANCELADO" } } } } },
    orderBy: { dataEmissao: "asc" }, select: selecao(pedidoId),
  });
}
type NotaDaCompra = Awaited<ReturnType<typeof notasLancadasDaCompra>>[number];

/**
 * As entradas que esta nota ainda tem no estoque. A nota lançada, excluída e lançada de novo deixa no razão a entrada
 * antiga e a saída que a desfez: valem as últimas, uma por item. `null` = parte já voltou ao fornecedor.
 */
async function entradasDaNota(db: Db, n: NotaDaCompra) {
  const movs = await db.movimentacaoEstoque.findMany({
    where: { empresaId: n.empresaId, origem: "COMPRA", refId: n.id }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
    select: { produtoId: true, quantidade: true, custoUnitario: true, data: true, produto: { select: { nome: true } } },
  });
  const valem: typeof movs = [];
  for (const produtoId of new Set(movs.map((m) => m.produtoId))) {
    const doProduto = movs.filter((m) => m.produtoId === produtoId);
    const ultimas = doProduto.filter((m) => Number(m.quantidade) > 0).slice(0, Math.max(1, n.itens.filter((i) => i.produtoId === produtoId).length));
    const soma = (l: typeof movs) => quatro(l.reduce((s, m) => s + Number(m.quantidade), 0));
    if (Math.abs(soma(doProduto) - soma(ultimas)) > 1e-6) return null;
    valem.push(...ultimas);
  }
  return valem;
}

/** Por que a compra com nota não pode sair (null = pode) */
export async function motivoNaoExcluirComNota(db: Db, notas: readonly NotaDaCompra[]): Promise<string | null> {
  for (const n of notas) {
    const outra = n.vinculosPedido[0]?.pedido.numero;
    if (outra) return `A NF ${n.numero} também atende a compra ${outra}. Desvincule a nota de uma delas antes.`;
    const conciliadas = await contasConciliadas(db, n.empresaId, "pagar", n.contasPagar.map((c) => c.id));
    const conciliada = n.contasPagar.find((c) => conciliadas.has(c.id));
    if (conciliada) return `A conta ${conciliada.numero} desta compra está conciliada com o extrato do banco: a compra não se exclui.`;
    const paga = n.contasPagar.find((c) => Number(c.valorPago) > 0 || c.status === "PAGO_TOTAL" || c.status === "PAGO_PARCIAL");
    if (paga) return `A conta ${paga.numero} desta compra tem pagamento: a compra não se exclui.`;
    if (!(await entradasDaNota(db, n))) return `Parte da NF ${n.numero} já foi devolvida ao fornecedor: a compra não se exclui.`;
  }
  return null;
}

/** Tira do estoque e das contas o que as notas desta compra lançaram, e solta as notas */
export async function desfazerNotasDaCompra(tx: Tx, p: { empresaId: string; usuarioId: string; pedidoId: string; motivo: string }): Promise<void> {
  const { empresaId, usuarioId, pedidoId, motivo } = p;
  for (const { id } of await notasLancadasDaCompra(tx, pedidoId)) {
    // Trancada: um pagamento, uma devolução ou um vínculo no meio aparece na conferência abaixo
    await tx.$queryRaw`SELECT id FROM notas_compra WHERE id = ${id} FOR UPDATE`;
  }
  const notas = await notasLancadasDaCompra(tx, pedidoId);
  const naoDa = await motivoNaoExcluirComNota(tx, notas);
  if (naoDa) throw new ErroRecebimento(409, naoDa);
  for (const n of notas) {
    await tirarEstoqueEContas(tx, n, { empresaId, usuarioId, motivo });
    await desvincularNota(tx, { empresaId, usuarioId, notaId: n.id, pedidoId });
    await tx.notaCompra.update({ where: { id: n.id }, data: { status: "CONCILIADA", lancadaEm: null } });
  }
}

/** A mercadoria da nota sai do estoque e as contas em aberto dela são canceladas (quem chama já conferiu se pode) */
async function tirarEstoqueEContas(tx: Tx, n: NotaDaCompra, p: { empresaId: string; usuarioId: string; motivo: string }) {
  const { empresaId, usuarioId, motivo } = p;
  const bloquear = await bloqueiaSaidaSemEstoque(empresaId, tx);
  for (const m of (await entradasDaNota(tx, n))!) {
    await movimentar({
      empresaId, produtoId: m.produtoId, operacao: "DEVOLUCAO_COMPRA", valor: Number(m.quantidade), usuarioId, custoUnitario: Number(m.custoUnitario ?? 0), refId: n.id,
      bloquearNegativo: bloquear, data: m.data, observacao: `${motivo} · NF ${n.numero}`.slice(0, 500),
    }, tx).catch((e) => { throw e instanceof ErroEstoque ? new ErroRecebimento(400, `${m.produto.nome}: ${e.message}`) : e; });
  }
  await comMesAberto(tx, empresaId, { pagar: { notaCompraId: n.id, status: { not: "CANCELADO" } } }, async () => {
    for (const c of n.contasPagar) {
      const { count } = await tx.contaPagar.updateMany({ where: { id: c.id, empresaId, ...CANCELAVEL }, data: { status: "CANCELADO", motivoCancelamento: motivo.slice(0, 500) } });
      if (!count) throw new ErroRecebimento(409, `A conta ${c.numero} desta compra tem pagamento: a compra não se exclui.`);
      await tx.contaPagarEvento.create({ data: { empresaId, contaPagarId: c.id, tipo: "CANCELADA", usuarioId, detalhe: motivo.slice(0, 1000) } });
    }
  });
}

/**
 * A nota lançada sozinha (sem compra) volta a ficar por lançar: a entrada no estoque e as contas em aberto saem, na
 * transação de quem chama. As recusas são as da compra com nota.
 */
export async function desfazerNotaSozinha(tx: Tx, p: { empresaId: string; usuarioId: string; notaId: string; motivo: (numero: string) => string }): Promise<{ numero: string }> {
  const { empresaId, usuarioId, notaId } = p;
  await tx.$queryRaw`SELECT id FROM notas_compra WHERE id = ${notaId} AND empresa_id = ${empresaId} FOR UPDATE`;
  const n = await tx.notaCompra.findFirst({ where: { id: notaId, empresaId }, select: { ...selecao(), status: true, pedidoCompra: { select: { numero: true } } } });
  if (!n) throw new ErroRecebimento(404, "Nota não encontrada. Atualize a página.");
  if (n.status !== "LANCADA") throw new ErroRecebimento(409, "Esta nota ainda não foi lançada. Para tirar a nota, use Descartar.");
  const naoDa = await motivoNaoExcluirComNota(tx, [n]) ?? (n.pedidoCompra && `A NF ${n.numero} está na compra ${n.pedidoCompra.numero}. Exclua a compra.`);
  if (naoDa) throw new ErroRecebimento(409, naoDa);
  await tirarEstoqueEContas(tx, n, { empresaId, usuarioId, motivo: p.motivo(n.numero) });
  await tx.notaCompra.update({ where: { id: n.id }, data: { status: "CONCILIADA", lancadaEm: null } });
  return { numero: n.numero };
}
