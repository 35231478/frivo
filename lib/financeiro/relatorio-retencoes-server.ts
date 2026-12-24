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
import { anoBR, chaveDiaCivil, periodoDiaCivil } from "@/lib/fuso";
import type { Prisma } from "@prisma/client";
import { baseDaAnalise, marcadosDaAnalise, pilulasDasContas } from "@/lib/financeiro/analise-base-server";
import type { Base } from "@/lib/relatorios/fontes";
import type { FiltroMontado } from "@/lib/relatorios/montador";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { ondeCompetenciaDaReceita, type Db } from "@/lib/financeiro/movimentos-server";
import { diaDaReceita } from "@/lib/financeiro/competencia";
import { calcularRetencoes, naProporcao, retencoesDaMedicao, retencoesNaProporcao, type Proporcao } from "@/lib/financeiro/retencoes";
import { detalharRetencoes, SELECT_ITEM_RETENCAO } from "@/lib/financeiro/retencao-por-servico";
import {
  BASE_RETENCOES, diasDoPeriodo, lerAnoRetencoes, lerFiltroRetencoes, lerMesRetencoes, montarRelatorioRetencoes, type ItemRetencao, type RelatorioRetencoes,
} from "@/lib/financeiro/relatorio-retencoes";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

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

/**
 * Pelo vencimento ou pela baixa, a nota entra uma vez, no primeiro dia: o primeiro vencimento ou o primeiro recebimento
 * da conta (ou das parcelas dela). As retenções da nota não se dividem por parcela.
 */
type ContaDatada = { dataVencimento: Date | null; dataRecebimento: Date | null; recebimentos: { data: Date }[] };
function diaPelaBase(c: ContaDatada & { status: string; parcelas: (ContaDatada & { status: string; excluidaEm: Date | null })[] }, base: Base): string | null {
  const contas: ContaDatada[] = c.status === "PARCELADO" ? c.parcelas.filter((p) => p.status !== "CANCELADO" && !p.excluidaEm) : [c];
  const datas = contas.flatMap((x) => (base === "vencimento" ? [x.dataVencimento] : x.recebimentos.length ? x.recebimentos.map((r) => r.data) : [x.dataRecebimento]));
  return datas.filter((d): d is Date => !!d).map((d) => chaveDiaCivil(d)).sort()[0] ?? null;
}
function ondePelaBase(base: Base, dias: { de: string; ate: string }): Prisma.ContaReceberWhereInput {
  const faixa = periodoDiaCivil(dias.de, dias.ate)!;
  const conta: Prisma.ContaReceberWhereInput = base === "vencimento" ? { dataVencimento: faixa } : { OR: [{ dataRecebimento: faixa }, { recebimentos: { some: { estornadoEm: null, data: faixa } } }] };
  return { OR: [conta, { parcelas: { some: conta } }] };
}
const DATAS = { dataVencimento: true, dataRecebimento: true, recebimentos: { where: { estornadoEm: null }, select: { data: true } } } as const;

/** Sem `base`, a competência (a data da DRE) */
export async function retencoesDoPeriodo(empresaId: string, dias: { de: string; ate: string }, agora: Date = new Date(), db: Db = prisma, base: Base = "competencia"): Promise<ItemRetencao[]> {
  const contas = await db.contaReceber.findMany({
    where: {
      empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
      AND: [NAO_E_RENEGOCIACAO, {
        OR: [
          { medicao: { empresaId, valorRetencoes: { gt: 0 } } },
          // Receita avulsa: sem fatura, com a retenção na própria conta
          { medicaoId: null, valorRetencoes: { gt: 0 }, valorBruto: { not: null } },
        ],
      }, base === "competencia" ? ondeCompetenciaDaReceita(lerPeriodo(dias, agora)) : ondePelaBase(base, dias)],
    },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      id: true, numero: true, status: true, parcelas: { select: { valor: true, status: true, excluidaEm: true, ...DATAS } }, dataCompetencia: true, ...DATAS, criadoEm: true, refAno: true, refMes: true, categoriaId: true, centroCustoId: true,
      valorBruto: true, retIssAliquota: true, retIrAliquota: true, retPisAliquota: true, retCofinsAliquota: true, retCsllAliquota: true, retInssAliquota: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true } },
      medicao: {
        select: {
          id: true, numero: true, valorTotal: true, valorLiquido: true, valorRetencoes: true,
          retIssAliquota: true, retIrAliquota: true, retPisAliquota: true, retCofinsAliquota: true, retCsllAliquota: true, retInssAliquota: true,
          itens: { orderBy: { ordem: "asc" }, select: SELECT_ITEM_RETENCAO },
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
    const dia = base === "competencia" ? diaDaReceita(c) : diaPelaBase(c, base);
    if (!dia || dia < dias.de || dia > dias.ate) continue;
    if (m) vistas.add(m.id);
    // Fatura: as retenções da medição; receita avulsa: as da conta, sobre o valor da nota
    const cheias = m ? detalharRetencoes(m)
      : c.valorBruto != null ? calcularRetencoes(Number(c.valorBruto), retencoesDaMedicao(c)) : null;
    if (!cheias?.linhas.length) continue;
    const valem = parcelasQueValem(c);
    if (!valem.parte) continue;
    const d = retencoesNaProporcao(cheias, valem);
    const brutoCheio = m ? Math.max(brutoServicos(m), cheias.bruto) : cheias.bruto;
    const bruto = d === cheias ? brutoCheio : Math.max(naProporcao(brutoCheio, valem), d.bruto);
    itens.push({
      contaId: c.id, medicaoId: m?.id ?? null, numero: m?.numero ?? c.numero, dia, clienteId: c.cliente?.id ?? "", cliente: nomeDoCliente(c.cliente),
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

/** A parte marcada de uma nota com rateio: cada valor dividido e o total refeito pela soma */
function parteDaNota(i: ItemRetencao, parte: (v: number) => number): ItemRetencao | null {
  const bruto = parte(i.bruto ?? i.base), base = parte(i.base);
  const linhas = i.linhas.map((l) => ({ ...l, valor: parte(l.valor) })), total = linhas.reduce((s, l) => s + Math.round(l.valor * 100), 0) / 100;
  return total > 0 ? { ...i, bruto, base, linhas, total, desconto: (Math.round(bruto * 100) - Math.round(base * 100)) / 100 } : null;
}

/** O relatório do pedido (?ano=AAAA&mes=1..12&situacao=…&cliente=…&base=…&f_categoria=…) */
export async function relatorioRetencoesDaEmpresa(
  empresaId: string, sp: Record<string, string | undefined>, agora: Date = new Date(), db: Db = prisma,
): Promise<RelatorioRetencoes & { base: Base; filtros: FiltroMontado[] }> {
  const ano = lerAnoRetencoes(sp.ano, anoBR(agora));
  const mes = lerMesRetencoes(sp.mes);
  const base = baseDaAnalise(sp, BASE_RETENCOES);
  const itens = await retencoesDoPeriodo(empresaId, diasDoPeriodo(ano, mes), agora, db, base);
  // O cliente já tem o filtro próprio nesta tela
  const { partes, filtros } = await pilulasDasContas(empresaId, itens.map((i) => i.contaId), marcadosDaAnalise(sp), ["origem", "categoria", "centro", "conta"]);
  const visiveis = itens.flatMap((i) => { const parte = partes.get(i.contaId); return (parte && parteDaNota(i, parte)) || []; });
  return { ...montarRelatorioRetencoes(ano, mes, visiveis, lerFiltroRetencoes(sp)), base, filtros };
}
