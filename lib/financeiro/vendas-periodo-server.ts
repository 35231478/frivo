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

const mesDepoisDe = (ano: number, mes: number): Prisma.ContaReceberWhereInput => ({ OR: [{ refAno: { gt: ano } }, { refAno: ano, refMes: { gt: mes } }] });
const mesAntesDe = (ano: number, mes: number): Prisma.ContaReceberWhereInput => ({ OR: [{ refAno: { lt: ano } }, { refAno: ano, refMes: { lt: mes } }] });

/**
 * A mensalidade conta no mês que ela cobra. No mês inteiro o banco filtra pelo mês de referência; só o mês cortado pelo
 * período (do dia 10 ao dia 20, por exemplo) precisa do dia, que a regra da competência (diaDaReceita) diz.
 */
async function daMensalidade(empresaId: string, { de, ate }: { de: string | null; ate: string | null }, db: Db): Promise<Prisma.ContaReceberWhereInput> {
  const partes = (d: string) => d.split("-").map(Number) as [number, number, number];
  const cortados = new Map<string, [number, number]>();
  const inteiros: Prisma.ContaReceberWhereInput[] = [{ refAno: { not: null } }, { refMes: { not: null } }];
  if (de) {
    const [a, m, d] = partes(de);
    if (d > 1) cortados.set(`${a}-${m}`, [a, m]);
    inteiros.push(d > 1 ? mesDepoisDe(a, m) : { OR: [mesDepoisDe(a, m), { refAno: a, refMes: m }] });
  }
  if (ate) {
    const [a, m, d] = partes(ate);
    const cortado = d < new Date(Date.UTC(a, m, 0)).getUTCDate();
    if (cortado) cortados.set(`${a}-${m}`, [a, m]);
    inteiros.push(cortado ? mesAntesDe(a, m) : { OR: [mesAntesDe(a, m), { refAno: a, refMes: m }] });
  }
  if (!cortados.size) return { AND: inteiros };
  const contas = await db.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null, dataCompetencia: null,
      OR: [...cortados.values()].map(([refAno, refMes]) => ({ refAno, refMes })),
    },
    select: { id: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, refAno: true, refMes: true },
  });
  const ids = contas.filter((c) => { const dia = diaDaReceita(c); return (!de || dia >= de) && (!ate || dia <= ate); }).map((c) => c.id);
  return { OR: [{ AND: inteiros }, { id: { in: ids } }] };
}

export async function vendasNoPeriodo(
  empresaId: string, periodo: PeriodoDias,
  /** `previstas: false` deixa fora a mensalidade de contrato ainda prevista (projeção, não cobrança emitida) */
  opcoes: { previstas?: boolean } = {}, db: Db = prisma,
): Promise<number> {
  const faixa = faixaDaColuna(periodo);
  const semRef = { OR: [{ refAno: null }, { refMes: null }] };
  const { dias } = periodo as { dias?: { de: string | null; ate: string | null } | null };
  const mensalidade = await daMensalidade(empresaId, dias ?? { de: null, ate: null }, db);
  const lancamento: Prisma.ContaReceberWhereInput = {
    empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
    AND: [NAO_E_RENEGOCIACAO, { OR: [
      faixa("dataCompetencia"),
      { AND: [{ dataCompetencia: null }, semRef, faixa("dataVencimento")] },
      { AND: [{ dataCompetencia: null }, semRef, { dataVencimento: null }, faixa("criadoEm")] },
      { AND: [{ dataCompetencia: null }, mensalidade] },
    ] }] as object[],
  };
  const fora: StatusContaReceber[] = ["CANCELADO", "PARCELADO", ...(opcoes.previstas === false ? ["PREVISTO" as const] : [])];
  const r = await db.contaReceber.aggregate({
    where: { empresaId, excluidaEm: null, status: { notIn: fora }, OR: [lancamento, { lancamento }] },
    _sum: { valor: true },
  });
  return Number(r._sum.valor ?? 0);
}
