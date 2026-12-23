/**
 * As VENDAS de um período: as contas a receber pela competência (sem ela, o mês de referência da mensalidade; depois o
 * vencimento e a criação), a mesma data dos lançamentos da Visão de competência (diaDaReceita). Uma conta só
 * para o Gráfico de vendas da Visão geral e para o faturado do mês da Frivo IA.
 *  - o parcelado conta no dia do LANÇAMENTO, com a soma das parcelas que valem: a parcela não leva a venda para o mês
 *    em que ela vence;
 *  - fora: cancelada, excluída e a renegociação. Vale a cobrança original, na data dela: renegociar muda a cobrança,
 *    não a venda (na Competência e na DRE, o saldo renegociado vai para a data da renegociação).
 */
import type { Prisma, StatusContaReceber } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { faixaDaColuna, type Db, type PeriodoDias } from "@/lib/financeiro/movimentos-server";

export async function vendasNoPeriodo(
  empresaId: string, periodo: PeriodoDias,
  /** `previstas: false` deixa fora a mensalidade de contrato ainda prevista (projeção, não cobrança emitida) */
  opcoes: { previstas?: boolean } = {}, db: Db = prisma,
): Promise<number> {
  const faixa = faixaDaColuna(periodo);
  const semRef = { OR: [{ refAno: null }, { refMes: null }] };
  const { dias } = periodo as { dias?: { de: string | null; ate: string | null } | null };
  // A mensalidade conta no mês que ela cobra, no dia do vencimento: o dia exato só a regra da competência sabe
  const doMesDeReferencia = (await db.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null, dataCompetencia: null, refMes: { not: null },
      refAno: { not: null, ...(dias?.de && { gte: Number(dias.de.slice(0, 4)) }), ...(dias?.ate && { lte: Number(dias.ate.slice(0, 4)) }) },
    },
    select: { id: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true },
  })).filter((c) => { const dia = diaDaReceita(c); return (!dias?.de || dia >= dias.de) && (!dias?.ate || dia <= dias.ate); }).map((c) => c.id);
  const lancamento: Prisma.ContaReceberWhereInput = {
    empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
    AND: [NAO_E_RENEGOCIACAO, { OR: [
      faixa("dataCompetencia"),
      { AND: [{ dataCompetencia: null }, semRef, faixa("dataVencimento")] },
      { AND: [{ dataCompetencia: null }, semRef, { dataVencimento: null }, faixa("criadoEm")] },
      ...(doMesDeReferencia.length ? [{ id: { in: doMesDeReferencia } }] : []),
    ] }] as object[],
  };
  const fora: StatusContaReceber[] = ["CANCELADO", "PARCELADO", ...(opcoes.previstas === false ? ["PREVISTO" as const] : [])];
  const r = await db.contaReceber.aggregate({
    where: { empresaId, excluidaEm: null, status: { notIn: fora }, OR: [lancamento, { lancamento }] },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}
