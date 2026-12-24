/**
 * O relatório DRE Gerencial e a Visão de caixa como a tela e o Exportar mostram: os movimentos do ano (os mesmos da DRE,
 * lib/financeiro/dre-server), com os filtros e a periodicidade de lib/financeiro/dre-filtros. Sempre só da empresa.
 */
import { prisma } from "@/lib/prisma";
import { anoBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";
import { montarDreColunas, type BaseDre, type LinhaEstruturaDre, type ValoresDre } from "@/lib/financeiro/dre";
import { lerAnoDre, movimentosDoAno } from "@/lib/financeiro/dre-server";
import {
  colunaDoDia, colunasDoAno, filtrarMovimentosDre, filtrosDreDaUrl, movimentosDaCelula, opcoesDaDre, ordensDreDaUrl, periodicidadeDaUrl, porDaUrl,
  type ColunaPeriodo, type OpcoesFiltroDre, type ParamsDre,
} from "@/lib/financeiro/dre-filtros";
import { hrefRelacaoContas } from "@/lib/financeiro/relacao-contas";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import { dividirPelosRateios } from "@/lib/financeiro/dre-centros-server";
import { contasPorVencimento } from "@/lib/financeiro/origem-contas-server";
import { estruturaDaDre } from "@/lib/financeiro/dre-config-server";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolhaDosCentros } from "@/lib/financeiro/sigilo-folha";
import { montarLancamentosDoValor, type LancamentosDoValor } from "@/lib/relatorios/lancamentos-valor";
import { filtrosDaDreEmTexto } from "@/lib/financeiro/dre-exportar";
import type { Db } from "@/lib/financeiro/movimentos-server";

export interface OpcoesDre {
  /** Quem pede não tem a permissão Folha: a folha entra somada, sem o nome do colaborador */
  semFolha?: boolean;
}

export interface RelatorioDre {
  base: BaseDre;
  /** Na DRE do ano, o total de cada linha no ano anterior, com os mesmos filtros (a análise horizontal do Total) */
  anoAnterior?: Record<string, number>;
  params: ParamsDre;
  colunas: ColunaPeriodo[];
  linhas: LinhaEstruturaDre[];
  receitaBruta: ValoresDre;
  quantidade: number;
  opcoes: OpcoesFiltroDre;
}

async function fonte(empresaId: string, base: BaseDre, sp: ParamsUrl, o: OpcoesDre, agora: Date, db: Db) {
  const params: ParamsDre = {
    ano: lerAnoDre(um(sp.ano), anoBR(agora)), periodicidade: periodicidadeDaUrl(um(sp.periodicidade)), por: porDaUrl(base, um(sp.filtro)), ...filtrosDreDaUrl(sp), ...ordensDreDaUrl(sp),
  };
  const { ano, por } = params;
  const [doAno, estrutura, centros, folha] = await Promise.all([
    por === "vencimento"
      ? contasPorVencimento(empresaId, { de: `${ano}-01-01`, ate: `${ano}-12-31` }, db).then(async (itens) => (await dividirPelosRateios(empresaId, itens, db)).movimentos)
      : movimentosDoAno(empresaId, por === "baixa" ? "caixa" : "competencia", ano, agora, db),
    categoriasDaEmpresa(empresaId, db).then((plano) => estruturaDaDre(empresaId, base, plano, db)),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    folhaOculta(empresaId, o.semFolha, db),
  ]);
  const movimentos = juntarFolhaPorColuna(doAno as MovimentoComOrigem[], folha, params);
  const { itens, categorias } = estrutura;
  return { params, centros, itens, categorias, movimentos, filtrados: filtrarMovimentosDre(movimentos, params, categorias, itens) };
}

/**
 * O total de cada linha no ano anterior. O ano que ainda corre compara com os mesmos meses (até o último período com
 * lançamento): janeiro contra janeiro, não contra o ano inteiro. O ano encerrado compara com o ano inteiro.
 */
function totaisDoAnoAnterior(f: Awaited<ReturnType<typeof fonte>>, ateMes: string): Record<string, number> {
  const { linhas } = montarDreColunas({
    colunas: 1, movimentos: f.filtrados.filter((m) => m.dia.slice(5, 7) <= ateMes), categorias: f.categorias, itens: f.itens, coluna: () => 0,
  });
  return Object.fromEntries(linhas.flatMap((l) => (l.tipo === "resultado" ? [l] : [l.secao, ...l.secao.grupos.flatMap((g) => [g, ...g.categorias])])).map((l) => [l.id, l.valores[0]]));
}

/** A folha somada dentro de cada coluna: somada no ano inteiro, cairia toda no último mês */
function juntarFolhaPorColuna(movimentos: MovimentoComOrigem[], folha: ReadonlySet<string>, p: ParamsDre): MovimentoComOrigem[] {
  if (!folha.size) return movimentos;
  const porMes = new Map<string, MovimentoComOrigem[]>();
  for (const m of movimentos) { const k = m.dia.slice(0, 7); if (!porMes.has(k)) porMes.set(k, []); porMes.get(k)!.push(m); }
  return [...porMes.values()].flatMap((ms) => juntarFolhaDosCentros(ms, folha)).filter((m) => m.dia.startsWith(`${p.ano}-`));
}

