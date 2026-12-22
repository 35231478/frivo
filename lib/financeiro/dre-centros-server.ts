/**
 * DRE por centro de custo no servidor (lib/financeiro/dre-centros.ts): só da empresa. Os valores são os da DRE de
 * competência (as linhas da Visão de competência do período e as retenções na fonte das faturas), cada um dividido
 * pelo rateio da conta de onde veio.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo, periodoTela, type Periodo, type PeriodoTela } from "@/lib/periodo";
import type { ParamsUrl } from "@/lib/listagem";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { categoriasDeRetencao, movimentosDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { dividirPeloRateio, montarDreCentros, type DreCentros } from "@/lib/financeiro/dre-centros";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";

export interface DreCentrosDaEmpresa extends DreCentros {
  periodo: PeriodoTela;
  /** Quantas contas entraram divididas pelo rateio (a legenda da tela) */
  comRateio: number;
}

type LinhaRateioDb = {
  categoriaId: string;
  valor: unknown;
  percentual: unknown;
  centros: { centroCustoId: string; valor: unknown; percentual: unknown }[];
};

const paraLinhas = (rs: LinhaRateioDb[]): LinhaRateio[] => rs.map((r) => ({
  categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual),
  centros: r.centros.map((c) => ({ centroCustoId: c.centroCustoId, valor: Number(c.valor), percentual: Number(c.percentual) })),
}));

const SELECT_RATEIO = {
  categoriaId: true, valor: true, percentual: true, ordem: true,
  centros: { orderBy: { id: "asc" as const }, select: { centroCustoId: true, valor: true, percentual: true } },
};

/** Os rateios das contas, por conta (a ordem da tela: os centavos que sobram vão para a primeira linha) */
async function rateiosDasContas(empresaId: string, receber: string[], pagar: string[], db: Db) {
  const [rs, ps] = await Promise.all([
    receber.length
      ? db.contaReceberRateio.findMany({ where: { empresaId, contaReceberId: { in: receber } }, orderBy: [{ ordem: "asc" }, { id: "asc" }], select: { contaReceberId: true, ...SELECT_RATEIO } })
      : Promise.resolve([]),
    pagar.length
      ? db.contaPagarRateio.findMany({ where: { empresaId, contaPagarId: { in: pagar } }, orderBy: [{ ordem: "asc" }, { id: "asc" }], select: { contaPagarId: true, ...SELECT_RATEIO } })
      : Promise.resolve([]),
  ]);
  const agrupar = <T extends LinhaRateioDb>(xs: T[], chave: (x: T) => string) => {
    const m = new Map<string, LinhaRateioDb[]>();
    for (const x of xs) { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); }
    return new Map([...m].map(([k, v]) => [k, paraLinhas(v)]));
  };
  return { receber: agrupar(rs, (x) => x.contaReceberId), pagar: agrupar(ps, (x) => x.contaPagarId) };
}

/** Os movimentos da DRE do período, já divididos pelo rateio das contas */
/**
 * Cada movimento leva a origem (a conta, a descrição, o cliente ou fornecedor e o valor antes do rateio), que a lista
 * dos Lançamentos por categoria e centro de custo mostra; a DRE e a Análise só somam os valores.
 */
export async function movimentosPorCentro(empresaId: string, periodo: Periodo, agora: Date, db: Db = prisma): Promise<{ movimentos: MovimentoComOrigem[]; comRateio: number }> {
  const dias = { de: periodo.dias?.de ?? "2000-01-01", ate: periodo.dias?.ate ?? "2100-12-31" };
  const [c, retencoes] = await Promise.all([competenciaDaEmpresa(empresaId, dias, agora, db), retencoesDoPeriodo(empresaId, dias, agora, db)]);
  const receber = new Set<string>(), pagar = new Set<string>();
  for (const l of c.todas) (l.lista === "receber" ? receber : pagar).add(l.contaId);
  for (const r of retencoes) receber.add(r.contaId);
  const rateios = await rateiosDasContas(empresaId, [...receber], [...pagar], db);

  const movimentos: MovimentoComOrigem[] = [];
  const divididas = new Set<string>();
  for (const l of c.todas) {
    const linhas = (l.lista === "receber" ? rateios.receber : rateios.pagar).get(l.contaId);
    if (linhas && linhas.length >= 2) divididas.add(`${l.lista}:${l.contaId}`);
    const origem = { lista: l.lista, contaId: l.contaId, numero: l.numero, descricao: l.descricao, nome: l.nome, href: l.href, valorConta: l.valor };
    movimentos.push(...dividirPeloRateio({ tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId, origem } as MovimentoComOrigem, linhas));
  }
  for (const r of retencoes) {
    const linhas = rateios.receber.get(r.contaId);
    for (const m of movimentosDeRetencao([r])) {
      const origem = {
        lista: "receber" as const, contaId: r.contaId, numero: r.numero, nome: r.cliente, href: hrefContaReceber(r.contaId), valorConta: m.valor,
        descricao: m.tipo === "ENTRADA" ? `Retenções somadas à receita da nota ${r.numero}` : `Retido na nota ${r.numero}`,
      };
      movimentos.push(...dividirPeloRateio({ ...m, origem } as MovimentoComOrigem, linhas, true));
    }
  }
  return { movimentos, comRateio: divididas.size };
}

export async function dreCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<DreCentrosDaEmpresa> {
  const periodo = lerPeriodo(sp, agora);
  const [{ movimentos, comRateio }, categorias, centros] = await Promise.all([
    movimentosPorCentro(empresaId, periodo, agora, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const dre = montarDreCentros({ movimentos, categorias: [...categorias, ...categoriasDeRetencao()], centros });
  return { ...dre, periodo: periodoTela(periodo), comRateio };
}
