/**
 * Contas a Pagar: registrar pagamento (com juros ou multa quando passa do saldo, D11) e estornar pagamento (D10).
 * As regras ficam em lib/financeiro/pagamento-pagar (a tela usa as mesmas). Tudo numa transação, com a conta travada
 * (FOR UPDATE): dois cliques ou duas abas não pagam nem estornam em dobro.
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { recalcularContaPagar } from "@/lib/financeiro-server";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { formatarMoeda } from "@/lib/utils";
import { jurosMultaDoPagamento, motivoNaoEstornarPagamento, motivoTextoInvalido } from "@/lib/financeiro/pagamento-pagar";

type Tx = Prisma.TransactionClient;

const centavos = (n: number) => Math.round(n * 100) / 100;

/** A conta da empresa, travada para a transação (404 se for de outra empresa ou não existir) */
async function contaTravada(tx: Tx, empresaId: string, contaId: string) {
  await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
  const conta = await tx.contaPagar.findFirst({ where: { id: contaId, empresaId } });
  if (!conta) throw new ErroConta(404, "Não encontrada");
  return conta;
}

export interface NovoPagamentoPagar {
  valor: number;
  dataPagamento: Date;
  formaPagamento?: FormaPagamento | null;
  /** Nome da conta de onde saiu (cópia para o histórico) */
  banco?: string | null;
  /** A conta bancária de onde saiu (já conferida como da empresa) */
  contaBancariaId?: string | null;
  comprovante?: string | null;
  observacao?: string | null;
  /** D11: a diferença acima do saldo que a pessoa confirmou na tela como juros ou multa */
  jurosMulta?: number | null;
  /** Quem informou (Financeiro › Histórico); nulo = o Frivo */
  usuarioId?: string | null;
}

/**
 * Registra um pagamento. Até o saldo: como sempre. Acima do saldo (D11): a diferença entra como juros ou multa, soma ao
 * total da conta e o pagamento quita a conta. A diferença precisa vir confirmada (`jurosMulta` igual ao que o servidor
 * calcula): se o saldo mudou desde que a tela abriu, recusa em vez de lançar juros que ninguém viu.
 */
export async function registrarPagamentoPagar(tx: Tx, p: { empresaId: string; contaId: string; pagamento: NovoPagamentoPagar }) {
  const conta = await contaTravada(tx, p.empresaId, p.contaId);
  if (conta.status === "CANCELADO") throw new ErroConta(400, "Conta cancelada");
  const d = p.pagamento;
  const juros = jurosMultaDoPagamento(d.valor, Number(conta.saldoRestante));
  const confirmado = centavos(Number(d.jurosMulta ?? 0));
  if (confirmado !== juros) {
    throw new ErroConta(409, juros > 0
      ? `O valor passa do saldo em ${formatarMoeda(juros)}. Confirme a diferença como juros ou multa.`
      : "O saldo da conta mudou. Confira o valor e tente de novo.");
  }
  const pagamento = await tx.pagamentoContaPagar.create({
    data: {
      contaPagarId: conta.id,
      valor: d.valor,
      dataPagamento: d.dataPagamento,
      formaPagamento: d.formaPagamento || null,
      banco: d.banco || null,
      contaBancariaId: d.contaBancariaId || null,
      comprovante: d.comprovante || null,
      observacao: d.observacao || null,
      jurosMulta: juros > 0 ? juros : null,
      usuarioId: d.usuarioId ?? null,
    },
  });
  if (juros > 0) await tx.contaPagar.update({ where: { id: conta.id }, data: { valorTotal: centavos(Number(conta.valorTotal) + juros) } });
  const atualizada = await recalcularContaPagar(conta.id, tx);
  return { conta: atualizada, pagamento, jurosMulta: juros };
}

/**
 * Estorna um pagamento (D10). O pagamento fica no histórico (estornado, com quem, quando e o motivo) e sai das somas;
 * os juros ou a multa que ele somou ao total saem junto. Saldo e status voltam pela regra de sempre.
 */
export async function estornarPagamentoPagar(tx: Tx, p: { empresaId: string; contaId: string; pagamentoId: string; motivo: string; usuarioId?: string | null }) {
  const invalido = motivoTextoInvalido(p.motivo, "o motivo do estorno");
  if (invalido) throw new ErroConta(400, invalido);
  const motivo = p.motivo.trim().slice(0, 500);
  const conta = await contaTravada(tx, p.empresaId, p.contaId);
  const pg = await tx.pagamentoContaPagar.findFirst({ where: { id: p.pagamentoId, contaPagarId: conta.id } });
  const bloqueio = motivoNaoEstornarPagamento(conta, pg);
  if (bloqueio) throw new ErroConta(pg ? 409 : 404, bloqueio);
  // Trava contra estorno duplo: só um pedido marca
  const ok = await tx.pagamentoContaPagar.updateMany({
    where: { id: pg!.id, estornadoEm: null },
    data: { estornadoEm: new Date(), motivoEstorno: motivo, estornadoPorId: p.usuarioId ?? null },
  });
  if (ok.count !== 1) throw new ErroConta(409, "Este pagamento já foi estornado.");
  const juros = Number(pg!.jurosMulta ?? 0);
  if (juros > 0) {
    await tx.contaPagar.update({ where: { id: conta.id }, data: { valorTotal: Math.max(0, centavos(Number(conta.valorTotal) - juros)) } });
  }
  const atualizada = await recalcularContaPagar(conta.id, tx);
  return { conta: atualizada, valor: Number(pg!.valor), jurosMulta: juros };
}
