/**
 * Retenções na fonte no servidor (lib/financeiro/relatorio-retencoes.ts): só da empresa. Uma busca para o relatório
 * (tela e Excel) e para a DRE: as faturas com retenção cuja conta a receber cai no período pela competência (a mesma
 * regra da Visão de competência: competência, senão vencimento, senão criação; sem cancelada, excluída, parcela nem
 * a conta nova de uma renegociação). Cada fatura entra uma vez (a 1ª conta dela).
 * A receita avulsa com retenção na fonte (Nova receita, #986) entra também: a conta (o lançamento, quando parcelada)
 * guarda as alíquotas e o valor da nota.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo } from "@/lib/periodo";
import { anoBR } from "@/lib/fuso";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { baseRetencoes, calcularRetencoes, retencoesDaMedicao } from "@/lib/financeiro/retencoes";
import {
  diasDoPeriodo, lerAnoRetencoes, lerMesRetencoes, montarRelatorioRetencoes, type ItemRetencao, type RelatorioRetencoes,
} from "@/lib/financeiro/relatorio-retencoes";

export async function retencoesDoPeriodo(empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma): Promise<ItemRetencao[]> {
  const faixa = faixaDaColuna(lerPeriodo(dias, agora));
  const contas = await db.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
      AND: [NAO_E_RENEGOCIACAO, {
        OR: [
          { medicao: { empresaId, valorRetencoes: { gt: 0 } } },
          // Receita avulsa: sem fatura, com a retenção na própria conta
          { medicaoId: null, valorRetencoes: { gt: 0 }, valorBruto: { not: null } },
        ],
      }, { OR: [
        faixa("dataCompetencia"),
        { AND: [{ dataCompetencia: null }, faixa("dataVencimento")] },
        { AND: [{ dataCompetencia: null }, { dataVencimento: null }, faixa("criadoEm")] },
      ] }],
    },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      id: true, numero: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, categoriaId: true, centroCustoId: true,
      valorBruto: true, retIssAliquota: true, retIrAliquota: true, retPisAliquota: true, retCofinsAliquota: true, retCsllAliquota: true, retInssAliquota: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      medicao: {
        select: {
          id: true, numero: true, valorTotal: true, valorLiquido: true, valorRetencoes: true,
          retIssAliquota: true, retIrAliquota: true, retPisAliquota: true, retCofinsAliquota: true, retCsllAliquota: true, retInssAliquota: true,
          itens: { select: { tipo: true, valorTotal: true } },
        },
      },
    },
  });
  const vistas = new Set<string>();
  const itens: ItemRetencao[] = [];
  for (const c of contas) {
    const m = c.medicao;
    if (m && vistas.has(m.id)) continue;
    const dia = diaDaReceita(c);
    if (dia < dias.de || dia > dias.ate) continue;
    if (m) vistas.add(m.id);
    // Fatura: as retenções da medição; receita avulsa: as da conta, sobre o valor da nota
    const d = m ? calcularRetencoes(baseRetencoes(m), retencoesDaMedicao(m))
      : c.valorBruto != null ? calcularRetencoes(Number(c.valorBruto), retencoesDaMedicao(c)) : null;
    if (!d?.linhas.length) continue;
    itens.push({
      contaId: c.id, medicaoId: m?.id ?? null, numero: m?.numero ?? c.numero, dia, clienteId: c.cliente.id, cliente: c.cliente.nomeFantasia ?? c.cliente.nome,
      categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, base: d.bruto, linhas: d.linhas, total: d.total,
    });
  }
  return itens;
}

/** O relatório do pedido (?ano=AAAA&mes=1..12) */
export async function relatorioRetencoesDaEmpresa(
  empresaId: string, sp: { ano?: string | null; mes?: string | null }, agora: Date = new Date(), db: Db = prisma,
): Promise<RelatorioRetencoes> {
  const ano = lerAnoRetencoes(sp.ano, anoBR(agora));
  const mes = lerMesRetencoes(sp.mes);
  return montarRelatorioRetencoes(ano, mes, await retencoesDoPeriodo(empresaId, diasDoPeriodo(ano, mes), agora, db));
}
