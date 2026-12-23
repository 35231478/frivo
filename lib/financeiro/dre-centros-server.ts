/**
 * DRE por centro de custo no servidor (lib/financeiro/dre-centros.ts): só da empresa. Os valores são os da DRE de
 * competência (as linhas da Visão de competência do período e as retenções na fonte das faturas), cada um dividido
 * pelo rateio da conta de onde veio.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo, periodoTela, type Periodo, type PeriodoTela } from "@/lib/periodo";
import type { ParamsUrl } from "@/lib/listagem";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { categoriasDePerda, movimentosDePerda, type PerdaDaConta } from "@/lib/financeiro/perdas-dre";
import { perdasDoPeriodo } from "@/lib/financeiro/perdas-dre-server";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { gruposDreDaEmpresa } from "@/lib/financeiro/grupos-dre-server";
import { categoriasDosGruposDre } from "@/lib/financeiro/grupos-dre";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { categoriasDeRetencao, movimentosDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import { categoriasDeEncargo } from "@/lib/financeiro/encargos-baixa";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import type { MovimentoDre } from "@/lib/financeiro/dre";
import { dividirPeloRateio, montarDreCentros, type DreCentros } from "@/lib/financeiro/dre-centros";
import type { MovimentoComOrigem, OrigemLancamento } from "@/lib/financeiro/centros-lancamentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";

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

/** Um valor da DRE e a conta de onde veio (para achar o rateio); `soCentros`: retenção, divide só pelos centros */
export interface MovimentoDaConta { m: MovimentoDre; conta: { lista: "receber" | "pagar"; id: string } | null; soCentros?: boolean }

/**
 * A fonte ÚNICA da DRE, da Visão de caixa, do filtro de centro de custo e da DRE por centro: cada valor dividido pelo
 * rateio da conta de onde veio (categoria e centro de cada linha do rateio). Assim o Total da DRE por centro fecha com a
 * DRE, e a DRE filtrada por um centro mostra a parte do rateio desse centro.
 */
export async function dividirPelosRateios(empresaId: string, itens: readonly MovimentoDaConta[], db: Db = prisma): Promise<{ movimentos: MovimentoDre[]; comRateio: number }> {
  const receber = new Set<string>(), pagar = new Set<string>();
  for (const i of itens) if (i.conta) (i.conta.lista === "receber" ? receber : pagar).add(i.conta.id);
  const rateios = await rateiosDasContas(empresaId, [...receber], [...pagar], db);
  const movimentos: MovimentoDre[] = [];
  const divididas = new Set<string>();
  for (const i of itens) {
    const linhas = i.conta ? (i.conta.lista === "receber" ? rateios.receber : rateios.pagar).get(i.conta.id) : undefined;
    if (linhas && linhas.length >= 2 && !i.soCentros) divididas.add(`${i.conta!.lista}:${i.conta!.id}`);
    movimentos.push(...dividirPeloRateio(i.m, linhas, i.soCentros));
  }
  return { movimentos, comRateio: divididas.size };
}

const origemDaPerda = (p: PerdaDaConta): OrigemLancamento => ({
  lista: "receber", contaId: p.contaId, numero: p.numero ?? "", descricao: `Perda: ${p.descricao ?? ""}`, nome: p.cliente ?? "", href: hrefContaReceber(p.contaId), valorConta: p.valor,
});

/** Os valores da DRE de competência dos dias (as linhas da Visão de competência e as retenções), divididos pelo rateio */
export async function movimentosCompetencia(empresaId: string, dias: { de: string; ate: string }, agora: Date, db: Db = prisma) {
  const [c, retencoes, perdas] = await Promise.all([
    competenciaDaEmpresa(empresaId, dias, agora, db), retencoesDoPeriodo(empresaId, dias, agora, db), perdasDoPeriodo(empresaId, dias, db),
  ]);
  const itens: MovimentoDaConta[] = [
    // Cada movimento leva a origem (a conta, a descrição, o cliente ou fornecedor e o valor antes do rateio), que os
    // Lançamentos por categoria e centro de custo mostram; a DRE só soma os valores
    ...c.todas.map((l) => ({
      m: {
        tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId,
        origem: { lista: l.lista, contaId: l.contaId, numero: l.numero, descricao: l.descricao, nome: l.nome, href: l.href, valorConta: l.valor },
      } as MovimentoComOrigem,
      conta: { lista: l.lista, id: l.contaId },
      // O encargo da baixa tem a categoria padrão dele: do rateio da conta, só os centros
      soCentros: !!l.encargo,
    })),
    ...retencoes.flatMap((r) => movimentosDeRetencao([r]).map((m) => ({
      m: {
        ...m,
        origem: {
          lista: "receber" as const, contaId: r.contaId, numero: r.numero, nome: r.cliente, href: hrefContaReceber(r.contaId), valorConta: m.valor,
          descricao: m.tipo === "ENTRADA" ? `Retenções somadas à receita da nota ${r.numero}` : `Retido na nota ${r.numero}`,
        },
      } as MovimentoComOrigem,
      conta: { lista: "receber" as const, id: r.contaId }, soCentros: true,
    }))),
    // D-13: a perda, como despesa em linha própria, dividida pelos centros da conta (a categoria é a da perda)
    ...perdas.flatMap((p) => movimentosDePerda([p]).map((m) => ({ m: { ...m, origem: origemDaPerda(p) } as MovimentoComOrigem, conta: { lista: "receber" as const, id: p.contaId }, soCentros: true }))),
  ];
  return dividirPelosRateios(empresaId, itens, db);
}

/** Os movimentos da DRE do período, já divididos pelo rateio das contas */
export async function movimentosPorCentro(empresaId: string, periodo: Periodo, agora: Date, db: Db = prisma): Promise<{ movimentos: MovimentoComOrigem[]; comRateio: number }> {
  const dias = { de: periodo.dias?.de ?? "2000-01-01", ate: periodo.dias?.ate ?? "2100-12-31" };
  // dividirPeloRateio copia o movimento em cada parte: a origem vai junto
  return movimentosCompetencia(empresaId, dias, agora, db) as Promise<{ movimentos: MovimentoComOrigem[]; comRateio: number }>;
}

export async function dreCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<DreCentrosDaEmpresa> {
  const periodo = lerPeriodo(sp, agora);
  const [{ movimentos, comRateio }, categorias, centros, gruposDre] = await Promise.all([
    movimentosPorCentro(empresaId, periodo, agora, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    gruposDreDaEmpresa(empresaId, db),
  ]);
  const dre = montarDreCentros({ movimentos, categorias: [...categorias, ...categoriasDosGruposDre(gruposDre), ...categoriasDeRetencao(), ...categoriasDePerda(), ...categoriasDeEncargo()], centros });
  return { ...dre, periodo: periodoTela(periodo), comRateio };
}