export async function relatorioDreDaEmpresa(empresaId: string, base: BaseDre, sp: ParamsUrl, o: OpcoesDre = {}, agora: Date = new Date(), db: Db = prisma): Promise<RelatorioDre> {
  const [f, la] = await Promise.all([
    fonte(empresaId, base, sp, o, agora, db),
    um(sp.mes) ? null : fonte(empresaId, base, { ...sp, ano: String(lerAnoDre(um(sp.ano), anoBR(agora)) - 1) }, o, agora, db),
  ]);
  const { ano, periodicidade } = f.params;
  const todas = colunasDoAno(ano, periodicidade);
  // Só os períodos com movimento, e o total no fim
  const comMovimento = new Set(f.filtrados.flatMap((m) => colunaDoDia(m.dia, ano, periodicidade) ?? []));
  const indices = todas.map((_, i) => i).filter((i) => comMovimento.has(i));
  if (f.params.ordemMes === "za") indices.reverse();
  const posicao = new Map(indices.map((i, k) => [i, k]));
  const montar = (movimentos: MovimentoComOrigem[]) => montarDreColunas({
    colunas: indices.length, movimentos, categorias: f.categorias, itens: f.itens,
    coluna: (m) => posicao.get(colunaDoDia(m.dia, ano, periodicidade) ?? -1) ?? null,
  });
  const dre = montar(f.filtrados);
  const { linhas, categorias } = f.params;
  if (linhas || categorias) {
    // A análise vertical continua sobre a receita bruta do período, mesmo com ela fora da tabela
    dre.receitaBruta = montar(filtrarMovimentosDre(f.movimentos, { ...f.params, linhas: null, categorias: null }, f.categorias, f.itens)).receitaBruta;
  }
  if (linhas) dre.linhas = dre.linhas.filter((l) => l.tipo === "resultado" || linhas.includes(l.secao.secao));
  if (f.params.ordemLinha === "za") dre.linhas.reverse();
  if (f.params.ordemCategoria === "valor") {
    for (const l of dre.linhas) if (l.tipo === "secao") for (const g of l.secao.grupos) g.categorias.sort((a, b) => Math.abs(b.valores.at(-1)!) - Math.abs(a.valores.at(-1)!));
  }
  return {
    base, params: f.params, colunas: indices.map((i) => todas[i]), ...dre,
    opcoes: opcoesDaDre(f.movimentos, f.categorias, f.centros, f.itens, f.params),
    ...(la && { anoAnterior: totaisDoAnoAnterior(la, ano < anoBR(agora) ? "12" : indices.length ? todas[Math.max(...indices)].ate.slice(5, 7) : "00") }),
  };
}

/** Os lançamentos que formam a célula: `linha` (o id da linha) e o período, pelo primeiro dia dele ("total" = o ano) */
export async function lancamentosDaCelulaDre(
  empresaId: string, base: BaseDre, sp: ParamsUrl, celula: { linha: string; periodo: string }, o: OpcoesDre = {}, agora: Date = new Date(), db: Db = prisma,
): Promise<LancamentosDoValor | null> {
  const f = await fonte(empresaId, base, sp, o, agora, db);
  const { ano, periodicidade } = f.params;
  const colunas = colunasDoAno(ano, periodicidade);
  const coluna = celula.periodo === "total" ? null : colunas.findIndex((c) => c.de === celula.periodo);
  if (coluna === -1) return null;
  const dre = montarDreColunas({ colunas: 1, movimentos: f.filtrados, categorias: f.categorias, itens: f.itens, coluna: () => 0 });
  const titulo = rotuloDaLinha(dre.linhas, celula.linha);
  if (!titulo) return null;
  const movimentos = movimentosDaCelula(f.filtrados, f.categorias, { linha: celula.linha, coluna, ano, periodicidade, itens: f.itens });
  const { linhas, total } = montarLancamentosDoValor(movimentos, { categorias: f.categorias, centros: f.centros });
  const dias = coluna === null ? { de: `${ano}-01-01`, ate: `${ano}-12-31` } : colunas[coluna];
  return {
    titulo, periodo: coluna === null ? `Total ${ano}` : colunas[coluna].rotulo, total, linhas,
    filtros: filtrosDaDreEmTexto(base, f.params, opcoesDaDre(f.movimentos, f.categorias, f.centros, f.itens, f.params)).slice(1),
    links: linksDaCelula(base, f.params, dias),
  };
}

function rotuloDaLinha(linhas: LinhaEstruturaDre[], id: string): string | null {
  for (const l of linhas) {
    if (l.tipo === "resultado") { if (l.id === id) return l.rotulo; continue; }
    if (l.secao.id === id) return l.secao.rotulo;
    for (const g of l.secao.grupos) {
      if (g.id === id) return g.rotulo;
      const c = g.categorias.find((x) => x.id === id);
      if (c) return `${g.rotulo} › ${c.rotulo}`;
    }
  }
  return null;
}

/** Por baixa, o Extrato do período; nas outras datas, a Relação de contas do mês */
function linksDaCelula(base: BaseDre, p: ParamsDre, dias: { de: string; ate: string }): LancamentosDoValor["links"] {
  if (p.por === "baixa") return [{ rotulo: "Extrato do período", href: `/financeiro/extrato?${new URLSearchParams({ de: dias.de, ate: dias.ate })}` }];
  if (dias.de.slice(0, 7) !== dias.ate.slice(0, 7)) return base === "competencia" && p.por === "competencia"
    ? [{ rotulo: "Visão de competência do período", href: `/financeiro/competencia?${new URLSearchParams({ de: dias.de, ate: dias.ate })}` }] : [];
  return [{ rotulo: "Relação de contas do mês", href: hrefRelacaoContas({ mes: dias.de.slice(0, 7), filtro: p.por, centros: p.centros }) }];
}
