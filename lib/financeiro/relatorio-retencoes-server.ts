/**
 * Retenções na fonte no servidor (lib/financeiro/relatorio-retencoes.ts): só da empresa. Uma busca para o relatório
 * (tela e Excel) e para a DRE: as faturas com retenção cuja conta a receber cai no período pela competência (a mesma
 * regra da Visão de competência: competência, senão vencimento, senão criação; sem cancelada, excluída, parcela nem
 * a conta nova de uma renegociação). Cada fatura entra uma vez (a 1ª conta dela).
 * A receita avulsa com retenção na fonte (Nova receita, #986) entra também: a conta (o lançamento, quando parcelada)
 * guarda as alíquotas e o valor da nota.
 * A parcela cancelada leva a parte dela da nota e do imposto (22/12): valem as parcelas que ficaram, na proporção.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo } from "@/lib/periodo";
import { anoBR } from "@/lib/fuso";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { faixaDaColuna, type Db } from "@/lib/financeiro/movimentos-server";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { baseRetencoes, calcularRetencoes, naProporcao, retencoesDaMedicao, retencoesNaProporcao, type Proporcao } from "@/lib/financeiro/retencoes";
import {
  diasDoPeriodo, lerAnoRetencoes, lerFiltroRetencoes, lerMesRetencoes, montarRelatorioRetencoes, type ItemRetencao, type RelatorioRetencoes,
} from "@/lib/financeiro/relatorio-retencoes";

/** Os serviços antes do desconto: sem produto, o total da fatura; com produto, só os itens de serviço */
function brutoServicos(m: { valorTotal: unknown; itens: { tipo?: string | null; valorTotal: unknown }[] }): number {
  if (!m.itens.some((i) => i.tipo === "PRODUTO")) return Number(m.valorTotal);
  return m.itens.reduce((s, i) => ((i.tipo ?? "SERVICO") === "SERVICO" ? s + Math.round(Number(i.valorTotal) * 100) : s), 0) / 100;
}

/** Quanto do lançamento parcelado ainda vale (em centavos): as parcelas não canceladas sobre todas. Sem parcelas, tudo */
function parcelasQueValem(c: { status: string; parcelas: { valor: unknown; status: string; excluidaEm: Date | null }[] }): Proporcao {
  if (c.status !== "PARCELADO") return { parte: 1, todo: 1 };
  const soma = (ps: typeof c.parcelas) => ps.reduce((s, p) => s + Math.round(Number(p.valor) * 100), 0);
  return { parte: soma(c.parcelas.filter((p) => p.status !== "CANCELADO" && !p.excluidaEm)), todo: soma(c.parcelas) };
}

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
      id: true, numero: true, status: true, parcelas: { select: { valor: true, status: true, excluidaEm: true } }, dataCompetencia: true, dataVencimento: true, criadoEm: true, categoriaId: true, centroCustoId: true,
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
  // A fatura entra uma vez, pela PRIMEIRA conta dela (a mesma regra em todo período). Antes valia a primeira conta
  // DENTRO do período: fatura com contas em meses diferentes (fatura única de contratos) entrava em cada um dos
  // meses com as retenções inteiras (caçada fiscal F-4).
  const idsFaturas = [...new Set(contas.flatMap((c) => (c.medicao ? [c.medicao.id] : [])))];
  const primeiraDaFatura = new Map<string, string>();
  if (idsFaturas.length) {
    const todas = await db.contaReceber.findMany({
      where: { empresaId, medicaoId: { in: idsFaturas }, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null, AND: [NAO_E_RENEGOCIACAO] },
      orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
      select: { id: true, medicaoId: true },
    });
    for (const t of todas) if (t.medicaoId && !primeiraDaFatura.has(t.medicaoId)) primeiraDaFatura.set(t.medicaoId, t.id);
  }
  const vistas = new Set<string>();
  const itens: ItemRetencao[] = [];
  for (const c of contas) {
    const m = c.medicao;
    if (m && (vistas.has(m.id) || primeiraDaFatura.get(m.id) !== c.id)) continue;
    const dia = diaDaReceita(c);
    if (dia < dias.de || dia > dias.ate) continue;
    if (m) vistas.add(m.id);
    // Fatura: as retenções da medição; receita avulsa: as da conta, sobre o valor da nota
    const cheias = m ? calcularRetencoes(baseRetencoes(m), retencoesDaMedicao(m))
      : c.valorBruto != null ? calcularRetencoes(Number(c.valorBruto), retencoesDaMedicao(c)) : null;
    if (!cheias?.linhas.length) continue;
    const valem = parcelasQueValem(c);
    if (!valem.parte) continue;
    const d = retencoesNaProporcao(cheias, valem);
    const brutoCheio = m ? Math.max(brutoServicos(m), cheias.bruto) : cheias.bruto;
    const bruto = d === cheias ? brutoCheio : Math.max(naProporcao(brutoCheio, valem), d.bruto);
    itens.push({
      contaId: c.id, medicaoId: m?.id ?? null, numero: m?.numero ?? c.numero, dia, clienteId: c.cliente.id, cliente: nomeExibido(c.cliente),
      categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, base: d.bruto, linhas: d.linhas, total: d.total,
      bruto, desconto: (Math.round(bruto * 100) - Math.round(d.bruto * 100)) / 100, notas: [],
    });
  }
  // As NFS-e das faturas (só da empresa): a coluna "Nota fiscal" e o filtro "Situação da nota fiscal"
  const ids = itens.flatMap((i) => (i.medicaoId ? [i.medicaoId] : []));
  if (ids.length) {
    const notas = await db.notaFiscal.findMany({
      where: { empresaId, medicaoId: { in: ids } }, select: { medicaoId: true, numero: true, status: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    });
    const porFatura = new Map<string, { numero: string | null; status: string }[]>();
    for (const n of notas) {
      if (!porFatura.has(n.medicaoId!)) porFatura.set(n.medicaoId!, []);
      porFatura.get(n.medicaoId!)!.push({ numero: n.numero, status: n.status });
    }
    for (const i of itens) if (i.medicaoId) i.notas = porFatura.get(i.medicaoId) ?? [];
  }
  return itens;
}

/** O relatório do pedido (?ano=AAAA&mes=1..12&situacao=…&cliente=…) */
export async function relatorioRetencoesDaEmpresa(
  empresaId: string, sp: { ano?: string | null; mes?: string | null; situacao?: string | null; cliente?: string | null }, agora: Date = new Date(), db: Db = prisma,
): Promise<RelatorioRetencoes> {
  const ano = lerAnoRetencoes(sp.ano, anoBR(agora));
  const mes = lerMesRetencoes(sp.mes);
  return montarRelatorioRetencoes(ano, mes, await retencoesDoPeriodo(empresaId, diasDoPeriodo(ano, mes), agora, db), lerFiltroRetencoes(sp));
}
