/**
 * REEMBOLSO NO FECHAMENTO (Desempenho/folha) — só para CONFERIR: o total de reembolsos aprovados (do bolso) de cada
 * colaborador na competência, pelo dia da despesa. NÃO entra no total da folha nem na conta a pagar do fechamento:
 * reembolso não é salário nem remuneração (a forma de lançar na folha é decisão do contador). A conta do reembolso é a
 * própria, separada (lib/reembolso/servidor.ts).
 */
import { prisma } from "@/lib/prisma";

/** tecnicoId → total de reembolsos aprovados da competência "AAAA-MM" */
export async function reembolsosDaCompetencia(empresaId: string, competencia: string): Promise<Record<string, number>> {
  const [a, m] = competencia.split("-").map(Number);
  if (!a || !m) return {};
  const ini = new Date(Date.UTC(a, m - 1, 1)), fim = new Date(Date.UTC(a, m, 1));
  const g = await prisma.despesaCampo.groupBy({
    by: ["tecnicoId"], where: { empresaId, status: "APROVADA", pagamento: "PROPRIO", data: { gte: ini, lt: fim } }, _sum: { valor: true },
  });
  return Object.fromEntries(g.map((x) => [x.tecnicoId, Math.round(Number(x._sum.valor ?? 0) * 100) / 100]));
}
