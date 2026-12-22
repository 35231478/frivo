/**
 * As VENDAS de um período: as contas a receber pela competência (sem ela, pelo vencimento; sem os dois, pela criação),
 * a mesma regra dos lançamentos da Visão de competência (lib/financeiro/competencia-server), em agregado. Uma conta só
 * para o Gráfico de vendas da Visão geral e para o faturado do mês da Frivo IA.
 *  - o parcelado conta no dia do LANÇAMENTO, com a soma das parcelas que valem: a parcela não leva a venda para o mês
 *    em que ela vence;
 *  - fora: cancelada, excluída e a renegociação (vale a cobrança original).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { faixaDaColuna, type Db, type PeriodoDias } from "@/lib/financeiro/movimentos-server";

export async function vendasNoPeriodo(
  empresaId: string, periodo: PeriodoDias,
  /** `previstas: false` deixa fora a mensalidade de contrato ainda prevista (projeção, não cobrança emitida) */
  opcoes: { previstas?: boolean } = {}, db: Db = prisma,
): Promise<number> {
  const faixa = faixaDaColuna(periodo);
  const lancamento = {
    empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
    AND: [NAO_E_RENEGOCIACAO, { OR: [
      faixa("dataCompetencia"),
      { AND: [{ dataCompetencia: null }, faixa("dataVencimento")] },
      { AND: [{ dataCompetencia: null }, { dataVencimento: null }, faixa("criadoEm")] },
    ] }],
  };
  const fora = ["CANCELADO", "PARCELADO", ...(opcoes.previstas === false ? ["PREVISTO"] : [])];
  const r = await db.contaReceber.aggregate({
    where: {
      empresaId, excluidaEm: null, status: { notIn: fora },
      OR: [lancamento, { lancamento }],
    } as Prisma.ContaReceberWhereInput,
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}
