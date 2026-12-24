/**
 * DRE por centro de custo no servidor (lib/financeiro/dre-centros.ts): só da empresa. Os valores são os da DRE de
 * competência (as linhas da Visão de competência do período e as retenções na fonte das faturas), cada um dividido
 * pelo rateio da conta de onde veio.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo, periodoTela, type Periodo, type PeriodoTela } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { competenciaDaEmpresa } from "@/lib/financeiro/competencia-server";
import { movimentosDePerda, type PerdaDaConta } from "@/lib/financeiro/perdas-dre";
import { perdasDoPeriodo } from "@/lib/financeiro/perdas-dre-server";
import { posicoesNoRateio } from "@/lib/financeiro/rateio-posicao-server";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { estruturaDaDre } from "@/lib/financeiro/dre-config-server";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { retencoesDoPeriodo } from "@/lib/financeiro/relatorio-retencoes-server";
import { movimentosDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import type { BaseDre, MovimentoDre } from "@/lib/financeiro/dre";
import { PILULAS_DRE, SEM_FILTRO_DRE, TITULO_PILULA_DRE, filtrarMovimentosDre, opcoesDaDre, type PilulaDre } from "@/lib/financeiro/dre-filtros";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { foraDosTotais } from "@/lib/financeiro/extrato";
import { contaDaLinha } from "@/lib/financeiro/extrato-acoes";
import { marcadosDaUrl, marcarOpcoes, type FiltroMontado } from "@/lib/relatorios/montador";
import { dividirPeloRateio, montarDreCentros, regimeDaUrl, type DreCentros } from "@/lib/financeiro/dre-centros";
import { origemDaLinhaDoExtrato, type MovimentoComOrigem, type OrigemLancamento } from "@/lib/financeiro/centros-lancamentos";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";

export interface DreCentrosDaEmpresa extends DreCentros {
  periodo: PeriodoTela;
  /** Quantas contas entraram divididas pelo rateio (a legenda da tela) */
  comRateio: number;
  /** Pela competência (a DRE) ou pelo caixa (a Visão de caixa) */
  base: BaseDre;
  filtros: FiltroMontado[];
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
export interface MovimentoDaConta { m: MovimentoDre; conta: { lista: "receber" | "pagar"; id: string } | null; soCentros?: boolean; /** O valor é uma baixa ("r-id", "p-id") ou a perda: onde ele começa na conta */ baixa?: string; perda?: boolean }

/**
 * A fonte ÚNICA da DRE, da Visão de caixa, do filtro de centro de custo e da DRE por centro: cada valor dividido pelo
 * rateio da conta de onde veio (categoria e centro de cada linha do rateio). Assim o Total da DRE por centro fecha com a
 * DRE, e a DRE filtrada por um centro mostra a parte do rateio desse centro.
 */
export async function dividirPelosRateios(empresaId: string, itens: readonly MovimentoDaConta[], db: Db = prisma): Promise<{ movimentos: MovimentoDre[]; comRateio: number }> {
  const receber = new Set<string>(), pagar = new Set<string>();
  for (const i of itens) if (i.conta) (i.conta.lista === "receber" ? receber : pagar).add(i.conta.id);
  const rateios = await rateiosDasContas(empresaId, [...receber], [...pagar], db);
  const temRateioNaConta = (c: MovimentoDaConta["conta"]) => !!c && (rateios[c.lista].get(c.id)?.length ?? 0) >= 2;
  const posicoes = await posicoesNoRateio(empresaId, itens.flatMap((i) => ((i.baixa || i.perda) && temRateioNaConta(i.conta) ? [i.conta!] : [])), db);
  const movimentos: MovimentoDre[] = [];
  const divididas = new Set<string>();
  for (const i of itens) {
    const linhas = i.conta ? (i.conta.lista === "receber" ? rateios.receber : rateios.pagar).get(i.conta.id) : undefined;
    if (linhas && linhas.length >= 2 && !i.soCentros) divididas.add(`${i.conta!.lista}:${i.conta!.id}`);
    movimentos.push(...dividirPeloRateio(i.m, linhas, i.soCentros, i.baixa ? posicoes.daBaixa(i.baixa) : i.perda ? posicoes.daPerda(i.conta!, Number(i.m.valor)) : 0));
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
        tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId,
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
    ...perdas.flatMap((p) => movimentosDePerda([p]).map((m) => ({ m: { ...m, origem: origemDaPerda(p) } as MovimentoComOrigem, conta: { lista: "receber" as const, id: p.contaId }, soCentros: true, perda: true }))),
  ];
  return dividirPelosRateios(empresaId, itens, db);
}

