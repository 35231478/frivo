/**
 * Fluxo de caixa no servidor, só da empresa. Aba Realizado (auditoria 05/12, D6): os movimentos do período, da mesma
 * busca do saldo das contas (lib/financeiro/movimentos-server), pelas regras puras de lib/financeiro/movimentos. Aba
 * Previsto (R6): as contas a pagar em aberto pelo vencimento. O período é o da casa (lib/periodo): a coluna pode ter
 * só o dia (meia-noite UTC) ou o instante, e os dois caem no dia de Brasília.
 */
import { prisma } from "@/lib/prisma";
import { montarAPagarPrevisto, montarRealizado, STATUS_PAGAR_EM_ABERTO, type APagarPrevisto, type Realizado } from "@/lib/financeiro/fluxo-caixa";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { FORNECEDOR_DA_CONTA, faixaDaColuna, fontesDoRealizado, type Db, type PeriodoDias } from "@/lib/financeiro/movimentos-server";

/**
 * Aba Previsto (R6): as contas a pagar em aberto com vencimento no período, só da empresa, pelo que falta pagar (o
 * saldo da conta, o mesmo da ficha). Cancelada e paga ficam fora. O total soma a lista devolvida.
 */
export async function aPagarPrevistoNoPeriodo(empresaId: string, periodo: PeriodoDias, db: Db = prisma): Promise<APagarPrevisto> {
  const naFaixa = faixaDaColuna(periodo);
  const contas = await db.contaPagar.findMany({
    where: { empresaId, status: { in: [...STATUS_PAGAR_EM_ABERTO] }, saldoRestante: { gt: 0 }, dataVencimento: { not: null }, ...naFaixa("dataVencimento") },
    select: { id: true, numero: true, descricao: true, valorTotal: true, saldoRestante: true, status: true, dataVencimento: true, ...FORNECEDOR_DA_CONTA },
  });
  return montarAPagarPrevisto(contas.map((c) => ({ ...c, nome: fornecedorDaConta(c).nome })), periodo.dias);
}

/** Entradas e saídas do período pela data do dinheiro, com o saldo (os totais somam a lista devolvida) */
export async function realizadoNoPeriodo(empresaId: string, periodo: PeriodoDias, db: Db = prisma): Promise<Realizado> {
  return montarRealizado(await fontesDoRealizado(empresaId, periodo, db), periodo.dias);
}