/** Os valores da Visão de caixa dos dias (o realizado do extrato, sem transferência nem saldo inicial), divididos pelo rateio */
export async function movimentosDoCaixa(empresaId: string, faixa: { de: string; ate: string }, agora: Date, db: Db = prisma) {
  // Todas as contas, também as inativadas depois: o recebido numa conta encerrada continua sendo receita daquele mês
  // (como na DRE de competência e na Análise de pagamentos e recebimentos; caçada de relatórios RL2-1)
  const e = await extratoDaEmpresa(empresaId, faixa, agora, db);
  const itens = e.linhas.filter((l) => l.realizada && l.movimentaSaldo && !foraDosTotais(l))
    .map((l) => ({ m: { tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, origem: origemDaLinhaDoExtrato(l) } as MovimentoComOrigem, conta: contaDaLinha(l), baixa: l.id }));
  return dividirPelosRateios(empresaId, itens, db);
}

/** Os movimentos da DRE do período, já divididos pelo rateio das contas */
export async function movimentosPorCentro(empresaId: string, periodo: Periodo, agora: Date, db: Db = prisma): Promise<{ movimentos: MovimentoComOrigem[]; comRateio: number }> {
  const dias = { de: periodo.dias?.de ?? "2000-01-01", ate: periodo.dias?.ate ?? "2100-12-31" };
  // dividirPeloRateio copia o movimento em cada parte: a origem vai junto
  return movimentosCompetencia(empresaId, dias, agora, db) as Promise<{ movimentos: MovimentoComOrigem[]; comRateio: number }>;
}

/** O período inteiro da URL (sem fim, até onde houver lançamento) e o regime: a competência ou o caixa */
export async function dreCentrosDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<DreCentrosDaEmpresa> {
  const periodo = lerPeriodo(sp, agora), base = regimeDaUrl(um(sp.regime));
  const dias = { de: periodo.dias?.de ?? "2000-01-01", ate: periodo.dias?.ate ?? "2100-12-31" };
  const [{ movimentos, comRateio }, estrutura, centros] = await Promise.all([
    base === "caixa" ? movimentosDoCaixa(empresaId, dias, agora, db) : movimentosPorCentro(empresaId, periodo, agora, db),
    categoriasDaEmpresa(empresaId, db).then((plano) => estruturaDaDre(empresaId, base, plano, db)),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  const opcoes = opcoesDaDre(movimentos as MovimentoComOrigem[], estrutura.categorias, centros, estrutura.itens);
  const pedidos = marcadosDaUrl(Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, um(v)])));
  const filtros: FiltroMontado[] = PILULAS_DRE.map((p) => ({ id: p, titulo: TITULO_PILULA_DRE[p], ...marcarOpcoes(opcoes[p], pedidos[p]) })).filter((f) => f.opcoes.length > 1 || f.marcados);
  const marcado = (p: PilulaDre) => filtros.find((f) => f.id === p)?.marcados ?? null;
  const visiveis = filtrarMovimentosDre(movimentos as MovimentoComOrigem[], { ...SEM_FILTRO_DRE, grupos: marcado("grupos"), centros: marcado("centros"), pessoas: marcado("pessoas") }, estrutura.categorias, estrutura.itens);
  const dre = montarDreCentros({ movimentos: visiveis, ...estrutura, centros });
  return { ...dre, base, filtros, periodo: periodoTela(periodo), comRateio };
}
